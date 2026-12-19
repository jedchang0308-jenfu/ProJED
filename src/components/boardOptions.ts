import type { Workspace } from '../types';

export function boardChoices(workspaces: Workspace[]) {
  const entries = workspaces.flatMap(ws => ws.boards.map(board => ({ ws, board })));
  const seen = new Set<string>();
  const duplicate = new Set<string>();
  for (const { board } of entries) {
    const key = board.title.trim().toLowerCase();
    if (seen.has(key)) duplicate.add(key);
    seen.add(key);
  }
  return entries.map(entry => ({
    ...entry, ambiguous: duplicate.has(entry.board.title.trim().toLowerCase()),
  }));
}
