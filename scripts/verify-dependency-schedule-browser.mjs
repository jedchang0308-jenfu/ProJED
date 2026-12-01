/* global window */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { verifyScheduleMeetingBrowser } from './lib/verify-schedule-meeting-browser.mjs';

const require = createRequire(import.meta.url);
const cli = (process.env.PATH || '').split(path.delimiter).filter(dir => path.basename(dir) === '.bin')
  .map(dir => path.resolve(dir, '../playwright')).find(dir => fs.existsSync(path.join(dir, 'package.json')));
const { chromium } = require(process.env.PROJED_PLAYWRIGHT_MODULE || cli || 'playwright');
process.env.VITE_DATA_BACKEND = 'local-test';
const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  await server.listen();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === origin || !['https:', 'http:'].includes(url.protocol) ? route.continue() : route.abort();
  });
  await page.goto(origin);
  const login = page.getByRole('button', { name: '使用固定測試環境' });
  await login.or(page.locator('[data-app-more-menu] > summary')).waitFor({ timeout: 30000 });
  if (await login.isVisible()) await login.click();
  const ready = () => page.waitForFunction(async () => {
    const auth = (await import('/src/store/useAuthStore.ts')).default;
    const boards = (await import('/src/store/useBoardStore.ts')).default;
    return !!auth.getState().user && !!boards.getState().activeBoardId;
  }, null, { timeout: 30000 });
  await ready();
  const ids = await page.evaluate(async () => {
    const { localTestNodeService: service, localTestStorage: db } = await import('/src/services/localTestService.ts');
    const boards = (await import('/src/store/useBoardStore.ts')).default.getState();
    const { useWbsStore: store } = await import('/src/store/useWbsStore.ts');
    const workspace = db.readWorkspaces().find(ws => ws.id === boards.activeWorkspaceId);
    const first = boards.activeBoardId, second = 'schedule-peer';
    const scope = workspace.id;
    db.writeWorkspaces(db.readWorkspaces().map(ws => ws.id === scope ? { ...ws, boards: [...ws.boards,
      { ...ws.boards.find(b => b.id === first), id: second, title: '排程測試二', order: 99 }] } : ws));
    const node = (id, boardId) => ({ id, boardId, workspaceId: scope, title: id, status: 'todo', order: 80,
      parentId: null, nodeType: 'task', isArchived: false, isDurationLocked: true, startDate: '2026-12-01',
      endDate: '2026-12-02', createdAt: 1000, updatedAt: 1000 });
    const tasks = [node('schedule-source', first), node('schedule-first-child', first), node('schedule-second-child', second)];
    db.writeNodes({ ...db.readNodes(), ...Object.fromEntries(tasks.map(task => [task.id, task])) });
    store.getState().setNodes(Object.values(db.readNodes()));
    const edges = tasks.slice(1).map((task, i) => ({ id: 'schedule-edge-' + i, fromId: tasks[0].id, toId: task.id,
      fromSide: 'start', toSide: 'start', offset: 1 }));
    store.setState({ dependencies: edges });
    const send = service.commitDependencySchedule.bind(service);
    service.commitDependencySchedule = async (...args) => {
      if (args[1] === second && !args[4]) throw new Error('Fixture disconnected before board commit');
      return send(...args);
    };
    store.getState().updateNode(tasks[0].id, { startDate: '2026-12-10', endDate: '2026-12-11' });
    return { first, second };
  });
  const notice = page.locator('[data-dependency-schedule-recovery]');
  await notice.getByRole('button', { name: /重試/ }).waitFor({ timeout: 25000 });
  const updateSafety = wanted => page.waitForFunction(async state => {
    const safety = await import('/src/services/pwaReloadSafety.ts');
    return safety.getPwaReloadSafetySnapshot().owners.find(owner => owner.ownerId === 'dependency-schedule')?.state === state;
  }, wanted, { timeout: 12000 });
  await updateSafety('dirty');
  const dates = () => page.evaluate(async () => {
    const { localTestStorage } = await import('/src/services/localTestService.ts');
    const all = localTestStorage.readNodes();
    return [all['schedule-first-child'].startDate, all['schedule-second-child'].startDate];
  });
  assert.deepEqual(await dates(), ['2026-12-11', '2026-12-01']);
  await page.reload();
  await ready();
  const retry = notice.getByRole('button', { name: /重試/ });
  await retry.waitFor();
  await updateSafety('dirty');
  await page.evaluate(async () => {
    const { localTestNodeService: service } = await import('/src/services/localTestService.ts');
    const send = service.commitDependencySchedule.bind(service);
    window.__scheduleWrites = [];
    service.commitDependencySchedule = async (...args) => {
      if (!args[4]) window.__scheduleWrites.push(args[1]);
      return send(...args);
    };
  });
  await retry.click();
  await notice.waitFor({ state: 'hidden' });
  assert.deepEqual(await dates(), ['2026-12-11', '2026-12-11']);
  assert.deepEqual(await page.evaluate(() => window.__scheduleWrites), [ids.second]);
  await updateSafety('safe');
  console.log('PASS normal date edit, cross-board partial persistence, visible recovery after reload and retry of only the missing board.');
  await verifyScheduleMeetingBrowser(page, origin, ids);
} finally {
  await browser?.close();
  await server.close();
}
