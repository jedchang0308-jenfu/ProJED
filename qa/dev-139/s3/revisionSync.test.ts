import assert from 'node:assert/strict';
import test from 'node:test';
import { createRevisionSnapshot, decideRevisionRefresh } from '../../../src/services/httpApi/revisionSync.js';
import { installActiveRevisionSync } from '../../../src/services/httpApi/activeRevisionSync.js';

test('first revision read loads workspace index and active scope', () => {
  const next = createRevisionSnapshot([
    { workspaceId: 'ws-1', revision: '1', updatedAt: 1 },
    { workspaceId: 'ws-1', boardId: 'board-1', revision: '1', updatedAt: 1 },
  ]);
  assert.deepEqual(decideRevisionRefresh(null, next, 'ws-1', 'board-1'), {
    changed: true, refreshWorkspaces: true, refreshActiveScope: true,
  });
});

test('unchanged revisions avoid canonical body reloads', () => {
  const previous = createRevisionSnapshot([{ workspaceId: 'ws-1', revision: '1', updatedAt: 1 }]);
  const next = createRevisionSnapshot([{ workspaceId: 'ws-1', revision: '1', updatedAt: 2 }]);
  assert.deepEqual(decideRevisionRefresh(previous, next, 'ws-1', null), {
    changed: false, refreshWorkspaces: false, refreshActiveScope: false,
  });
});

test('active board revision and revoked visibility refresh the active scope', () => {
  const previous = createRevisionSnapshot([
    { workspaceId: 'ws-1', revision: '1', updatedAt: 1 },
    { workspaceId: 'ws-1', boardId: 'board-1', revision: '1', updatedAt: 1 },
  ]);
  const changed = createRevisionSnapshot([
    { workspaceId: 'ws-1', revision: '1', updatedAt: 1 },
    { workspaceId: 'ws-1', boardId: 'board-1', revision: '2', updatedAt: 2 },
  ]);
  assert.equal(decideRevisionRefresh(previous, changed, 'ws-1', 'board-1').refreshActiveScope, true);

  const revoked = createRevisionSnapshot([{ workspaceId: 'ws-1', revision: '1', updatedAt: 1 }]);
  assert.deepEqual(decideRevisionRefresh(changed, revoked, 'ws-1', 'board-1'), {
    changed: true, refreshWorkspaces: true, refreshActiveScope: true,
  });
});

test('inactive board changes update navigation without reloading active board data', () => {
  const previous = createRevisionSnapshot([
    { workspaceId: 'ws-1', boardId: 'board-1', revision: '1', updatedAt: 1 },
    { workspaceId: 'ws-1', boardId: 'board-2', revision: '1', updatedAt: 1 },
  ]);
  const next = createRevisionSnapshot([
    { workspaceId: 'ws-1', boardId: 'board-1', revision: '1', updatedAt: 1 },
    { workspaceId: 'ws-1', boardId: 'board-2', revision: '2', updatedAt: 2 },
  ]);
  assert.deepEqual(decideRevisionRefresh(previous, next, 'ws-1', 'board-1'), {
    changed: true, refreshWorkspaces: true, refreshActiveScope: false,
  });
});

test('active board polls every five seconds, parks after inactivity and wakes once per transition', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const events = new EventTarget();
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState, hasFocus: () => true });
  let reads = 0;
  const { dispose: stop } = installActiveRevisionSync(() => reads++, events, page);
  const fire = (event: string) => events.dispatchEvent(new Event(event));
  assert.equal(reads, 1);
  t.mock.timers.tick(5000);
  assert.equal(reads, 2);
  fire('keydown');
  t.mock.timers.tick(5000);
  assert.equal(reads, 3);
  t.mock.timers.tick(60000);
  assert.equal(reads, 3);
  fire('pointerdown');
  fire('wheel');
  assert.equal(reads, 4);
  fire('blur');
  t.mock.timers.tick(5000);
  assert.equal(reads, 4);
  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
  fire('online');
  t.mock.timers.tick(60000);
  assert.equal(reads, 4);
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  fire('focus');
  assert.equal(reads, 5);
  fire('online');
  assert.equal(reads, 6);
  stop();
  fire('keydown');
  fire('focus');
  t.mock.timers.tick(5000);
  assert.equal(reads, 6);
});

test('a new active-board revision allows a retry, identical polls cannot postpone idle indefinitely', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const events = new EventTarget();
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState, hasFocus: () => true });
  let reads = 0;
  const scheduler = installActiveRevisionSync(() => reads++, events, page);
  t.mock.timers.tick(5000);
  scheduler.changed();
  t.mock.timers.tick(5000);
  assert.equal(reads, 3);
  t.mock.timers.tick(5000);
  assert.equal(reads, 3);
  events.dispatchEvent(new Event('offline'));
  events.dispatchEvent(new Event('pointerdown'));
  events.dispatchEvent(new Event('focus'));
  scheduler.changed();
  t.mock.timers.tick(5000);
  assert.equal(reads, 3);
  events.dispatchEvent(new Event('online'));
  assert.equal(reads, 4);
  scheduler.dispose();
});
