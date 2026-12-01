/** The immutable wire contract for one recoverable board group. */
export type ScheduleSnapshot = {
  startDate: string | null;
  endDate: string | null;
  status: string;
  isDurationLocked: boolean | null;
  isArchived: boolean;
};
export type SchedulePatch = { startDate?: string | null; endDate?: string | null; status?: string };
export type ScheduleCommand = {
  operationId: string;
  updates: Array<{ id: string; expected: ScheduleSnapshot; data: SchedulePatch }>;
  guards?: Array<{ workspaceId: string; boardId: string; id: string; expected: ScheduleSnapshot }>;
};
export const SCHEDULE_GROUP_LIMIT = 100;
export const SCHEDULE_GROUP_BODY_BYTES = 60 * 1024;
export function scheduleSnapshot(node: {
  startDate?: string | null; endDate?: string | null; status: string;
  isDurationLocked?: boolean | null; isArchived?: boolean;
}): ScheduleSnapshot {
  return { startDate: node.startDate ?? null, endDate: node.endDate ?? null, status: node.status,
    isDurationLocked: node.isDurationLocked ?? null, isArchived: node.isArchived ?? false };
}
export const sameScheduleSnapshot = (a: ScheduleSnapshot, b: ScheduleSnapshot) =>
  JSON.stringify(scheduleSnapshot(a)) === JSON.stringify(scheduleSnapshot(b));

export function parseScheduleCommand(value: unknown): ScheduleCommand {
  const object = (input: unknown): input is Record<string, unknown> => Boolean(input && typeof input === 'object' && !Array.isArray(input));
  const fail = (): never => { throw new Error('INVALID_SCHEDULE_COMMAND'); };
  const date = (input: unknown): input is string | null => input === null || (typeof input === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(input) && !Number.isNaN(Date.parse(`${input}T00:00:00Z`))
    && new Date(`${input}T00:00:00Z`).toISOString().slice(0, 10) === input);
  const statuses = new Set(['todo', 'in_progress', 'completed', 'delayed', 'onhold', 'unsure']);
  if (!object(value) || Object.keys(value).some(key => !['operationId', 'updates', 'guards'].includes(key))
    || typeof value.operationId !== 'string' || !/^[a-zA-Z0-9:_-]{1,200}$/.test(value.operationId)
    || !Array.isArray(value.updates) || !value.updates.length || value.updates.length > SCHEDULE_GROUP_LIMIT) return fail();
  const ids = new Set<string>();
  const updates = value.updates.map(item => {
    if (!object(item) || Object.keys(item).some(key => !['id', 'expected', 'data'].includes(key))
      || typeof item.id !== 'string' || !item.id || item.id.length > 255 || ids.has(item.id)
      || !object(item.expected) || !object(item.data)) return fail();
    ids.add(item.id);
    const expected = item.expected;
    if (Object.keys(expected).length !== 5 || !date(expected.startDate) || !date(expected.endDate)
      || typeof expected.status !== 'string' || !statuses.has(expected.status)
      || !(expected.isDurationLocked === null || typeof expected.isDurationLocked === 'boolean')
      || typeof expected.isArchived !== 'boolean') return fail();
    const data: SchedulePatch = {};
    if (!Object.keys(item.data).length) return fail();
    for (const [key, field] of Object.entries(item.data)) {
      if (key === 'startDate' || key === 'endDate') { if (!date(field)) return fail(); data[key] = field; }
      else if (key === 'status' && typeof field === 'string' && statuses.has(field)) data.status = field;
      else return fail();
    }
    return { id: item.id, expected: scheduleSnapshot(expected as ScheduleSnapshot), data };
  }).sort((a, b) => a.id.localeCompare(b.id));
  const command: ScheduleCommand = { operationId: value.operationId, updates };
  if (value.guards !== undefined) {
    if (!Array.isArray(value.guards) || value.guards.length !== 1) return fail();
    command.guards = value.guards.map(guard => {
      if (!object(guard) || Object.keys(guard).some(key => !['workspaceId', 'boardId', 'id', 'expected'].includes(key))
        || ['workspaceId', 'boardId', 'id'].some(key => typeof guard[key] !== 'string' || !guard[key] || (guard[key] as string).length > 512)) return fail();
      const expected = parseScheduleCommand({ operationId: 'guard-validation', updates: [{ id: guard.id, expected: guard.expected, data: { status: 'todo' } }] }).updates[0]!.expected;
      return { workspaceId: guard.workspaceId as string, boardId: guard.boardId as string, id: guard.id as string, expected };
    });
  }
  return command;
}
