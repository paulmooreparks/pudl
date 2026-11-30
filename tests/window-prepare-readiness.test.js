const assert = require('assert/strict');
const { launch, ROOT, out, settled } = require('./lib');
const fs = require('fs');
const { finishRegression } = require('./regression-cleanup');
(async () => {
  const browser = await launch();
  const evidence = [];
  const errors = [];
  let page, context, primary;
  try {
    context = await browser.newContext();
    await context.tracing.start({ screenshots: true, snapshots: true });
    page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(ROOT + '/tests/fixtures/window-prepare-readiness.html');
    await settled(page);
    assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => typeof pudlWindows.state), 'undefined');
    assert.ok(await page.locator('.menubar-menu').count());
    console.log('PASS configuration-only API permits real menubar startup');

    const before = await page.evaluate(async () => {
      window.tabs = [];
      window.open = function (url, target) { tabs.push({ url, target }); return {}; };
      pudlApplets.define('reader', { page: location.pathname, handles: { read: { param: 'file' } } });
      pudlApplets.register('reader', { init: function (root, options) {
        root.textContent = options.state || '';
        return { setState: function (state) { root.textContent = state; } };
      } });
      const requested = pudlApplets.request('read', { path: 'first' });
      const action = await pudlApplets.run('reader/read@1', { path: 'second' }, { grant: ['window.open'] });
      pudlMenubar.refresh();
      pudlMenubar.shortcuts();
      return { requested, action, tabs: tabs.slice(), same: pudlWindows === predeclaredWindows };
    });
    evidence.push({ before });
    assert.equal(before.requested, true);
    assert.equal(before.action.view, 'tab');
    assert.equal(before.tabs.length, 2);
    assert.ok(before.tabs[0].url.includes('file=first'));
    assert.ok(before.tabs[1].url.includes('file=second'));
    assert.equal(before.same, true);
    console.log('PASS applet requests and actions preserve tab fallback before window commands exist');

    const partial = await page.evaluate(() => {
      const calls = [];
      pudlWindows.state = function () { calls.push('state'); return { open: [], min: {}, top: null }; };
      pudlWindows.open = 'configuration';
      pudlWindows.raise = function () { throw new Error('partial API must not raise'); };
      pudlWindows.seen = true;
      pudlWindows.switcherKeys = true;
      pudlWindows.menuCommands = true;
      pudlWindows.refreshTaskbarDestinations = true;
      pudlMenubar.refresh();
      pudlMenubar.shortcuts();
      const requested = pudlApplets.request('read', { path: 'partial' });
      delete pudlWindows.state; delete pudlWindows.open; delete pudlWindows.raise;
      delete pudlWindows.seen; delete pudlWindows.switcherKeys; delete pudlWindows.menuCommands;
      delete pudlWindows.refreshTaskbarDestinations;
      return { requested, last: tabs[tabs.length - 1], calls };
    });
    evidence.push({ partial });
    assert.equal(partial.requested, true);
    assert.ok(partial.last.url.includes('file=partial'));
    console.log('PASS partial and noncallable capabilities retain fallback without invoking missing commands');

    await page.addScriptTag({ url: ROOT + '/dist/pudl-windows.js' });
    await settled(page);
    const after = await page.evaluate(async () => {
      const tabsBefore = tabs.length;
      const requested = pudlApplets.request('read', { path: 'mounted' });
      await pudlWindows.open('reader');
      const action = await pudlApplets.run('reader/read@1', { path: 'delivered' }, { grant: ['window.open'] });
      pudlMenubar.refresh();
      return { requested, action, tabsBefore, tabsAfter: tabs.length, same: pudlWindows === predeclaredWindows,
        prepared: document.querySelector('.win[data-win="reader"]').getAttribute('data-prepared'), open: pudlWindows.state().open };
    });
    evidence.push({ after });
    assert.equal(after.action.view, 'window');
    assert.equal(after.requested, true);
    assert.equal(after.tabsBefore, after.tabsAfter);
    assert.equal(after.same, true);
    assert.equal(after.prepared, 'open');
    assert.deepEqual(after.open, ['reader']);
    console.log('PASS explicit windows load enables normal prepared requests and action delivery');

    const refresh = await page.evaluate(() => {
      const api = pudlWindows, original = api.refreshTaskbarDestinations;
      let calls = 0;
      api.refreshTaskbarDestinations = function () { calls++; return original.apply(api, arguments); };
      const title = document.querySelector('[data-menubar-source] > li');
      title.firstChild.textContent = 'Changed';
      pudlMenubar.refresh();
      pudlMenubar.refresh();
      const successCalls = calls;
      title.firstChild.textContent = 'Failure';
      api.refreshTaskbarDestinations = function () { throw new Error('expected refresh refusal'); };
      let refused = false;
      try { pudlMenubar.refresh(); } catch (error) { refused = error.message === 'expected refresh refusal'; }
      api.refreshTaskbarDestinations = function () { calls++; return original.apply(api, arguments); };
      pudlMenubar.refresh();
      api.refreshTaskbarDestinations = original;
      return { successCalls, retryCalls: calls - successCalls, refused };
    });
    evidence.push({ refresh });
    assert.deepEqual(refresh, { successCalls: 1, retryCalls: 1, refused: true });
    console.log('PASS destination signature advances only after successful refresh');
    await settled(page);
    assert.deepEqual(errors, []);
    console.log('PASS no page errors');
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    await finishRegression(primary, [
      ['report', () => fs.writeFileSync(out('window-prepare-readiness.json'), JSON.stringify({ evidence, errors, primary: primary && String(primary.stack) }, null, 2))],
      ['screenshot', () => page && page.screenshot({ path: out('window-prepare-readiness.png') })],
      ['trace', () => context && context.tracing.stop({ path: out('window-prepare-readiness.zip') })],
      ['browser', () => browser.close()]
    ]);
    console.log('cleanup complete');
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
