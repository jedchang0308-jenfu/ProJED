import type { TaskNode } from '../types/index.js';

const validId = (id: string | null | undefined): id is string => typeof id === 'string' && id.trim().length > 0;
const uniqueNonEmptyIds = (ids: readonly (string | null | undefined)[]) =>
  ids.length < 2 ? (validId(ids[0]) ? [ids[0]] : []) : [...new Set(ids.filter(validId))];

export type TaskAssignmentSelection = {
  primaryIds: string[];
  collaboratorIds: string[];
};

type Assignments = { assigneeId?: string; assigneeIds?: readonly string[]; collaboratorIds?: readonly string[] };
const primaryIdsOf = (node?: Assignments | null) =>
  node?.assigneeIds?.length ? node.assigneeIds : node?.assigneeId ? [node.assigneeId] : [];

export const getTaskAssigneeIds = (node?: Assignments | null) => uniqueNonEmptyIds(primaryIdsOf(node));
export const getTaskAssignmentIds = (node?: Assignments | null) => uniqueNonEmptyIds(
  node?.collaboratorIds?.length ? [...primaryIdsOf(node), ...node.collaboratorIds] : primaryIdsOf(node),
);

export const normalizeTaskAssignmentSelection = (
  primaryIds: readonly (string | null | undefined)[] = [],
  collaboratorIds: readonly (string | null | undefined)[] = [],
): TaskAssignmentSelection => {
  const primary = uniqueNonEmptyIds(primaryIds);
  const collaborators = uniqueNonEmptyIds(collaboratorIds);
  if (!primary.length || !collaborators.length) return { primaryIds: primary, collaboratorIds: collaborators };
  // Primary membership wins when legacy data contains the same person in both roles.
  const primarySet = primary.length > 1 ? new Set(primary) : null;
  return { primaryIds: primary, collaboratorIds: collaborators.filter(id => primarySet ? !primarySet.has(id) : id !== primary[0]) };
};

export const normalizeTaskAssignmentNode = <T extends TaskNode>(node: T): T => {
  const selection = normalizeTaskAssignmentSelection(
    primaryIdsOf(node),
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
    : primaryIdsOf(oldNode);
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
    ...(others.length !== collaborators.length || collaborators.some((id, i) => id !== others[i] && !others.includes(id)) ? { collaboratorIds: collaborators } : {}),
  };
}
