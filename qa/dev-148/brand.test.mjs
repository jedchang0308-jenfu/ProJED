import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCalendarIcs } from '../../server/calendarIcs.ts';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

test('PWA update retains automatic and manual legacy destination', () => {
  const bridge = read('public/pwa-update-bridge.html');
  assert.match(bridge, /<title>開啟 ProJet<\/title>/);
  assert.ok(bridge.includes('正在開啟 ProJet'));
  for (const prefix of ['0;url=', 'href="']) {
    assert.ok(bridge.includes(prefix + 'https://projed-cc78d.web.app/"'));
  }
});

test('calendar preserves user content, task link and event identity', () => {
  const input = {
    subscriptionId: 'sub', name: 'ProJED user text',
    tasks: [{ id: 't', legacyTaskId: 'old', projectId: 'b', tenantId: 'w',
      title: 'ProJED user text', assigneeIds: [], status: 'open', endDate: '2026-12-17' }],
    dateTypesByProjectId: new Map([['b', ['due_date']]]),
    tenantNameById: new Map(), projectNameById: new Map(),
    workspaceRefById: new Map(), boardRefById: new Map(), memberLabelById: new Map(),
    appBaseUrl: 'https://projed.example/'
  };
  const ics = buildCalendarIcs(input).replace(/\r\n /g, '');
  const url = 'https://projed.example/?modal=tasknode&wsId=w&boardId=b&itemId=old';
  for (const line of ['UID:t-due_date-sub@projed', 'X-PROJED-TASK-ID:t',
    'SUMMARY:[到期] ProJet - ProJED user text', 'URL:' + url]) {
    assert.ok(ics.split('\r\n').includes(line), line);
  }
  assert.ok(ics.includes('ProJet: ' + url));
  input.tenantNameById.set('w', 'ProJED team');
  assert.ok(buildCalendarIcs(input).includes('ProJED team'));
});

test('AI descriptions, login errors and local fixtures use current brand', () => {
  for (const file of ['aiHttp', 'aiNativeSchemas', 'appSessionService', 'identityConsumer',
    'platformHandoff', 'platformIdentityVerifier', 'platformPrincipalState']) {
    assert.doesNotMatch(read('server/' + file + '.ts'), /\bProJED\b/, file);
  }
  assert.ok(read('scripts/local-host/browser.mjs').includes('ProJet 本機開發'));
  assert.ok(read('src/utils/localTestEnvironment.ts').includes('ProJet 品質驗證測試看板'));
});
