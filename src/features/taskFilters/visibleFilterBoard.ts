import type { Workspace } from '../../types';

export function visibleFilterBoard(
  account: string | null, loadedAccount: string | null,
  workspaces: readonly Pick<Workspace, 'id' | 'boards'>[],
  workspaceId: string | null, boardId: string | null,
): string | null {
  if (!account || account !== loadedAccount || !boardId) return null;
  return workspaces.some(w => w.id === workspaceId && w.boards.some(b => b.id === boardId))
    ? boardId : null;
}
