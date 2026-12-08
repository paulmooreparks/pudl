'use strict';

const assert = require('node:assert/strict');
const { launch, ROOT, out, engine } = require('./lib');
const { finishRegression } = require('./regression-cleanup');
const { AxeBuilder } = require('@axe-core/playwright');

(async () => {
  const browser = await launch();
  const errors = [];
  let page, primary;

  try {
    const viewports = [
      { name: 'laptop-1280', width: 1280, height: 900, screenshot: true },
      { name: 'desktop-1680', width: 1680, height: 960, screenshot: true },
      { name: 'tablet-768', width: 768, height: 900, screenshot: false },
      { name: 'narrow-480', width: 480, height: 900, screenshot: true }
    ];

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
    await ctx.addInitScript(() => { try { localStorage.setItem('pudl-theme', 'light'); } catch (e) {} });
    page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if ((m.type() === 'error' || m.type() === 'warning') && !/favicon|404/.test(m.text())) errors.push(m.text());
    });

    // 1. Compare real components in samples/record-page.html across laptop, desktop, tablet and narrow widths.
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(ROOT + '/samples/record-page.html');
      await page.evaluate(() => document.fonts.ready);

      const m = await page.evaluate(() => {
        const r = el => {
          const b = el.getBoundingClientRect();
          return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) };
        };
        const main = r(document.querySelector('.page-grid-main'));
        const side = r(document.querySelector('.page-grid-side'));
        const actions = Array.from(document.querySelectorAll('.card > .card-actions')).map(bar => {
          const br = r(bar);
          const buttons = Array.from(bar.querySelectorAll('button')).map(btn => ({
            text: btn.textContent.trim(),
            danger: btn.classList.contains('btn-danger'),
            wrappedInForm: !!btn.closest('form'),
            rect: r(btn)
          }));
          return { bar: br, padRight: parseFloat(getComputedStyle(bar).paddingRight), buttons };
        });
        const rows = Array.from(document.querySelectorAll('.item-list-row')).map(row => ({
          row: r(row),
          main: r(row.querySelector('.item-list-main')),
          detail: r(row.querySelector('.item-list-detail')),
          actions: r(row.querySelector('.item-list-actions'))
        }));
        const addInput = r(document.querySelector('.item-list-add > .form-input'));
        const addBtn = r(document.querySelector('.item-list-add > .btn'));
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          main,
          side,
          stacked: side.y >= main.bottom,
          columnGap: side.y >= main.bottom ? null : side.x - main.right,
          actions,
          rows,
          addSingleLine: Math.abs(addInput.y - addBtn.y) <= 4
        };
      });

      assert.equal(m.overflow, false, vp.name + ': zero horizontal overflow');
      assert.equal(m.addSingleLine, true, vp.name + ': add row stays on one line');

      if (vp.width >= 1280) {
        assert.equal(m.stacked, false, vp.name + ': two-column grid');
        assert.ok(Math.abs(m.main.w - 736) <= 2, vp.name + ': main width ~736px, got ' + m.main.w);
        assert.ok(Math.abs(m.side.w - 368) <= 2, vp.name + ': side width ~368px, got ' + m.side.w);
        assert.ok(Math.abs(m.columnGap - 16) <= 1, vp.name + ': gap 16px, got ' + m.columnGap);

        // Item-list action column shares exact inline-start and width across all rows.
        const colXs = m.rows.map(item => item.actions.x);
        const colWs = m.rows.map(item => item.actions.w);
        assert.ok(Math.max(...colXs) - Math.min(...colXs) <= 1, vp.name + ': aligned action column x ' + colXs.join(','));
        assert.ok(Math.max(...colWs) - Math.min(...colWs) <= 1, vp.name + ': aligned action column w ' + colWs.join(','));
      } else {
        assert.equal(m.stacked, true, vp.name + ': stacks main above side below 840px');
        if (vp.width === 480) {
          for (const item of m.rows) {
            assert.ok(item.actions.y >= item.detail.bottom - 2, 'narrow-480: row actions stack under detail line');
            assert.ok(Math.abs(item.actions.x - item.main.x) <= 2, 'narrow-480: stacked actions align with main start');
          }
        }
      }

      // Destructive action in every card footer stays last in DOM order and end-aligned (including when wrapped in a form).
      for (const footer of m.actions) {
        const last = footer.buttons[footer.buttons.length - 1];
        const prev = footer.buttons[footer.buttons.length - 2];
        assert.equal(last.danger, true, vp.name + ': destructive button is last in DOM');
        assert.ok(last.rect.right <= footer.bar.right - footer.padRight + 2 && last.rect.right >= footer.bar.right - footer.padRight - 2,
          vp.name + ': destructive button aligns to footer end edge');
        assert.ok(last.rect.x - prev.rect.right > 20, vp.name + ': destructive button visually separated from prior actions');
      }

      if (vp.screenshot) {
        await page.screenshot({ path: out('record-page-' + vp.name + '.png'), fullPage: true });
      }
    }

    // 2. Verify Tab order keeps form-wrapped destructive button last, and test plain card footer even without .push-end + form-wrapped item-list actions + unparted card & disclosure preservation + RTL.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(ROOT + '/samples/record-page.html');
    await page.focus('#policy-note');
    await page.keyboard.press('Tab');
    const t1 = await page.evaluate(() => document.activeElement.textContent.trim());
    await page.keyboard.press('Tab');
    const t2 = await page.evaluate(() => document.activeElement.textContent.trim());
    await page.keyboard.press('Tab');
    const t3 = await page.evaluate(() => document.activeElement.textContent.trim());
    assert.deepEqual([t1, t2, t3], ['Save Changes', 'Reset', 'Delete Policy'], 'Tab order keeps form-wrapped destructive command last');

    const variants = await page.evaluate(() => {
      const host = document.createElement('div');
      host.className = 'page-grid-wrap';
      host.innerHTML =
        '<div class="page-grid">' +
        '  <div class="page-grid-main">' +
        '    <section class="card" id="unparted"><h2 class="card-title">Plain</h2><p class="card-desc">No structured bands.</p></section>' +
        '    <section class="card" id="plain-form-danger">' +
        '      <div class="card-head"><h2 class="card-title">Form Footer Without Push-End</h2></div>' +
        '      <div class="card-body"><p>Body</p></div>' +
        '      <div class="card-actions">' +
        '        <form method="post" action="/records/1/save"><button type="submit" class="btn btn-primary">Save</button></form>' +
        '        <form method="post" action="/records/1/remove"><button type="submit" class="btn btn-danger">Remove</button></form>' +
        '      </div>' +
        '    </section>' +
        '    <div class="item-list-wrap" id="form-actions-list">' +
        '      <ul class="item-list">' +
        '        <li class="item-list-row">' +
        '          <div class="item-list-main"><input class="form-input" value="Alpha" aria-label="Alpha"></div>' +
        '          <div class="item-list-actions"><form method="post" action="/items/1/retire"><button type="submit" class="btn btn-sm">Retire</button></form></div>' +
        '        </li>' +
        '        <li class="item-list-row">' +
        '          <div class="item-list-main"><input class="form-input" value="Beta" aria-label="Beta"></div>' +
        '          <div class="item-list-actions"><form method="post" action="/items/2/remove"><button type="submit" class="btn btn-sm btn-danger">Remove</button></form></div>' +
        '        </li>' +
        '      </ul>' +
        '    </div>' +
        '  </div>' +
        '</div>';
      document.body.appendChild(host);

      const unparted = document.getElementById('unparted');
      const unpartedPad = getComputedStyle(unparted).paddingLeft;
      const bar = document.querySelector('#plain-form-danger .card-actions');
      const btns = Array.from(bar.querySelectorAll('button')).map(b => b.getBoundingClientRect());
      const barRect = bar.getBoundingClientRect();
      const padR = parseFloat(getComputedStyle(bar).paddingRight);
      const listAct = Array.from(document.querySelectorAll('#form-actions-list .item-list-actions')).map(a => a.getBoundingClientRect());

      document.documentElement.dir = 'rtl';
      const rtlBar = bar.getBoundingClientRect();
      const rtlBtns = Array.from(bar.querySelectorAll('button')).map(b => b.getBoundingClientRect());
      const rtlPadL = parseFloat(getComputedStyle(bar).paddingLeft);
      const rtlListAct = Array.from(document.querySelectorAll('#form-actions-list .item-list-actions')).map(a => a.getBoundingClientRect());
      document.documentElement.dir = '';
      host.remove();

      return {
        unpartedPad,
        ltrDangerAtRight: Math.abs(btns[1].right - (barRect.right - padR)) <= 2 && btns[1].left - btns[0].right > 40,
        rtlDangerAtLeft: Math.abs(rtlBtns[1].left - (rtlBar.left + rtlPadL)) <= 2 && rtlBtns[0].left - rtlBtns[1].right > 40,
        ltrColAligned: Math.abs(listAct[0].left - listAct[1].left) <= 1 && Math.abs(listAct[0].width - listAct[1].width) <= 1,
        rtlColAligned: Math.abs(rtlListAct[0].left - rtlListAct[1].left) <= 1 && Math.abs(rtlListAct[0].width - rtlListAct[1].width) <= 1
      };
    });

    assert.equal(variants.unpartedPad, '16px', 'unparted plain .card keeps 16px padding');
    assert.equal(variants.ltrDangerAtRight, true, 'plain card form-wrapped danger button aligns to inline-end in LTR even without .push-end');
    assert.equal(variants.rtlDangerAtLeft, true, 'plain card form-wrapped danger button aligns to inline-end in RTL');
    assert.equal(variants.ltrColAligned, true, 'form-wrapped item-list actions align cleanly in LTR');
    assert.equal(variants.rtlColAligned, true, 'form-wrapped item-list actions align cleanly in RTL');

    // 3. Light/dark Axe checks on samples/record-page.html, plus disclosure card preservation in flow-controls.html.
    for (const theme of ['light', 'dark']) {
      await page.goto(ROOT + '/samples/record-page.html');
      await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
      const axe = await new AxeBuilder({ page }).withRules([
        'color-contrast', 'aria-allowed-attr', 'aria-allowed-role', 'aria-valid-attr-value',
        'aria-required-children', 'aria-required-parent', 'button-name', 'label'
      ]).analyze();
      assert.deepEqual(axe.violations, [], theme + ': axe violations');
    }

    // 4. Existing disclosure card preservation: title stays 14px (--text-md) and trailing .btn-danger without .push-end is unchanged.
    await page.goto(ROOT + '/tests/fixtures/flow-controls.html');
    await page.waitForSelector('.card.disclose-ready');
    await page.click('#step-1 .card-toggle');
    const disc = await page.evaluate(() => {
      const titleSize = getComputedStyle(document.querySelector('#step-1 .card-title')).fontSize;
      const bar = document.querySelector('#step-1 .card-actions');
      const btns = Array.from(bar.querySelectorAll('button')).map(b => b.getBoundingClientRect());
      const danger = btns[btns.length - 1];
      const prev = btns[btns.length - 2];
      return { titleSize, dangerGap: Math.round(danger.left - prev.right) };
    });
    assert.equal(disc.titleSize, '14px', 'disclosure card keeps 14px title size');
    assert.ok(disc.dangerGap < 16, 'existing disclosure card action spacing unchanged, got gap ' + disc.dangerGap);

    if (engine === 'chromium') {
      await page.goto(ROOT + '/samples/record-page.html');
      await page.emulateMedia({ forcedColors: 'active' });
      const fc = await page.evaluate(() => getComputedStyle(document.querySelector('.item-list-row')).borderTopWidth);
      assert.equal(fc, '1px', 'forced colors preserves item-list-row border');
    }

    assert.deepEqual(errors, []);
    console.log('PASS plain card parts, configurable item list and asymmetric page grid verified across all viewports');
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
