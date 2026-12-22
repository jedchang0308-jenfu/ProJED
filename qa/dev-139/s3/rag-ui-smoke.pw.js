/* eslint-disable */
async (page) => {
  const baseUrl = new URL(page.url()).origin;
  const ragPath = '/api/v1/workspaces/ws-b/rag:query';
  const calls = [];
  const external = [];
  const pageErrors = [];
  const authResponses = [];
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    const category = /^\/api\/v1\/(session|scope-revisions|workspaces)(?:\/|$)/.exec(path)?.[1];
    if (category && response.request().method() === 'GET') {
      authResponses.push(category + '=' + response.status());
      if (authResponses.length > 12) authResponses.shift();
    }
  });
  // The board loads a public holiday calendar independently of the assistant.
  // Serve only that fixed, read-only URL locally and still catch every other fetch.
  const publicCalendar = /^https:\/\/cdn\.jsdelivr\.net\/gh\/ruyut\/TaiwanCalendar\/data\/(\d{4})\.json$/;
  await page.route(publicCalendar, async route => {
    const request = route.request();
    if (request.method() !== 'GET' || request.postData()) throw new Error('Unexpected public calendar request');
    const year = new URL(request.url()).pathname.slice(-9, -5);
    await route.fulfill({ json: [{ date: year + '0101', isHoliday: true }] });
  });
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === ragPath) calls.push(request);
    if (['https:', 'http:'].includes(url.protocol) && url.origin !== baseUrl
      && !publicCalendar.test(request.url()) && ['fetch', 'xhr'].includes(request.resourceType())) external.push(url.origin);
  });
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  let step = 'load real product with isolated Session';
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.context().addCookies([{ name: '__session', value: 'qa-browser', url: `${baseUrl}/` }]);
    await page.evaluate(() => {
      localStorage.setItem('projed-last-ws', 'ws-b');
      localStorage.setItem('projed-last-board', 'board-shared');
      localStorage.setItem('projed-last-view', 'board');
    });
    const [sessionResponse] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/session'),
      page.reload({ waitUntil: 'domcontentloaded' }),
    ]);
    const session = (await sessionResponse.json()).data;
    await page.locator('[data-task-id="shared-parent"]').first().waitFor({ state: 'visible', timeout: 20000 });
    step = 'open the normal AI button';
    const ai = page.getByRole('button', { name: 'AI', exact: true });
    assert(await ai.isEnabled(), 'HTTP backend still disables the normal AI button');
    await ai.click();
    await page.getByRole('heading', { name: '專案智慧助理' }).waitFor({ state: 'visible' });
    assert(calls.length === 0, 'opening the panel dispatched a query');
    const question = 'Synthetic QA: what is the current project status?';
    const input = page.getByPlaceholder('詢問這個專案...');
    await input.fill(question);
    step = 'submit once through real HTTP and receive unqualified provider rejection';
    const [response] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === ragPath),
      page.getByRole('button', { name: '送出', exact: true }).click(),
    ]);
    assert(response.status() === 503, 'unqualified RAG unexpectedly returned a different status');
    assert((await response.json()).error?.code === 'RAG_PROVIDER_UNAVAILABLE', 'RAG did not fail closed at its provider gate');
    await page.getByRole('alert').filter({ hasText: '智慧助理目前尚未開放查詢，問題已保留。' }).waitFor({ state: 'visible' });
    assert(await input.inputValue() === question, 'failed query was lost from the input');
    assert(calls.length === 1, 'manual query was automatically retried');
    const headers = await calls[0].allHeaders();
    assert(headers['x-projed-expected-account-id'] === session.localUserId, 'query lost its authenticated account binding');
    assert(headers['x-projed-expected-context-id'] === session.authContextId, 'query lost its Session binding');
    assert(calls[0].postDataJSON().projectId === 'board-shared', 'query lost its board scope');
    step = 'preserve the controlled state on narrow screen and reopen';
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: '關閉', exact: true }).click();
    await ai.click();
    assert(await input.inputValue() === question, 'closing the panel discarded the retained question');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'RAG overflows the mobile viewport');
    assert(calls.length === 1, 'unexpected RAG query count ' + calls.length);
    assert(external.length === 0, 'unexpected HTTP destinations ' + JSON.stringify(external));
    assert(pageErrors.length === 0, 'unexpected browser errors ' + JSON.stringify(pageErrors));
    await page.screenshot({ path: 'output/playwright/dev-139-rag-ui/unavailable-mobile.png', fullPage: false });
    const login = page.getByRole('button', { name: '目前帳號登入', exact: true });
    // The app may close the session and discard the response body before CDP
    // reads it. Capture the real GET once before returning it to that page.
    const rejections = new Map();
    await page.route(url => url.origin === baseUrl && /^\/api\/v1\/(session$|scope-revisions$|workspaces(?:\/|$))/.test(url.pathname), async route => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch({maxRedirects: 0, maxRetries: 0});
      if ([401, 409].includes(response.status())) {
        rejections.set(route.request(), (await response.json()).error?.code);
      }
      await route.fulfill({response});
    });
    const waitForRejectedRead = (status, code) => page.waitForResponse(reply =>
      reply.status() === status && rejections.get(reply.request()) === code);
    step = 'switch the cookie while the original private panel remains open';
    const switched = waitForRejectedRead(409, 'ACTOR_CHANGED');
    await page.context().addCookies([{ name: '__session', value: 'qa-browser-collaborator', url: `${baseUrl}/` }]);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await switched;
    await login.waitFor();
    assert(!await input.isVisible(), 'old private question still visible after the server rejected the previous actor');
    step = 'use the normal login check for the new actor';
    const [rebound] = await Promise.all([
      page.waitForResponse(reply => new URL(reply.url()).pathname === '/api/v1/session'),
      login.click(),
    ]);
    const newSession = await rebound.json();
    assert(rebound.ok(), 'new Session read returned HTTP ' + rebound.status() + ' ' + (newSession.error?.code ?? ''));
    assert(newSession.data?.localUserId && newSession.data.localUserId !== session.localUserId, 'login did not resolve the other actor');
    await page.locator('nav').waitFor();
    // A focus probe can invalidate the session before the workspace loader
    // sends another GET. Require the real rejection and UI teardown first.
    step = 'lose the new Session cookie and wait for the first rejected read';
    const expired = waitForRejectedRead(401, 'ACTOR_INVALID');
    await page.context().clearCookies({ name: '__session' });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    const rejected = await expired;
    await login.waitFor();
    assert(!await page.locator('nav').isVisible() && !await input.isVisible(), 'private application stayed visible after Session loss');
    // Independently require canonical workspace denial regardless of which
    // request won the race. Never inject a synthetic 401 into the application.
    step = 'confirm server-side workspace denial after loss of the new Session';
    const canonical = await page.request.get(baseUrl + '/api/v1/workspaces', {
      headers: {
        'x-projed-expected-account-id': newSession.data.localUserId,
        'x-projed-expected-context-id': newSession.data.authContextId,
      },
      maxRedirects: 0, maxRetries: 0,
    });
    assert(canonical.status() === 401 && (await canonical.json()).error?.code === 'ACTOR_INVALID',
      'the previous actor still has workspace access after Session loss');
    step = 'reopen the signed-out main entry';
    await page.reload({ waitUntil: 'domcontentloaded' });
    await login.waitFor();
    // A signed-in workbench separately verifies its actor before loading private
    // tasks. A signed-out shell exercises only the application's initial lookup.
    const startupSessionReads = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(entry => new URL(entry.name).pathname === '/api/v1/session').length);
    assert(startupSessionReads === 1, 'signed-out startup looked up the same Session ' + startupSessionReads + ' times');
    const artifact = { result: 'PASS', evidenceLevel: 'DEV139_REAL_HTTP_PRODUCT_RAG_UNQUALIFIED_UI',
      provider: 'NOT_CALLED_UNQUALIFIED', identity: 'ISOLATED_SESSION', queryCount: calls.length,
      status: 503, code: 'RAG_PROVIDER_UNAVAILABLE', questionRetained: true, actorHeadersBound: true, startupSessionReads,
      switchedActorRejected: 409, newActorRebound: true, missingSessionRejected: 401, privateUiClosed: true,
      firstRejectedRead: new URL(rejected.url()).pathname === '/api/v1/session' ? 'session' : 'workspace', workspaceDenied: true,
      viewports: ['1440x900', '390x844'], externalRequests: external.length, pageErrors,
      screenshot: 'output/playwright/dev-139-rag-ui/unavailable-mobile.png' };
    await page.evaluate(value => { window.__DEV139_RAG_UI_ARTIFACT = value; }, artifact);
    return artifact;
  } catch (error) {
    throw new Error(`RAG UI smoke failed at ${step}: ${error instanceof Error ? error.message : String(error)}; recent reads: ${authResponses.join(', ')}`);
  }
}
