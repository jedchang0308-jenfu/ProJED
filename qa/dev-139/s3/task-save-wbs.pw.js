/* eslint-disable */
// Serve with VITE_DATA_BACKEND=http and Vite on 127.0.0.1.
// WbsListView is not mounted by the app. Exercise its actual inputs and
// store/adapter with a simulated HTTP endpoint, separately from the PG suite.
async (page) => {
  const origin = new URL(page.url()).origin;
  if (new URL(origin).hostname !== '127.0.0.1') throw new Error('Expected loopback Vite fixture');
  const writes = [];
  const notices = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', async dialog => { notices.push(dialog.message()); await dialog.accept(); });
  const task = { id: 'child', parentId: 'parent', title: 'Child', workspaceId: 'ws', boardId: 'board',
    order: 0, status: 'todo', startDate: '2026-10-02', endDate: '2026-10-04', isDurationLocked: true,
    assigneeIds: ['owner'], assigneeId: 'owner', collaboratorIds: [] };
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    if (new URL(request.url()).pathname === '/api/v1/session') {
      return route.fulfill({ json: { data: { localUserId: 'owner', email: null, displayName: 'Owner',
        createdAt: 1, expiresAt: Date.now() + 3600000, authContextId: 'fixture', entry: 'main' } } });
    }
    if (request.method() === 'PATCH') {
      writes.push(request.postDataJSON());
      Object.assign(task, request.postDataJSON());
      if (!task.assigneeIds.length) delete task.assigneeId;
      for (const key of ['startDate', 'endDate']) if (task[key] === null) delete task[key];
      await route.fulfill({ json: { data: task } });
    } else await route.fulfill({ json: { data: [] } });
  });
  await page.goto(origin + '/qa/dev-139/s3/task-save-wbs.fixture.html?mount');
  const child = page.locator('[data-task-id="child"][data-task-drag-surface-kind="wbs-list-row"]');
  const start = child.locator('[data-wbs-list-date-control="start"] input');
  const end = child.locator('[data-wbs-list-date-control="end"] input');
  const change = async (expected, action) => {
    const [response] = await Promise.all([
      page.waitForResponse(reply => reply.url().endsWith('/tasks/child') && reply.request().method() === 'PATCH'),
      action(),
    ]);
    const patch = response.request().postDataJSON();
    for (const [field, value] of Object.entries(expected)) {
      if (JSON.stringify(patch[field]) !== JSON.stringify(value)) throw new Error('WBS wrong ' + field);
    }
  };
  await start.fill('');
  if (await start.inputValue() !== task.startDate || await end.isEditable()) throw new Error('WBS fixed duration not protected');
  await start.fill('2026-09-30');
  if (await start.inputValue() !== task.startDate || writes.length || notices.length !== 2) throw new Error('WBS boundary not protected');
  await change({ startDate: '2026-10-03', endDate: '2026-10-05' }, () => start.fill('2026-10-03'));
  await change({ isDurationLocked: false }, () => child.getByLabel('改為自動計算工期').click());
  await change({ startDate: null }, () => start.fill(''));
  await change({ endDate: null }, () => end.fill(''));
  await child.locator('[data-task-assignment-trigger]').click();
  await change({ assigneeIds: [] }, () => page.locator('[data-task-assignment-section="primary"] input:checked').click());
  if (writes.length !== 5 || errors.length || await start.inputValue() || await end.inputValue()) throw new Error('WBS unexpected state');
  // Spy on the boundaries of live store effects, independently of the five HTTP patches above.
  const effects = await page.evaluate(async () => {
    const { useWbsStore: wbs } = await import('/src/store/useWbsStore.ts');
    const { default: records } = await import('/src/store/useRecordStore.ts');
    const { default: auth } = await import('/src/store/useAuthStore.ts');
    const { nodeService, eventLogService } = await import('/src/services/dataBackend.ts');
    const { loadTaskDetailsLocalDraft } = await import('/src/services/taskDetailsLocalDraft.ts');
    const { taskDetailsFieldsFromNode } = await import('/src/components/taskDetailsDraft.ts');
    const { taskNoteSnapshotFromNode } = await import('/src/utils/taskNotePersistence.ts');
    const { HttpApiError } = await import('/src/services/httpApi/httpApiClient.ts');
    const counts = { schedule: 0, meeting: 0, activity: 0 };
    const check = (expected, label) => {
      if (Object.values(counts).some(n => n !== expected)) throw new Error(label + JSON.stringify(counts));
    };
    const before = wbs.getState().nodes.child;
    const scope = { workspaceId:'ws',boardId:'board',taskId:'child',accountId:'owner' };
    const load = (accountId) => loadTaskDetailsLocalDraft({...scope,accountId},
      taskDetailsFieldsFromNode(before), taskNoteSnapshotFromNode(before));
    const edit = (value, options) => wbs.getState().updateNode('child',{startDate:value},options);
    const old = { update:nodeService.update, log:eventLogService.logActivity, meeting:records.getState().commitMeetingTaskMutation,
      schedule:wbs.getState()._applyDependencySchedule, user:auth.getState().user };
    try {
      wbs.setState({_applyDependencySchedule:() => { counts.schedule++; }});
      eventLogService.logActivity = async () => { counts.activity++; };
      records.setState({commitMeetingTaskMutation:async () => { counts.meeting++; return 'committed'; }});
      nodeService.update = async () => { throw new HttpApiError('DOMAIN_DATA_INVALID',400,'rejected',false); };
      if (await edit('2026-10-02').completion !== 'failed' || wbs.getState().nodes.child.startDate) throw new Error('rejected edit not restored');
      let draft;
      for (let i=0; i<30 && !draft; i++) {
        await new Promise(resolve => setTimeout(resolve,25));
        draft = await load('owner');
      }
      if (draft?.fields.draft.startDate !== '2026-10-02' || await load('other')) throw new Error('draft recovery scope');
      check(0,'rejection');
      nodeService.update = async () => { throw new HttpApiError('DB_COMMIT_UNKNOWN',503,'lost',false); };
      const lost = edit('2026-10-03',{onPersistError:()=>{}});
      await lost.completion;
      check(0,'unknown');
      lost.confirmReadback();
      lost.confirmReadback();
      check(1,'readback');
      let acknowledge;
      nodeService.update = () => new Promise(resolve => { acknowledge = resolve; });
      const delayed = edit('2026-10-04');
      check(1,'in flight');
      delayed.confirmReadback();
      acknowledge();
      await delayed.completion;
      check(2,'late response repeated effects');
      const switched = edit('2026-10-05');
      auth.setState({user:{...old.user,uid:'other'}});
      acknowledge();
      await switched.completion;
      check(2,'actor switched');
      return counts;
    } finally {
      nodeService.update = old.update;
      eventLogService.logActivity = old.log;
      records.setState({commitMeetingTaskMutation:old.meeting});
      wbs.setState({_applyDependencySchedule:old.schedule});
      auth.setState({user:old.user});
    }
  });
  const result = { effects, status: 'PASS', evidenceLevel: 'WBS_SIMULATED_HTTP', patches: writes.length, blocked: notices.length };
  await page.evaluate(value => { window.__DEV147_WBS = value; }, result);
  return result;
}
