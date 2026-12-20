import { useEffect } from 'react';
import { localTestStorage } from '../services/localTestService';
import { canRefreshAppData } from '../services/pwaReloadSafety';
import useAuthStore from '../store/useAuthStore';
import { dataBackend, isLocalTestBackend, nodeService } from '../services/dataBackend';
import { useFirestoreSync } from './useFirestoreSync';
import { useMemberSync } from './useMemberSync';
import { useSupabaseSync } from './useSupabaseSync';
import { useTagSync } from './useTagSync';
import { useHttpSync } from './useHttpSync';
import useBoardStore from '../store/useBoardStore';
import { useWbsStore } from '../store/useWbsStore';
import type { TaskNode } from '../types';

const LOCAL_TEST_NODES_KEY = 'projed-local-test.nodes';

const readLocalTestBoardNodes = (serialized: string | null, workspaceId: string | null, boardId: string) => {
  if (!serialized) return [] as TaskNode[];
  try {
    const parsed = JSON.parse(serialized) as Record<string, TaskNode>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return Object.values(parsed)
      .filter(node => node && node.boardId === boardId && (!workspaceId || node.workspaceId === workspaceId))
      .sort((left, right) => left.id.localeCompare(right.id));
  } catch {
    return null;
  }
};

function useLocalTestNodeSync() {
  const activeWorkspaceId = useBoardStore(state => state.activeWorkspaceId);
  const activeBoardId = useBoardStore(state => state.activeBoardId);

  useEffect(() => {
    if (!isLocalTestBackend || !activeBoardId) return;

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== LOCAL_TEST_NODES_KEY || event.storageArea !== window.localStorage) return;
      const remoteNodes = readLocalTestBoardNodes(event.newValue, activeWorkspaceId, activeBoardId);
      if (!remoteNodes) return;

      const currentNodes = Object.values(useWbsStore.getState().nodes)
        .filter(node => node.boardId === activeBoardId && (!activeWorkspaceId || node.workspaceId === activeWorkspaceId))
        .sort((left, right) => left.id.localeCompare(right.id));
      if (JSON.stringify(currentNodes) === JSON.stringify(remoteNodes)) return;

      useWbsStore.getState().setNodes(remoteNodes, {
        scopeBoardIds: [activeBoardId],
        preserveOutOfScope: true,
      });
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [activeBoardId, activeWorkspaceId]);
}

export function useDataSync() {
  useLocalTestNodeSync();
  useFirestoreSync({ enabled: dataBackend === 'firebase' });
  useSupabaseSync({ enabled: dataBackend === 'supabase' });
  const refreshHttp = useHttpSync({ enabled: dataBackend === 'http' });
  useMemberSync();
  useTagSync();

  if (dataBackend === 'http') return refreshHttp;
  return async () => {
    const user = useAuthStore.getState().user;
    const { activeWorkspaceId, activeBoardId } = useBoardStore.getState();
    if (!user) return false;
    if (isLocalTestBackend) {
      useBoardStore.setState({ workspaces: localTestStorage.readWorkspaces() });
      useWbsStore.setState({ dependencies: localTestStorage.readDependencies() });
    }
    if (!activeWorkspaceId || !activeBoardId) return isLocalTestBackend;
    const nodes = await nodeService.listByProject(activeWorkspaceId, activeBoardId);
    const current = useBoardStore.getState();
    if (useAuthStore.getState().user !== user || current.activeWorkspaceId !== activeWorkspaceId
      || current.activeBoardId !== activeBoardId || !canRefreshAppData()) return false;
    useWbsStore.getState().setNodes(nodes, { scopeBoardIds: [activeBoardId], preserveOutOfScope: true });
    return true;
  };
}
