import type { Dependency, TagColor, TaskNode, TaskStatus, TaskTag } from '../../types';
import { getTaskAssigneeIds, normalizeTaskAssignmentSelection } from '../../utils/taskAssignments';
import {
  BACKUP_FORMAT,
  BACKUP_MAX_DEPENDENCIES,
  BACKUP_MAX_FILE_BYTES,
  BACKUP_MAX_TASKS,
  BACKUP_SCHEMA_VERSION,
  BackupError,
  type BackupInspection,
  type BackupExecutionResult,
  type BackupPackageV2,
  type BackupPayloadV2,
  type BoardBackupSource,
  type PortableDependencyV2,
  type PortableTagV2,
  type PortableTaskV2,
  type PortableTrackingReferenceV3,
} from './types';
import type { TaskTrackingReference } from '../taskTracking/types';

const INCLUDED_DOMAINS = [
  '看板名稱',
  '進行中與封存任務',
  '任務說明與詳細筆記',
  '父子階層與排序',
  '任務依賴',
  '任務使用的工作區標籤',
  '追蹤副本與投影位置',
];

const INCLUDED_DOMAINS_V2 = INCLUDED_DOMAINS.filter(domain => domain !== '追蹤副本與投影位置');

const EXCLUDED_DOMAINS = [
  '工作區成員與看板權限',
  '會議與工作紀錄',
  '附件與外部檔案',
  '行事曆訂閱與連結金鑰',
  '稽核、活動與 RAG 衍生資料',
  '其他工作區與看板',
];

const TASK_STATUSES = new Set<TaskStatus>([
  'todo',
  'in_progress',
  'delayed',
  'completed',
  'unsure',
  'onhold',
]);

const TAG_COLORS = new Set<TagColor>([
  'green',
  'yellow',
  'orange',
  'red',
  'purple',
  'blue',
  'sky',
  'lime',
  'pink',
  'black',
  'gray',
]);

const LEGACY_VERSIONS = new Set(['wbs-1.0', 'wbs-1.1', 'wbs-1.2', 'wbs-2.0']);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UTC_ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

const createUuid = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `backup-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

const isString = (value: unknown): value is string => typeof value === 'string';
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export const validateBackupFileSize = (size: number): void => {
  if (!Number.isFinite(size) || size < 0 || size > BACKUP_MAX_FILE_BYTES) {
    throw new BackupError('INVALID_FILE', `備份檔超過 ${BACKUP_MAX_FILE_BYTES / 1024 / 1024} MiB 安全上限。`);
  }
};

const normalizeStableValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalizeStableValue);
  if (!isRecord(value)) return value;

  return Object.keys(value)
    .sort((left, right) => left.localeCompare(right))
    .reduce<Record<string, unknown>>((result, key) => {
      const child = value[key];
      if (child !== undefined) result[key] = normalizeStableValue(child);
      return result;
    }, {});
};

export const canonicalizeBackupPayload = (payload: BackupPayloadV2): string => {
  const normalized: BackupPayloadV2 = {
    board: payload.board,
    tasks: [...payload.tasks].sort((left, right) => left.sourceId.localeCompare(right.sourceId)),
    dependencies: [...payload.dependencies].sort((left, right) => left.sourceId.localeCompare(right.sourceId)),
    tags: [...payload.tags].sort((left, right) => left.sourceId.localeCompare(right.sourceId)),
    ...(payload.trackingReferences
      ? { trackingReferences: [...payload.trackingReferences].sort((left, right) => left.sourceId.localeCompare(right.sourceId)) }
      : {}),
  };
  return JSON.stringify(normalizeStableValue(normalized));
};

export const calculateBackupChecksum = async (payload: BackupPayloadV2): Promise<string> => {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new BackupError('BACKEND_UNSUPPORTED', '目前執行環境不支援 SHA-256，無法建立或驗證備份。');
  }
  const bytes = new TextEncoder().encode(canonicalizeBackupPayload(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};

const calculateStableFingerprint = async (value: unknown): Promise<string> => {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new BackupError('BACKEND_UNSUPPORTED', '目前執行環境不支援 SHA-256，無法驗證匯入內容。');
  }
  const bytes = new TextEncoder().encode(JSON.stringify(normalizeStableValue(value)));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
};

export const compareBackupSemantics = async (
  packageValue: BackupPackageV2,
  source: BoardBackupSource,
  result: BackupExecutionResult
): Promise<{ valid: boolean; expectedFingerprint: string; actualFingerprint: string }> => {
  const targetIdBySourceId = new Map(Object.entries(result.sourceTaskIdMap));
  const sourceIdByTargetId = new Map(
    Array.from(targetIdBySourceId, ([sourceId, targetId]) => [targetId, sourceId])
  );
  const sourceReferenceIdByTargetId = new Map(
    Object.entries(result.sourceTrackingReferenceIdMap ?? {}).map(([sourceId, targetId]) => [targetId, sourceId]),
  );
  const packageTaskIds = new Set(packageValue.payload.tasks.map(task => task.sourceId));
  let valid = targetIdBySourceId.size === packageTaskIds.size
    && sourceIdByTargetId.size === targetIdBySourceId.size
    && Array.from(packageTaskIds).every(sourceId => targetIdBySourceId.has(sourceId));

  const actualTaskBySourceId = new Map<string, BoardBackupSource['tasks'][number]>();
  source.tasks.forEach(task => {
    const sourceId = sourceIdByTargetId.get(task.id);
    if (!sourceId || actualTaskBySourceId.has(sourceId)) {
      valid = false;
      return;
    }
    actualTaskBySourceId.set(sourceId, task);
  });
  if (source.tasks.length !== packageValue.payload.tasks.length) valid = false;

  const expectedTagNameById = new Map(
    packageValue.payload.tags.map(tag => [tag.sourceId, tag.name.trim().toLocaleLowerCase()])
  );
  const actualTagNameById = new Map(
    source.tags.map(tag => [tag.id, tag.name.trim().toLocaleLowerCase()])
  );
  const personRetention = new Map<string, boolean>();
  const recordPersonRetention = (id: string | undefined, retained: boolean) => {
    if (!id) return;
    const previous = personRetention.get(id);
    if (previous !== undefined && previous !== retained) valid = false;
    personRetention.set(id, retained);
  };

  const expectedTasks: unknown[] = [];
  const actualTasks: unknown[] = [];
  packageValue.payload.tasks.forEach(task => {
    const actual = actualTaskBySourceId.get(task.sourceId);
    const expectedPrimaryIds = task.assigneeIds?.length ? task.assigneeIds : task.assigneeId ? [task.assigneeId] : [];
    const actualPrimaryIds = actual ? getTaskAssigneeIds(actual) : [];
    if (actualPrimaryIds.some(id => !expectedPrimaryIds.includes(id)) || expectedPrimaryIds.some(id => !actualPrimaryIds.includes(id))) valid = false;
    expectedPrimaryIds.forEach(id => recordPersonRetention(id, actualPrimaryIds.includes(id)));
    const expectedCollaborators = new Set(task.collaboratorIds);
    const actualCollaborators = normalizeTaskAssignmentSelection(
      actualPrimaryIds,
      actual?.collaboratorIds ?? [],
    ).collaboratorIds;
    if (actualCollaborators.some(id => !expectedCollaborators.has(id))) valid = false;
    task.collaboratorIds.forEach(id => recordPersonRetention(id, actualCollaborators.includes(id)));

    const expectedTagNames = task.tagSourceIds
      .map(id => expectedTagNameById.get(id) ?? `missing:${id}`)
      .sort();
    const actualTagNames = (actual?.tagIds ?? [])
      .map(id => actualTagNameById.get(id) ?? `missing:${id}`)
      .sort();
    const commonExpected = {
      sourceId: task.sourceId,
      parentSourceId: task.parentSourceId,
      title: task.title,
      detailNotes: task.detailNotes ?? [],
      description: task.description ?? null,
      status: task.status,
      assigneeIds: actualPrimaryIds,
      assigneeId: actualPrimaryIds[0] ?? null,
      collaboratorIds: actualCollaborators,
      tagNames: expectedTagNames,
      startDate: task.startDate ?? null,
      endDate: task.endDate ?? null,
      isDurationLocked: task.isDurationLocked,
      nodeType: task.nodeType,
      kanbanStageSourceId: task.kanbanStageSourceId ?? null,
      order: task.order,
      isArchived: task.isArchived,
    };
    expectedTasks.push(commonExpected);
    actualTasks.push({
      sourceId: task.sourceId,
      parentSourceId: actual?.parentId ? sourceIdByTargetId.get(actual.parentId) ?? actual.parentId : null,
      title: actual?.title,
      detailNotes: actual?.detailNotes ?? [],
      description: actual?.description ?? null,
      status: actual?.status,
      assigneeIds: actualPrimaryIds,
      assigneeId: actualPrimaryIds[0] ?? null,
      collaboratorIds: actualCollaborators,
      tagNames: actualTagNames,
      startDate: actual?.startDate ?? null,
      endDate: actual?.endDate ?? null,
      isDurationLocked: Boolean(actual?.isDurationLocked),
      nodeType: actual?.nodeType ?? 'task',
      kanbanStageSourceId: actual?.kanbanStageId
        ? sourceIdByTargetId.get(actual.kanbanStageId) ?? actual.kanbanStageId
        : null,
      order: actual?.order,
      isArchived: Boolean(actual?.isArchived),
    });
  });

  const removedPeople = Array.from(personRetention.values()).filter(retained => !retained).length;
  if (removedPeople !== result.counts.unresolvedPeople) valid = false;

  const expectedDependencies = packageValue.payload.dependencies.map(dependency => ({
    fromSourceId: dependency.fromSourceId,
    fromSide: dependency.fromSide,
    toSourceId: dependency.toSourceId,
    toSide: dependency.toSide,
    offset: dependency.offset,
  }));
  const actualDependencies = source.dependencies.map(dependency => ({
    fromSourceId: sourceIdByTargetId.get(dependency.fromId) ?? `missing:${dependency.fromId}`,
    fromSide: dependency.fromSide,
    toSourceId: sourceIdByTargetId.get(dependency.toId) ?? `missing:${dependency.toId}`,
    toSide: dependency.toSide,
    offset: dependency.offset ?? 0,
  }));
  const dependencyKey = (dependency: typeof expectedDependencies[number]) =>
    [dependency.fromSourceId, dependency.fromSide, dependency.toSourceId, dependency.toSide, dependency.offset].join('|');
  expectedDependencies.sort((left, right) => dependencyKey(left).localeCompare(dependencyKey(right)));
  actualDependencies.sort((left, right) => dependencyKey(left).localeCompare(dependencyKey(right)));
  expectedTasks.sort((left, right) => String((left as { sourceId: string }).sourceId).localeCompare(String((right as { sourceId: string }).sourceId)));
  actualTasks.sort((left, right) => String((left as { sourceId: string }).sourceId).localeCompare(String((right as { sourceId: string }).sourceId)));
  const expectedReferences = (packageValue.payload.trackingReferences ?? [])
    .map(reference => `${reference.taskSourceId}|${reference.parentSourceId ?? 'root'}|${reference.order}`)
    .sort();
  const actualReferenceRows = (source.trackingReferences ?? [])
    .filter(reference => reference.workspaceId === source.workspaceId && reference.boardId === source.boardId && !reference.removedAt);
  const actualReferenceById = new Map(actualReferenceRows.map(reference => [reference.id, reference]));
  const actualReferences = actualReferenceRows
    .map(reference => {
      const parentPlacementId = reference.parentPlacementId;
      const parentSourceId = parentPlacementId
        ? parentPlacementId.startsWith('primary:')
          ? parentPlacementId.slice('primary:'.length)
          : sourceReferenceIdByTargetId.get(parentPlacementId)
            ?? actualReferenceById.get(parentPlacementId)?.taskId
            ?? parentPlacementId
        : 'root';
      return `${sourceIdByTargetId.get(reference.taskId) ?? reference.taskId}|${sourceIdByTargetId.get(parentSourceId) ?? parentSourceId}|${reference.order}`;
    })
    .sort();
  if (expectedReferences.length !== actualReferences.length) valid = false;

  const expectedSemantic = {
    integrityValid: true,
    boardTitle: result.targetBoardTitle,
    tasks: expectedTasks,
    dependencies: expectedDependencies,
    trackingReferences: expectedReferences,
  };
  const actualSemantic = {
    integrityValid: valid,
    boardTitle: source.boardTitle,
    tasks: actualTasks,
    dependencies: actualDependencies,
    trackingReferences: actualReferences,
  };
  const [expectedFingerprint, actualFingerprint] = await Promise.all([
    calculateStableFingerprint(expectedSemantic),
    calculateStableFingerprint(actualSemantic),
  ]);
  return { valid, expectedFingerprint, actualFingerprint };
};

const toPortableTask = (
  task: TaskNode,
  kanbanStageSourceId = task.kanbanStageId,
  parentSourceId = task.parentId && task.parentId !== task.boardId ? task.parentId : null,
): PortableTaskV2 => ({
  sourceId: task.id,
  parentSourceId,
  title: task.title,
  detailNotes: task.detailNotes?.map(note => ({ ...note })),
  description: task.description,
  status: task.status,
  assigneeIds: getTaskAssigneeIds(task),
  assigneeId: getTaskAssigneeIds(task)[0],
  collaboratorIds: normalizeTaskAssignmentSelection(
    getTaskAssigneeIds(task),
    task.collaboratorIds ?? [],
  ).collaboratorIds,
  tagSourceIds: [...(task.tagIds ?? [])],
  startDate: task.startDate,
  endDate: task.endDate,
  isDurationLocked: Boolean(task.isDurationLocked),
  nodeType: task.nodeType ?? 'task',
  kanbanStageSourceId,
  order: task.order,
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
  isArchived: Boolean(task.isArchived),
});

const toPortableDependency = (dependency: Dependency): PortableDependencyV2 => ({
  sourceId: dependency.id,
  fromSourceId: dependency.fromId,
  fromSide: dependency.fromSide,
  toSourceId: dependency.toId,
  toSide: dependency.toSide,
  offset: dependency.offset ?? 0,
});

const toPortableTag = (tag: TaskTag): PortableTagV2 => ({
  sourceId: tag.id,
  name: tag.name,
  color: tag.color,
  order: tag.order,
});

const toPortableTrackingReference = (reference: TaskTrackingReference): PortableTrackingReferenceV3 => ({
  sourceId: reference.id,
  taskSourceId: reference.taskId,
  parentSourceId: reference.parentPlacementId
    ? reference.parentPlacementId.startsWith('primary:')
      ? reference.parentPlacementId.slice('primary:'.length)
      : reference.parentPlacementId
    : null,
  order: reference.order,
  kanbanStageSourceId: reference.kanbanStageId,
  revision: reference.revision,
});

export const buildBackupPayload = (source: BoardBackupSource): BackupPayloadV2 => {
  const scopedTasks = source.tasks.filter(task =>
    task.workspaceId === source.workspaceId && task.boardId === source.boardId
  );
  const taskIds = new Set(scopedTasks.map(task => task.id));
  const taskById = new Map(scopedTasks.map(task => [task.id, task]));
  const canonicalParentId = (task: TaskNode) => {
    const parentId = task.parentId && task.parentId !== task.boardId ? task.parentId : null;
    if (!parentId || taskIds.has(parentId)) return parentId;

    // Local test sanitization marks detached/cyclic nodes archived without
    // re-rooting them in the visible tree. Preserve their content as archived
    // roots in a board backup; active orphans still fail closed below.
    return task.isArchived ? null : parentId;
  };
  const canonicalStageId = (task: TaskNode) => {
    const stageId = task.kanbanStageId;
    if (!stageId || taskIds.has(stageId)) return stageId;
    const legacyStageId = stageId.startsWith('list_') ? stageId : `list_${stageId}`;
    if (taskIds.has(legacyStageId)) return legacyStageId;

    // Older local imports may lose the stage ID while keeping the task tree.
    // Recover only when the parent chain identifies an unambiguous root group.
    const visited = new Set<string>();
    let parentId = task.parentId;
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = taskById.get(parentId);
      if (!parent) break;
      if (parent.nodeType === 'group' && !parent.parentId) return parent.id;
      parentId = parent.parentId;
    }
    return stageId;
  };
  const referencedTagIds = new Set(scopedTasks.flatMap(task => task.tagIds ?? []));

  const dependencies = source.dependencies.filter(dependency =>
    taskIds.has(dependency.fromId) && taskIds.has(dependency.toId)
  );
  const danglingDependency = source.dependencies.find(dependency =>
    taskIds.has(dependency.fromId) !== taskIds.has(dependency.toId)
  );
  if (danglingDependency) {
    throw new BackupError('INVALID_FILE', `依賴 ${danglingDependency.id} 有一端不屬於來源看板，無法建立一致備份。`);
  }

  const tags = source.tags.filter(tag =>
    tag.workspaceId === source.workspaceId && referencedTagIds.has(tag.id)
  );
  const availableTagIds = new Set(tags.map(tag => tag.id));
  const missingTagId = Array.from(referencedTagIds).find(tagId => !availableTagIds.has(tagId));
  if (missingTagId) {
    throw new BackupError('INVALID_FILE', `任務引用的標籤 ${missingTagId} 無法從後端讀取，請重新整理後再備份。`);
  }

  const activeBoardReferences = (source.trackingReferences ?? [])
    .filter(reference => reference.workspaceId === source.workspaceId
      && reference.boardId === source.boardId
      && !reference.removedAt);
  const externalReference = activeBoardReferences.find(reference => !taskIds.has(reference.taskId));
  if (externalReference) {
    // A board-scoped package cannot safely inline a task whose canonical
    // ownership lives on another board: doing so would turn a projection into
    // a second source of truth on import.  Fail closed with an actionable
    // report instead of silently dropping the reference or cloning the task.
    throw new BackupError(
      'OUT_OF_PACKAGE_REFERENCE',
      `追蹤副本 ${externalReference.id} 指向來源看板外的任務，無法建立安全的看板備份。請改從 canonical 來源看板備份。`,
      { referenceId: externalReference.id, taskId: externalReference.taskId, boardId: source.boardId },
    );
  }
  const trackingReferences = activeBoardReferences.map(toPortableTrackingReference);

  return {
    board: { title: source.boardTitle },
    tasks: scopedTasks.map(task => toPortableTask(task, canonicalStageId(task), canonicalParentId(task))),
    dependencies: dependencies.map(toPortableDependency),
    tags: tags.map(toPortableTag),
    ...(trackingReferences.length ? { trackingReferences } : {}),
  };
};

export const createBackupPackage = async (
  source: BoardBackupSource,
  backend: 'supabase' | 'local-test' | 'http',
  appVersion = '0.0.0'
): Promise<BackupPackageV2> => {
  const payload = buildBackupPayload(source);
  validateBackupPayload(payload);
  const checksum = await calculateBackupChecksum(payload);

  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    packageId: createUuid(),
    createdAt: new Date().toISOString(),
    source: {
      appVersion,
      backend,
      workspaceId: source.workspaceId,
      workspaceTitle: source.workspaceTitle,
      boardId: source.boardId,
      boardTitle: source.boardTitle,
    },
    scope: { type: 'board' },
    manifest: {
      entities: {
        tasks: payload.tasks.length,
        dependencies: payload.dependencies.length,
        tags: payload.tags.length,
        ...(payload.trackingReferences?.length
          ? { trackingReferences: payload.trackingReferences.length }
          : {}),
      },
      includes: [...INCLUDED_DOMAINS],
      excludes: [...EXCLUDED_DOMAINS],
      canonicalization: 'json-sort-v1',
      checksum: {
        algorithm: 'SHA-256',
        value: checksum,
      },
    },
    payload,
  };
};

const readRequiredString = (value: unknown, label: string): string => {
  if (!isString(value) || !value.trim()) {
    throw new BackupError('INVALID_FILE', `${label} 缺少有效文字。`);
  }
  return value;
};

const readOptionalString = (value: unknown, label: string): string | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  return readRequiredString(value, label);
};

const readStringArray = (value: unknown, label: string): string[] => {
  if (!Array.isArray(value) || value.some(item => !isString(item) || !item.trim())) {
    throw new BackupError('INVALID_FILE', `${label} 必須是文字陣列。`);
  }
  return value as string[];
};

const readRequiredBoolean = (value: unknown, label: string): boolean => {
  if (typeof value !== 'boolean') throw new BackupError('INVALID_FILE', `${label} 必須是布林值。`);
  return value;
};

const readRequiredInteger = (value: unknown, label: string): number => {
  if (!isFiniteNumber(value) || !Number.isInteger(value)) {
    throw new BackupError('INVALID_FILE', `${label} 必須是整數。`);
  }
  return value;
};

const readRequiredFiniteNumber = (value: unknown, label: string): number => {
  if (!isFiniteNumber(value)) {
    throw new BackupError('INVALID_FILE', `${label} 必須是有效數字。`);
  }
  return value;
};

const readOptionalFiniteNumber = (value: unknown, label: string): number | undefined => {
  if (value === undefined || value === null) return undefined;
  if (!isFiniteNumber(value)) throw new BackupError('INVALID_FILE', `${label} 必須是有效數字。`);
  return value;
};

const parsePortableTask = (value: unknown, index: number): PortableTaskV2 => {
  if (!isRecord(value)) throw new BackupError('INVALID_FILE', `第 ${index + 1} 個任務格式不正確。`);
  const status = readRequiredString(value.status, `任務 ${index + 1} status`) as TaskStatus;
  if (!TASK_STATUSES.has(status)) throw new BackupError('INVALID_FILE', `任務 ${index + 1} status 不受支援。`);
  const nodeType = readRequiredString(value.nodeType, `任務 ${index + 1} nodeType`);
  if (!['group', 'milestone', 'task'].includes(nodeType)) {
    throw new BackupError('INVALID_FILE', `任務 ${index + 1} nodeType 不受支援。`);
  }
  const order = readRequiredInteger(value.order, `任務 ${index + 1} order`);
  if (value.detailNotes !== undefined && (!Array.isArray(value.detailNotes) || value.detailNotes.some(note =>
    !isRecord(note) || !isString(note.id) || !isString(note.title) || !isString(note.content)
  ))) {
    throw new BackupError('INVALID_FILE', `任務 ${index + 1} 的詳細筆記格式不正確。`);
  }

  return {
    sourceId: readRequiredString(value.sourceId, `任務 ${index + 1} sourceId`),
    parentSourceId: value.parentSourceId === null
      ? null
      : readRequiredString(value.parentSourceId, `任務 ${index + 1} parentSourceId`),
    title: readRequiredString(value.title, `任務 ${index + 1} title`),
    detailNotes: value.detailNotes as PortableTaskV2['detailNotes'],
    description: readOptionalString(value.description, `任務 ${index + 1} description`),
    status,
    assigneeIds: value.assigneeIds === undefined
      ? (() => {
          const legacyAssigneeId = readOptionalString(value.assigneeId, `任務 ${index + 1} assigneeId`);
          return legacyAssigneeId ? [legacyAssigneeId] : [];
        })()
      : readStringArray(value.assigneeIds, `任務 ${index + 1} assigneeIds`),
    assigneeId: readOptionalString(value.assigneeId, `任務 ${index + 1} assigneeId`),
    collaboratorIds: readStringArray(value.collaboratorIds ?? [], `任務 ${index + 1} collaboratorIds`),
    tagSourceIds: readStringArray(value.tagSourceIds ?? [], `任務 ${index + 1} tagSourceIds`),
    startDate: readOptionalString(value.startDate, `任務 ${index + 1} startDate`),
    endDate: readOptionalString(value.endDate, `任務 ${index + 1} endDate`),
    isDurationLocked: readRequiredBoolean(value.isDurationLocked, `任務 ${index + 1} isDurationLocked`),
    nodeType: nodeType as PortableTaskV2['nodeType'],
    kanbanStageSourceId: readOptionalString(value.kanbanStageSourceId, `任務 ${index + 1} kanbanStageSourceId`),
    order,
    createdAt: readOptionalFiniteNumber(value.createdAt, `任務 ${index + 1} createdAt`),
    updatedAt: readOptionalFiniteNumber(value.updatedAt, `任務 ${index + 1} updatedAt`),
    isArchived: readRequiredBoolean(value.isArchived, `任務 ${index + 1} isArchived`),
  };
};

const parsePortableDependency = (value: unknown, index: number): PortableDependencyV2 => {
  if (!isRecord(value)) throw new BackupError('INVALID_FILE', `第 ${index + 1} 個依賴格式不正確。`);
  const fromSide = readRequiredString(value.fromSide, `依賴 ${index + 1} fromSide`);
  const toSide = readRequiredString(value.toSide, `依賴 ${index + 1} toSide`);
  if (!['start', 'end'].includes(fromSide) || !['start', 'end'].includes(toSide)) {
    throw new BackupError('INVALID_FILE', `依賴 ${index + 1} 的端點格式不正確。`);
  }
  const offset = readRequiredInteger(value.offset, `依賴 ${index + 1} offset`);
  return {
    sourceId: readRequiredString(value.sourceId, `依賴 ${index + 1} sourceId`),
    fromSourceId: readRequiredString(value.fromSourceId, `依賴 ${index + 1} fromSourceId`),
    fromSide: fromSide as PortableDependencyV2['fromSide'],
    toSourceId: readRequiredString(value.toSourceId, `依賴 ${index + 1} toSourceId`),
    toSide: toSide as PortableDependencyV2['toSide'],
    offset,
  };
};

const parsePortableTag = (value: unknown, index: number): PortableTagV2 => {
  if (!isRecord(value)) throw new BackupError('INVALID_FILE', `第 ${index + 1} 個標籤格式不正確。`);
  const color = readRequiredString(value.color, `標籤 ${index + 1} color`) as TagColor;
  if (!TAG_COLORS.has(color)) throw new BackupError('INVALID_FILE', `標籤 ${index + 1} color 不受支援。`);
  const order = readRequiredInteger(value.order, `標籤 ${index + 1} order`);
  return {
    sourceId: readRequiredString(value.sourceId, `標籤 ${index + 1} sourceId`),
    name: readRequiredString(value.name, `標籤 ${index + 1} name`),
    color,
    order,
  };
};

const parsePortableTrackingReference = (value: unknown, index: number): PortableTrackingReferenceV3 => {
  if (!isRecord(value)) throw new BackupError('INVALID_FILE', `第 ${index + 1} 個追蹤副本格式不正確。`);
  const revision = readRequiredInteger(value.revision, `追蹤副本 ${index + 1} revision`);
  if (revision < 1) throw new BackupError('INVALID_FILE', `追蹤副本 ${index + 1} revision 必須大於 0。`);
  return {
    sourceId: readRequiredString(value.sourceId, `追蹤副本 ${index + 1} sourceId`),
    taskSourceId: readRequiredString(value.taskSourceId, `追蹤副本 ${index + 1} taskSourceId`),
    parentSourceId: value.parentSourceId === null || value.parentSourceId === undefined
      ? null
      : readRequiredString(value.parentSourceId, `追蹤副本 ${index + 1} parentSourceId`),
    // Reference order is a dense placement coordinate.  Creation and
    // insertion can intentionally use fractional values (for example
    // primary.order + 0.0001), so unlike canonical task order it must not be
    // restricted to integers.
    order: readRequiredFiniteNumber(value.order, `追蹤副本 ${index + 1} order`),
    kanbanStageSourceId: value.kanbanStageSourceId === undefined
      ? undefined
      : readRequiredString(value.kanbanStageSourceId, `追蹤副本 ${index + 1} kanbanStageSourceId`),
    revision,
  };
};

const parsePayload = (value: unknown): BackupPayloadV2 => {
  if (!isRecord(value) || !isRecord(value.board)) {
    throw new BackupError('INVALID_FILE', '備份 payload 或 board 格式不正確。');
  }
  if (!Array.isArray(value.tasks) || !Array.isArray(value.dependencies) || !Array.isArray(value.tags)) {
    throw new BackupError('INVALID_FILE', '備份 payload 缺少 tasks、dependencies 或 tags 陣列。');
  }
  const trackingReferences = value.trackingReferences === undefined
    ? undefined
    : Array.isArray(value.trackingReferences)
      ? value.trackingReferences.map(parsePortableTrackingReference)
      : (() => { throw new BackupError('INVALID_FILE', '備份 payload 的 trackingReferences 必須是陣列。'); })();
  return {
    board: { title: readRequiredString(value.board.title, '看板名稱') },
    tasks: value.tasks.map(parsePortableTask),
    dependencies: value.dependencies.map(parsePortableDependency),
    tags: value.tags.map(parsePortableTag),
    ...(trackingReferences ? { trackingReferences } : {}),
  };
};

// Task and reference IDs have separate namespaces. Only reuse paths already
// checked within the current namespace and the current backup.
function checkParentChain(
  row: { sourceId: string; parentSourceId?: string | null },
  rows: ReadonlyMap<string, { parentSourceId?: string | null }>,
  checked: Set<string>,
  cycleMessage: () => string,
) {
  if (checked.has(row.sourceId)) return;
  const path = new Set([row.sourceId]);
  let parentId = row.parentSourceId;
  while (parentId && rows.has(parentId) && !checked.has(parentId)) {
    if (path.has(parentId)) throw new BackupError('INVALID_FILE', cycleMessage());
    path.add(parentId);
    parentId = rows.get(parentId)?.parentSourceId;
  }
  for (const id of path) checked.add(id);
}

export const validateBackupPayload = (payload: BackupPayloadV2): void => {
  if (!isString(payload.board.title) || !payload.board.title.trim()) {
    throw new BackupError('INVALID_FILE', '看板名稱缺少有效文字。');
  }
  if (payload.tasks.length > BACKUP_MAX_TASKS) {
    throw new BackupError('INVALID_FILE', `備份含 ${payload.tasks.length} 個任務，超過 ${BACKUP_MAX_TASKS} 個安全上限。`);
  }
  if (payload.dependencies.length > BACKUP_MAX_DEPENDENCIES) {
    throw new BackupError('INVALID_FILE', `備份含 ${payload.dependencies.length} 個依賴，超過 ${BACKUP_MAX_DEPENDENCIES} 個安全上限。`);
  }
  if ((payload.trackingReferences?.length ?? 0) > BACKUP_MAX_TASKS) {
    throw new BackupError('INVALID_FILE', `備份含過多追蹤副本，超過 ${BACKUP_MAX_TASKS} 個安全上限。`);
  }

  const taskIds = new Set<string>();
  payload.tasks.forEach(task => {
    if (!isString(task.sourceId) || !task.sourceId.trim()) throw new BackupError('INVALID_FILE', '任務缺少 sourceId。');
    if (taskIds.has(task.sourceId)) throw new BackupError('INVALID_FILE', `任務 ID ${task.sourceId} 重複。`);
    taskIds.add(task.sourceId);
  });
  const tagIds = new Set<string>();
  const normalizedTagNames = new Set<string>();
  payload.tags.forEach(tag => {
    if (tagIds.has(tag.sourceId)) throw new BackupError('INVALID_FILE', `標籤 ID ${tag.sourceId} 重複。`);
    tagIds.add(tag.sourceId);
    const normalizedName = tag.name.trim().toLocaleLowerCase();
    if (!normalizedName || normalizedTagNames.has(normalizedName)) {
      throw new BackupError('INVALID_FILE', `標籤名稱「${tag.name}」重複或無效。`);
    }
    normalizedTagNames.add(normalizedName);
  });
  const dependencyIds = new Set<string>();
  payload.dependencies.forEach(dependency => {
    if (dependencyIds.has(dependency.sourceId)) {
      throw new BackupError('INVALID_FILE', `依賴 ID ${dependency.sourceId} 重複。`);
    }
    dependencyIds.add(dependency.sourceId);
    if (!taskIds.has(dependency.fromSourceId) || !taskIds.has(dependency.toSourceId)) {
      throw new BackupError('INVALID_FILE', `依賴 ${dependency.sourceId} 指向不存在的任務。`);
    }
  });

  const referenceIds = new Set<string>();
  const allReferenceIds = new Set((payload.trackingReferences ?? []).map(reference => reference.sourceId));
  const referenceTaskIds = new Set<string>();
  (payload.trackingReferences ?? []).forEach(reference => {
    if (referenceIds.has(reference.sourceId)) throw new BackupError('INVALID_FILE', `追蹤副本 ID ${reference.sourceId} 重複。`);
    referenceIds.add(reference.sourceId);
    if (!taskIds.has(reference.taskSourceId)) throw new BackupError('OUT_OF_PACKAGE_REFERENCE', `追蹤副本 ${reference.sourceId} 指向備份外任務。`);
    if (reference.parentSourceId && !taskIds.has(reference.parentSourceId) && !allReferenceIds.has(reference.parentSourceId)) {
      throw new BackupError('OUT_OF_PACKAGE_REFERENCE', `追蹤副本 ${reference.sourceId} 的父位置不在備份內。`);
    }
    const duplicateScopeKey = `${reference.taskSourceId}:${reference.parentSourceId ?? 'root'}`;
    if (referenceTaskIds.has(duplicateScopeKey)) throw new BackupError('INVALID_FILE', `追蹤副本 ${reference.taskSourceId} 在相同位置重複。`);
    referenceTaskIds.add(duplicateScopeKey);
  });
  const referenceById = new Map(
    (payload.trackingReferences ?? []).map(reference => [reference.sourceId, reference])
  );
  const checkedReferences = new Set<string>();
  (payload.trackingReferences ?? []).forEach(reference => {
    checkParentChain(reference, referenceById, checkedReferences, () => `追蹤副本 ${reference.sourceId} 形成父位置循環。`);
  });

  const checkedTasks = new Set<string>();
  const taskById = new Map(payload.tasks.map(task => [task.sourceId, task]));
  payload.tasks.forEach(task => {
    if (task.parentSourceId && !taskIds.has(task.parentSourceId)) {
      throw new BackupError('INVALID_FILE', `任務 ${task.sourceId} 的父任務不存在。`);
    }
    if (task.tagSourceIds.some(tagId => !tagIds.has(tagId))) {
      throw new BackupError('INVALID_FILE', `任務 ${task.sourceId} 引用了不存在的標籤。`);
    }
    if (new Set(task.tagSourceIds).size !== task.tagSourceIds.length) {
      throw new BackupError('INVALID_FILE', `任務 ${task.sourceId} 有重複的標籤引用。`);
    }
    if (new Set(task.collaboratorIds).size !== task.collaboratorIds.length) {
      throw new BackupError('INVALID_FILE', `任務 ${task.sourceId} 有重複的協作者引用。`);
    }
    const primaryIds = task.assigneeIds?.length ? task.assigneeIds : task.assigneeId ? [task.assigneeId] : [];
    if (new Set(primaryIds).size !== primaryIds.length) {
      throw new BackupError('INVALID_FILE', `任務 ${task.sourceId} 有重複的主責成員引用。`);
    }
    if (primaryIds.some(id => task.collaboratorIds.includes(id))) {
      throw new BackupError('INVALID_FILE', `任務 ${task.sourceId} 的主責與協作者不可重複。`);
    }
    if (task.kanbanStageSourceId && !taskIds.has(task.kanbanStageSourceId)) {
      throw new BackupError('INVALID_FILE', `任務 ${task.sourceId} 的看板階段不存在。`);
    }
    checkParentChain(task, taskById, checkedTasks, () => `任務 ${task.sourceId} 形成父子循環。`);
  });
};

const parseV2Package = async (value: Record<string, unknown>): Promise<BackupPackageV2> => {
  const inputSchemaVersion = value.schemaVersion;
  if ((value.format !== BACKUP_FORMAT && value.format !== 'projed-backup') || (inputSchemaVersion !== 2 && inputSchemaVersion !== BACKUP_SCHEMA_VERSION)) {
    throw new BackupError('UNSUPPORTED_VERSION', `不支援的備份格式或版本：${String(value.schemaVersion ?? value.format ?? 'unknown')}。`);
  }
  if (!isRecord(value.source) || !isRecord(value.manifest) || !isRecord(value.scope)) {
    throw new BackupError('INVALID_FILE', '備份缺少 source、scope 或 manifest。');
  }
  if (!isRecord(value.manifest.entities) || !isRecord(value.manifest.checksum)) {
    throw new BackupError('INVALID_FILE', '備份 manifest 格式不正確。');
  }
  if (value.scope.type !== 'board') throw new BackupError('UNSUPPORTED_VERSION', '目前只支援單看板備份。');

  const packageId = readRequiredString(value.packageId, 'packageId');
  const createdAt = readRequiredString(value.createdAt, 'createdAt');
  if (!UUID_PATTERN.test(packageId)) throw new BackupError('INVALID_FILE', 'packageId 必須是 UUID。');
  if (!UTC_ISO_PATTERN.test(createdAt) || !Number.isFinite(Date.parse(createdAt))) {
    throw new BackupError('INVALID_FILE', 'createdAt 必須是 UTC ISO-8601 時間。');
  }
  if (value.source.backend !== 'supabase' && value.source.backend !== 'local-test' && value.source.backend !== 'http') {
    throw new BackupError('INVALID_FILE', 'source backend 不受支援。');
  }
  if (value.manifest.canonicalization !== 'json-sort-v1') {
    throw new BackupError('UNSUPPORTED_VERSION', '備份 canonicalization 不受支援。');
  }
  if (value.manifest.checksum.algorithm !== 'SHA-256') {
    throw new BackupError('UNSUPPORTED_VERSION', '備份 checksum 演算法不受支援。');
  }

  const payload = parsePayload(value.payload);
  const isV3 = inputSchemaVersion === BACKUP_SCHEMA_VERSION;
  if (!isV3 && (payload.trackingReferences !== undefined || value.manifest.entities.trackingReferences !== undefined)) {
    throw new BackupError('INVALID_FILE', 'V2 備份不能包含 V3 追蹤副本欄位。');
  }
  validateBackupPayload(payload);
  const checksum = readRequiredString(value.manifest.checksum.value, 'checksum');
  const actualChecksum = await calculateBackupChecksum(payload);
  if (checksum.toLowerCase() !== actualChecksum) {
    throw new BackupError('CHECKSUM_MISMATCH', '備份檔完整性驗證失敗，檔案可能已損壞或被修改。');
  }
  const expectedCounts = {
    tasks: payload.tasks.length,
    dependencies: payload.dependencies.length,
    tags: payload.tags.length,
    ...(payload.trackingReferences ? { trackingReferences: payload.trackingReferences.length } : {}),
  };
  if (
    value.manifest.entities.tasks !== expectedCounts.tasks
    || value.manifest.entities.dependencies !== expectedCounts.dependencies
    || value.manifest.entities.tags !== expectedCounts.tags
    || (isV3 && value.manifest.entities.trackingReferences !== expectedCounts.trackingReferences)
  ) {
    throw new BackupError('INVALID_FILE', '備份 manifest 數量與 payload 不一致。');
  }
  const includes = readStringArray(value.manifest.includes, 'manifest includes');
  const excludes = readStringArray(value.manifest.excludes, 'manifest excludes');
  const expectedIncludes = isV3 ? INCLUDED_DOMAINS : INCLUDED_DOMAINS_V2;
  if (JSON.stringify(includes) !== JSON.stringify(expectedIncludes)
    || JSON.stringify(excludes) !== JSON.stringify(EXCLUDED_DOMAINS)) {
    throw new BackupError('INVALID_FILE', `備份 manifest 的包含或排除範圍與 V${isV3 ? '3' : '2'} 契約不一致。`);
  }

  const sourceBoardTitle = readRequiredString(value.source.boardTitle, 'source boardTitle');
  if (sourceBoardTitle !== payload.board.title) {
    throw new BackupError('INVALID_FILE', 'source boardTitle 與 payload 看板名稱不一致。');
  }

  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    packageId,
    createdAt,
    source: {
      appVersion: readRequiredString(value.source.appVersion, 'source appVersion'),
      backend: value.source.backend,
      workspaceId: readRequiredString(value.source.workspaceId, 'source workspaceId'),
      workspaceTitle: typeof value.source.workspaceTitle === 'string' && value.source.workspaceTitle.trim()
        ? value.source.workspaceTitle.trim()
        : undefined,
      boardId: readRequiredString(value.source.boardId, 'source boardId'),
      boardTitle: sourceBoardTitle,
    },
    scope: { type: 'board' },
    manifest: {
      entities: {
        ...expectedCounts,
      },
      includes: isV3 ? includes : INCLUDED_DOMAINS,
      excludes,
      canonicalization: 'json-sort-v1',
      checksum: { algorithm: 'SHA-256', value: actualChecksum },
    },
    payload,
  };
};

const normalizeLegacyNodes = (value: unknown): TaskNode[] => {
  const candidates = Array.isArray(value)
    ? value
    : isRecord(value)
      ? Object.values(value)
      : [];
  return candidates.filter(isRecord).map((node, index) => ({
    id: readRequiredString(node.id, `舊版任務 ${index + 1} id`),
    workspaceId: readRequiredString(node.workspaceId, `舊版任務 ${index + 1} workspaceId`),
    boardId: readRequiredString(node.boardId, `舊版任務 ${index + 1} boardId`),
    parentId: node.parentId === null || node.parentId === undefined ? null : String(node.parentId),
    title: readRequiredString(node.title, `舊版任務 ${index + 1} title`),
    detailNotes: Array.isArray(node.detailNotes) ? node.detailNotes as TaskNode['detailNotes'] : undefined,
    description: isString(node.description) ? node.description : undefined,
    status: TASK_STATUSES.has(node.status as TaskStatus) ? node.status as TaskStatus : 'todo',
    assigneeIds: Array.isArray(node.assigneeIds)
      ? node.assigneeIds.filter(isString)
      : (isString(node.assigneeId) ? [node.assigneeId] : []),
    assigneeId: isString(node.assigneeId)
      ? node.assigneeId
      : (Array.isArray(node.assigneeIds) && isString(node.assigneeIds[0]) ? node.assigneeIds[0] : undefined),
    collaboratorIds: Array.isArray(node.collaboratorIds) ? node.collaboratorIds.filter(isString) : [],
    tagIds: Array.isArray(node.tagIds) ? node.tagIds.filter(isString) : [],
    startDate: isString(node.startDate) ? node.startDate : undefined,
    endDate: isString(node.endDate) ? node.endDate : undefined,
    isDurationLocked: Boolean(node.isDurationLocked),
    nodeType: ['group', 'milestone', 'task'].includes(String(node.nodeType))
      ? node.nodeType as TaskNode['nodeType']
      : 'task',
    kanbanStageId: isString(node.kanbanStageId) ? node.kanbanStageId : undefined,
    order: isFiniteNumber(node.order) ? node.order : index,
    createdAt: isFiniteNumber(node.createdAt) ? node.createdAt : undefined,
    updatedAt: isFiniteNumber(node.updatedAt) ? node.updatedAt : undefined,
    isArchived: Boolean(node.isArchived),
  }));
};

const readLegacyBoardTitle = (value: unknown, workspaceId: string, boardId: string): string => {
  if (!Array.isArray(value)) return '舊版匯入看板';
  const workspace = value.find(item => isRecord(item) && item.id === workspaceId);
  if (!isRecord(workspace) || !Array.isArray(workspace.boards)) return '舊版匯入看板';
  const board = workspace.boards.find(item => isRecord(item) && item.id === boardId);
  return isRecord(board) && isString(board.title) && board.title.trim() ? board.title : '舊版匯入看板';
};

const adaptLegacyPackage = async (value: Record<string, unknown>): Promise<BackupInspection> => {
  const legacyVersion = isString(value.version) ? value.version : 'unversioned';
  if (legacyVersion !== 'unversioned' && !LEGACY_VERSIONS.has(legacyVersion)) {
    throw new BackupError('UNSUPPORTED_VERSION', `不支援的舊版 WBS 格式：${legacyVersion}。`);
  }
  const nodes = normalizeLegacyNodes(value.nodes);
  if (nodes.length === 0) throw new BackupError('INVALID_FILE', '舊版備份沒有可辨識的單看板任務資料。');
  const scopes = new Map<string, { workspaceId: string; boardId: string }>();
  nodes.forEach(node => scopes.set(`${node.workspaceId}\u0000${node.boardId}`, {
    workspaceId: node.workspaceId,
    boardId: node.boardId,
  }));
  if (scopes.size !== 1) {
    throw new BackupError(
      'LEGACY_SCOPE_AMBIGUOUS',
      `這份舊版檔案包含 ${scopes.size} 個看板，不能直接合併到單一看板。請改用可分離的單看板備份。`
    );
  }
  const scope = Array.from(scopes.values())[0];
  const nodeIds = new Set(nodes.map(node => node.id));
  const dependencies = (Array.isArray(value.dependencies) ? value.dependencies : [])
    .filter(isRecord)
    .map((dependency, index): Dependency => {
      const fromId = readRequiredString(dependency.fromId, `舊版依賴 ${index + 1} fromId`);
      const toId = readRequiredString(dependency.toId, `舊版依賴 ${index + 1} toId`);
      if (!nodeIds.has(fromId) || !nodeIds.has(toId)) {
        throw new BackupError('INVALID_FILE', `舊版依賴 ${index + 1} 指向不在單看板備份中的任務。`);
      }
      return {
      id: isString(dependency.id) ? dependency.id : `legacy-dependency-${index}`,
      fromId,
      fromSide: dependency.fromSide === 'start' ? 'start' : 'end',
      toId,
      toSide: dependency.toSide === 'start' ? 'start' : 'end',
      offset: isFiniteNumber(dependency.offset) ? dependency.offset : 0,
      };
    });
  const referencedTagIds = new Set(nodes.flatMap(node => node.tagIds ?? []));
  const tags = (Array.isArray(value.tags) ? value.tags : [])
    .filter(isRecord)
    .filter(tag => referencedTagIds.has(String(tag.id)))
    .map((tag, index): TaskTag => ({
      id: readRequiredString(tag.id, `舊版標籤 ${index + 1} id`),
      workspaceId: scope.workspaceId,
      name: readRequiredString(tag.name, `舊版標籤 ${index + 1} name`),
      color: TAG_COLORS.has(tag.color as TagColor) ? tag.color as TagColor : 'green',
      order: isFiniteNumber(tag.order) ? tag.order : index,
    }));
  const boardTitle = readLegacyBoardTitle(value.workspaces, scope.workspaceId, scope.boardId);
  const packageValue = await createBackupPackage({
    ...scope,
    boardTitle,
    tasks: nodes,
    dependencies,
    tags,
  }, 'local-test', `legacy-${legacyVersion}`);

  return {
    package: packageValue,
    sourceKind: 'legacy-converted',
    legacyVersion,
    compatibleModes: ['copy_to_new_board', 'replace_current_board'],
    warnings: ['這是舊版 WBS 單看板資料，已轉成 V3 檢查格式；不包含其他 ProJet 資料。'],
  };
};

export const inspectBackupText = async (text: string): Promise<BackupInspection> => {
  const bytes = new TextEncoder().encode(text).byteLength;
  validateBackupFileSize(bytes);

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupError('INVALID_FILE', '檔案不是有效的 JSON 備份。');
  }
  if (!isRecord(parsed)) throw new BackupError('INVALID_FILE', '備份最外層格式不正確。');
  if (parsed.format === BACKUP_FORMAT || parsed.format === 'projed-backup' || 'schemaVersion' in parsed) {
    const packageValue = await parseV2Package(parsed);
    return {
      package: packageValue,
      sourceKind: 'v2',
      compatibleModes: ['copy_to_new_board', 'replace_current_board'],
      warnings: [],
    };
  }
  return adaptLegacyPackage(parsed);
};

export const stringifyBackupPackage = (packageValue: BackupPackageV2): string =>
  JSON.stringify(packageValue, null, 2);

export interface BackupFilenameOptions {
  includeWorkspace?: boolean;
  includeBoardId?: boolean;
}

const sanitizeFilenameSegment = (value: string | undefined, fallback: string, maxLength: number) => {
  const sanitized = (value ?? '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, maxLength)
    .replace(/^[.-]+|[.-]+$/g, '');
  return sanitized || fallback;
};

const formatBackupFilenameTimestamp = (createdAt: string) => {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return 'unknown-time';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
};

const shortBoardId = (boardId: string) =>
  sanitizeFilenameSegment(boardId, 'board', 80).slice(-8);

export const buildBackupFilename = (
  packageValue: BackupPackageV2,
  options: BackupFilenameOptions = {}
): string => {
  const segments: string[] = [];
  if (options.includeWorkspace && packageValue.source.workspaceTitle) {
    segments.push(sanitizeFilenameSegment(packageValue.source.workspaceTitle, 'workspace', 24));
  }
  segments.push(sanitizeFilenameSegment(packageValue.payload.board.title, 'board', 40));
  segments.push(formatBackupFilenameTimestamp(packageValue.createdAt));
  if (options.includeBoardId) segments.push(shortBoardId(packageValue.source.boardId));
  return `projet-${segments.join('_')}.backup.json`;
};
