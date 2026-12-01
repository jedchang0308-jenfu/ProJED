import type { TaskNode } from '../../types';
import { parseScheduleCommand, scheduleSnapshot, SCHEDULE_GROUP_BODY_BYTES, SCHEDULE_GROUP_LIMIT, type ScheduleCommand } from '../../../shared/dependencySchedule';

export type ScheduleGroup = {
  boardId: string; command: ScheduleCommand;
  phase: 'pending' | 'writing' | 'uncertain' | 'failed' | 'conflict' | 'denied' | 'applied';
  error?: string; effectsDone?: boolean;
  meetingStatus?: 'pending' | 'closed' | 'recorded' | 'not-applicable';
};
export type ScheduleRecoveryOperation = {
  version: 1; operationId: string; accountId: string; workspaceId: string; createdAt: number;
  segmentId?: string; groups: ScheduleGroup[];
  meeting?: { recordId: string; workspaceId: string; boardId: string };
  before: Record<string, TaskNode>; after: Record<string, TaskNode>;
};
export type ScheduleGroupResult = { status: 'applied' | 'not-applied'; nodes: TaskNode[] };
type StoragePort = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;
export type ScheduleRecoverySnapshot = { operations: ScheduleRecoveryOperation[]; inFlight: number; error: string | null; revision: number };
export type ScheduleRecoveryPorts = {
  storage: () => StoragePort; account: () => string | null;
  send: (accountId: string, workspaceId: string, group: ScheduleGroup, readOnly: boolean) => Promise<ScheduleGroupResult>;
  confirmed: (operation: ScheduleRecoveryOperation, group: ScheduleGroup, result: ScheduleGroupResult) => Promise<'meeting-pending' | 'meeting-closed' | void>;
  exclusive?: (accountId: string, operationId: string, work: () => Promise<void>) => Promise<boolean>;
  timeoutMs?: number;
};
const PREFIX = 'projed.dependency-schedule.v1.';
const keyFor = (operation: ScheduleRecoveryOperation) => `${PREFIX}${encodeURIComponent(operation.accountId)}.${encodeURIComponent(operation.workspaceId)}.${operation.operationId}`;
const errorCode = (error: unknown) => error && typeof error === 'object' && 'code' in error ? String(error.code) : 'SCHEDULE_WRITE_UNCERTAIN';

/** Persist the whole plan before the first request. Successful groups never replay writes. */
export class DependencyScheduleRecovery {
  private snapshot: ScheduleRecoverySnapshot = { operations: [], inFlight: 0, error: null, revision: 0 };
  private listeners = new Set<() => void>();
  private running = new Set<string>();
  private persistenceFault = false;
  constructor(private readonly ports: ScheduleRecoveryPorts) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(patch: Partial<ScheduleRecoverySnapshot> = {}) {
    this.snapshot = { ...this.snapshot, ...patch, revision: this.snapshot.revision + 1 };
    this.listeners.forEach(listener => listener());
  }
  private save(operation: ScheduleRecoveryOperation) {
    const storage = this.ports.storage();
    const value = JSON.stringify(operation);
    storage.setItem(keyFor(operation), value);
    if (storage.getItem(keyFor(operation)) !== value) throw new Error('SCHEDULE_LOCAL_WRITE_FAILED');
    this.persistenceFault = false;
  }
  refresh = () => {
    const account = this.ports.account();
    const operations: ScheduleRecoveryOperation[] = [];
    try {
      const storage = this.ports.storage();
      if (account) for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (!key?.startsWith(`${PREFIX}${encodeURIComponent(account)}.`)) continue;
        const op = JSON.parse(storage.getItem(key) ?? 'null') as ScheduleRecoveryOperation;
        if (!op || op.version !== 1 || op.accountId !== account || !op.workspaceId || !op.operationId
          || !Array.isArray(op.groups) || !op.groups.length || !op.before || !op.after || keyFor(op) !== key) throw new Error('SCHEDULE_RECOVERY_INVALID');
        for (const group of op.groups) {
          parseScheduleCommand(group.command);
          if (!['pending', 'writing', 'uncertain', 'failed', 'conflict', 'denied', 'applied'].includes(group.phase)) throw new Error('SCHEDULE_RECOVERY_INVALID');
          if (group.phase === 'writing' && !this.running.has(op.operationId)) group.phase = 'uncertain';
        }
        operations.push(op);
      }
      this.publish({ operations: operations.sort((a, b) => a.createdAt - b.createdAt), error: this.persistenceFault ? this.snapshot.error : null });
    } catch { this.publish({ operations, error: '無法讀取排程復原資料；請保留此頁並確認瀏覽器儲存空間。' }); }
  };
  start(accountId: string, before: Record<string, TaskNode>, after: Record<string, TaskNode>, patches: Record<string, Partial<TaskNode>>, segmentId?: string, trigger?: TaskNode, meeting?: ScheduleRecoveryOperation['meeting']) {
    if (!accountId || this.ports.account() !== accountId) return false;
    this.refresh();
    // A new intent must not race unresolved work for the same tasks.
    const ids = new Set(Object.keys(patches));
    if (this.snapshot.error || this.snapshot.operations.some(op => op.groups.some(group =>
      group.phase !== 'applied' && group.command.updates.some(update => ids.has(update.id))))) {
      this.publish({ error: '相關任務有尚未完成的依賴排程，請先確認或重試。' });
      return false;
    }
    const operationId = `schedule-${Date.now().toString(36)}-${crypto.randomUUID()}`;
    const scoped = new Map<string, Map<string, string[]>>();
    for (const id of Object.keys(patches)) {
      const task = before[id];
      if (!task?.workspaceId || !task.boardId) return false;
      const boards = scoped.get(task.workspaceId) ?? new Map<string, string[]>();
      boards.set(task.boardId, [...(boards.get(task.boardId) ?? []), id]);
      scoped.set(task.workspaceId, boards);
    }
    const operations: ScheduleRecoveryOperation[] = [];
    for (const [workspaceId, boards] of scoped) {
      const groups: ScheduleGroup[] = [];
      const taskIds: string[] = [];
      for (const [boardId, boardIds] of boards) {
        for (let offset = 0; offset < boardIds.length;) {
          const buildCommand = (ids: string[]) => parseScheduleCommand({ operationId: `${operationId}:${groups.length}`,
            updates: ids.map(id => {
            const data: ScheduleCommand['updates'][number]['data'] = {};
            if ('startDate' in patches[id]) data.startDate = patches[id].startDate ?? null;
            if ('endDate' in patches[id]) data.endDate = patches[id].endDate ?? null;
            if ('status' in patches[id]) data.status = patches[id].status;
            return { id, expected: scheduleSnapshot(before[id]), data };
            }), ...(trigger ? { guards: [{ workspaceId: trigger.workspaceId, boardId: trigger.boardId, id: trigger.id, expected: scheduleSnapshot(trigger) }] } : {}) });
          let size = Math.min(SCHEDULE_GROUP_LIMIT, boardIds.length - offset);
          let command = buildCommand(boardIds.slice(offset, offset + size));
          while (new TextEncoder().encode(JSON.stringify(command)).byteLength > SCHEDULE_GROUP_BODY_BYTES && size > 1) {
            size = Math.max(1, Math.floor(size / 2));
            command = buildCommand(boardIds.slice(offset, offset + size));
          }
          taskIds.push(...boardIds.slice(offset, offset + size));
          groups.push({ boardId, phase: 'pending', command });
          offset += size;
        }
      }
      // Only scheduling fields belong in the durable journal; no task notes or credentials.
      const trim = (node: TaskNode): TaskNode => ({ id: node.id, workspaceId: node.workspaceId, boardId: node.boardId,
        parentId: node.parentId, title: node.title, status: node.status, startDate: node.startDate,
        endDate: node.endDate, isDurationLocked: node.isDurationLocked, isArchived: node.isArchived,
        order: node.order, createdAt: node.createdAt, updatedAt: node.updatedAt });
      for (const group of groups) group.meetingStatus = meeting?.workspaceId === workspaceId && meeting.boardId === group.boardId ? 'pending' : 'not-applicable';
      operations.push({ version: 1, operationId, accountId, workspaceId, createdAt: Date.now(), segmentId, groups, meeting,
        before: Object.fromEntries(taskIds.map(id => [id, trim(before[id])])),
        after: Object.fromEntries(taskIds.map(id => [id, trim(after[id])])) });
    }
    try { operations.forEach(operation => this.save(operation)); }
    catch { this.persistenceFault = true; this.publish({ error: '無法保存依賴排程復原資料，尚未送出排程。' }); return false; }
    this.refresh();
    void this.retry(operationId);
    return true;
  }
  private bounded<T>(promise: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    return Promise.race([promise, new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error('SCHEDULE_TIMEOUT')), this.ports.timeoutMs ?? 8_000);
    })]).finally(() => clearTimeout(timer));
  }
  private async exclusive(operationId: string, work: () => Promise<void>) {
    if (this.running.has(operationId)) return;
    const accountId = this.ports.account();
    if (!accountId) return;
    this.running.add(operationId);
    let lockUnavailable = false;
    try {
      if (this.ports.exclusive) {
        if (!await this.ports.exclusive(accountId, operationId, work)) lockUnavailable = true;
      } else await work();
    } catch {
      this.persistenceFault = true;
      this.publish({ error: '排程狀態無法保存；已保留未完成項目，請稍後確認。' });
    } finally {
      this.running.delete(operationId); this.refresh();
      if (lockUnavailable) this.publish({ error: '其他分頁正在確認此排程，或瀏覽器未提供分頁鎖定；請在支援的瀏覽器稍後重試。' });
    }
  }
  retry = (operationId: string) => this.exclusive(operationId, () => this.retryLocked(operationId));
  private retryLocked = async (operationId: string) => {
    this.refresh();
    const accountId = this.ports.account();
    const operations = this.snapshot.operations.filter(op => op.operationId === operationId && op.accountId === accountId);
    if (!accountId || !operations.length) return;
    this.publish({ inFlight: this.snapshot.inFlight + 1 });
    try {
      for (const operation of operations) {
        for (const group of operation.groups) {
          if (this.ports.account() !== accountId) return;
          if (group.phase === 'applied' && group.effectsDone) continue;
          try {
            // Read the immutable receipt first, including after a lost response/reload.
            let result = await this.bounded(this.ports.send(accountId, operation.workspaceId, group, true));
            if (this.ports.account() !== accountId) return;
            if (result.status !== 'applied') {
              group.phase = 'writing'; delete group.error; this.save(operation); this.refresh();
              result = await this.bounded(this.ports.send(accountId, operation.workspaceId, group, false));
              if (result.status !== 'applied') throw new Error('SCHEDULE_UNCONFIRMED');
            }
            if (this.ports.account() !== accountId) return;
            group.phase = 'applied'; delete group.error; this.save(operation);
            const effects = await this.ports.confirmed(operation, group, result);
            group.meetingStatus = effects === 'meeting-pending' ? 'pending' : effects === 'meeting-closed' ? 'closed'
              : group.meetingStatus === 'not-applicable' ? 'not-applicable' : 'recorded';
            group.effectsDone = effects !== 'meeting-pending' && effects !== 'meeting-closed'; this.save(operation);
          } catch (error) {
            const code = errorCode(error);
            group.phase = group.phase === 'applied' ? 'applied' : code === 'TARGET_CHANGED' ? 'conflict'
              : ['ACCESS_DENIED', 'AUTH_SESSION_INVALID', 'ACTOR_CHANGED', 'RESOURCE_NOT_FOUND'].includes(code) ? 'denied'
                : group.phase === 'writing' ? 'uncertain' : 'failed';
            if (group.phase === 'applied' && group.meetingStatus !== 'not-applicable') group.meetingStatus = 'pending';
            group.error = code;
            this.save(operation);
          }
          this.refresh();
        }
        if (operation.groups.every(group => group.phase === 'applied' && group.effectsDone)) {
          this.ports.storage().removeItem(keyFor(operation));
        }
      }
    } catch { this.persistenceFault = true; this.publish({ error: '排程狀態無法保存；請保留此頁，稍後重試確認。' }); }
    finally { this.publish({ inFlight: this.snapshot.inFlight - 1 }); this.refresh(); }
  };
  dismissConflicts = (operationId: string) => this.exclusive(operationId, () => this.dismissConflictsLocked(operationId));
  private dismissConflictsLocked = async (operationId: string) => {
    this.refresh();
    const accountId = this.ports.account();
    this.publish({ inFlight: this.snapshot.inFlight + 1 });
    try {
      for (const operation of this.snapshot.operations.filter(op => op.operationId === operationId && op.accountId === accountId)) {
        for (const group of [...operation.groups]) {
          if (group.phase !== 'conflict') continue;
          // Refresh canonical values before dropping a definite rejection. Unknown
          // or inaccessible outcomes cannot be silently dismissed.
          const result = await this.bounded(this.ports.send(operation.accountId, operation.workspaceId, group, true));
          if (this.ports.account() !== accountId) return;
          await this.ports.confirmed(operation, group, result);
          operation.groups = operation.groups.filter(candidate => candidate !== group);
          this.save(operation);
        }
        if (operation.groups.every(group => group.phase === 'applied' && group.effectsDone)) this.ports.storage().removeItem(keyFor(operation));
      }
    } catch { this.publish({ error: '尚無法確認最新排程狀態，已保留復原資料。' }); }
    finally { this.publish({ inFlight: this.snapshot.inFlight - 1 }); this.refresh(); }
  };
  acknowledgeUnrecordedMeeting = (operationId: string) => this.exclusive(operationId, async () => {
    this.refresh();
    for (const operation of this.snapshot.operations.filter(op => op.operationId === operationId)) {
      for (const group of operation.groups) if (group.phase === 'applied' && ['closed', 'pending'].includes(group.meetingStatus ?? '')) group.effectsDone = true;
      this.save(operation);
      if (operation.groups.every(group => group.phase === 'applied' && group.effectsDone)) this.ports.storage().removeItem(keyFor(operation));
    }
  });
}
