import React from 'react';
import type { GoalCellSession } from './GoalCellSessionProvider';
import type { TaskDetailNote, TaskNode } from '../types';

export type GoalCellSessionContextValue = Readonly<{
  session: GoalCellSession;
  beginEditing: (node: TaskNode) => void;
  updateDraft: (updates: Pick<TaskDetailNote, 'content' | 'richContent'>) => void;
  commit: (intent: 'enter' | 'blur' | 'save') => void;
  cancel: () => void;
  retry: () => void;
  discard: () => void;
  setSourceVisible: (taskId: string, visible: boolean) => void;
  isCellActive: (taskId: string, column: 'description' | 'meeting') => boolean;
  getDescriptionAnchor: (taskId: string, fallback: string | null | undefined) => string | null | undefined;
}>;

export const GoalCellSessionContext = React.createContext<GoalCellSessionContextValue | null>(null);

export const useGoalCellSession = (): GoalCellSessionContextValue => {
  const context = React.useContext(GoalCellSessionContext);
  if (!context) throw new Error('useGoalCellSession must be used inside GoalCellSessionProvider');
  return context;
};
