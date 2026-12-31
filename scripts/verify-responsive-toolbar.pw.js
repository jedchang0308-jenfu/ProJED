// Run against an isolated, signed-in test board in both touch and desktop contexts.
// The caller owns the page. Never run against a real user's board.
async (page) => {
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const mobile = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const hit = locator => mobile ? locator.tap() : locator.click();
  const menu = page.locator('[data-app-more-menu] > summary');
  const panel = page.locator('[data-app-more-menu-panel]');
  const board = page.locator('[data-board-switcher]');
  const pet = page.locator('.jf-agent iframe');
  const paired = await page.evaluate(() => location.port === '1040');
  const petDocument = paired ? await page.frameLocator('.jf-agent iframe').locator('svg image').first()
    .evaluate(() => performance.timeOrigin, undefined, { timeout: 30000 }) : null;
  const widths = mobile ? [280, 300, 320, 340, 360, 390, 412, 639, 640, 641, 768, 984, 1024, 320, 390] : [641, 1024, 1440];
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 280 ? 480 : 760 });
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-board-switcher]');
      return b && b.getBoundingClientRect().width >= 100;
    }, null, {timeout: 3000});
    await page.waitForTimeout(300);
    if (paired) {
      check(await pet.getAttribute('scrolling') === 'no', 'Pet scrollbars enabled');
      const stamp = await page.frameLocator('.jf-agent iframe').locator('html').evaluate(() => performance.timeOrigin);
      check(stamp === petDocument, 'Pet document reloaded at ' + width);
      if (width === 320 || width >= 390) check(await pet.isVisible() === (width >= 390), 'Pet visibility at ' + width);
    }
    const history = page.locator('[data-app-topbar] [data-history-actions]');
    check(await history.count() === 1 && (await history.isVisible()) === !mobile, 'Unexpected undo/redo visibility at ' + width);
    const metrics = await page.evaluate(() => {
      const nav = document.querySelector('[data-app-topbar]');
      const rects = [...nav.querySelectorAll('button,summary,a')].map(el => el.getBoundingClientRect()).filter(r => r.width);
      return {
        min: Math.min(...rects.map(r => Math.min(r.width,r.height))),
        fits: rects.every((r,i) => r.left >= 0 && r.right <= document.documentElement.clientWidth && (!i || rects[i-1].right <= r.left + 0.5)),
        board: nav.querySelector('[data-board-switcher]').getBoundingClientRect().width,
        moreRight: document.documentElement.clientWidth - nav.querySelector('summary').getBoundingClientRect().right
      };
    });
    console.log(width, metrics);
    check(metrics.board >= 100 && metrics.fits && metrics.moreRight <= 16, 'Toolbar collision at ' + width);
    if (mobile) check(metrics.min >= 44, 'Small tap target at ' + width);
    check(await page.locator('nav .jf-account,nav [data-ai-analysis-open]').count() === 0, 'Duplicate account or AI');
    if (width === 280) {
      await hit(menu);
      await hit(panel.locator('#filter-menu-trigger'));
      await hit(page.getByRole('button', { name: '關閉篩選' }));
      await hit(menu);
    }
    const before = await board.getAttribute('aria-expanded');
    check(before === 'false', 'Start with the board list closed');
    await hit(board);
    await page.waitForFunction(old => document.querySelector('[data-board-switcher]').getAttribute('aria-expanded') !== old, before, {timeout:2000});
    await hit(page.locator('[data-sidebar-collapse-toggle]'));
    await hit(menu);
    await panel.waitFor({state:'visible'});
    if (paired) check(await page.getByRole('link', {name:'我的 AI 代理人'}).count() === 1, 'Expected one agent link');
    check(await panel.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.left >= 8 && r.right <= document.documentElement.clientWidth - 8 && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth;
    }), 'Clipped panel at ' + width);
    await hit(panel.getByRole('button', {name:'個人檔案'}));
    check(await panel.locator('[aria-expanded=true]').count() > 0, 'Profile did not expand');
    await panel.locator('[data-app-more-sign-out]').scrollIntoViewIfNeeded();
    await page.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
  }
};
