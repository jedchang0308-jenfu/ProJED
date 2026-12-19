import React from 'react';

export const KanbanDependencyContext = React.createContext<{
    dependencySelection: { id: string; side: 'start' | 'end'; title: string } | null;
    handleKanbanDependencySelect: (targetId: string, targetSide: 'start' | 'end', targetTitle: string) => void;
    dependencies: import('../../types').Dependency[];
} | null>(null);

export const WbsDependencyContext = React.createContext<{
    showDependencies: boolean;
    handleDependencySelect: (id: string, side: 'start'|'end', title: string) => void;
    dependencySelection: { id: string; side: 'start'|'end'; title: string } | null;
    dependencyMarkers: Record<string, Array<{ id: string, label: string, role: 'active' | 'passive', isSelf?: boolean, offset?: number }>>;
    dependencies: import('../../types').Dependency[];
} | null>(null);
