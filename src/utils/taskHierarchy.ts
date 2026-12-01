import type { TaskNode } from '../types';

export type HierarchicalTaskViewItem = TaskNode & {
  type: 'list' | 'card' | 'checklist';
  level: number;
  row: number;
};

export type HierarchicalTaskGroup = {
  start: number;
  end: number;
  id: string;
  level: number;
  startDate?: string;
  endDate?: string;
};

type BuildHierarchicalTaskItemsArgs = {
  nodes: Record<string, TaskNode>;
  parentNodesIndex: Record<string, string[]>;
  activeBoardId: string | null | undefined;
  visibleTaskIds: ReadonlySet<string>;
  collapsedIds: ReadonlySet<string>;
};

export const buildHierarchicalTaskItems = ({
  nodes,
  parentNodesIndex,
  activeBoardId,
  visibleTaskIds,
  collapsedIds,
}: BuildHierarchicalTaskItemsArgs): {
  items: HierarchicalTaskViewItem[];
  groups: HierarchicalTaskGroup[];
} => {
  if (!activeBoardId) return { items: [], groups: [] };

  const items: HierarchicalTaskViewItem[] = [];
  const groups: HierarchicalTaskGroup[] = [];
  const rootIds = parentNodesIndex[activeBoardId] || [];
  const orphanRootIds = parentNodesIndex.root || [];
  const rootNodes = Array.from(new Set([...rootIds, ...orphanRootIds]))
    .map(id => nodes[id])
    .filter((node): node is TaskNode => Boolean(node) && !node.isArchived && node.boardId === activeBoardId)
    .sort((left, right) => left.order - right.order);

  // Add rows on entry and close each group after its last visible descendant.
  type Frame = { node: TaskNode; level: number; startRow?: number };
  const pending: Frame[] = rootNodes.reverse().map(node => ({ node, level: 0 }));
  const ancestors = new Set<string>();
  while (pending.length) {
    const { node, level, startRow } = pending.pop()!;
    if (startRow !== undefined) {
      ancestors.delete(node.id);
      if (items.length - 1 > startRow) groups.push({
        start: startRow, end: items.length - 1, id: node.id, level,
        startDate: node.startDate, endDate: node.endDate,
      });
      continue;
    }
    if (node.isArchived || node.boardId !== activeBoardId || !visibleTaskIds.has(node.id) || ancestors.has(node.id)) continue;
    const row = items.length;
    items.push({ ...node, type: level === 0 ? 'list' : level === 1 ? 'card' : 'checklist', row, level });
    const childIds = parentNodesIndex[node.id];
    if (collapsedIds.has(node.id) || !childIds?.length) continue;
    ancestors.add(node.id);
    pending.push({ node, level, startRow: row });
    const children = childIds.map(id => nodes[id]).filter(Boolean).sort((left, right) => left.order - right.order);
    for (let i = children.length - 1; i >= 0; i--) pending.push({ node: children[i], level: level + 1 });
  }

  return { items, groups };
};

export const buildAncestorPath = (
  node: TaskNode | undefined,
  nodes: Record<string, TaskNode>,
): TaskNode[] => {
  if (!node?.parentId) return [];

  const ancestors: TaskNode[] = [];
  const seenAncestorIds = new Set<string>();
  let currentParentId: string | null = node.parentId;

  while (currentParentId) {
    if (seenAncestorIds.has(currentParentId)) break;
    seenAncestorIds.add(currentParentId);

    const parent: TaskNode | undefined = nodes[currentParentId];
    if (!parent || parent.isArchived) break;

    ancestors.push(parent);
    currentParentId = parent.parentId;
  }

  return ancestors.reverse();
};

export const formatTaskLocation = (
  node: TaskNode | undefined,
  nodes: Record<string, TaskNode>,
  fallback = '未命名任務',
) => {
  const ancestorPath = buildAncestorPath(node, nodes);
  return ancestorPath.length > 0
    ? ancestorPath.map(ancestor => ancestor.title || '未命名任務').join(' / ')
    : node?.title || fallback;
};
