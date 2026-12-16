import { useEffect, useSyncExternalStore } from 'react';
import useAuthStore from '../store/useAuthStore';
import useBoardStore from '../store/useBoardStore';
import { dependencyScheduleRecovery } from '../features/dependencySchedule/runtime';

export function ScheduleRecoveryNotice() {
  const accountId = useAuthStore(state => state.user?.uid);
  const workspaceId = useBoardStore(state => state.activeWorkspaceId);
  const snapshot = useSyncExternalStore(dependencyScheduleRecovery.subscribe, dependencyScheduleRecovery.getSnapshot);
  useEffect(() => {
    dependencyScheduleRecovery.refresh();
    const refresh = () => dependencyScheduleRecovery.refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [accountId]);
  const operations = snapshot.operations.filter(op => op.accountId === accountId && (!workspaceId || op.workspaceId === workspaceId));
  if (!operations.length && !snapshot.error) return null;
  return <aside role="status" data-dependency-schedule-recovery className="mx-3 my-2 flex flex-wrap items-center gap-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
    {snapshot.error && <span>{snapshot.error}</span>}
    {operations.map(operation => {
      const done = operation.groups.filter(group => group.phase === 'applied').length;
      const conflict = operation.groups.some(group => group.phase === 'conflict');
      const denied = operation.groups.some(group => group.phase === 'denied');
      const meetingPending = operation.groups.some(group => group.phase === 'applied' && !group.effectsDone && group.meetingStatus === 'pending');
      const meetingClosed = operation.groups.some(group => group.phase === 'applied' && !group.effectsDone && group.meetingStatus === 'closed');
      return <div key={`${operation.workspaceId}:${operation.operationId}`} className="flex flex-wrap items-center gap-2">
        <span>{snapshot.inFlight ? <span className="projed-wait">依賴排程儲存中</span> : '依賴排程尚未完成'}（已確認 {done}/{operation.groups.length} 組）</span>
        {conflict && <span>任務已有後續修改，已停止覆寫。請確認最新日期。</span>}
        {denied && <span>目前權限無法完成此排程。</span>}
        {meetingPending && <span>改期已保存，原會議尚未補記。請恢復原會議草稿後重試。</span>}
        {meetingClosed && <span>改期已保存，原會議已關閉，尚未補記。</span>}
        {!snapshot.inFlight && <button type="button" className="rounded border border-amber-500 px-2 py-1 font-medium" onClick={() => void dependencyScheduleRecovery.retry(operation.operationId)}>確認並重試未完成項目</button>}
        {conflict && !snapshot.inFlight && <button type="button" className="underline" onClick={() => void dependencyScheduleRecovery.dismissConflicts(operation.operationId)}>保留最新日期，取消衝突項目</button>}
        {(meetingPending || meetingClosed) && !snapshot.inFlight && <button type="button" className="underline" onClick={() => void dependencyScheduleRecovery.acknowledgeUnrecordedMeeting(operation.operationId)}>保留改期，不再補記原會議</button>}
      </div>;
    })}
  </aside>;
}
