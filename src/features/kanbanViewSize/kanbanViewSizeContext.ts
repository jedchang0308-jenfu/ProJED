import React from 'react';
import type { KanbanViewSize, KanbanViewSizeChangeOrigin } from './kanbanViewSize';
import type { KanbanViewportAdapter } from './kanbanViewSizeAnchor';

export interface KanbanViewSizeContextValue {
  viewSize: KanbanViewSize;
  requestViewSize: (next: KanbanViewSize, origin: KanbanViewSizeChangeOrigin) => boolean;
  registerViewportAdapter: (adapter: KanbanViewportAdapter | null) => void;
}

export const KanbanViewSizeContext = React.createContext<KanbanViewSizeContextValue | null>(null);

export const useKanbanViewSize = (): KanbanViewSizeContextValue => {
  const value = React.useContext(KanbanViewSizeContext);
  if (!value) throw new Error('useKanbanViewSize must be used within KanbanViewSizeProvider');
  return value;
};
