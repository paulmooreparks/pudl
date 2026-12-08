'use strict';

const assert = require('node:assert/strict');
const { launch, ROOT, out, settled } = require('./lib');
const { finishRegression } = require('./regression-cleanup');

const FIX = ROOT + '/tests/fixtures/floating-window-defects.html';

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

    await page.goto(FIX);
    await page.waitForFunction(() => window.pudlWindows);
    await page.evaluate(async () => {
      for (let i = 1; i <= 6; i++) await pudlWindows.open('w' + i);
    });
    await settled(page);

    const snapshot = await page.evaluate(() => {
      const state = pudlWindows.state();
      const rects = {};
      const titles = {};
      for (let i = 1; i <= 6; i++) {
        const key = 'w' + i;
        const win = document.querySelector('.win[data-win="' + key + '"]');
        const r = win.getBoundingClientRect();
        const t = win.querySelector('.win-head').getBoundingClientRect();
        rects[key] = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) };
        titles[key] = { top: Math.round(t.top), bottom: Math.round(t.bottom) };
      }
      return { place: state.place, rects, titles };
    });

    // Prior windows keep 4% cascade steps (40px at 1000px height) and cap at 0.90 - y.
    const expectedH = [0.75, 0.75, 0.75, 0.73, 0.69, 0.65];
    for (let i = 0; i < 6; i++) {
      const key = 'w' + (i + 1);
      const p = snapshot.place[key];
      const expectedY = Math.round((0.05 + i * 0.04) * 1000) / 1000;
      const expectedX = Math.round((0.06 + i * 0.04) * 1000) / 1000;
      assert.ok(Math.abs(p.x - expectedX) < 1e-6, key + ' x=' + p.x);
      assert.ok(Math.abs(p.y - expectedY) < 1e-6, key + ' y=' + p.y);
      assert.ok(Math.abs(p.w - 0.55) < 1e-6, key + ' w=' + p.w);
      assert.ok(Math.abs(p.h - expectedH[i]) < 1e-6, key + ' h=' + p.h);
      if (i > 0) {
        const prevKey = 'w' + i;
        assert.equal(snapshot.rects[key].y - snapshot.rects[prevKey].y, 40, '40px cascade vertical step between ' + prevKey + ' and ' + key);
      }
    }

    assert.deepEqual(snapshot.rects.w6, { x: 442, y: 250, w: 935, h: 650, bottom: 900 });
    await page.screenshot({ path: out('window-cascade-initial.png') });
    console.log('PASS sixth cascade slot leaves 100px downward travel while preserving 4% steps and prior windows');

    // Actual south-handle resize grows w6 downward into the remaining 100px space.
    const handle = await page.locator('.win[data-win="w6"] > .win-rh[data-edge="s"]').boundingBox();
    const cx = handle.x + handle.width / 2;
    const cy = handle.y + handle.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy + 70, { steps: 8 });
    await page.mouse.up();
    await settled(page);

    const resized = await page.evaluate(() => {
      const r = document.querySelector('.win[data-win="w6"]').getBoundingClientRect();
      return {
        rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) },
        place: pudlWindows.state().place.w6,
        search: decodeURIComponent(location.search)
      };
    });

    assert.equal(resized.rect.y, 250);
    assert.ok(Math.abs(resized.rect.h - 720) <= 2, 'actual south-handle growth h=' + resized.rect.h);
    assert.ok(Math.abs(resized.rect.bottom - 970) <= 2, 'bottom grew to ' + resized.rect.bottom);
    assert.ok(resized.place.h >= 0.718 && resized.place.h <= 0.722, 'committed placement h=' + resized.place.h);
    assert.ok(/p\.w6=floating:0\.26,0\.25,0\.55,0\.72/.test(resized.search), resized.search);
    await page.screenshot({ path: out('window-cascade-south-resize.png') });
    console.log('PASS south resize handle grows sixth cascade window from 650px to ' + resized.rect.h + 'px');

    // Authored placements remain unaffected.
    await page.evaluate(() => pudlWindows.open('authored'));
    await settled(page);
    const authored = await page.evaluate(() => pudlWindows.state().place.authored);
    assert.deepEqual(authored, { mode: 'floating', x: 0.12, y: 0.15, w: 0.4, h: 0.5 });
    console.log('PASS authored initial placement stays exact');

    assert.deepEqual(errors, []);
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    await finishRegression(primary, [
      ['browser', () => browser.close()]
    ]);
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
