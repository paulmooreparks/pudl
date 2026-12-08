const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch, ROOT, out, settled } = require('./lib');

(async () => {
  const browser = await launch();
  const evidence = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Record actual native observation and disconnect calls, including
    // automatically discovered bars and the observer for an open segment.
    await page.addInitScript(() => {
      window.observations = [];
      window.cancellations = [];
      for (const type of ['MutationObserver', 'ResizeObserver']) {
        const Native = window[type];
        window[type] = class extends Native {
          constructor(callback) {
            const log = { type, targets: [], deliveries: 0, disconnects: 0 };
            super((entries, observer) => { log.deliveries++; callback(entries, observer); });
            this.log = log;
            observations.push(log);
          }
          observe(target, options) { this.log.targets.push(target); return super.observe(target, options); }
          disconnect() { this.log.disconnects++; return super.disconnect(); }
        };
      }
      for (const name of ['cancelAnimationFrame', 'clearTimeout']) {
        const native = window[name];
        window[name] = function (id) { cancellations.push({ name, id }); return native.call(window, id); };
      }
    });
    await page.route('**/tests/fixtures/toolbar-disconnect.html', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html lang="en"><meta charset="utf-8"><link rel="stylesheet" href="/dist/pudl.css"><script defer src="/dist/pudl-menu.js"></script><script defer src="/dist/pudl-toolbar.js"></script><body><div id="owned"></div><div id="other" class="toolbar" data-toolbar-fold style="width:340px"><div class="toolbar-group" data-toolbar-group="Other"><button id="other-a">Other A</button><button id="other-b">Other B</button></div></div><div id="fieldBar" class="toolbar" data-toolbar-fold style="width:130px"><div class="toolbar-group" data-toolbar-group="Find"><input id="search" aria-label="Find item" value="Sample"></div><div class="toolbar-group" data-toolbar-group="End" data-toolbar-end><button>End</button></div></div></body></html>'
    }));
    await page.goto(ROOT + '/tests/fixtures/toolbar-disconnect.html');
    await settled(page);
    await page.evaluate(() => {
      document.querySelector('#owned').innerHTML = `
        <div id="plain" class="toolbar"><div class="toolbar-group"><button id="plain-a">A</button><button id="plain-b" tabindex="0">B</button></div></div>
        <div id="fold" class="toolbar" data-toolbar-fold style="width:180px"><div class="toolbar-group" data-toolbar-group="Views"><div class="seg"><a id="week" href="#week">Week</a><a href="#rooms">Rooms</a><button aria-pressed="true">Choice</button></div></div><div class="toolbar-group" data-toolbar-group="End" data-toolbar-end><button>End</button></div></div>
        <div id="ribbon" class="ribbon"><div id="tabs" class="tablist" role="tablist"><button id="tab-a" role="tab" aria-controls="row-a" aria-selected="true">First</button><button id="tab-b" role="tab" aria-controls="row-b">Second</button></div><div class="toolbar" id="row-a" data-toolbar-fold><div class="toolbar-group"><button>First command</button></div></div><div class="toolbar" id="row-b" data-toolbar-fold><div class="toolbar-group"><button>Second command</button></div></div></div>`;
      window.fitCounts = {};
      document.addEventListener('pudl:toolbar-fit', e => { fitCounts[e.target.id] = (fitCounts[e.target.id] || 0) + 1; });
    });
    await settled(page);
    await page.waitForSelector('#fold.toolbar-fold-ready');
    await page.locator('#plain-a').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'plain-b');
    async function openGroup(bar, name) {
      const group = page.locator('#' + bar + ' [data-toolbar-group="' + name + '"]');
      const stage = Number(await group.getAttribute('data-toolbar-stage'));
      assert.ok(stage >= 3, 'the target group must be folded');
      const button = stage === 5 ? page.locator('#' + bar + ' > .toolbar-more > button') : group.locator(':scope > .toolbar-fold > button');
      await button.click();
      return page.locator('#' + bar + ' .menu-panel:popover-open');
    }
    await openGroup('fold', 'Views');
    await page.waitForSelector('#fold .menu-panel:popover-open .menu-action');
    assert.equal(await page.locator('#fold .menu-panel:popover-open').getByRole('menuitem', { name: 'Week', exact: true }).count(), 1);
    const initial = await page.evaluate(() => {
      const root = document.querySelector('#owned');
      const bars = [...root.querySelectorAll('.toolbar')];
      const tabTargets = [root.querySelector('.ribbon-bar'), root.querySelector('#tabs')];
      window.old = observations.filter(o => o.targets.some(t => bars.includes(t) || tabTargets.includes(t)));
      window.other = observations.filter(o => o.targets.includes(document.querySelector('#other')));
      window.discovery = observations.filter(o => o.targets.includes(document.documentElement));
      return old.map(o => ({ type:o.type, targets:o.targets.map(t=>t.id||t.className),disconnects:o.disconnects }));
    });
    evidence.push({ phase: 'before', observers: initial });
    assert.equal(initial.filter(o => o.type === 'MutationObserver' && o.targets.includes('plain')).length, 1);
    assert.equal(initial.filter(o => o.type === 'MutationObserver' && o.targets.includes('fold')).length, 2, 'fold observer plus open-segment observer');
    assert.equal(initial.filter(o => o.type === 'ResizeObserver' && o.targets.includes('fold')).length, 1);
    assert.equal(initial.filter(o => o.type === 'MutationObserver' && o.targets.includes('tabs')).length, 1);
    assert.equal(initial.filter(o => o.type === 'ResizeObserver' && o.targets.includes('tabs')).length, 1);
    const disconnected = await page.evaluate(async () => {
      if (typeof pudlToolbar.disconnect !== 'function') throw Error('pudlToolbar.disconnect is missing');
      const root = document.querySelector('#owned');
      // The mutation observer has real queued work before the host destroys it.
      document.querySelector('#week').textContent = 'Next week';
      await Promise.resolve();
      const queued = document.querySelector('#fold').__fitSoon;
      const before = cancellations.length;
      pudlToolbar.disconnect(root);
      pudlToolbar.disconnect(root);
      window.deadDeliveries = old.map(o => o.deliveries);
      return { queued, canceled: cancellations.slice(before).map(c=>c.name), observers: old.map(o=>({ type:o.type, targets:o.targets.map(t=>t.id||t.className),disconnects:o.disconnects })) };
    });
    evidence.push({ phase: 'disconnect', ...disconnected });
    assert.equal(disconnected.queued, true);
    assert.ok(disconnected.canceled.includes('cancelAnimationFrame') && disconnected.canceled.includes('clearTimeout'), 'cancel both queued frame and fallback timer');
    assert.ok(disconnected.observers.every(o => o.disconnects === 1), 'every native observer disconnected once');
    assert.equal(await page.locator('#owned .menu-panel:popover-open').count(), 0);
    assert.equal(await page.locator('#owned .toolbar-fold-ready').count(), 0);
    assert.equal(await page.locator('#owned .ribbon-bar').count(), 0);
    assert.equal(await page.locator('#owned > #ribbon > #tabs').count(), 1);
    assert.equal(await page.locator('#plain-b').getAttribute('tabindex'), '0', 'authored tabindex restored');
    await page.locator('#plain-a').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'plain-a', 'disconnected key listener is gone');
    await page.evaluate(() => {
      window.fitsAfterDestroy = { ...fitCounts };
      document.querySelector('#fold').style.width = '420px';
      document.querySelector('#week').textContent = 'New label';
      document.querySelector('#other').style.width = '180px';
      const node = document.createElement('div');
      node.className = 'toolbar'; node.id = 'newBar';
      node.innerHTML = '<div class="toolbar-group"><button id="new-a">New A</button><button id="new-b">New B</button></div>';
      document.body.append(node);
      pudlToolbar.fit(document.querySelector('#fold'));
    });
    await settled(page);
    const after = await page.evaluate(() => ({
      deliveries: old.map(o=>o.deliveries), expected: deadDeliveries, counts: fitCounts, before: fitsAfterDestroy,
      outside: other.map(o=>o.disconnects), discovery: discovery.map(o=>o.disconnects),
      activeOwned: observations.filter(o=>!o.disconnects && o.targets.some(t=>['plain','fold','row-a','row-b','tabs'].includes(t.id))).length,
      newObserver: observations.some(o=>o.targets.includes(document.querySelector('#newBar')) && !o.disconnects)
    }));
    evidence.push({ phase:'isolation', ...after });
    assert.deepEqual(after.deliveries, after.expected, 'no late deliveries from retired observers');
    assert.equal(after.counts.fold, after.before.fold, 'no late fit or auto re-enhancement');
    assert.ok(after.counts.other > (after.before.other || 0), 'unrelated bar still responds to resize');
    assert.ok(after.outside.every(n=>n===0) && after.discovery.every(n=>n===0));
    assert.equal(after.newObserver, true, 'document discovery works without a region event or explicit enhance');
    assert.equal(after.activeOwned, 0, 'automatic discovery does not re-enhance retired components');
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('pudl:regions-swap')));
    await settled(page);
    const afterSwap = await page.evaluate(() => ({
      activeOwned: observations.filter(o=>!o.disconnects && o.targets.some(t=>['plain','fold','row-a','row-b','tabs'].includes(t.id))).length,
      count: fitCounts.fold
    }));
    evidence.push({ phase:'regions-swap isolation', ...afterSwap });
    assert.equal(afterSwap.activeOwned, 0);
    assert.equal(afterSwap.count, after.before.fold);
    await page.locator('#new-a').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'new-b');
    await page.evaluate(() => pudlToolbar.enhance(document.querySelector('#owned')));
    await settled(page);
    assert.equal(await page.locator('#owned .ribbon-bar').count(), 1);
    assert.equal(await page.locator('#fold > .toolbar-more').count(), 1);
    await page.locator('#plain-a').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'plain-b');
    const reconnected = await page.evaluate(() => {
      const fold=document.querySelector('#fold'), plain=document.querySelector('#plain');
      return observations.filter(o=>!o.disconnects && (o.targets.includes(fold)||o.targets.includes(plain))).map(o=>({type:o.type,targets:o.targets.map(t=>t.id)}));
    });
    evidence.push({ phase:'re-enhanced', observers:reconnected });
    assert.equal(reconnected.filter(o=>o.targets.includes('fold')).length,2);
    assert.equal(reconnected.filter(o=>o.targets.includes('plain')).length,1);

    // A bar can itself be the root. Its actual field is temporarily outside
    // that root in a generated popup, and must return before destruction.
    await openGroup('fieldBar', 'Find');
    await page.locator('#fieldBar .menu-panel:popover-open').getByRole('menuitem',{name:'Find item…',exact:true}).click();
    await page.waitForSelector('.toolbar-field-popover:popover-open #search');
    const fieldResult = await page.evaluate(() => {
      const bar = document.querySelector('#fieldBar');
      const owned = observations.filter(o=>o.targets.includes(bar)&&!o.disconnects);
      pudlToolbar.disconnect(bar);
      return { restored: bar.contains(document.querySelector('#search')), value: document.querySelector('#search').value,
        external: document.querySelectorAll('.toolbar-field-popover').length, observers: owned.map(o=>o.disconnects) };
    });
    evidence.push({ phase:'root is bar, open field', ...fieldResult });
    assert.equal(fieldResult.restored,true);
    assert.equal(fieldResult.value,'Sample');
    assert.equal(fieldResult.external,0);
    assert.ok(fieldResult.observers.length===2 && fieldResult.observers.every(n=>n===1));
    await page.evaluate(()=>pudlToolbar.enhance(document.querySelector('#fieldBar')));
    await settled(page);
    assert.equal(await page.locator('#fieldBar > .toolbar-more').count(),1);

    // A generated submenu lives outside its bar. A detached root can
    // still release the observers and its external panel.
    await page.evaluate(() => {
      const subBar = document.createElement('div');
      subBar.className = 'toolbar'; subBar.id = 'subBar';
      subBar.setAttribute('data-toolbar-fold', ''); subBar.style.width = '130px';
      subBar.innerHTML = '<div class="toolbar-group" data-toolbar-group="Tools"><button type="button">Ordinary control</button><div class="menu"><button class="menu-btn" type="button" popovertarget="options">Options</button><div class="menu-panel" id="options" popover><button class="menu-action" type="button">Option A</button></div></div></div><div class="toolbar-group" data-toolbar-group="End" data-toolbar-end><button>End</button></div>';
      document.body.append(subBar);
    });
    await settled(page);
    await openGroup('subBar', 'Tools');
    await page.locator('#subBar .menu-panel:popover-open').getByRole('menuitem', {name:'Options', exact:true}).click();
    await page.waitForSelector('.toolbar-sub:popover-open');
    const sub = await page.evaluate(() => {
      const bar = document.querySelector('#subBar');
      const native = observations.filter(o=>o.targets.includes(bar)&&!o.disconnects);
      bar.remove();
      pudlToolbar.disconnect(bar);
      return { external: document.querySelectorAll('.toolbar-sub').length, observers: native.map(o=>o.disconnects) };
    });
    evidence.push({phase:'detached root, generated submenu', ...sub});
    assert.equal(sub.external,0);
    assert.ok(sub.observers.length===2 && sub.observers.every(n=>n===1));

    // A folded ribbon's generated menu is outside its row toolbar.
    await page.locator('#ribbon .ribbon-bar .ribbon-toggle').click();
    await page.locator('#ribbon .ribbon-menus .menubar-title').filter({hasText:'First'}).click();
    await page.waitForSelector('#row-a-menu:popover-open');
    await page.evaluate(() => pudlToolbar.disconnect(document.querySelector('#row-a')));
    assert.equal(await page.locator('#row-a-menu:popover-open').count(),0);
    assert.equal(await page.locator('#row-a-menu .menu-action').count(),0);
    await page.locator('#ribbon .ribbon-menus .menubar-title').filter({hasText:'Second'}).click();
    await page.waitForSelector('#row-b-menu:popover-open .menu-action');
    assert.equal(await page.locator('#row-b-menu .menu-action').innerText(),'Second command');
    assert.deepEqual(errors, []);
    console.log('PASS actual observer disconnect, owned panels and queued work, independent discovery and explicit re-enhancement');
  } finally {
    fs.writeFileSync(out('toolbar-disconnect-results.json'), JSON.stringify(evidence,null,2));
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
