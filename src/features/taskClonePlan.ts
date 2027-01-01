import type { Dependency, TaskNode } from '../types';

export type TaskTreeClonePlan = Readonly<{
  sourceRootIds: readonly string[];
  rootIds: readonly string[];
  nodes: readonly TaskNode[];
  dependencies: readonly Dependency[];
  idMap: ReadonlyMap<string, string>;
}>;

export type BuildTaskTreeClonePlanInput = Readonly<{
  sourceRootIds: readonly string[];
  sourceNodes: Readonly<Record<string, TaskNode>>;
  dependencies: readonly Dependency[];
  destinationParentId: string | null;
  rootOrders: Readonly<Record<string, number>>;
  now: number;
  createTaskId: () => string;
  createNoteId: () => string;
  createDependencyId: () => string;
  includeInternalDependencies?: boolean;
}>;

export const collectSourceForest = (
  sourceRootIds: readonly string[],
  sourceNodes: Readonly<Record<string, TaskNode>>,
  rows = Object.values(sourceNodes),
) => {
  const childrenByParent = new Map<string, TaskNode[]>();
  rows.forEach(node => {
    if (!node.parentId || node.isArchived) return;
    const children = childrenByParent.get(node.parentId) || [];
    children.push(node);
    childrenByParent.set(node.parentId, children);
  });
  childrenByParent.forEach(children => children.sort((left, right) => left.order - right.order || left.id.localeCompare(right.id)));
  const visited = new Set<string>();
  const result: TaskNode[] = [];
  const pending = [...sourceRootIds].reverse();
  while (pending.length) {
    const nodeId = pending.pop()!;
    if (visited.has(nodeId)) continue;
    visited.add(nodeId);
    const node = sourceNodes[nodeId];
    if (!node || node.isArchived) continue;
    result.push(node);
    const children = childrenByParent.get(nodeId);
    if (children) {
      for (let i = children.length - 1; i >= 0; i--) pending.push(children[i].id);
    }
  }
  return result;
};

export const buildTaskTreeClonePlan = (input: BuildTaskTreeClonePlanInput): TaskTreeClonePlan => {
  const sourceRootIds = Array.from(new Set(input.sourceRootIds));
  const sourceForest = collectSourceForest(sourceRootIds, input.sourceNodes);
  const sourceIds = new Set(sourceForest.map(node => node.id));
  if (sourceForest.length === 0 || sourceRootIds.some(rootId => !sourceIds.has(rootId))) {
    throw new Error('複製來源森林不完整。');
  }
  const idMap = new Map(sourceForest.map(node => [node.id, input.createTaskId()]));
  if (new Set(idMap.values()).size !== idMap.size) throw new Error('複製計畫產生重複任務識別碼。');
  const rootSet = new Set(sourceRootIds);
  // The forest is in depth-first sibling order. Explicit roots get their own orders.
  const nextOrderByParent = new Map<string, number>();

  const nodes = sourceForest.map(source => {
    const id = idMap.get(source.id);
    if (!id) throw new Error(`無法解析複製任務 ${source.id}。`);
    const isRoot = rootSet.has(source.id);
    const parentId = isRoot
      ? input.destinationParentId
      : source.parentId
        ? idMap.get(source.parentId) || null
        : null;
    const childOrder = source.parentId ? nextOrderByParent.get(source.parentId) ?? 0 : 0;
    if (!isRoot && source.parentId) nextOrderByParent.set(source.parentId, childOrder + 1);
    const rootOrder = input.rootOrders[source.id];
    if (isRoot && !Number.isSafeInteger(rootOrder)) throw new Error('貼上根任務排序必須是安全整數。');
    return {
      ...source,
      id,
      storageId: undefined,
      parentId,
      title: source.title,
      detailNotes: source.detailNotes?.map(note => ({ ...note, id: input.createNoteId() })),
      assigneeIds: source.assigneeIds ? [...source.assigneeIds] : undefined,
      collaboratorIds: source.collaboratorIds ? [...source.collaboratorIds] : undefined,
      tagIds: source.tagIds ? [...source.tagIds] : undefined,
      order: isRoot ? rootOrder : childOrder,
      createdAt: input.now,
      updatedAt: input.now,
      isArchived: false,
      isTrackingReference: undefined,
      trackingReferenceId: undefined,
      trackingReferenceParentPlacementId: undefined,
      canonicalTaskId: undefined,
    } satisfies TaskNode;
  });

  const dependencies = input.includeInternalDependencies === false
    ? []
    : input.dependencies
      .filter(dependency => sourceIds.has(dependency.fromId) && sourceIds.has(dependency.toId))
      .map(dependency => ({
        ...dependency,
        id: input.createDependencyId(),
        fromId: idMap.get(dependency.fromId) || dependency.fromId,
        toId: idMap.get(dependency.toId) || dependency.toId,
      }));

  return {
    sourceRootIds,
    rootIds: sourceRootIds.map(rootId => {
      const cloneId = idMap.get(rootId);
      if (!cloneId) throw new Error(`無法解析複製根任務 ${rootId}。`);
      return cloneId;
    }),
    nodes,
    dependencies,
    idMap,
  };
};
