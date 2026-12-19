import { TaskInteractionScopeContext, getHostModeFromView } from './taskInteractionContext';
import { useEffect, useMemo } from 'react';
import type { PropsWithChildren } from 'react';
import useBoardStore from '../../store/useBoardStore';
import type { TaskHostMode, TaskInteractionLocation, TaskInteractionOrigin } from './types';
import {
  clearTaskPlacementLinkedHover,
  getTaskPlacementHoverSurface,
  syncTaskPlacementLinkedHover,
} from './taskPlacementHover';

export type TaskInteractionScopeProps = PropsWithChildren<{
  hostMode?: TaskHostMode;
  origin?: TaskInteractionOrigin;
  enablePlacementHoverSync?: boolean;
}>;

export const TaskInteractionScope = ({
  children,
  hostMode,
  origin = 'mode-primary',
  enablePlacementHoverSync = true,
}: TaskInteractionScopeProps) => {
  const currentView = useBoardStore(state => state.currentView);
  const value = useMemo<TaskInteractionLocation>(() => ({
    hostMode: hostMode || getHostModeFromView(currentView),
    origin,
  }), [currentView, hostMode, origin]);

  useEffect(() => {
    if (!enablePlacementHoverSync) return undefined;

    const handlePointerOver = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      const surface = getTaskPlacementHoverSurface(event.target);
      if (!surface) return;
      const relatedTarget = event.relatedTarget instanceof Node ? event.relatedTarget : null;
      if (relatedTarget && surface.contains(relatedTarget)) return;
      syncTaskPlacementLinkedHover(surface);
    };

    const handlePointerOut = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      const surface = getTaskPlacementHoverSurface(event.target);
      if (!surface) return;
      const relatedTarget = event.relatedTarget instanceof Node ? event.relatedTarget : null;
      if (relatedTarget && surface.contains(relatedTarget)) return;
      clearTaskPlacementLinkedHover();
    };

    document.addEventListener('pointerover', handlePointerOver);
    document.addEventListener('pointerout', handlePointerOut);
    return () => {
      document.removeEventListener('pointerover', handlePointerOver);
      document.removeEventListener('pointerout', handlePointerOut);
      clearTaskPlacementLinkedHover();
    };
  }, [enablePlacementHoverSync]);

  return <TaskInteractionScopeContext.Provider value={value}>{children}</TaskInteractionScopeContext.Provider>;
};
