/* global window, document */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PROJED_PLAYWRIGHT_MODULE || 'playwright');
const server = await createServer({ mode: 'test', server: { host: '127.0.0.1', port: 0, open: false } });
let browser;
let activePage;
const results = [];
const record = (name, details) => { results.push({ name, details }); console.log(`PASS ${name}`); };
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  activePage = page;
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.evaluate(async () => {
    const { createDefaultTaskFilters } = await import('/src/features/taskFilters/index.ts');
    localStorage.clear();
    const user = { id: 'local-test-user', uid: 'local-test-user', email: 'test@projed.local', displayName: 'DEV039 fixture' };
    const boards = ['A', 'B'].map(id => ({ id, title: `看板 ${id}`, dependencies: [], createdAt: 1 }));
    const workspace = { id: 'ws', title: 'DEV039', ownerId: user.id, members: [user.id], boards, createdAt: 1 };
    const nodes = {};
    for (const boardId of ['A', 'B']) for (const status of ['todo', 'in_progress']) {
      const id = `${boardId}-${status}`;
      nodes[id] = { id, boardId, workspaceId: 'ws', parentId: null, title: id, status, nodeType: 'task', order: 0, createdAt: 1, updatedAt: 1 };
    }
    const filters = createDefaultTaskFilters();
    filters.statuses = { mode: 'selected', values: ['in_progress'] };
    const oldDate = { ...filters, due: { mode: 'legacy-v5', includeOverdue: true, upcomingWithinDays: 7 } };
    const seed = {
      'projed-local-test.selected-account': user.id, 'projed-local-test.session': JSON.stringify(user),
      'projed-local-test.workspaces': JSON.stringify([workspace]), 'projed-local-test.nodes': JSON.stringify(nodes),
      'projed-local-test.dependencies': '[]', 'projed-local-test.tags': '[]', 'projed-local-test.seeded.v1': 'true',
      'projed-local-test.seeded.size': '12', 'projed-last-ws': 'ws', 'projed-last-board': 'A', 'projed-last-view': 'board',
      'projed-task-workbench-filters:v6:account:local-test-user': JSON.stringify({ version: 6, selectedBoardId: 'B', filtersByBoardId: { B: filters, absent: oldDate } }),
    };
    Object.entries(seed).forEach(([key, value]) => localStorage.setItem(key, value));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const toggle = page.locator('[data-task-workbench-filter-toggle="true"]');
  await toggle.waitFor();
  await toggle.click();
  const select = page.locator('[data-task-workbench-board-select="true"]');
  await page.waitForFunction(() => document.querySelector('[data-task-workbench-board-select="true"]')?.value === 'B');
  assert.equal(await select.inputValue(), 'B');
  const cards = page.locator('[data-task-workbench-all-task-card="true"]');
  await page.waitForFunction(() => [...document.querySelectorAll('[data-task-workbench-all-task-card="true"]')].some(el => el.textContent.includes('B-in_progress')));
  assert.equal(await cards.filter({ hasText: 'B-todo' }).count(), 0);
  record('1 original reload restores B and its task results', await select.inputValue());

  await page.evaluate(async () => {
    const board = (await import('/src/store/useBoardStore.ts')).default;
    window.__dev039Workspaces = board.getState().workspaces;
    board.setState({ workspaceLoadStatus: 'loading' });
    return 'waiting';
  });
  await page.waitForFunction(() => document.querySelector('[data-task-workbench-board-select="true"]')?.disabled);
  await page.evaluate(async () => (await import('/src/store/useBoardStore.ts')).default.setState({ workspaceLoadStatus: 'error' }));
  assert.equal(await select.isDisabled(), true);
  await page.evaluate(async () => {
    const board = (await import('/src/store/useBoardStore.ts')).default;
    board.setState({ workspaceLoadStatus: 'ready', workspaces: window.__dev039Workspaces.map(ws => ({ ...ws, boards: ws.boards.filter(b => b.id === 'A') })) });
  });
  await page.waitForFunction(() => document.querySelector('[data-task-workbench-board-select="true"]')?.value === 'A');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('projed-workbench-selection:v1:account:local-test-user')).boardId), 'B');
  await page.evaluate(async () => (await import('/src/store/useBoardStore.ts')).default.setState({ workspaces: window.__dev039Workspaces }));
  await page.waitForFunction(() => document.querySelector('[data-task-workbench-board-select="true"]')?.value === 'B');

  await page.evaluate(async () => (await import('/src/store/useBoardStore.ts')).default.setState({ workspaces: [] }));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('projed-workbench-selection:v1:account:local-test-user')).boardId), 'B');
  await page.evaluate(async () => (await import('/src/store/useBoardStore.ts')).default.setState({ workspaces: window.__dev039Workspaces }));
  await page.waitForFunction(() => document.querySelector('[data-task-workbench-board-select="true"]')?.value === 'B');
  record('2 loading, error, missing and recovered boards', 'B recovered without selection writes');
  const second = await context.newPage();
  second.setDefaultTimeout(60000);
  await second.goto(origin, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await second.locator('[data-task-workbench-filter-toggle="true"]').waitFor();
  const saved = await page.evaluate(async () => {
    const prefs = await import('/src/features/taskWorkbench/filterPreferences.ts');
    const { createDefaultTaskFilters } = await import('/src/features/taskFilters/index.ts');
    return prefs.saveWorkbenchBoardFilters('local-test-user', 'B', { ...createDefaultTaskFilters(), keyword: 'in_progress' });
  });
  assert.equal(saved, true);
  await second.evaluate(async () => {
    const prefs = await import('/src/features/taskWorkbench/filterPreferences.ts');
    const { createDefaultTaskFilters } = await import('/src/features/taskFilters/index.ts');
    prefs.saveWorkbenchSelection('local-test-user', 'A');
    prefs.saveWorkbenchBoardFilters('local-test-user', 'A', { ...createDefaultTaskFilters(), keyword: 'todo' });
  });
  await page.waitForFunction(async () => (await import('/src/features/taskWorkbench/filterPreferences.ts')).readWorkbenchFilters('local-test-user').filtersByBoardId.A?.keyword === 'todo');
  const both = await page.evaluate(async () => (await import('/src/features/taskWorkbench/filterPreferences.ts')).readWorkbenchFilters('local-test-user'));
  assert.equal(both.filtersByBoardId.B.keyword, 'in_progress');
  assert.equal(both.filtersByBoardId.A.keyword, 'todo');
  for (const [tab, keyword] of [[page, 'first-writer'], [second, 'last-writer']]) {
    await tab.evaluate(async keyword => {
      const p = await import('/src/features/taskWorkbench/filterPreferences.ts');
      const defaults = (await import('/src/features/taskFilters/index.ts')).createDefaultTaskFilters();
      if (!p.saveWorkbenchBoardFilters('local-test-user', 'B', { ...defaults, keyword })) throw new Error('same board save failed');
    }, keyword);
  }
  await page.waitForFunction(() => document.querySelector('[data-task-workbench-filter-panel="true"] input[aria-label="搜尋任務名稱"]')?.value === 'last-writer');
  record('3 two tabs preserve separate board writes', both);

  const migration = await page.evaluate(async () => {
    const p = await import('/src/features/taskWorkbench/filterPreferences.ts');
    const defaults = (await import('/src/features/taskFilters/index.ts')).createDefaultTaskFilters();
    const source = localStorage.getItem('projed-task-workbench-filters:v6:account:local-test-user');
    localStorage.setItem('projed-task-workbench-filters:v6:account:migrate', source);
    const native = Storage.prototype.setItem;
    let writes = 0;
    Storage.prototype.setItem = function(key, value) { if (key.includes(':account:migrate') && ++writes === 2) throw new Error('fixture quota'); native.call(this, key, value); };
    const interrupted = await p.initializeWorkbenchFilters('migrate');
    Storage.prototype.setItem = native;
    const completed = await Promise.all([p.initializeWorkbenchFilters('migrate'), p.initializeWorkbenchFilters('migrate')]);
    p.saveWorkbenchBoardFilters('migrate', 'B', defaults);
    localStorage.setItem('projed-task-workbench-filters:v6:account:migrate', '{}');
    const after = await p.initializeWorkbenchFilters('migrate');
    localStorage.setItem('projed-task-workbench-filters:v6:account:broken', '{');
    const broken = await p.initializeWorkbenchFilters('broken');
    localStorage.setItem('projed-task-workbench-filters:v2:account:broken-shape', '[]');
    const brokenShape = await p.initializeWorkbenchFilters('broken-shape');
    if (!brokenShape.locked) throw new Error('malformed legacy shape accepted');
    return { interrupted, completed, after, broken };
  });
  assert.equal(migration.interrupted.locked, true);
  assert.equal(migration.completed[0].locked, false);
  assert.equal(migration.completed[1].locked, false);
  assert.equal(migration.after.filtersByBoardId.B.statuses.mode, 'all');
  assert.equal(migration.after.filtersByBoardId.absent.due.mode, 'legacy-v5');
  assert.equal(migration.broken.locked, true);
  await page.evaluate(() => localStorage.setItem('projed-task-workbench-filters:v6:account:across-tabs', localStorage.getItem('projed-task-workbench-filters:v6:account:local-test-user')));
  const acrossTabs = await Promise.all([page, second].map(tab => tab.evaluate(async () => (await import('/src/features/taskWorkbench/filterPreferences.ts')).initializeWorkbenchFilters('across-tabs'))));
  assert.deepEqual(acrossTabs[0], acrossTabs[1]);
  assert.equal(acrossTabs[0].locked, false);
  record('4 interrupted concurrent migration retains all old boards and ignores later v6 writes', migration);

  await select.selectOption('A');
  await select.selectOption('B');
  await page.evaluate(() => {
    window.__dev039SetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) { if (key.startsWith('projed-workbench-')) throw new Error('fixture quota'); window.__dev039SetItem.call(this, key, value); };
  });
  const search = page.locator('[data-task-workbench-filter-panel="true"] input[aria-label="搜尋任務名稱"]');
  await search.fill('new-draft');
  await page.getByRole('button', { name: '重試', exact: true }).waitFor();
  assert.equal(await search.inputValue(), 'new-draft');
  await page.evaluate(() => { Storage.prototype.setItem = window.__dev039SetItem; });
  await page.getByRole('button', { name: '重試', exact: true }).click();
  assert.equal(await page.evaluate(async () => (await import('/src/features/taskWorkbench/filterPreferences.ts')).readWorkbenchFilters('local-test-user').filtersByBoardId.B.keyword), 'new-draft');
  await page.evaluate(async () => {
    const undo = (await import('/src/store/useUndoStore.ts')).default.getState();
    const command = undo.undoStack.at(-1);
    if (!command) throw new Error('missing UI filter undo');
    await command.undo();
    window.__dev039UndoCommand = command;
    await command.redo();
    const auth = (await import('/src/store/useAuthStore.ts')).default;
    const user = auth.getState().user;
    const prefs = await import('/src/features/taskWorkbench/filterPreferences.ts');
    const before = prefs.readWorkbenchFilters(user.uid);
    const writes = [];
    const nativeSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('projed-workbench-') && key.includes(`:account:${user.uid}`)) writes.push(key);
      return nativeSet.call(this, key, value);
    };
    auth.setState({ user: { ...user, uid: 'other-account', id: 'other-account' } });
    await command.undo();
    Storage.prototype.setItem = nativeSet;
    if (writes.length) throw new Error(`stale undo wrote ${JSON.stringify(writes)}`);
    const after = prefs.readWorkbenchFilters(user.uid);
    window.__dev039AccountComparison = { before, after };
    auth.setState({ user });
  });
  const accountComparison = await page.evaluate(() => window.__dev039AccountComparison);
  assert.deepEqual(accountComparison.before, accountComparison.after);
  assert.equal(await page.evaluate(async () => (await import('/src/features/taskWorkbench/filterPreferences.ts')).readWorkbenchFilters('local-test-user').filtersByBoardId.A.keyword), 'todo');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-task-workbench-filter-toggle="true"]').waitFor();
  if (!(await page.locator('[data-task-workbench-board-select="true"]').count())) await toggle.click();
  await page.waitForFunction(() => document.querySelector('[data-task-workbench-board-select="true"]')?.value === 'B');
  assert.equal(await search.inputValue(), 'new-draft');
  const other = await page.evaluate(async () => (await import('/src/features/taskWorkbench/filterPreferences.ts')).initializeWorkbenchFilters('other-account'));
  assert.deepEqual(other.filtersByBoardId, {});
  record('5 failed save retains editable draft, retry persists, account data is isolated', other);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: 'output/dev039-filter-persistence.png' });
} catch (error) {
  console.error(error);
  console.error(await activePage?.locator('body').innerText().catch(() => 'page unavailable'));
  throw error;
} finally {
  fs.mkdirSync('output', { recursive: true });
  fs.writeFileSync('output/dev039-filter-persistence.json', JSON.stringify({ results }, null, 2));
  await browser?.close();
  await server.close();
}
