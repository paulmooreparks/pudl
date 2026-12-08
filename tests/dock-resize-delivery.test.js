const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch, ROOT, out, engine, settled } = require('./lib');

async function run(mode) {
  const browser = await launch(mode === 'visible-scrollbar' ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {});
  const records = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1120, height: 650 }, deviceScaleFactor: 1 });
    // Observe the result of PUDL's own resize delivery without depending on
    // the registration order of a second observer or frame callback.
    await page.addInitScript(() => {
      const Native = window.ResizeObserver;
      window.resizeEvidence = [];
      window.resizeErrors = [];
      window.addEventListener('error', e => window.resizeErrors.push(e.message));
      window.ResizeObserver = class extends Native {
        constructor(callback) {
          super((entries, observer) => {
            const target = window.resizeTarget;
            const observed = target && entries.some(e => e.target === target);
            const before = observed && window.dockMetrics(target);
            callback(entries, observer);
            if (observed) window.resizeEvidence.push({ before, after: window.dockMetrics(target) });
          });
        }
      };
      window.dockMetrics = group => {
        const list = group.querySelector('.win-dock-tablist');
        const tabs = [...list.querySelectorAll('[role=tab]')];
        return {
          width: group.getBoundingClientRect().width,
          height: group.getBoundingClientRect().height,
          client: list.clientWidth, scroll: list.scrollWidth,
          more: !group.querySelector('.win-dock-more').hidden,
          tabs: tabs.map(t => ({
            key: t.dataset.dockKey, selected: t.getAttribute('aria-selected') === 'true',
            folded: t.hasAttribute('data-dock-label-folded'),
            visible: getComputedStyle(t.querySelector('.win-item-title')).display !== 'none',
            count: t.querySelector('.win-item-count').textContent,
            glyph: !!t.querySelector('.win-item-glyph').getClientRects().length,
            menu: !group.querySelector('[data-dock-menu="' + t.dataset.dockKey + '"]').hidden
          }))
        };
      };
    });
    await page.goto(ROOT + '/tests/fixtures/dock-tab-folding.html');
    await settled(page);
    for (const edge of ['left', 'right']) {
      const group = page.locator('.win-dock-group[data-dock-edge="' + edge + '"]');
      await group.evaluate(g => { g.style.width = '500px'; });
      await settled(page);
      const boundary = await group.evaluate(g => {
        const list = g.querySelector('.win-dock-tablist');
        for (let w = 500; w >= 100; w--) {
          g.style.width = w + 'px';
          if (list.scrollWidth - list.clientWidth === 1) return w;
        }
        throw Error('No real one-pixel boundary');
      });
      await group.evaluate(g => { g.style.width = '500px'; });
      await settled(page);
      for (const width of [boundary+1, 500, boundary, 500, boundary-1, 500, boundary-5, 500, 100, 500, boundary-5, 500]) {
        await group.evaluate((g, width) => {
          window.resizeTarget = g; window.resizeEvidence = [];
          g.style.width = width + 'px';
        }, width);
        await settled(page);
        const row = await group.evaluate(g => ({ deliveries: window.resizeEvidence, settled: window.dockMetrics(g), errors: window.resizeErrors }));
        records.push({ edge, width, ...row });
        assert.equal(row.deliveries.length, 1, 'one delivery for externally sized group');
        const { before, after } = row.deliveries[0];
        assert.equal(after.width, before.width);
        assert.equal(after.height, before.height);
        assert.deepEqual(after, row.settled, 'resize delivery must finish the same fit and menu placement as settled layout');
        if (width !== 100) {
          assert.ok(after.scroll <= after.client, 'foldable strip must fit before delivery returns');
          assert.equal(after.more, false);
          assert.equal(after.tabs.some(t => t.folded), width < boundary+1);
          assert.equal(after.tabs.find(t => t.selected).folded, false);
          assert.ok(after.tabs.every(t => t.glyph && t.menu));
        } else {
          assert.equal(after.more, true);
        }
        if (edge === 'right') assert.equal(after.tabs.find(t=>t.key==='chats').count, '3');
        assert.deepEqual(row.errors, []);
      }
    }
    console.log('PASS dock resize delivery completes fit, menu placement and settled state without repeated delivery');
  } finally {
    fs.writeFileSync(out(mode + '-dock-resize-delivery.json'), JSON.stringify(records, null, 2));
    await browser.close();
  }
}

(async () => {
  for (const mode of engine === 'chromium' ? ['default', 'visible-scrollbar'] : ['default']) await run(mode);
})().catch(error => { console.error(error); process.exitCode = 1; });
