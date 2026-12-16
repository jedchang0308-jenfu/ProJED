import { createRoot } from 'react-dom/client';
import '../../../src/index.css';
import { WbsListView } from '../../../src/components/Wbs/WbsListView';
import useAuthStore from '../../../src/store/useAuthStore';
import useBoardStore from '../../../src/store/useBoardStore';
import { useMemberStore } from '../../../src/store/useMemberStore';
import { useWbsStore } from '../../../src/store/useWbsStore';
import { httpApiClient } from '../../../src/services/httpApi/backend';
import { isHttpBackend } from '../../../src/services/backendMode';

if (!isHttpBackend || location.hostname !== '127.0.0.1') throw new Error('Expected local HTTP fixture');
const scope = { workspaceId: 'ws', boardId: 'board' };
httpApiClient.bindExpectedActor({ accountId: 'owner', contextId: 'fixture' });
useAuthStore.setState({ user: { uid: 'owner', displayName: 'Owner', email: null }, loading: false });
useBoardStore.setState({ activeWorkspaceId: scope.workspaceId, activeBoardId: scope.boardId, showStartDate: true,
  workspaces: [{ id: 'ws', title: 'Fixture', boards: [{ id: 'board', title: 'Board', dependencies: [] }] }] });
useMemberStore.setState({ loading: false,
  currentBoardAccess: { ...scope, capabilities: ['read_board', 'edit_task', 'assign_task'] },
  boardMembers: [{ ...scope, userId: 'owner', role: 'owner' }],
});
const task = { ...scope, status: 'todo' as const, order: 0, assigneeIds: ['owner'], assigneeId: 'owner', collaboratorIds: [] };
useWbsStore.getState().setNodes([
  { ...task, id: 'parent', parentId: null, title: 'Parent', startDate: '2026-10-01', endDate: '2026-10-10' },
  { ...task, id: 'child', parentId: 'parent', title: 'Child', startDate: '2026-10-02', endDate: '2026-10-04', isDurationLocked: true },
]);
createRoot(document.querySelector('#fixture')!).render(<WbsListView boardId="board" />);
