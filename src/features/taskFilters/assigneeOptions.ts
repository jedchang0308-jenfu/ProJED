import type { BoardMember, CollaborationMemberProfile, TaskNode, TaskTag, WorkspaceMember } from '../../types';
import { getTaskAssignmentIds } from '../../utils/taskAssignments';

const compareLabel = new Intl.Collator('zh-Hant').compare;

export type TaskAssigneeFilterOption = {
  id: string;
  label: string;
};

export const createFallbackAssigneeLabel = (userId: string) =>
  userId.length > 8 ? `成員 ${userId.slice(0, 8)}` : userId || '未指派';

const getProfileLabel = (profile?: CollaborationMemberProfile | null) =>
  profile?.displayName?.trim() || profile?.email?.trim() || '';

const createWorkspaceMemberLabels = (members: WorkspaceMember[]) => {
  const labels = new Map<string, string>();
  for (const member of members) {
    const label = getProfileLabel(member.profile);
    if (label) labels.set(member.userId, label);
  }
  return labels;
};

export const createBoardAssigneeFilterOptions = (
  boardId: string | null | undefined,
  boardMembers: BoardMember[],
  nodesById: Record<string, TaskNode | null | undefined>,
  workspaceMembers: WorkspaceMember[] = [],
  selectedIds: readonly string[] = [],
): TaskAssigneeFilterOption[] => {
  const labels = new Map<string, string>();
  let workspaceLabels: Map<string, string> | undefined;
  const fallback = (id: string) =>
    (workspaceLabels ??= createWorkspaceMemberLabels(workspaceMembers)).get(id) || createFallbackAssigneeLabel(id);

  boardMembers.forEach(member => {
    if (boardId && member.boardId !== boardId) return;
    labels.set(member.userId, getProfileLabel(member.profile) || fallback(member.userId));
  });

  const addMissing = (assignmentId: string) => {
    if (!labels.has(assignmentId)) labels.set(assignmentId, fallback(assignmentId));
  };
  Object.values(nodesById).forEach(node => {
    if (!node || node.isArchived || node.boardId !== boardId) return;
    getTaskAssignmentIds(node).forEach(assignmentId => addMissing(assignmentId));
  });
  selectedIds.forEach(addMissing);
  return Array.from(labels, ([id, label]) => ({ id, label }))
    .sort((left, right) => compareLabel(left.label, right.label));
};

export const createTaskTagFilterOptions = (
  boardId: string | null | undefined,
  tags: Array<Pick<TaskTag, 'id' | 'name'>>,
  nodesById: Record<string, TaskNode | null | undefined>,
  selectedIds: readonly string[] = [],
) => {
  const labels = new Map(tags.map(tag => [tag.id, tag.name || tag.id]));
  Object.values(nodesById).forEach(node => {
    if (!node || node.isArchived || node.boardId !== boardId) return;
    (node.tagIds ?? []).forEach(id => { if (!labels.has(id)) labels.set(id, `標籤 ${id.slice(0, 8)}`); });
  });
  selectedIds.forEach(id => { if (!labels.has(id)) labels.set(id, `標籤 ${id.slice(0, 8)}`); });
  return Array.from(labels, ([id, name]) => ({ id, name })).sort((left, right) => compareLabel(left.name, right.name));
};
