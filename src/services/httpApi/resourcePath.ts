export function isValidResourceRef(value: string): boolean {
  const hasControl = Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
  return Boolean(value) && value.trim() === value && value !== '.' && value !== '..'
    && !value.includes('/') && !value.includes('\\') && !hasControl;
}

export function ref(value: string, label: string): string {
  if (!isValidResourceRef(value)) throw new Error(`HTTP_API_INVALID_${label}`);
  return encodeURIComponent(value);
}

export function workspacePath(workspaceRef: string): string {
  return `/api/v1/workspaces/${ref(workspaceRef, 'WORKSPACE_REF')}`;
}

export function boardPath(workspaceRef: string, boardRef: string, suffix = ''): string {
  const base = `${workspacePath(workspaceRef)}/boards/${ref(boardRef, 'BOARD_REF')}`;
  return suffix ? `${base}/${suffix}` : base;
}
