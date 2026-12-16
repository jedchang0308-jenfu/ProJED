import type { TaskNode } from '../types/index.js';

const uniqueNonEmptyIds = (ids: readonly (string | null | undefined)[]) => Array.from(
  new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
);

export type TaskAssignmentSelection = {
  primaryIds: string[];
  collaboratorIds: string[];
};

export const getTaskAssigneeIds = (node: {assigneeId?: string; assigneeIds?: readonly string[]} | null | undefined) =>
  uniqueNonEmptyIds(node?.assigneeIds?.length ? node.assigneeIds : node?.assigneeId ? [node.assigneeId] : []);

export const getTaskAssignmentIds = (
  node: Pick<TaskNode, 'assigneeId' | 'assigneeIds' | 'collaboratorIds'> | null | undefined,
) => uniqueNonEmptyIds([
  ...getTaskAssigneeIds(node),
  ...(node?.collaboratorIds ?? []),
]);

export const normalizeTaskAssignmentSelection = (
  primaryIds: readonly (string | null | undefined)[] = [],
  collaboratorIds: readonly (string | null | undefined)[] = [],
): TaskAssignmentSelection => {
  const normalizedPrimaryIds = uniqueNonEmptyIds(primaryIds);
  const primarySet = new Set(normalizedPrimaryIds);

  return {
    primaryIds: normalizedPrimaryIds,
    // Primary membership wins when legacy data contains the same person in both roles.
    collaboratorIds: uniqueNonEmptyIds(collaboratorIds).filter(id => !primarySet.has(id)),
  };
};

export const normalizeTaskAssignmentNode = <T extends TaskNode>(node: T): T => {
  const selection = normalizeTaskAssignmentSelection(
    getTaskAssigneeIds(node),
    node.collaboratorIds ?? [],
  );

  return {
    ...node,
    assigneeIds: selection.primaryIds.length ? selection.primaryIds : undefined,
    assigneeId: selection.primaryIds[0] || undefined,
    collaboratorIds: selection.collaboratorIds,
  };
};

export const normalizeTaskAssignmentUpdates = (
  oldNode: TaskNode,
  updates: Partial<TaskNode>,
): Partial<TaskNode> => {
  const touchesPrimary = 'assigneeIds' in updates || 'assigneeId' in updates;
  const touchesCollaborators = 'collaboratorIds' in updates;
  if (!touchesPrimary && !touchesCollaborators) return updates;

  const nextPrimaryIds = touchesPrimary
    ? (Array.isArray(updates.assigneeIds)
      ? updates.assigneeIds
      : ('assigneeId' in updates && updates.assigneeId ? [updates.assigneeId] : []))
    : getTaskAssigneeIds(oldNode);
  const nextCollaboratorIds = touchesCollaborators
    ? (updates.collaboratorIds ?? [])
    : (oldNode.collaboratorIds ?? []);
  const selection = normalizeTaskAssignmentSelection(nextPrimaryIds, nextCollaboratorIds);

  return {
    ...updates,
    ...(touchesPrimary
      ? {
          assigneeIds: selection.primaryIds.length ? selection.primaryIds : undefined,
          assigneeId: selection.primaryIds[0] || undefined,
        }
      : {}),
    ...(touchesCollaborators || selection.collaboratorIds.length !== nextCollaboratorIds.length
      ? { collaboratorIds: selection.collaboratorIds }
      : {}),
  };
};

// A role picker returns both lists. Do not overwrite a concurrent edit of the untouched list.
export function changedAssignmentFields(node: TaskNode, primary: string[], collaborators: string[]) {
  const previous = getTaskAssigneeIds(node);
  const others = node.collaboratorIds ?? [];
  return {
    ...(previous.length !== primary.length || primary.some((id,i) => previous[i] !== id) ? { assigneeIds: primary } : {}),
    ...(others.length !== collaborators.length || collaborators.some(id => !others.includes(id)) ? { collaboratorIds: collaborators } : {}),
  };
}
