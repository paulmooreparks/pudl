const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch, ROOT, out, settled } = require('./lib');

(async () => {
  const browser = await launch();
  const result = { checks: [], cleanup: [] };
  let page, primary;
  try {
    page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.context().tracing.start({ screenshots: true, snapshots: true, sources: true });
    await page.goto(ROOT + '/tests/fixtures/activation-room.html');
    await page.waitForFunction(() => window.pudlWindows && pudlWindows.state().top === 'setup');
    await settled(page);
    const read = () => page.evaluate(() => {
      const el = document.getElementById('request-row'), r = el.getBoundingClientRect();
      return { top: pudlWindows.state().top, row: r.toJSON(), selected: !!window.selected,
        rails: Array.from(document.querySelectorAll('[data-dock-rail]')).map(x => x.dataset.dockEdge) };
    });
    const before = await read();
    const point = { x: before.row.x + before.row.width / 2, y: before.row.y + before.row.height / 2 };
    const hit = await page.evaluate(point => document.elementFromPoint(point.x, point.y).id, point);
    await page.screenshot({ path: out('activation-before.png') });
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    const pressed = await read();
    await page.screenshot({ path: out('activation-pressed.png') });
    await page.mouse.up();
    const released = await read();
    const stationary = before.row.x === pressed.row.x && before.row.y === pressed.row.y && before.row.width === pressed.row.width && before.row.height === pressed.row.height;
    Object.assign(result, { hit, point, before, pressed, released, stationary });
    for (const [name, ok] of [['the initial press targets the exposed request button', hit === 'request-row'],
      ['the request stays stationary through the press', stationary], ['the first release activates the request', released.selected]]) {
      result.checks.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name);
    }
    assert.ok(result.checks.every(check => check.ok), 'native activation preserves the initial target and first click');
    const reset = async () => {
      await page.goto(ROOT + '/tests/fixtures/activation-room.html');
      await page.waitForFunction(() => window.pudlWindows && pudlWindows.state().top === 'setup');
      await settled(page);
      await page.evaluate(() => {
        document.querySelector('[data-win="requests"] .win-body').insertAdjacentHTML('beforeend',
          '<label id="request-label" for="request-input">Request name</label><input id="request-input"><input id="request-other">');
        document.querySelector('[data-win="left"] .win-body').insertAdjacentHTML('beforeend', '<input id="left-input">');
      });
    };
    const top = () => page.evaluate(() => pudlWindows.state().top);
    const focus = id => page.evaluate(id => document.getElementById(id).focus(), id);
    const press = async () => {
      const r = await page.locator('#request-row').boundingBox();
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await page.mouse.down();
    };
    const outside = async () => { await page.mouse.move(1438, 998); await page.mouse.up(); };
    const check = async (name, run) => {
      await reset();
      try { await run(); result.checks.push({ name, ok: true }); console.log('PASS ' + name); }
      catch (error) { result.checks.push({ name, ok: false, error: String(error) }); throw error; }
    };
    await check('same-window held focus stays pending and outside release retires it', async () => {
      await press(); await focus('request-other');
      assert.equal(await top(), 'setup');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'request-other');
      await outside();
      assert.equal(await top(), 'requests');
      assert.equal(await page.evaluate(() => !!window.selected), false);
      await focus('request-input'); assert.equal(await top(), 'requests');
    });
    await check('omitted click delivery leaves subsequent same-window focus active', async () => {
      await page.evaluate(() => document.addEventListener('click', e => e.stopImmediatePropagation(), { capture: true, once: true }));
      await press(); await page.mouse.up();
      assert.equal(await top(), 'requests');
      assert.equal(await page.evaluate(() => !!window.selected), false);
      await focus('request-other'); assert.equal(await top(), 'requests');
    });
    await check('other-window focus while held raises that window', async () => {
      await press(); await focus('left-input');
      assert.equal(await top(), 'left'); await outside();
    });
    await check('real text drag-selection fronts Requests on release', async () => {
      await page.evaluate(() => {
        const text = document.createElement('span'); text.id = 'select-text';
        text.textContent = 'Invented request text for native selection';
        text.style.cssText = 'display:block;width:320px;user-select:text';
        document.getElementById('request-row').after(text);
      });
      const r = await page.locator('#select-text').boundingBox();
      await page.mouse.move(r.x + 2, r.y + r.height / 2); await page.mouse.down();
      await page.mouse.move(r.x + 180, r.y + r.height / 2, { steps: 8 });
      assert.equal(await top(), 'setup');
      assert.ok(await page.evaluate(() => getSelection().toString().length > 0));
      await page.mouse.up(); assert.equal(await top(), 'requests');
      assert.ok(await page.evaluate(() => getSelection().toString().length > 0));
    });
    await check('captured scrollbar-style drag fronts without click delivery', async () => {
      await page.evaluate(() => {
        const thumb = document.createElement('div'); thumb.id = 'scroll-thumb';
        thumb.style.cssText = 'width:24px;height:48px;background:gray;touch-action:none';
        thumb.addEventListener('pointerdown', e => thumb.setPointerCapture(e.pointerId));
        thumb.addEventListener('pointermove', e => { if (e.buttons) thumb.dataset.dragged = 'true'; });
        document.getElementById('request-row').after(thumb);
        document.addEventListener('click', e => e.stopImmediatePropagation(), { capture: true, once: true });
      });
      const r = await page.locator('#scroll-thumb').boundingBox();
      await page.mouse.move(r.x + 12, r.y + 24); await page.mouse.down();
      await page.mouse.move(r.x + 12, r.y + 100, { steps: 5 });
      assert.equal(await top(), 'setup');
      assert.equal(await page.locator('#scroll-thumb').getAttribute('data-dragged'), 'true');
      await page.mouse.up(); assert.equal(await top(), 'requests');
      assert.equal(await page.evaluate(() => !!window.selected), false);
    });
    await check('matching synthetic pointer cancellation retires held policy', async () => {
      await page.evaluate(() => document.addEventListener('pointerdown', e => { window.pressId = e.pointerId; }, { once: true }));
      await press();
      await page.evaluate(() => document.getElementById('request-row').dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: window.pressId })));
      assert.equal(await top(), 'requests');
      await focus('request-other'); assert.equal(await top(), 'requests'); await outside();
    });
    await check('pressed target detachment retires held policy', async () => {
      await press(); await page.evaluate(() => document.getElementById('request-row').remove());
      await focus('request-other'); assert.equal(await top(), 'requests'); await outside();
    });
    await check('layer detachment and reattachment retire held policy', async () => {
      await press();
      await page.evaluate(async () => {
        const layer = document.querySelector('[data-win-layer]'), host = layer.parentNode;
        layer.remove(); await Promise.resolve(); host.appendChild(layer);
      });
      await focus('request-other'); assert.equal(await top(), 'requests'); await outside();
    });
    await check('native label activation retains input focus and raises Requests', async () => {
      await page.locator('#request-label').click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'request-input');
      assert.equal(await top(), 'requests');
    });
    await check('title drag still raises immediately and Escape cancels placement', async () => {
      const before = await page.evaluate(() => pudlWindows.state().place.requests);
      const r = await page.locator('[data-win="requests"] .win-title').boundingBox();
      await page.mouse.move(r.x + 10, r.y + 5); await page.mouse.down();
      assert.equal(await top(), 'requests');
      await page.mouse.move(r.x + 70, r.y + 65, { steps: 3 });
      await page.keyboard.press('Escape'); await page.mouse.up();
      assert.deepEqual(await page.evaluate(() => pudlWindows.state().place.requests), before);
      assert.equal(await page.evaluate(() => !!window.selected), false);
    });
  } catch (error) { primary = error; result.error = String(error.stack || error); }
  finally {
    for (const [name, run] of [['screenshot', () => page && page.screenshot({ path: out('activation-final.png') })],
      ['trace', () => page && page.context().tracing.stop({ path: out('activation-trace.zip') })], ['browser', () => browser.close()]]) {
      try { await run(); result.cleanup.push({ name, ok: true }); }
      catch (error) { result.cleanup.push({ name, ok: false, error: String(error) }); primary ||= error; }
    }
    try { fs.writeFileSync(out('activation-room.json'), JSON.stringify(result, null, 2)); }
    catch (error) { console.error('Report failure', error, result); primary ||= error; }
  }
  if (primary) throw primary;
})().catch(error => { console.error(error); process.exitCode = 1; });
