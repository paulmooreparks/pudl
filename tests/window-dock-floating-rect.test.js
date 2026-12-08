'use strict';

const assert = require('node:assert/strict');
const { launch, ROOT, out, settled, resize } = require('./lib');
const { finishRegression } = require('./regression-cleanup');

const FIX = ROOT + '/tests/fixtures/floating-window-defects.html';

function closeTo(actual, expected, tol, label) {
  assert.ok(Math.abs(actual - expected) <= tol, label + ': expected ' + expected + ', got ' + actual);
}

function assertRect(actual, expected, tol, label) {
  closeTo(actual.x, expected.x, tol, label + ' x');
  closeTo(actual.y, expected.y, tol, label + ' y');
  closeTo(actual.w, expected.w, tol, label + ' w');
  closeTo(actual.h, expected.h, tol, label + ' h');
}

(async () => {
  const browser = await launch();
  const errors = [];
  let page, primary;

  try {
    page = await browser.newPage({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 1 });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if ((m.type() === 'error' || m.type() === 'warning') && !/favicon|404/.test(m.text())) errors.push(m.text());
    });

    const rectOf = key => page.evaluate(k => {
      const r = document.querySelector('.win[data-win="' + k + '"]').getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    }, key);

    // 1. Shared docks at 25% each: preserve rect across rail/open/close/reopen.
    await page.goto(FIX + '?shared=1&open=left-panel,right-panel,notes&top=notes' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.notes=floating:0.1,0.12,0.8,0.56');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 3);
    await settled(page);

    const baseline = await rectOf('notes');
    assertRect(baseline, { x: 510, y: 120, w: 680, h: 560 }, 1, 'shared baseline');

    await page.evaluate(() => { pudlWindows.dockMode('left', 'rail'); pudlWindows.dockMode('right', 'rail'); });
    await settled(page);
    assertRect(await rectOf('notes'), baseline, 1, 'shared both docks minimized to rails');

    await page.evaluate(() => { pudlWindows.dockMode('left', 'auto'); pudlWindows.dockMode('right', 'auto'); });
    await settled(page);
    assertRect(await rectOf('notes'), baseline, 1, 'shared both docks expanded again');

    await page.evaluate(() => { pudlWindows.close('left-panel'); pudlWindows.close('right-panel'); });
    await settled(page);
    assertRect(await rectOf('notes'), baseline, 1, 'shared both docks closed');

    await page.evaluate(async () => {
      await pudlWindows.open('left-panel');
      await pudlWindows.open('right-panel');
      pudlWindows.raise('notes');
    });
    await settled(page);
    assertRect(await rectOf('notes'), baseline, 1, 'shared both docks reopened');
    console.log('PASS shared 25% side docks preserve floating rect across minimize, expand, close and reopen');

    // 2. Unshared docks at 25% each: preserve rect across collapse, expand, close and reopen.
    await page.goto(FIX + '?open=left-panel,right-panel,notes&top=notes' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.notes=floating:0.1,0.12,0.8,0.56');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 3);
    await settled(page);

    const unsharedBase = await rectOf('notes');
    assertRect(unsharedBase, { x: 510, y: 120, w: 680, h: 560 }, 1, 'unshared baseline');

    await page.click('.win[data-win="left-panel"] [data-win-action="minimize"]');
    await page.click('.win[data-win="right-panel"] [data-win-action="minimize"]');
    await settled(page);
    assertRect(await rectOf('notes'), unsharedBase, 1, 'unshared both docks collapsed');

    await page.click('.win[data-win="left-panel"] [data-win-action="minimize"]');
    await page.click('.win[data-win="right-panel"] [data-win-action="minimize"]');
    await settled(page);
    assertRect(await rectOf('notes'), unsharedBase, 1, 'unshared both docks expanded');

    await page.click('.win[data-win="left-panel"] [data-win-action="close"]');
    await page.click('.win[data-win="right-panel"] [data-win-action="close"]');
    await settled(page);
    assertRect(await rectOf('notes'), unsharedBase, 1, 'unshared both docks closed');
    console.log('PASS unshared 25% side docks preserve floating rect across collapse, expand and close');

    // 3. Minimal translation when size fits but position overlaps an opened dock.
    await page.goto(FIX + '?shared=1&open=notes&top=notes&p.notes=floating:' +
      (180 / 1700).toFixed(6) + ',0.12,' + (520 / 1700).toFixed(6) + ',0.5');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    assertRect(await rectOf('notes'), { x: 180, y: 120, w: 520, h: 500 }, 1, 'left translation initial');

    await page.evaluate(async () => { await pudlWindows.open('left-panel'); pudlWindows.raise('notes'); });
    await settled(page);
    assertRect(await rectOf('notes'), { x: 425, y: 120, w: 520, h: 500 }, 1, 'left dock translates minimally');

    await page.goto(FIX + '?shared=1&open=notes&top=notes&p.notes=floating:' +
      (1000 / 1700).toFixed(6) + ',0.12,' + (520 / 1700).toFixed(6) + ',0.5');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    await page.evaluate(async () => { await pudlWindows.open('right-panel'); pudlWindows.raise('notes'); });
    await settled(page);
    assertRect(await rectOf('notes'), { x: 755, y: 120, w: 520, h: 500 }, 1, 'right dock translates minimally');
    console.log('PASS minimal translation preserves size and perpendicular coordinates');

    // 4. Shrink only dimensions that cannot fit (horizontal overflow preserves height/top; vertical preserves width/left).
    await page.goto(FIX + '?shared=1&open=notes&top=notes&p.notes=floating:' +
      (300 / 1700).toFixed(6) + ',0.12,' + (1100 / 1700).toFixed(6) + ',0.5');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    await page.evaluate(async () => {
      await pudlWindows.open('left-panel');
      await pudlWindows.open('right-panel');
      pudlWindows.raise('notes');
    });
    await settled(page);
    assertRect(await rectOf('notes'), { x: 425, y: 120, w: 850, h: 500 }, 1, 'horizontal overflow shrinks width only');

    await page.goto(FIX + '?shared=1&open=notes&top=notes&p.notes=floating:0.3,0.08,' +
      (600 / 1700).toFixed(6) + ',0.86');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 1);
    await settled(page);
    await page.evaluate(async () => {
      await pudlWindows.open('top-panel');
      await pudlWindows.open('bottom-panel');
      pudlWindows.raise('notes');
    });
    await settled(page);
    assertRect(await rectOf('notes'), { x: 510, y: 250, w: 600, h: 500 }, 1, 'vertical overflow shrinks height only');
    console.log('PASS overflowing dock dimensions shrink independently without altering fitting axes');

    // 5. Preserve authored/restored initial placements and existing host-resize behavior.
    await page.goto(FIX + '?shared=1&open=left-panel,right-panel,notes&top=notes' +
      '&p.left-panel=dock-left:0.06,0.05,0.55,0.65,0.25' +
      '&p.right-panel=dock-right:0.06,0.05,0.55,0.65,0.25' +
      '&p.notes=floating:0.1,0.12,0.8,0.56');
    await page.waitForFunction(() => document.querySelectorAll('.win').length === 3);
    await settled(page);
    const beforeHostResize = await page.evaluate(() => JSON.stringify(pudlWindows.state().place));
    await resize(page, { width: 800, height: 700 });
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-dock-rail]').length), 2);
    assert.equal(await page.evaluate(() => JSON.stringify(pudlWindows.state().place)), beforeHostResize, 'host resize to narrow leaves canonical placements unchanged');
    await resize(page, { width: 1700, height: 1000 });
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-dock-rail]').length), 0);
    assert.equal(await page.evaluate(() => JSON.stringify(pudlWindows.state().place)), beforeHostResize, 'host resize back to wide restores original placements');
    assertRect(await rectOf('notes'), { x: 510, y: 120, w: 680, h: 560 }, 1, 'host resize round trip');
    console.log('PASS authored/restored placements and host-resize behavior remain intact');

    assert.deepEqual(errors, []);
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    await finishRegression(primary, [
      ['screenshot', async () => { if (page) await page.screenshot({ path: out('window-dock-floating-rect.png') }); }],
      ['browser', () => browser.close()]
    ]);
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
