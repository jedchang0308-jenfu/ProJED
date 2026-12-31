import { useState, useSyncExternalStore } from 'react';
import useAuthStore from '../store/useAuthStore';
import { watchWrites, writesPaused } from '../services/httpApi/serviceAvailability';

/** Scoped to a mounted editor. Never copy draft contents into service state. */
export function usePausedDraft(editor: string | number, dirty: boolean) {
  const paused = useSyncExternalStore(watchWrites, writesPaused, writesPaused);
  const owner = useAuthStore(({ user }) => user && 'authContextId' in user && user.authContextId
    ? JSON.stringify([user.uid, user.authContextId, editor]) : null);
  const [held, setHeld] = useState<string | null>(null);
  const next = dirty && (paused || held === owner) ? owner : null;
  if (held !== next) setHeld(next);
  return { paused, resumed: !paused && !!next };
}
