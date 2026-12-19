import { createContext, useContext } from 'react';
import type { TaskHostMode, TaskInteractionLocation } from './types';

const viewToHostMode = (view: string): TaskHostMode => {
  if (view === 'mindmap' || view === 'board' || view === 'goal' || view === 'gantt' || view === 'calendar') return view;
  return 'list';
};

export const TaskInteractionScopeContext = createContext<TaskInteractionLocation>({
  hostMode: 'list',
  origin: 'mode-primary',
});

export const useTaskInteractionScope = (): TaskInteractionLocation => useContext(TaskInteractionScopeContext);

export const getHostModeFromView = viewToHostMode;
