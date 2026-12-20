import type { TaskNode } from '../../types';
import type { MindMapDirection } from './MindMapNode';

type PositionedTaskNode = TaskNode & { mindMapSide?: MindMapDirection };
export type SideOverrides = Record<string, MindMapDirection>;

const sortTasks = (tasks: TaskNode[]) => [...tasks].sort((a, b) => a.order - b.order);

// Expanded placements already arrive in order. Keep distinct tracking ids and both root conventions.
export function buildMindMapTree(placements: readonly TaskNode[], boardId: string, visible: ReadonlySet<string>) {
  const childrenByNodeId = new Map<string, TaskNode[]>();
  const seen = new Set<string>();
  for (const node of placements) {
    if (node.boardId !== boardId || node.isArchived || !visible.has(node.id) || seen.has(node.id)) continue;
    seen.add(node.id);
    const parent = node.parentId || 'root';
    const siblings = childrenByNodeId.get(parent);
    if (siblings) siblings.push(node);
    else childrenByNodeId.set(parent, [node]);
  }
  const roots = childrenByNodeId.get('root') ?? [];
  const boardRoots = boardId === 'root' ? undefined : childrenByNodeId.get(boardId);
  const rootNodes = boardRoots ? sortTasks([...roots, ...boardRoots]) : roots;
  return { rootNodes, childrenByNodeId };
}

export const getMindMapRootAncestorId = (
  nodes: Record<string, TaskNode>,
  nodeId: string,
) => {
  let current = nodes[nodeId];
  const visited = new Set<string>();
  while (current?.parentId && nodes[current.parentId] && !visited.has(current.id)) {
    visited.add(current.id);
    current = nodes[current.parentId];
  }
  return current?.id || nodeId;
};

export const wouldCreateMindMapCycle = (
  nodes: Record<string, TaskNode>,
  draggedId: string,
  newParentId: string | null,
) => {
  if (!newParentId) return false;
  if (draggedId === newParentId) return true;
  const visited = new Set<string>([draggedId]);
  let current: string | null = newParentId;
  while (current) {
    if (current === draggedId || visited.has(current)) return true;
    visited.add(current);
    current = nodes[current]?.parentId || null;
  }
  return false;
};

export const splitRootNodes = (
  nodes: TaskNode[],
  sideOverrides: SideOverrides,
): { left: PositionedTaskNode[]; right: PositionedTaskNode[] } => {
  const left: PositionedTaskNode[] = [];
  const right: PositionedTaskNode[] = [];
  nodes.forEach((node, index) => {
    const side = sideOverrides[node.id] || (index % 2 === 0 ? 'right' : 'left');
    if (side === 'right') {
      right.push({ ...node, mindMapSide: 'right' });
    } else {
      left.push({ ...node, mindMapSide: 'left' });
    }
  });
  return { left, right };
};
