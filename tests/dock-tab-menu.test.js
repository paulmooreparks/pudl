const { launch, ROOT } = require('./lib');
const assert = require('assert/strict');
(async () => {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  for (const rtl of [false, true]) {
    await page.goto(ROOT + '/tests/fixtures/split-docks.html');
    await page.waitForSelector('[data-win="e"]');
    await page.evaluate(rtl => {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      for (const k of ['a', 'b', 'c', 'd', 'e']) pudlWindows.dock(k, 'right');
      pudlWindows.dockMode('right', 'open');
    }, rtl);
    // Reserve a classic scrollbar's space even on overlay-scrollbar engines.
    await page.addStyleTag({ content: '.win-dock-tablist { padding-bottom: 15px; box-sizing: border-box; } .win-dock-entry { min-width: 120px; }' });
    await page.waitForFunction(() => { const list=document.querySelector('[data-dock-edge="right"] .win-dock-tablist');return list.scrollWidth > list.clientWidth + 1; });
    assert.ok(await page.locator('[data-dock-edge="right"] .win-dock-tablist').evaluate(list => list.scrollWidth > list.clientWidth + 1), 'public tab minimum width establishes real overflow');
    await page.locator('[data-dock-key="a"]').click();
    await page.waitForFunction(() => !document.querySelector('[data-dock-menu="a"]').hidden);
    const active = await page.locator('[data-dock-menu="a"]').boundingBox();
    const strip = await page.locator('[data-dock-edge="right"] .win-dock-tablist').boundingBox();
    assert.ok(active.y >= strip.y && active.y + active.height <= strip.y + strip.height, 'active menu stays visible with scrollbar space');
    /* A tab partly scrolled off the strip's start has no menu button, so a
       caret never stands alone at the strip's edge (0.97.7); a whole tab
       keeps its own. */
    await page.locator('[data-dock-edge="right"] .win-dock-tablist').evaluate(e => {
      const trace = window.__dockMenuDiagnostic = { before: e.scrollLeft, events: [] };
      e.addEventListener('scroll', () => trace.events.push({ time: performance.now(), offset: e.scrollLeft }));
      const requested = getComputedStyle(e).direction === 'rtl' ? -35 : 35;
      e.scrollLeft = requested;
      trace.requested = requested;
      trace.afterAssignment = e.scrollLeft;
    });
    try {
      await page.waitForFunction(() => document.querySelector('[data-dock-menu="a"]').hidden);
    } catch (error) {
      try {
        const geometry = await page.evaluate(() => {
          const group = document.querySelector('[data-dock-edge="right"]');
          const list = group.querySelector('.win-dock-tablist');
          const rect = node => node && node.getBoundingClientRect().toJSON();
          const menu = key => {
            const button = group.querySelector('[data-dock-menu="' + key + '"]');
            return button && { hidden: button.hidden, display: getComputedStyle(button).display, visibility: getComputedStyle(button).visibility, rect: rect(button) };
          };
          return {
            direction: getComputedStyle(list).direction,
            scrollLeft: list.scrollLeft, scrollWidth: list.scrollWidth, clientWidth: list.clientWidth,
            scrollTop: list.scrollTop, scrollHeight: list.scrollHeight, clientHeight: list.clientHeight,
            strip: rect(list), group: rect(group), selected: group.getAttribute('data-dock-selected'),
            entryA: rect(list.querySelector('[data-dock-entry="a"]')),
            entryB: rect(list.querySelector('[data-dock-entry="b"]')),
            menuA: menu('a'), menuB: menu('b'), trace: window.__dockMenuDiagnostic
          };
        });
        console.error('DOCK_MENU_FAILURE_GEOMETRY ' + JSON.stringify({ rtl, geometry }));
      } catch (captureError) {
        console.error('DOCK_MENU_CAPTURE_ERROR', captureError);
      }
      throw error;
    }
    assert.ok(!(await page.locator('[data-dock-menu="a"]').isVisible()), 'partly clipped tab hides its menu button');
    await page.waitForFunction(() => !document.querySelector('[data-dock-menu="b"]').hidden);
    assert.ok(await page.locator('[data-dock-menu="b"]').isVisible(), 'a whole tab keeps its menu button');
    for (const key of ['b', 'c']) {
      await page.locator('[data-dock-entry="' + key + '"]').scrollIntoViewIfNeeded();
      await page.locator('[data-dock-menu="' + key + '"]').click();
      await page.waitForSelector('#win-menu-' + key + ':popover-open:not(.placing)');
      const menu = await page.locator('#win-menu-' + key).boundingBox();
      const button = await page.locator('[data-dock-menu="' + key + '"]').boundingBox();
      assert.ok(button && menu.x + menu.width >= button.x && menu.x <= button.x + button.width, 'menu stays anchored after selecting another tab');
      await page.keyboard.press('Escape');
    }
    await page.locator('[data-dock-key="b"]').click({ button: 'right' });
    await page.waitForSelector('.context-menu:popover-open');
    assert.ok(await page.locator('.context-menu:popover-open').innerText().then(t => t.includes('Close')), 'right-click offers window commands');
    assert.equal(await page.locator('[data-dock-key="c"]').getAttribute('aria-selected'), 'true', 'right-click does not change selection');
    await page.keyboard.press('Escape');
    await page.locator('[data-dock-key="a"]').focus();
    await page.keyboard.press('Shift+F10');
    await page.waitForSelector('#win-menu-a:popover-open:not(.placing)');
    await page.keyboard.press('Escape');
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
