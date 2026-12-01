const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch, ROOT, out } = require('./lib');
const { finishRegression } = require('./regression-cleanup');
(async () => {
  const browser = await launch();
  let page, primary;
  const evidence = [], errors = [];
  try {
    page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.context().tracing.start({ screenshots: true, snapshots: true });
    let hold, held, release, started, missing = false;
    await page.route('**/readiness-fragments/*.html', async route => {
      const key = new URL(route.request().url()).pathname.split('/').pop().slice(0, -5);
      if (hold && key === 'remote') { started(); await held; }
      if (missing && key === 'remote') return route.fulfill({ status: 404, body: 'Missing' });
      return route.fulfill({ contentType: 'text/html', body: '<section class="win" data-win="'+key+'"><header class="win-head"><h2 class="win-title">'+key+'</h2></header><div class="win-body">Restored</div></section>' });
    });
    const goto = mode => page.goto(ROOT + '/tests/fixtures/window-readiness.html' + (mode ? '?mode=' + mode : ''));
    const read = () => page.evaluate(async () => {
      const result = await earlyPromise;
      return { status: result.status, error: result.error && result.error.message, same: earlyPromise === pudlWindowsReady, count: readyCount,
        api: typeof pudlWindows.state, identity: pudlWindows === hostWindows, earlyState,
        state: typeof pudlWindows.state === 'function' ? pudlWindows.state() : null, arrivals: arrivals.slice() };
    });

    hold = true;
    held = new Promise(resolve => { release = resolve; });
    const requestStarted = new Promise(resolve => { started = resolve; });
    await goto(); await requestStarted;
    const pending = await page.evaluate(() => ({ count: readyCount, api: typeof pudlWindows.state, earlyState, identity: pudlWindows === hostWindows, attached: !!document.querySelector('[data-win="remote"]') }));
    assert.deepEqual(pending, { count: 0, api: 'function', earlyState: 'undefined', identity: true, attached: false });
    release(); hold = false;
    const ready = await read(); evidence.push({ pending, ready });
    assert.equal(ready.status, 'ready'); assert.equal(ready.error, null); assert.equal(ready.same, true); assert.equal(ready.count, 1);
    assert.deepEqual(ready.state.open, ['remote']); assert.deepEqual(ready.arrivals, ['remote']);
    assert.deepEqual(await page.evaluate(async () => { const first = await earlyPromise; const late = await pudlWindowsReady; await pudlWindows.open('later'); return { sameResult: first === late, status: (await pudlWindowsReady).status, count: readyCount }; }), { sameResult: true, status: 'ready', count: 1 });
    console.log('PASS early promise waits for network restoration and notifications; late consumption and later commands retain it');

    await goto('bare'); const bare = await read(); evidence.push({ bare });
    assert.equal(bare.status, 'ready'); assert.equal(bare.identity, false);
    assert.equal(await page.evaluate(() => earlyPublished), false);
    console.log('PASS readiness publication does not publish an absent API object before initialization');

    missing = true; await goto(); const degraded = await read(); missing = false;
    evidence.push({ degraded }); assert.equal(degraded.status, 'ready'); assert.deepEqual(degraded.state.open, []);
    await goto('authored-failure'); const authored = await read(); evidence.push({ authored });
    assert.equal(authored.status, 'ready'); assert.deepEqual(authored.state.open, ['remote']);
    assert.equal(await page.locator('[data-win="authored"]').count(), 0);
    console.log('PASS existing failed-fragment and caught authored exclusions remain normalized ready outcomes');

    await goto('prepare-failure'); const preparation = await page.evaluate(async () => { const r = await pudlWindowsReady; return { status: r.status, cause: r.error.cause === originalError, stage: r.error.stage }; });
    evidence.push({ preparation }); assert.deepEqual(preparation, { status: 'failed', cause: true, stage: 'prepare' });
    await goto('sync-failure'); const sync = await page.evaluate(async () => { const r = await pudlWindowsReady; return { status: r.status, original: r.error === originalError }; });
    evidence.push({ sync }); assert.deepEqual(sync, { status: 'failed', original: true });
    await goto('init-failure'); const init = await page.evaluate(async () => { const r = await pudlWindowsReady; return { status: r.status, original: r.error === originalError }; });
    evidence.push({ init }); assert.deepEqual(init, { status: 'failed', original: true });
    assert.deepEqual(errors, ['readiness fixture failure']); errors.length = 0;
    console.log('PASS preparation and unexpected init/sync failures retain original errors');

    await goto('no-layer'); const noLayer = await read(); evidence.push({ noLayer });
    assert.equal(noLayer.status, 'no-layer'); assert.equal(noLayer.api, 'undefined'); assert.equal(noLayer.error, null);
    console.log('PASS no-layer does not promise the window API');

    hold = true; held = new Promise(resolve => { release = resolve; });
    const supersededStarted = new Promise(resolve => { started = resolve; });
    await goto(); await supersededStarted;
    await page.evaluate(() => { history.replaceState(history.state, '', '?open=replacement'); dispatchEvent(new PopStateEvent('popstate')); });
    await page.waitForSelector('[data-win="replacement"]');
    release(); hold = false;
    const superseded = await read(); evidence.push({ superseded });
    assert.equal(superseded.status, 'superseded'); assert.equal(superseded.error, null); assert.equal(superseded.count, 1);
    assert.deepEqual(errors, []);
    console.log('PASS superseded initial restoration is explicit and never reset by its replacement');
  } catch (error) { primary = error; throw error; }
  finally {
    await finishRegression(primary, [
      ['report', () => fs.writeFileSync(out('window-readiness.json'), JSON.stringify({ evidence, errors, primary: primary && String(primary.stack) }, null, 2))],
      ['screenshot', () => page && page.screenshot({ path: out('window-readiness.png') })],
      ['trace', () => page && page.context().tracing.stop({ path: out('window-readiness.zip') })],
      ['browser', () => browser.close()]
    ]);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
