/* global window */
import assert from 'node:assert/strict';

/** Uses the real stores, local provider, Web Locks and draft recovery in two tabs. */
export async function verifyScheduleMeetingBrowser(page, origin, ids) {
  const idle = target => target.waitForFunction(async () => {
    const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
    return recovery.getSnapshot().inFlight === 0;
  });
  const ready = target => target.waitForFunction(async () => {
    const auth = (await import('/src/store/useAuthStore.ts')).default;
    const boards = (await import('/src/store/useBoardStore.ts')).default;
    return !!auth.getState().user && !!boards.getState().activeBoardId;
  }, null, { timeout: 30000 });
  const setup = async (caseId, options = {}) => page.evaluate(async ({ caseId, options, ids }) => {
    const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
    const { localTestNodeService: provider, localTestStorage: db } = await import('/src/services/localTestService.ts');
    const boards = (await import('/src/store/useBoardStore.ts')).default;
    const auth = (await import('/src/store/useAuthStore.ts')).default;
    const records = (await import('/src/store/useRecordStore.ts')).default;
    const { useWbsStore: wbs } = await import('/src/store/useWbsStore.ts');
    const { getRecordDraftSignature } = await import('/src/utils/meetingRecordWorkflow.ts');
    const scope = boards.getState().activeWorkspaceId;
    const boardId = options.otherBoard ? ids.second : ids.first;
    const before = { id: caseId, workspaceId: scope, boardId, title: caseId, status: 'todo', parentId: null,
      order: 90, nodeType: 'task', startDate: '2026-12-01', endDate: '2026-12-02', createdAt: 1, updatedAt: 1 };
    const after = { ...before, endDate: '2026-12-09', updatedAt: 2 };
    db.writeNodes({ ...db.readNodes(), [caseId]: options.conflict ? { ...before, endDate: '2026-12-30' } : before });
    wbs.setState({ nodes: { ...wbs.getState().nodes, [caseId]: after } });
    const draft = { id: `${caseId}-original-meeting`, type: 'meeting', title: '原會議', content: '原會議本文',
      status: 'draft', visibility: 'private', metadata: {}, taskLinks: [] };
    if (options.meeting) {
      records.setState({ draft, draftBaselineSignature: getRecordDraftSignature(draft), isMeetingMode: true,
        meetingActivities: [], appendedMeetingActivityIds: [], contentCursorOffset: 0,
        meetingLiveCaptureRuntime: { segment: { id: `${caseId}-segment`, draftId: draft.id, boardId: ids.first,
          startedAt: Date.now(), closedAt: null, nextDispatchSequence: 1 }, aggregates: new Map(), plaintextBaselines: new Map(),
          appliedMutationIds: new Set(), pendingMutationIds: new Set(), nextCommitSequence: 1 } });
    } else records.setState({ isMeetingMode: false, meetingLiveCaptureRuntime: null, draft: null });
    window.__baseScheduleProvider ??= provider.commitDependencySchedule.bind(provider);
    provider.commitDependencySchedule = async (...args) => {
      if (options.failWrite && !args[4]) throw new Error('Fixture before-commit disconnect');
      return window.__baseScheduleProvider(...args);
    };
    if (options.lostMeetingResponse) {
      const commit = records.getState().commitMeetingTaskMutation;
      let once = true;
      records.setState({ commitMeetingTaskMutation: async input => {
        const result = await commit(input);
        if (once) {
          once = false;
          const { forceFlushMeetingDraft } = await import('/src/hooks/useMeetingDraftRecovery.ts');
          if (!await forceFlushMeetingDraft()) throw new Error('Fixture could not checkpoint original meeting');
          throw new Error('Fixture lost response after durable meeting checkpoint');
        }
        return result;
      } });
    }
    recovery.start(auth.getState().user.uid, { [caseId]: before }, { [caseId]: after }, { [caseId]: { endDate: after.endDate } },
      options.meeting ? `${caseId}-segment` : undefined, undefined,
      options.meeting ? { recordId: draft.id, workspaceId: scope, boardId: ids.first } : undefined);
    return { caseId, recordId: draft.id, scope, accountId: auth.getState().user.uid };
  }, { caseId, options, ids });
  const current = () => page.evaluate(async () => {
    const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
    recovery.refresh(); return recovery.getSnapshot();
  });

  const peer = await page.context().newPage();
  try {
    await peer.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === origin || !['http:', 'https:'].includes(url.protocol) ? route.continue() : route.abort();
    });
    await peer.goto(origin); await ready(peer);
    await setup('schedule-tab-race', { failWrite: true }); await idle(page);
    const operationId = (await current()).operations[0].operationId;
    await page.evaluate(async operationId => {
      const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
      const { localTestNodeService: provider } = await import('/src/services/localTestService.ts');
      const gate = new Promise(resolve => { window.__releaseScheduleGate = resolve; });
      window.__scheduleWriteEntered = false;
      provider.commitDependencySchedule = async (...args) => {
        if (!args[4]) { window.__scheduleWriteEntered = true; await gate; }
        return window.__baseScheduleProvider(...args);
      };
      window.__scheduleRetryPromise = recovery.retry(operationId);
    }, operationId);
    await page.waitForFunction(() => window.__scheduleWriteEntered === true);
    const competing = await peer.evaluate(async operationId => {
      const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
      await recovery.retry(operationId); return recovery.getSnapshot();
    }, operationId);
    assert.match(competing.error, /其他分頁/, 'second tab cannot enter a locked retry');
    await page.evaluate(async () => { window.__releaseScheduleGate(); await window.__scheduleRetryPromise; });
    await idle(page);
    await peer.evaluate(async operationId => {
      const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
      await recovery.retry(operationId); return recovery.getSnapshot();
    }, operationId);
    assert.equal((await current()).operations.length, 0, 'stale tab does not resurrect a completed journal');
    assert.equal(await page.evaluate(async () => {
      const { localTestStorage: db } = await import('/src/services/localTestService.ts');
      return db.readActivityEvents().filter(event => event.entityId === 'schedule-tab-race').length;
    }), 1, 'two tabs produce one activity');

    await setup('schedule-dismiss-race', { conflict: true }); await idle(page);
    const conflictId = (await current()).operations[0].operationId;
    await page.evaluate(async operationId => {
      const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
      const { localTestNodeService: provider } = await import('/src/services/localTestService.ts');
      const gate = new Promise(resolve => { window.__releaseScheduleGate = resolve; });
      window.__scheduleReadEntered = false;
      provider.commitDependencySchedule = async (...args) => {
        if (args[4]) { window.__scheduleReadEntered = true; await gate; }
        return window.__baseScheduleProvider(...args);
      };
      window.__scheduleDismissPromise = recovery.dismissConflicts(operationId);
    }, conflictId);
    await page.waitForFunction(() => window.__scheduleReadEntered === true);
    await peer.evaluate(async operationId => {
      const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
      await recovery.retry(operationId);
    }, conflictId);
    await page.evaluate(async () => { window.__releaseScheduleGate(); await window.__scheduleDismissPromise; });
    assert.equal((await current()).operations.length, 0, 'dismiss and retry share the cross-tab lock');
    assert.equal(await page.evaluate(async () => {
      const { localTestStorage: db } = await import('/src/services/localTestService.ts');
      return db.readNodes()['schedule-dismiss-race'].endDate;
    }), '2026-12-30');

    const meeting = await setup('schedule-meeting-replay', { meeting: true, lostMeetingResponse: true }); await idle(page);
    const pending = (await current()).operations[0];
    assert.equal(pending.groups[0].phase, 'applied', 'task commit remains confirmed when meeting response is lost');
    assert.equal(pending.groups[0].effectsDone, undefined);
    const beforeReload = await page.evaluate(async () => {
      const record = (await import('/src/store/useRecordStore.ts')).default.getState();
      return { content: record.draft.content, ids: record.draft.metadata.dependencyScheduleMutationIds };
    });
    assert.equal(beforeReload.ids.length, 1);
    await page.reload(); await ready(page);
    const afterReload = await page.evaluate(async ({ meeting, operationId }) => {
      const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
      const records = (await import('/src/store/useRecordStore.ts')).default;
      const { getMeetingDraftRecoveryScopeKey, loadLatestMeetingDraftSnapshotWithSource } = await import('/src/services/meetingDraftRecoveryService.ts');
      const prefix = getMeetingDraftRecoveryScopeKey(meeting.accountId, meeting.scope, (await import('/src/store/useBoardStore.ts')).default.getState().activeBoardId, '');
      const saved = await loadLatestMeetingDraftSnapshotWithSource(prefix);
      if (!saved || saved.snapshot.draftId !== meeting.recordId) throw new Error('Original meeting checkpoint missing after reload');
      records.getState().restoreMeetingDraftSnapshot(saved.snapshot);
      await recovery.retry(operationId);
      return { snapshot: recovery.getSnapshot(), content: records.getState().draft.content,
        ids: records.getState().draft.metadata.dependencyScheduleMutationIds };
    }, { meeting, operationId: pending.operationId });
    assert.equal(afterReload.content, beforeReload.content, 'reopened original draft never duplicates the recorded mutation');
    assert.deepEqual(afterReload.ids, beforeReload.ids);
    assert.equal(afterReload.snapshot.operations.length, 0);

    await setup('schedule-meeting-closed', { meeting: true, failWrite: true }); await idle(page);
    const closedId = (await current()).operations[0].operationId;
    const untouched = await page.evaluate(async operationId => {
      const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
      const { localTestNodeService: provider } = await import('/src/services/localTestService.ts');
      const records = (await import('/src/store/useRecordStore.ts')).default;
      window.__originalScheduleDraft = records.getState().draft;
      records.setState({ draft: { ...records.getState().draft, id: 'different-meeting', content: '另一個會議不可更動' } });
      provider.commitDependencySchedule = (...args) => window.__baseScheduleProvider(...args);
      await recovery.retry(operationId);
      return { content: records.getState().draft.content, operation: recovery.getSnapshot().operations[0] };
    }, closedId);
    assert.equal(untouched.content, '另一個會議不可更動');
    assert.equal(untouched.operation.groups[0].meetingStatus, 'pending');
    assert.equal(untouched.operation.groups[0].effectsDone, false);
    await page.evaluate(async operationId => {
      const { dependencyScheduleRecovery: recovery } = await import('/src/features/dependencySchedule/runtime.ts');
      const records = (await import('/src/store/useRecordStore.ts')).default;
      records.setState({ draft: { ...window.__originalScheduleDraft, status: 'published' }, isMeetingMode: false, meetingLiveCaptureRuntime: null });
      await recovery.retry(operationId);
    }, closedId);
    await page.locator('[data-dependency-schedule-recovery]').getByText('改期已保存，原會議已關閉，尚未補記。').waitFor();
    await page.getByRole('button', { name: '保留改期，不再補記原會議' }).click();
    await page.locator('[data-dependency-schedule-recovery]').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(async () => {
      const { localTestStorage: db } = await import('/src/services/localTestService.ts');
      return db.readNodes()['schedule-meeting-closed'].endDate;
    }), '2026-12-09', 'acknowledging an unrecorded closed meeting retains committed task dates');
    console.log('PASS two-tab retry/dismiss exclusion, original meeting checkpoint/reload de-duplication, other-meeting isolation and explicit closed-meeting completion.');
  } finally { await peer.close(); }
}
