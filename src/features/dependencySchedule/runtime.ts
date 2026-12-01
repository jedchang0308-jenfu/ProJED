import { DependencyScheduleRecovery } from './recovery';
import useAuthStore from '../../store/useAuthStore';
import { dataBackend, memberService } from '../../services/dataBackend';
import { httpApiClient, httpDomainWriteService } from '../../services/httpApi/backend';
import type { ScheduleRecoveryPorts } from './recovery';

let confirmed: ScheduleRecoveryPorts['confirmed'] = async () => {};
export const configureDependencyScheduleConfirmation = (callback: typeof confirmed) => { confirmed = callback; };
export const dependencyScheduleRecovery = new DependencyScheduleRecovery({
  storage: () => window.localStorage,
  account: () => useAuthStore.getState().user?.uid ?? null,
  exclusive: async (accountId, operationId, work) => {
    if (typeof navigator === 'undefined' || !navigator.locks) return false;
    return navigator.locks.request(`projed:dependency-schedule:${accountId}:${operationId}`, { mode: 'exclusive', ifAvailable: true },
      async lock => { if (!lock) return false; await work(); return true; });
  },
  send: async (accountId, workspaceId, group, readOnly) => {
    if (useAuthStore.getState().user?.uid !== accountId) throw Object.assign(new Error('ACTOR_CHANGED'), { code: 'ACTOR_CHANGED' });
    if (dataBackend === 'http') {
      const actor = httpApiClient.getExpectedActor();
      if (actor?.accountId !== accountId) throw Object.assign(new Error('ACTOR_CHANGED'), { code: 'ACTOR_CHANGED' });
      return httpDomainWriteService.commitDependencySchedule(workspaceId, group.boardId, group.command, readOnly);
    }
    if (dataBackend === 'local-test') {
      const access = await memberService.getCurrentBoardAccess(workspaceId, group.boardId, accountId);
      if (!access?.capabilities.includes('edit_task')) {
        throw Object.assign(new Error('ACCESS_DENIED'), { code: 'ACCESS_DENIED' });
      }
      const { localTestNodeService } = await import('../../services/localTestService');
      if (!readOnly) for (const guard of group.command.guards ?? []) {
        const sourceAccess = await memberService.getCurrentBoardAccess(guard.workspaceId, guard.boardId, accountId);
        if (!sourceAccess?.capabilities.includes('read_board')) throw Object.assign(new Error('ACCESS_DENIED'), { code: 'ACCESS_DENIED' });
      }
      if (useAuthStore.getState().user?.uid !== accountId) throw Object.assign(new Error('ACTOR_CHANGED'), { code: 'ACTOR_CHANGED' });
      return localTestNodeService.commitDependencySchedule(workspaceId, group.boardId, group.command, accountId, readOnly,
        access.capabilities.includes('write_activity'));
    }
    throw Object.assign(new Error('BACKEND_UNSUPPORTED'), { code: 'BACKEND_UNSUPPORTED' });
  },
  confirmed: (...args) => confirmed(...args),
});
export const getDependencyScheduleRecoverySnapshot = dependencyScheduleRecovery.getSnapshot;
export const subscribeDependencyScheduleRecovery = dependencyScheduleRecovery.subscribe;
