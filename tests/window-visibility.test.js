const assert = require('assert/strict');
const fs = require('fs');
const { launch, ROOT, out, settled } = require('./lib');
const { finishRegression } = require('./regression-cleanup');

(async () => {
  const browser = await launch();
  const evidence = [], errors = [];
  let page, primary;
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 850 } });
    await context.tracing.start({ screenshots: true, snapshots: true });
    page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const fixture = ROOT + '/tests/fixtures/window-visibility.html';
    const read = key => page.evaluate(key => pudlWindows.visibility(key), key);
    const ready = async suffix => {
      await page.goto(fixture + (suffix || ''));
      assert.equal(await page.evaluate(async () => (await pudlWindowsReady).status), 'ready');
      await settled(page);
    };
    const setup = async fn => { await page.evaluate(() => fixtureReset()); await page.evaluate(fn); };
    const visible = async (key, expected, label) => {
      const result = await read(key); evidence.push({ label, key, result });
      assert.equal(result.ready, true, label); assert.equal(result.visible, expected, label);
    };
    const eventOnly = async (key, expected) => {
      await page.waitForFunction(({ key, expected }) => visibilityEvents.some(e => e.key === key && e.visible === expected), { key, expected });
      await settled(page);
    };
    const clearEvents = () => page.evaluate(() => { visibilityEvents.length = 0; });

    let release, started;
    const held = new Promise(resolve => { release = resolve; });
    const requested = new Promise(resolve => { started = resolve; });
    await page.route('**/window-visibility-remote.html', async route => {
      started(); await held;
      await route.fulfill({ contentType: 'text/html', body: '<section class="win" data-win="remote"><header class="win-head"><h2 class="win-title">Remote</h2></header><div class="win-body">Restored content</div></section>' });
    });
    await page.goto(fixture + '?pending=1', { waitUntil: 'domcontentloaded' });
    await requested;
    assert.deepEqual(await read('a'), { ready: false, visible: false, revision: 0 });
    assert.equal(await page.evaluate(() => visibilityEvents.length), 0);
    release(); await page.evaluate(() => pudlWindowsReady); await settled(page);
    assert.equal((await read('a')).ready, true);
    console.log('PASS pending initial network restoration has no intermediate visibility baseline');

    await page.goto(fixture + '?pending=1&fail-prepare=1');
    assert.equal(await page.evaluate(async () => (await pudlWindowsReady).status), 'failed');
    assert.deepEqual(await read('a'), { ready: false, visible: false, revision: 0 });
    await page.evaluate(() => { history.replaceState(null, '', '?open=a,b,c,d'); dispatchEvent(new PopStateEvent('popstate')); });
    await page.waitForFunction(() => pudlWindows.visibility('a').ready);
    assert.equal(await page.evaluate(async () => (await pudlWindowsReady).status), 'failed');
    console.log('PASS failed initial restore stays unknown until a later completed restore without resetting initial readiness');

    await page.unroute('**/window-visibility-remote.html');
    let finishLater, beginLater;
    const laterGate = new Promise(resolve => { finishLater = resolve; });
    const laterStarted = new Promise(resolve => { beginLater = resolve; });
    await page.route('**/window-visibility-remote.html', async route => {
      beginLater(); await laterGate;
      await route.fulfill({ contentType: 'text/html', body: '<section class="win" data-win="remote"><header class="win-head"><h2 class="win-title">Later</h2></header><div class="win-body">Later content</div></section>' });
    });
    const beforeLater = await read('a');
    await page.evaluate(() => { pudlWindows.prepare = null; history.replaceState(null, '', '?open=a,b,c,d,remote'); dispatchEvent(new PopStateEvent('popstate')); });
    await laterStarted;
    assert.deepEqual(await read('a'), beforeLater);
    finishLater(); await page.waitForSelector('[data-win="remote"]'); await settled(page);
    assert.ok((await read('a')).revision > beforeLater.revision);
    console.log('PASS an initialized snapshot remains available while a later restore loads');

    await page.unroute('**/window-visibility-remote.html');
    let finishSuperseded, beginSuperseded;
    const supersededGate = new Promise(resolve => { finishSuperseded = resolve; });
    const supersededStarted = new Promise(resolve => { beginSuperseded = resolve; });
    await page.route('**/window-visibility-remote.html', async route => {
      beginSuperseded(); await supersededGate;
      await route.fulfill({ contentType: 'text/html', body: '<section class="win" data-win="remote"><header class="win-head"><h2 class="win-title">Unused</h2></header><div class="win-body">Unused content</div></section>' });
    });
    await page.goto(fixture + '?pending=1', { waitUntil: 'domcontentloaded' }); await supersededStarted;
    assert.equal((await read('a')).ready, false);
    await page.evaluate(() => { history.replaceState(null, '', '?open=a,b,c,d'); dispatchEvent(new PopStateEvent('popstate')); });
    await page.waitForFunction(() => pudlWindows.visibility('a').ready);
    finishSuperseded();
    assert.equal(await page.evaluate(async () => (await pudlWindowsReady).status), 'superseded');
    assert.equal((await read('a')).ready, true);
    console.log('PASS a completed replacement restore establishes visibility without resetting superseded initial readiness');

    await ready('?open=a,b,c,d&min=c');
    const baseline = await page.evaluate(() => visibilityEvents.slice()); evidence.push({ baseline });
    assert.equal(new Set(baseline.map(e => e.key)).size, 4);
    assert.equal(baseline.find(e => e.key === 'c').visible, false);
    assert.ok(baseline.every(e => e.connected && e.targetKey === e.key));
    console.log('PASS initial baseline includes false and dispatches from actual windows');

    await setup(() => { fixtureBox('a', 100, 100, 400, 300); fixtureBox('b', 100, 100, 200, 300); fixtureBox('c', 300, 100, 200, 300); });
    await visible('a', false, 'union of two higher shells covers content');
    await page.evaluate(() => fixtureBox('c', 300.5, 100, 200, 300));
    await visible('a', true, 'fractional gap survives union subtraction');
    await page.evaluate(() => fixtureBox('b', 500, 100, 200, 300));
    await visible('a', true, 'edge contact subtracts no area');
    assert.equal(await page.evaluate(() => pudlWindows.shown('a')), false);
    console.log('PASS union coverage, fractional gaps and existing shown semantics');

    const ordinaryCorner = await page.evaluate(() => CSS.supports('corner-shape', 'superellipse(1)'));
    evidence.push({ ordinaryCorner });
    if (ordinaryCorner) {
      await setup(() => { fixtureBox('a', 100, 100, 200, 200); const b = fixtureBox('b', 100, 100, 200, 200); b.style.cornerShape = 'superellipse(1)'; });
      await visible('a', false, 'documented round computed equivalence supplies opaque coverage');
      await page.evaluate(() => { document.querySelector('[data-win="b"]').style.cornerShape = 'bevel'; });
      await visible('a', true, 'unsupported corner shapes remain conservative');
    }

    await setup(() => {
      const a = fixtureBox('a', 300, 100, 200, 200), wrapper = document.createElement('div');
      wrapper.id = 'containment-clip'; wrapper.style.cssText = 'width:50px;height:50px;overflow:hidden';
      a.before(wrapper); wrapper.appendChild(a);
    });
    await visible('a', true, 'static overflow ancestor outside the containing block does not hide absolute content');
    await page.evaluate(() => { document.querySelector('#containment-clip').style.position = 'relative'; });
    await visible('a', false, 'admitted positioned containing block clips absolute content');
    await page.evaluate(() => { const wrapper = document.querySelector('#containment-clip'), a = wrapper.firstElementChild; wrapper.before(a); wrapper.remove(); });
    await setup(() => {
      const a = fixtureBox('a', 100, 100, 200, 200);
      a.querySelector('.win-body').style.cssText = 'position:fixed;left:400px;top:100px;width:100px;height:100px;background:white';
    });
    await visible('a', true, 'uncertain fixed content outside the shell retains potential exposure');

    await setup(() => {
      const a = fixtureBox('a', 100, 100, 200, 200), body = a.querySelector('.win-body');
      a.style.visibility = 'hidden'; body.style.visibility = 'visible';
    });
    const inherited = await page.evaluate(() => ({ ancestor: getComputedStyle(document.querySelector('[data-win="a"]')).visibility, body: getComputedStyle(document.querySelector('[data-win="a"] > .win-body')).visibility }));
    evidence.push({ inherited }); assert.deepEqual(inherited, { ancestor: 'hidden', body: 'visible' });
    await visible('a', true, 'visible content overrides hidden ancestor visibility');
    await page.evaluate(() => {
      const body = document.querySelector('[data-win="a"] > .win-body'); body.style.visibility = 'hidden';
      body.innerHTML = '<p style="visibility:visible">Visible descendant without a transcript scan</p>';
    });
    await visible('a', true, 'hidden viewport visibility retains uncertain visible descendants');
    await page.evaluate(() => { document.querySelector('[data-win="a"]').style.setProperty('display', 'none', 'important'); });
    await visible('a', false, 'display none remains a proven hidden subtree');
    await ready();

    await setup(() => { fixtureBox('a', 100, 100, 200, 200); fixtureBox('b', 100, 132, 200, 168); });
    await visible('a', false, 'title-only exposure is not content exposure');
    await page.evaluate(() => fixtureBox('b', 100, 132.5, 200, 168));
    await visible('a', true, 'fractional body sliver is exposed');
    await page.evaluate(() => fixtureBox('a', 1000, 100, 200, 200));
    await visible('a', false, 'workspace edge contact is offscreen');
    await page.evaluate(() => fixtureBox('a', 999.5, 100, 200, 200));
    await visible('a', true, 'workspace clip retains a fractional sliver');

    await setup(() => { fixtureBox('a', 100, 100, 8, 40); fixtureBox('b', 100, 132, 200, 200); document.documentElement.dataset.skin = 'gel'; const b = document.querySelector('[data-win="b"]'); b.style.removeProperty('border-radius'); });
    const rounded = await page.evaluate(() => getComputedStyle(document.querySelector('[data-win="b"]')).borderTopLeftRadius);
    assert.equal(rounded, '12px'); evidence.push({ rounded });
    await visible('a', true, 'real rounded skin leaves corner-only content exposed');
    await page.evaluate(() => { document.documentElement.removeAttribute('data-skin'); const b = document.querySelector('[data-win="b"]'); b.style.setProperty('border-radius', '0', 'important'); });
    await visible('a', false, 'square opaque control covers the same corner');
    console.log('PASS real rounded skin does not invent opaque corner pixels');

    await setup(() => { fixtureBox('a', 100, 100, 200, 200); const b = fixtureBox('b', 100, 100, 200, 200); b.style.setProperty('background', 'rgba(255,255,255,.4)', 'important'); });
    await visible('a', true, 'translucent background cannot prove coverage');
    await page.evaluate(() => { const b = document.querySelector('[data-win="b"]'); b.style.setProperty('background', 'white', 'important'); b.style.clipPath = 'circle(30%)'; });
    await visible('a', true, 'unsupported shaped cover is conservative');
    await page.evaluate(() => { const b = document.querySelector('[data-win="b"]'); b.style.clipPath = ''; document.querySelector('#workspace').style.opacity = '.5'; });
    await visible('a', true, 'ancestor opacity prevents opaque coverage');
    await page.evaluate(() => { const w = document.querySelector('#workspace'); w.style.opacity = ''; w.style.overflow = 'hidden'; w.style.borderRadius = '40px'; });
    await visible('a', true, 'rounded ancestor overflow cannot reclaim transparent corners');
    await page.evaluate(() => document.querySelector('#workspace').removeAttribute('style'));
    await page.evaluate(() => { const b = document.querySelector('[data-win="b"]'); b.style.setProperty('border-radius', 'calc(5% + 2px)', 'important'); });
    await visible('a', true, 'unparsed computed radius never becomes a square opaque cover');

    await setup(() => {
      fixtureBox('a', 100, 100, 8, 40);
      const b = fixtureBox('b', 0, 0, 200, 200), wrapper = document.createElement('div');
      wrapper.id = 'rounded-clip'; wrapper.style.cssText = 'position:absolute;left:100px;top:132px;width:200px;height:200px;overflow:hidden;border-radius:40px';
      b.before(wrapper); wrapper.appendChild(b);
    });
    await visible('a', true, 'rounded clipping ancestor leaves actual corner content exposed');
    await page.evaluate(() => { const wrapper = document.querySelector('#rounded-clip'), b = wrapper.firstElementChild; wrapper.before(b); wrapper.remove(); });

    await setup(() => { fixtureBox('a', 100, 100, 200, 200); fixtureBox('b', 100, 100, 200, 200); document.documentElement.dataset.skin = 'glass'; document.querySelector('[data-win="b"]').style.removeProperty('background'); });
    const glass = await page.evaluate(() => {
      const b = document.querySelector('[data-win="b"]'), paint = getComputedStyle(b), before = getComputedStyle(b, '::before');
      return { supported: CSS.supports('backdrop-filter', 'blur(2px)'), normal: matchMedia('(prefers-reduced-transparency: no-preference)').matches, forced: matchMedia('(forced-colors: active)').matches, background: paint.backgroundColor, image: paint.backgroundImage, beforeBackground: before.backgroundImage, beforeFilter: before.backdropFilter };
    });
    evidence.push({ glass });
    if (glass.supported && glass.normal && !glass.forced) {
      assert.notEqual(glass.beforeFilter, 'none');
      await visible('a', true, 'actual translucent glass branch retains potential exposure');
      await page.evaluate(() => { document.querySelector('[data-win="b"] > .win-body').style.background = 'white'; });
      await visible('a', false, 'same primitive proves an opaque direct body under the glass frame');
    } else console.log('INFO glass feature/media fallback recorded; explicit translucent case remains asserted');
    await page.evaluate(() => document.documentElement.removeAttribute('data-skin'));

    await ready();
    await setup(() => {
      fixtureBox('a', 100, 100, 200, 200); fixtureBox('b', 100, 100, 200, 200);
      document.querySelector('[data-win="b"]').setAttribute('data-win-parent', 'a');
      pudlWindows.raise('b');
    });
    await visible('a', false, 'higher child covers its parent content');
    await visible('b', true, 'child has independent exposure identity');
    await page.evaluate(() => pudlWindows.minimize('a'));
    await visible('b', false, 'minimised parent hides child');

    await ready();
    await page.evaluate(() => {
      document.querySelector('[data-win-layer]').setAttribute('data-win-dock-tabs', '');
      pudlWindows.dock('a', 'left'); pudlWindows.dock('b', 'left'); pudlWindows.dockMode('left', 'open');
    }); await settled(page);
    await visible('a', false, 'nonselected dock tab has no content viewport');
    await visible('b', true, 'selected expanded dock content qualifies');
    await page.evaluate(() => pudlWindows.dockMode('left', 'rail')); await settled(page);
    await visible('b', false, 'closed rail has no exposed content');
    await page.locator('[data-dock-key="b"]').click(); await settled(page);
    await visible('b', true, 'rail peek exposes selected content');
    await page.keyboard.press('Escape'); await settled(page);
    await visible('b', false, 'dismissed rail peek returns false');
    console.log('PASS child, dock tab, rail and peek presentation eligibility');

    await ready();
    await page.evaluate(() => {
      fixtureReset(); pudlWindows.dock('b', 'top');
      const b = document.querySelector('[data-win="b"]'); b.removeAttribute('style');
      b.style.background = 'white'; b.style.borderRadius = '0';
      pudlWindows.minimize('b');
      const box = b.getBoundingClientRect();
      fixtureBox('a', box.left + 100, box.top - 22, 8, 40);
    }); await settled(page);
    await visible('b', false, 'minimised legacy dock is not an exposure target');
    await visible('a', false, 'painted minimised dock title still occludes content');

    await ready();
    await setup(() => { fixtureBox('a', 100, 100, 200, 200); fixtureBox('b', 100, 100, 200, 200); pudlWindows.raise('b'); }); await settled(page);
    await visible('a', false, 'opaque move source initially covers target');
    const head = await page.locator('[data-win="b"] > .win-head').boundingBox();
    await page.mouse.move(head.x + 40, head.y + 16); await page.mouse.down();
    await page.mouse.move(head.x + 290, head.y + 16, { steps: 4 });
    await page.waitForFunction(() => !!document.querySelector('[data-win="b"]').style.transform);
    await settled(page);
    await visible('a', true, 'built-in translated move exposes lower content before release');
    await page.keyboard.press('Escape'); await page.mouse.up(); await settled(page);
    await visible('a', false, 'cancelled live move reconciles coverage');
    console.log('PASS built-in move transform and cancellation use rendered geometry');

    await ready();
    await setup(() => fixtureBox('a', 800, 100, 150, 200)); await settled(page); await clearEvents();
    await page.setViewportSize({ width: 750, height: 850 });
    await eventOnly('a', false);
    await clearEvents(); await page.setViewportSize({ width: 1200, height: 850 }); await eventOnly('a', true);
    console.log('PASS viewport notifications do not require query-driven refresh');

    await setup(() => fixtureBox('a', 300, 100, 150, 200)); await settled(page); await clearEvents();
    await page.evaluate(() => { document.querySelector('#workspace').style.width = '250px'; });
    await eventOnly('a', false);
    await clearEvents(); await page.evaluate(() => document.querySelector('#workspace').removeAttribute('style')); await eventOnly('a', true);
    await page.evaluate(() => {
      const workspace = document.querySelector('#workspace'), scroller = document.createElement('div');
      scroller.id = 'clip-scroll'; scroller.style.cssText = 'width:1000px;height:400px;overflow:auto'; workspace.before(scroller); scroller.appendChild(workspace);
    });
    await read('a'); await settled(page); await clearEvents();
    const ancestorScroll = await page.evaluate(() => { const node = document.querySelector('#clip-scroll'); node.scrollTop = 300; return { height: node.scrollHeight, client: node.clientHeight, top: node.scrollTop }; });
    evidence.push({ ancestorScroll }); assert.ok(ancestorScroll.height > ancestorScroll.client); assert.ok(ancestorScroll.top > 0);
    await eventOnly('a', false);
    console.log('PASS ancestor attribute and real clipping-scroll notifications need no query');

    await ready();
    await setup(() => {
      fixtureBox('a', 350, 100, 100, 200); const b = fixtureBox('b', 100, 100, 200, 250);
      pudlWindows.raise('b'); b.style.removeProperty('width'); b.style.setProperty('--win-w', '.2');
    }); await settled(page); await clearEvents();
    const resizeBaseline = await page.evaluate(() => ({ target: pudlWindows.visibility('a'), width: document.querySelector('[data-win="b"]').getBoundingClientRect().width }));
    evidence.push({ resizeBaseline }); assert.equal(resizeBaseline.target.ready, true); assert.equal(resizeBaseline.target.visible, true); assert.equal(resizeBaseline.width, 200);
    await settled(page); await clearEvents();
    const resizeHandle = await page.locator('[data-win="b"] .win-rh[data-edge="e"]').boundingBox();
    assert.ok(resizeHandle);
    await page.mouse.move(resizeHandle.x + resizeHandle.width / 2, resizeHandle.y + resizeHandle.height / 2); await page.mouse.down();
    await page.mouse.move(resizeHandle.x + 100, resizeHandle.y + resizeHandle.height / 2, { steps: 4 });
    await eventOnly('a', false);
    await page.keyboard.press('Escape'); await page.mouse.up(); await settled(page);
    console.log('PASS live resize delivers coverage changes before release without a query');

    await ready();
    await setup(() => {
      fixtureBox('a', 400, 100, 100, 100); const b = fixtureBox('b', 100, 100, 100, 100);
      b.setAttribute('data-win-size', 'content'); b.style.removeProperty('width'); b.style.removeProperty('height');
      b.querySelector('.win-body').innerHTML = '<div id="growing" style="width:100px;height:100px">Content</div>';
    }); await settled(page); await clearEvents();
    await page.evaluate(() => { const content = document.querySelector('#growing'); content.style.width = '500px'; content.style.height = '250px'; });
    await eventOnly('a', false);
    console.log('PASS content-sized growth produces a notification through observed geometry');

    await ready();
    await setup(() => {
      fixtureBox('a', 1100, 400, 100, 100); fixtureBox('c', 1100, 100, 100, 100);
      const b = fixtureBox('b', 100, 100, 100, 100); b.setAttribute('data-win-size', 'content'); b.style.removeProperty('width'); b.style.removeProperty('height');
      b.querySelector('.win-body').innerHTML = '<div id="listener-growth" style="width:100px;height:100px">Content</div>';
      pudlWindows.raise('b');
    }); await settled(page);
    await page.evaluate(() => {
      visibilityEvents.length = 0;
      document.querySelector('[data-win="a"]').addEventListener('pudl:window-visibility', event => {
        if (event.detail.visible) document.querySelector('#listener-growth').style.cssText = 'width:500px;height:250px';
      }, { once: true });
      fixtureBox('a', 100, 400, 100, 100); fixtureBox('c', 400, 100, 100, 100);
    }); await eventOnly('a', true);
    assert.equal(await page.evaluate(() => visibilityEvents.some(e => e.key === 'c' && e.visible)), false);
    await visible('c', false, 'listener growth prevents a stale true notification later in the tail');
    console.log('PASS listener content growth is reconciled before the next tail event');

    await ready(); await page.setViewportSize({ width: 2600, height: 850 });
    await setup(() => { fixtureBox('a', 600, 100, 200, 200); document.querySelector('#workspace').style.cssText = 'transform:scale(2);transform-origin:0 0'; });
    await visible('a', true, 'unsupported scaled ancestor cannot under-bound the layer clip');
    await page.setViewportSize({ width: 1200, height: 850 });
    await ready();
    const clipMargin = await page.evaluate(() => CSS.supports('overflow-clip-margin', '100px'));
    evidence.push({ clipMargin });
    if (clipMargin) {
      await setup(() => { fixtureBox('a', 1030, 100, 30, 100); const layer = document.querySelector('[data-win-layer]'); layer.style.overflow = 'clip'; layer.style.overflowClipMargin = '100px'; });
      await visible('a', true, 'extended overflow clip margin cannot establish a false offscreen result');
    }

    await ready();
    await setup(() => { fixtureBox('a', 100, 100, 200, 200); fixtureBox('b', 500, 100, 200, 200); });
    await settled(page);
    const prior = await read('a');
    const change = await page.evaluate(() => {
      visibilityEvents.length = 0;
      fixtureBox('b', 100, 100, 200, 200);
      return { now: pudlWindows.visibility('a'), notifications: visibilityEvents.length };
    });
    assert.equal(change.now.visible, false); assert.ok(change.now.revision > prior.revision); assert.equal(change.notifications, 0);
    assert.equal((await read('a')).revision, change.now.revision);
    await settled(page);
    assert.ok(await page.evaluate(revision => visibilityEvents.some(e => e.key === 'a' && !e.visible && e.revision === revision), change.now.revision));
    console.log('PASS fresh query publishes a full revision without consuming pending notification');

    await page.evaluate(() => { fixtureBox('a', 100, 100, 200, 200); fixtureBox('b', 500, 100, 200, 200); pudlWindows.raise('a'); });
    await settled(page);
    const closed = await page.evaluate(() => {
      const el = document.querySelector('[data-win="a"]'); let visibility = 0, close;
      el.addEventListener('pudl:window-visibility', () => visibility++);
      el.addEventListener('pudl:window-close', () => { close = { connected: el.isConnected, query: pudlWindows.visibility('a') }; });
      pudlWindows.close('a');
      return { visibility, close, after: pudlWindows.visibility('a'), connected: el.isConnected };
    });
    evidence.push({ closed });
    assert.equal(closed.visibility, 0); assert.equal(closed.close.connected, true); assert.equal(closed.close.query.ready, false);
    assert.equal(closed.after.ready, true); assert.equal(closed.after.visible, false); assert.equal(closed.connected, false);
    await settled(page);
    assert.ok(await page.evaluate(() => visibilityEvents.every(e => e.connected)));
    console.log('PASS original close ordering, protected query and absence of detached visibility events');

    await page.route('**/window-visibility-a.html', route => route.fulfill({ contentType: 'text/html', body: '<section class="win" data-win="a"><header class="win-head"><h2 class="win-title">Replacement</h2></header><div class="win-body">New identity</div></section>' }));
    await page.evaluate(async () => { visibilityEvents.length = 0; await pudlWindows.open('a'); }); await settled(page);
    assert.ok(await page.evaluate(() => visibilityEvents.some(e => e.key === 'a' && e.connected)));
    console.log('PASS reopened same key gets a new element delivery baseline');

    await ready();
    const rekeyed = await page.evaluate(() => { const before = pudlWindows.visibility('a'); pudlWindows.rekey('a', 'renamed', false); return { before, old: pudlWindows.visibility('a'), current: pudlWindows.visibility('renamed') }; });
    assert.ok(rekeyed.current.revision > rekeyed.before.revision); assert.equal(rekeyed.old.visible, false);
    await settled(page);
    assert.ok(await page.evaluate(() => visibilityEvents.some(e => e.key === 'renamed')));

    await ready(); await setup(() => { fixtureBox('a', 100, 100, 200, 200); fixtureBox('b', 500, 100, 200, 200); }); await settled(page);
    await page.evaluate(() => {
      fixtureBox('a', 1100, 100, 200, 200); fixtureBox('b', 1100, 100, 200, 200);
    }); await settled(page);
    await page.evaluate(() => {
      visibilityEvents.length = 0;
      document.querySelector('[data-win="a"]').addEventListener('pudl:window-visibility', event => { if (event.detail.visible) pudlWindows.close('b'); }, { once: true });
      fixtureBox('a', 100, 100, 200, 200); fixtureBox('b', 500, 100, 200, 200);
    }); await settled(page);
    assert.equal(await page.evaluate(() => visibilityEvents.some(e => e.key === 'b' && e.visible)), false);
    console.log('PASS listener close invalidates the remaining notification tail');

    await ready();
    const exceptionalQuery = await page.evaluate(() => {
      fixtureReset(); fixtureBox('a', 100, 100, 200, 200);
      const a = document.querySelector('[data-win="a"]'), original = a.getBoundingClientRect;
      const expected = new Error('one measurement failure'); let sameError = false;
      a.getBoundingClientRect = () => { throw expected; };
      try { pudlWindows.visibility('a'); } catch (error) { sameError = error === expected; }
      finally { a.getBoundingClientRect = original; }
      const exposed = pudlWindows.visibility('a'); fixtureBox('a', 1100, 100, 200, 200);
      return { sameError, exposed, moved: pudlWindows.visibility('a') };
    });
    evidence.push({ exceptionalQuery }); assert.equal(exceptionalQuery.sameError, true);
    assert.equal(exceptionalQuery.exposed.visible, true); assert.equal(exceptionalQuery.moved.visible, false);
    assert.ok(exceptionalQuery.moved.revision > exceptionalQuery.exposed.revision);
    console.log('PASS exceptional measurement exits preserve fresh subsequent query boundaries');

    await ready('?count=38');
    const workload = await page.evaluate(async () => {
      const initial = { ...initialVisibilityCost, deliveryReads: visibilityGeometryReads, deliveries: visibilityEvents.length, baselineKeys: new Set(visibilityEvents.map(event => event.key)).size, elapsedMs: performance.now() - initialVisibilityCost.started };
      document.querySelectorAll('.win-body').forEach(body => { const content = document.createElement('div'); content.className = 'fixture-lines'; body.appendChild(content); });
      await pudlSettled();
      let reads = 0;
      document.querySelectorAll('.win').forEach(el => { const original = el.getBoundingClientRect.bind(el); el.getBoundingClientRect = () => { reads++; return original(); }; });
      const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await frames(); reads = 0; await frames(); const idle = reads; reads = 0;
      let scrolled = 0;
      document.querySelectorAll('.win').forEach(el => {
        el.setAttribute('data-win-count', '27'); el.setAttribute('data-win-state', 'busy'); const body = el.querySelector('.win-body');
        body.append(document.createTextNode(' streamed line')); body.scrollTop = 1;
        if (body.scrollHeight > body.clientHeight && body.scrollTop > 0) scrolled++;
      });
      await frames();
      return { count: pudlWindows.state().open.length, initial, referenceDeliveryReads: 12160, reduction: 1 - initial.deliveryReads / 12160, scrolled, idle, marksAndStreaming: reads };
    });
    evidence.push({ workload }); assert.equal(workload.count, 38); assert.equal(workload.idle, 0); assert.equal(workload.marksAndStreaming, 0);
    assert.equal(workload.scrolled, 38); assert.equal(workload.initial.baselineKeys, 38); assert.ok(workload.initial.deliveries >= 38);
    assert.ok(Number.isFinite(workload.initial.elapsedMs)); assert.ok(Number.isSafeInteger(workload.initial.deliveryReads) && workload.initial.deliveryReads > 0);
    assert.ok(workload.initial.deliveryReads <= workload.referenceDeliveryReads / 4, '38-window delivery must reduce retained geometry reads by at least 75%');
    assert.deepEqual(errors, []);
    console.log('PASS 38 mounted windows remain idle through marks and transcript updates');
  } catch (error) { primary = error; throw error; }
  finally {
    await finishRegression(primary, [
      ['report', () => fs.writeFileSync(out('window-visibility.json'), JSON.stringify({ evidence, errors, primary: primary && String(primary.stack) }, null, 2))],
      ['screenshot', () => page && page.screenshot({ path: out('window-visibility.png') })],
      ['trace', () => page && page.context().tracing.stop({ path: out('window-visibility.zip') })],
      ['browser', () => browser.close()]
    ]);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
