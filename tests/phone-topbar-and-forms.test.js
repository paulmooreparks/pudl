/* Focused regression suite for shared top bars and form rows in folded
   toolbar menus. Exercises narrow shared top bar bounds, resize refit, wide,
   RTL, no-script, ordinary top bar and topbar-chrome folding toolbar controls,
   plus folded form submission, overrides, disabled/hidden states, passive
   notices and kept unsupported forms. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { launch, ROOT, settled, resize } = require('./lib');

let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
  if (!ok) failures++;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
}

function expectedAsset(name) {
  const min = process.env.PUDL_MIN === '1';
  const diskPath = path.join(__dirname, '..', 'dist', min ? 'min' : '', name);
  const diskBytes = fs.readFileSync(diskPath);
  const servedBytes = min && name.endsWith('.css')
    ? Buffer.from(diskBytes.toString('utf8').replace(/url\((["']?)\.\.\//g, 'url($1/dist/'), 'utf8')
    : diskBytes;
  return { min, diskHash: sha256(diskBytes), servedHash: sha256(servedBytes) };
}

function trackAssets(page, seen) {
  page.on('response', async res => {
    try {
      const u = new URL(res.url());
      if (u.pathname === '/dist/pudl.css' || u.pathname === '/dist/pudl-toolbar.js') {
        const name = path.basename(u.pathname);
        if (!seen[name] && res.status() === 200) {
          seen[name] = sha256(await res.body());
        }
      }
    } catch (_) {}
  });
}

async function ensureOpen(page, btn, panelSel) {
  if (!(await page.locator(panelSel + ':popover-open').count())) {
    await btn.click();
    await page.waitForSelector(panelSel + ':popover-open');
  }
}

async function ensureClosed(page, panelSel) {
  if (await page.locator(panelSel + ':popover-open').count()) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(sel => !document.querySelector(sel + ':popover-open'), panelSel);
  }
}

async function guardNetwork(context, blocked) {
  await context.route('**/*', route => {
    const req = route.request();
    const url = req.url();
    const okOrigin = url.startsWith(ROOT + '/') || url === ROOT || url.startsWith('data:');
    if (req.method() !== 'GET' || !okOrigin) {
      blocked.push({ method: req.method(), url });
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
}

async function measureTopbar(page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.topbar');
    const cs = getComputedStyle(bar);
    const box = sel => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const barRect = bar.getBoundingClientRect();
    const menus = box('.site-menubar');
    const sw = box('.source-switch');
    const holder = box('.topbar-chrome');
    const pill = box('.account-status');
    const rtl = cs.direction === 'rtl';
    const overlapPillSw = sw && pill ? Math.max(0, Math.min(sw.right, pill.right) - Math.max(sw.left, pill.left)) * (Math.min(sw.bottom, pill.bottom) > Math.max(sw.top, pill.top) ? 1 : 0) : 0;
    const overlapMenusSw = menus && sw ? Math.max(0, Math.min(menus.right, sw.right) - Math.max(menus.left, sw.left)) * (Math.min(menus.bottom, sw.bottom) > Math.max(menus.top, sw.top) ? 1 : 0) : 0;
    const built = document.querySelector('.site-menubar .menubar-row');
    const collapsed = !!(built && built.classList.contains('menubar-collapsed'));
    const titleGlyphs = !!(built && built.classList.contains('menubar-title-glyphs'));
    return {
      viewport: window.innerWidth,
      dir: cs.direction,
      rtl,
      coarse: window.matchMedia('(pointer: coarse)').matches,
      flexWrap: cs.flexWrap,
      clientWidth: bar.clientWidth,
      scrollWidth: bar.scrollWidth,
      bar: { left: barRect.left, right: barRect.right, top: barRect.top, bottom: barRect.bottom, width: barRect.width, height: barRect.height },
      menus, sw, holder, pill,
      overlapPillSw, overlapMenusSw,
      collapsed, titleGlyphs,
      sameRow: !!(menus && sw && holder && pill &&
        Math.max(menus.top, sw.top, holder.top, pill.top) < Math.min(menus.bottom, sw.bottom, holder.bottom, pill.bottom))
    };
  });
}

function topbarClean(m) {
  if (!m.menus || !m.sw || !m.holder || !m.pill) return false;
  const eps = 1;
  const insideBar = m.menus.left >= m.bar.left - eps && m.menus.right <= m.bar.right + eps &&
    m.sw.left >= m.bar.left - eps && m.sw.right <= m.bar.right + eps &&
    m.holder.left >= m.bar.left - eps && m.holder.right <= m.bar.right + eps &&
    m.pill.left >= m.bar.left - eps && m.pill.right <= m.bar.right + eps;
  const holderFitsPill = m.holder.width >= m.pill.width - eps &&
    m.pill.left >= m.holder.left - eps && m.pill.right <= m.holder.right + eps;
  const ordered = m.rtl
    ? (m.menus.left >= m.sw.right - 0.5 && m.sw.left >= m.pill.right - 0.5 && m.sw.left >= m.holder.right - 0.5)
    : (m.sw.left >= m.menus.right - 0.5 && m.pill.left >= m.sw.right - 0.5 && m.holder.left >= m.sw.right - 0.5);
  return m.flexWrap === 'nowrap' &&
    m.scrollWidth <= m.clientWidth + eps &&
    m.sameRow && insideBar && holderFitsPill && ordered &&
    m.overlapPillSw <= 0.5 && m.overlapMenusSw <= 0.5;
}

(async () => {
  const browser = await launch();
  const errors = [];
  const blocked = [];
  const loadedAssets = {};

  try {
    /* =========================================================================
       PART 1: SHARED TOP BAR
       ========================================================================= */

    /* 1A. Fresh initial loads at 390px and 320px (coarse pointer, LTR). */
    for (const vw of [390, 320]) {
      const ctx = await browser.newContext({ viewport: { width: vw, height: 844 }, hasTouch: true });
      await guardNetwork(ctx, blocked);
      const p = await ctx.newPage();
      trackAssets(p, loadedAssets);
      p.on('pageerror', e => errors.push(`shared-topbar-${vw}: ${e.message}`));
      await p.goto(ROOT + '/tests/fixtures/phone-shared-topbar.html');
      await settled(p);
      const m = await measureTopbar(p);
      check(`shared topbar initial ${vw}px LTR reserves .topbar-chrome and prevents pill/switch overlap within scroll bounds`,
        topbarClean(m) && m.collapsed, m);
      await ctx.close();
    }

    /* 1B. Resize refit in LTR and RTL: wide -> glyph-only transition -> 390 -> 320 -> 390 -> wide. */
    for (const dir of ['ltr', 'rtl']) {
      const ctx = await browser.newContext({ viewport: { width: 1000, height: 844 }, hasTouch: true });
      await guardNetwork(ctx, blocked);
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(`shared-topbar-resize-${dir}: ${e.message}`));
      await p.goto(ROOT + '/tests/fixtures/phone-shared-topbar.html');
      await settled(p);
      if (dir === 'rtl') {
        await p.evaluate(() => { document.documentElement.dir = 'rtl'; });
        await settled(p);
      }
      const wide = await measureTopbar(p);
      check(`shared topbar wide 1000px ${dir.toUpperCase()} control stays unfolded and non-overlapping`,
        topbarClean(wide) && !wide.collapsed && !wide.titleGlyphs, wide);

      /* Step down to observe the title-glyphs transition before collapse. */
      let glyphShot = null;
      for (const w of [720, 660, 620, 580, 540, 500, 460]) {
        await resize(p, { width: w, height: 844 });
        const cur = await measureTopbar(p);
        if (cur.titleGlyphs && !cur.collapsed) { glyphShot = cur; break; }
      }
      check(`shared topbar ${dir.toUpperCase()} glyph-only transition fits cleanly without overlap`,
        !!glyphShot && topbarClean(glyphShot), glyphShot || 'title-glyphs stage not reached');

      await resize(p, { width: 390, height: 844 });
      const n390 = await measureTopbar(p);
      check(`shared topbar resized to 390px ${dir.toUpperCase()} refits with zero overlap and no horizontal overflow`,
        topbarClean(n390) && n390.collapsed, n390);

      await resize(p, { width: 320, height: 844 });
      const n320 = await measureTopbar(p);
      check(`shared topbar resized to 320px ${dir.toUpperCase()} refits with zero overlap and no horizontal overflow`,
        topbarClean(n320) && n320.collapsed, n320);

      await resize(p, { width: 390, height: 844 });
      const back390 = await measureTopbar(p);
      check(`shared topbar widened back to 390px ${dir.toUpperCase()} stays clean`,
        topbarClean(back390) && back390.collapsed, back390);

      await resize(p, { width: 1000, height: 844 });
      const backWide = await measureTopbar(p);
      check(`shared topbar widened back to 1000px ${dir.toUpperCase()} unfolds cleanly`,
        topbarClean(backWide) && !backWide.collapsed && !backWide.titleGlyphs, backWide);

      await ctx.close();
    }

    /* 1C. No-script control: unenhanced shared top bar keeps wrapping without overlap or overflow. */
    for (const vw of [390, 320]) {
      const ctx = await browser.newContext({ viewport: { width: vw, height: 844 }, hasTouch: true, javaScriptEnabled: false });
      await guardNetwork(ctx, blocked);
      const p = await ctx.newPage();
      await p.goto(ROOT + '/tests/fixtures/phone-shared-topbar.html');
      const ns = await p.evaluate(() => {
        const bar = document.querySelector('.topbar');
        const box = sel => {
          const r = document.querySelector(sel).getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        };
        const overlaps = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) > 0.5 &&
          Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) > 0.5;
        const brand = box('.brand'), sw = box('.source-switch'), pill = box('.account-status');
        return {
          flexWrap: getComputedStyle(bar).flexWrap,
          clientWidth: bar.clientWidth,
          scrollWidth: bar.scrollWidth,
          brand, sw, pill,
          anyOverlap: overlaps(brand, sw) || overlaps(sw, pill) || overlaps(brand, pill)
        };
      });
      check(`shared topbar no-script ${vw}px preserves wrapping with zero overlap and no overflow`,
        ns.flexWrap === 'wrap' && ns.scrollWidth <= ns.clientWidth + 1 && !ns.anyOverlap, ns);
      await ctx.close();
    }

    /* 1D. Ordinary top bar control (enhanced page without shared folding) keeps wrapping at 320px. */
    {
      const ctx = await browser.newContext({ viewport: { width: 320, height: 844 }, hasTouch: true });
      await guardNetwork(ctx, blocked);
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(`ordinary-topbar: ${e.message}`));
      await p.goto(ROOT + '/tests/fixtures/phone-ordinary-topbar.html');
      await settled(p);
      const ord = await p.evaluate(() => {
        const bar = document.getElementById('ordinary-bar');
        const items = [...bar.querySelectorAll('.brand, .topbar-pill')].map(el => {
          const r = el.getBoundingClientRect();
          return { text: el.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
        let anyOverlap = false;
        for (let i = 0; i < items.length; i++) {
          for (let j = i + 1; j < items.length; j++) {
            const a = items[i], b = items[j];
            if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) anyOverlap = true;
          }
        }
        return {
          flexWrap: getComputedStyle(bar).flexWrap,
          clientWidth: bar.clientWidth,
          scrollWidth: bar.scrollWidth,
          wrapped: new Set(items.map(i => Math.round(i.top))).size > 1,
          anyOverlap
        };
      });
      check('ordinary topbar preserves wrapping at 320px without overlap or overflow',
        ord.flexWrap === 'wrap' && ord.wrapped && ord.scrollWidth <= ord.clientWidth + 1 && !ord.anyOverlap, ord);
      await ctx.close();
    }

    /* 1E. CSS exception control: .topbar-chrome holding a folding toolbar remains flexible and folds on resize. */
    {
      const ctx = await browser.newContext({ viewport: { width: 1000, height: 844 }, hasTouch: true });
      await guardNetwork(ctx, blocked);
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(`chrome-folding-toolbar: ${e.message}`));
      await p.goto(ROOT + '/tests/fixtures/phone-chrome-folding-toolbar.html');
      await settled(p);

      const snapshot = () => p.evaluate(() => {
        const bar = document.getElementById('chrome-fold-bar');
        const holder = document.getElementById('chrome-holder');
        const tb = document.getElementById('chrome-toolbar');
        const hcs = getComputedStyle(holder);
        const stages = [...tb.querySelectorAll(':scope > .toolbar-group')].map(g => Number(g.getAttribute('data-toolbar-stage') || '1'));
        return {
          flexWrap: getComputedStyle(bar).flexWrap,
          flexShrink: parseFloat(hcs.flexShrink),
          holderWidth: holder.getBoundingClientRect().width,
          barClient: bar.clientWidth,
          barScroll: bar.scrollWidth,
          tbClient: tb.clientWidth,
          tbScroll: tb.scrollWidth,
          stages
        };
      });

      const wide = await snapshot();
      await resize(p, { width: 390, height: 844 });
      const narrow = await snapshot();

      check('shared topbar .topbar-chrome containing a folding toolbar remains flexible and folds controls on resize',
        wide.flexWrap === 'nowrap' &&
        wide.flexShrink > 0 && narrow.flexShrink > 0 &&
        wide.stages.every(s => s === 1) &&
        narrow.holderWidth < wide.holderWidth - 10 &&
        narrow.stages.some(s => s >= 2) &&
        narrow.tbScroll <= narrow.tbClient + 1 &&
        narrow.barScroll <= narrow.barClient + 1,
        { wide, narrow });
      await ctx.close();
    }

    /* =========================================================================
       PART 2: FORM ROWS IN FOLDED MENUS
       ========================================================================= */
    {
      const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
      await guardNetwork(ctx, blocked);
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(`folded-forms: ${e.message}`));
      await p.goto(ROOT + '/tests/fixtures/phone-folded-forms.html');
      await settled(p);

      /* 2A. Wide Collect control: stage 1, 6 rows, pointer submit fires original submitter & hidden fields. */
      const wideStage = await p.evaluate(() => document.querySelector('#bar-wide [data-toolbar-group="Collect"]').getAttribute('data-toolbar-stage') || '1');
      check('folded forms wide Collect stays at stage 1', wideStage === '1', wideStage);

      await p.locator('#bar-wide .collect-btn').click();
      await p.waitForSelector('#collect-wide:popover-open');
      await p.locator('#collect-wide form[action="/collections/7/items"] button.menu-action').click();
      await settled(p);

      const wideSub = await p.evaluate(() => {
        const s = window.__submits[0];
        const origForm = document.querySelector('#collect-wide form[action="/collections/7/items"]');
        const origBtn = origForm && origForm.querySelector('button.menu-action');
        return {
          count: window.__submits.length,
          sameForm: !!(s && s.form === origForm),
          sameSubmitter: !!(s && s.submitter === origBtn),
          method: s && s.method,
          action: s && s.action,
          fields: s && s.fields,
          defaultPrevented: !!(s && s.defaultPrevented)
        };
      });
      check('folded forms wide Reading list submits original form and submitter with exact hidden fields',
        wideSub.count === 1 && wideSub.sameForm && wideSub.sameSubmitter &&
        wideSub.method === 'POST' && wideSub.action === '/collections/7/items' &&
        JSON.stringify(wideSub.fields) === '[["entry","42"],["back","/entries/42"]]' &&
        wideSub.defaultPrevented, wideSub);

      /* 2B. Narrow Collect: stage 4, exact rows/order/metadata, no duplicate inputs or IDs. */
      const narrowStage = await p.evaluate(() => document.querySelector('#bar-narrow [data-toolbar-group="Collect"]').getAttribute('data-toolbar-stage') || '1');
      check('folded forms narrow Collect reaches stage 4', narrowStage === '4', narrowStage);

      const foldBtn = p.locator('#bar-narrow [data-toolbar-group="Collect"] > .toolbar-fold > .menu-btn');
      const narrowPanelSel = '#bar-narrow [data-toolbar-group="Collect"] > .toolbar-fold > .menu-panel';
      await foldBtn.click();
      await p.waitForSelector(narrowPanelSel + ':popover-open');

      const foldedInspect = await p.evaluate(() => {
        const panel = document.querySelector('#bar-narrow [data-toolbar-group="Collect"] > .toolbar-fold > .menu-panel');
        const rows = [...panel.children].map(c => {
          const glyph = c.querySelector('.glyph');
          const link = c.querySelector('a.md-item');
          return {
            tag: c.tagName.toLowerCase(),
            classes: [...c.classList],
            role: c.getAttribute('role'),
            text: c.textContent.replace(/\s+/g, ' ').trim(),
            ariaLabel: c.getAttribute('aria-label'),
            glyph: glyph ? glyph.style.getPropertyValue('--glyph').trim() : null,
            href: link ? link.getAttribute('href') : null,
            interactive: c.matches('button, a, input, select, textarea, [tabindex]:not([tabindex="-1"])') ||
              !!c.querySelector('button, a, input, select, textarea, [tabindex]:not([tabindex="-1"])')
          };
        });
        const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
        const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
        const origForms = [...document.querySelectorAll('#collect-narrow > form')];
        const ownershipOk = origForms.length === 4 && origForms.every(f => {
          const btn = f.querySelector('button.menu-action');
          return !btn || btn.form === f;
        });
        return {
          rows,
          actionCount: panel.querySelectorAll('.menu-action').length,
          formsInsideFolded: panel.querySelectorAll('form').length,
          inputsInsideFolded: panel.querySelectorAll('input').length,
          dupIds,
          ownershipOk
        };
      });

      const expectedRowsOk = foldedInspect.rows.length === 6 &&
        foldedInspect.actionCount === 3 &&
        foldedInspect.rows[0].classes.includes('menu-action') && foldedInspect.rows[0].text === 'Reading list' &&
        foldedInspect.rows[1].classes.includes('menu-action') && foldedInspect.rows[1].text === 'Recipes to try' &&
        foldedInspect.rows[1].ariaLabel === 'Recipes to try, which already holds this entry' &&
        /glyph-check/.test(foldedInspect.rows[1].glyph || '') &&
        foldedInspect.rows[2].classes.includes('menu-action') && foldedInspect.rows[2].text === 'Garden plans' &&
        foldedInspect.rows[3].classes.includes('menu-empty') && foldedInspect.rows[3].text === 'Long reads is full' && !foldedInspect.rows[3].interactive &&
        foldedInspect.rows[4].tag === 'hr' && foldedInspect.rows[4].classes.includes('menu-sep') &&
        foldedInspect.rows[5].classes.includes('md-row') && foldedInspect.rows[5].text === 'Your collections…' && foldedInspect.rows[5].href === '#collections';
      check('folded forms narrow Collect shows all 3 actions (preserving Recipes caption, aria-label, tick), passive notice, separator and collections link in order',
        expectedRowsOk, foldedInspect.rows);
      check('folded forms narrow Collect duplicates no forms, inputs or IDs and preserves original form ownership',
        foldedInspect.formsInsideFolded === 0 && foldedInspect.inputsInsideFolded === 0 &&
        foldedInspect.dupIds.length === 0 && foldedInspect.ownershipOk, foldedInspect);

      /* Clicking the passive notice fires no submit. */
      await p.evaluate(() => { window.__submits.length = 0; });
      const notice = p.locator(narrowPanelSel + ' .menu-empty');
      const noticeCount = await notice.count();
      if (noticeCount) {
        await notice.click();
        await settled(p);
      }
      check('folded forms clicking passive notice "Long reads is full" fires no submission',
        noticeCount === 1 && await p.evaluate(() => window.__submits.length === 0), { noticeCount });

      /* 2C. Pointer activation on folded Reading list forwards to original submitter. */
      await p.evaluate(() => { window.__submits.length = 0; });
      const foldedReading = p.locator(narrowPanelSel + ' .menu-action', { hasText: 'Reading list' });
      const readingPresent = await foldedReading.count() > 0;
      if (readingPresent) {
        await foldedReading.click();
        await settled(p);
      }
      const narrowPtr = await p.evaluate(() => {
        const s = window.__submits[0];
        const origForm = document.querySelector('#collect-narrow form[action="/collections/7/items"]');
        const origBtn = origForm && origForm.querySelector('button.menu-action');
        const panel = document.querySelector('#bar-narrow [data-toolbar-group="Collect"] > .toolbar-fold > .menu-panel');
        return {
          count: window.__submits.length,
          closed: !panel.matches(':popover-open'),
          sameForm: !!(s && s.form === origForm),
          sameSubmitter: !!(s && s.submitter === origBtn),
          method: s && s.method,
          action: s && s.action,
          fields: s && s.fields,
          defaultPrevented: !!(s && s.defaultPrevented)
        };
      });
      check('folded forms narrow pointer activation of Reading list submits original form and submitter with exact hidden fields',
        readingPresent && narrowPtr.count === 1 && narrowPtr.closed &&
        narrowPtr.sameForm && narrowPtr.sameSubmitter &&
        narrowPtr.method === 'POST' && narrowPtr.action === '/collections/7/items' &&
        JSON.stringify(narrowPtr.fields) === '[["entry","42"],["back","/entries/42"]]' &&
        narrowPtr.defaultPrevented, narrowPtr);

      /* 2D. Keyboard activation (Enter on Recipes to try, Space on Garden plans). */
      await ensureClosed(p, narrowPanelSel);
      await p.evaluate(() => { window.__submits.length = 0; });
      await foldBtn.focus();
      await p.keyboard.press('ArrowDown');
      await p.waitForSelector(narrowPanelSel + ':popover-open');
      await p.keyboard.press('ArrowDown');
      const focusedBeforeEnter = await p.evaluate(() => document.activeElement && document.activeElement.textContent.replace(/\s+/g, ' ').trim());
      await p.keyboard.press('Enter');
      await settled(p);
      const narrowKeyEnter = await p.evaluate(() => {
        const s = window.__submits[0];
        const origForm = document.querySelector('#collect-narrow form[action="/collections/8/items"]');
        const origBtn = origForm && origForm.querySelector('button.menu-action');
        return {
          count: window.__submits.length,
          sameForm: !!(s && s.form === origForm),
          sameSubmitter: !!(s && s.submitter === origBtn),
          action: s && s.action,
          fields: s && s.fields
        };
      });
      check('folded forms narrow keyboard Enter on Recipes to try submits its original button and fields',
        focusedBeforeEnter === 'Recipes to try' && narrowKeyEnter.count === 1 &&
        narrowKeyEnter.sameForm && narrowKeyEnter.sameSubmitter &&
        narrowKeyEnter.action === '/collections/8/items' &&
        JSON.stringify(narrowKeyEnter.fields) === '[["entry","42"],["back","/entries/42"]]',
        { focusedBeforeEnter, narrowKeyEnter });

      await ensureClosed(p, narrowPanelSel);
      await p.evaluate(() => { window.__submits.length = 0; });
      await foldBtn.focus();
      await p.keyboard.press('ArrowDown');
      await p.waitForSelector(narrowPanelSel + ':popover-open');
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press('ArrowDown');
      const focusedBeforeSpace = await p.evaluate(() => document.activeElement && document.activeElement.textContent.replace(/\s+/g, ' ').trim());
      await p.keyboard.press('Space');
      await settled(p);
      const narrowKeySpace = await p.evaluate(() => {
        const s = window.__submits[0];
        const origForm = document.querySelector('#collect-narrow form[action="/collections/9/items"]');
        const origBtn = origForm && origForm.querySelector('button.menu-action');
        return {
          count: window.__submits.length,
          sameForm: !!(s && s.form === origForm),
          sameSubmitter: !!(s && s.submitter === origBtn),
          action: s && s.action,
          fields: s && s.fields
        };
      });
      check('folded forms narrow keyboard Space on Garden plans submits its original button and fields',
        focusedBeforeSpace === 'Garden plans' && narrowKeySpace.count === 1 &&
        narrowKeySpace.sameForm && narrowKeySpace.sameSubmitter &&
        narrowKeySpace.action === '/collections/9/items' &&
        JSON.stringify(narrowKeySpace.fields) === '[["entry","42"],["back","/entries/42"]]',
        { focusedBeforeSpace, narrowKeySpace });

      await ctx.close();
    }

    /* 2E. Folded forms no-script native control: forms, submitters and hidden fields remain directly present. */
    {
      const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, javaScriptEnabled: false });
      await guardNetwork(ctx, blocked);
      const p = await ctx.newPage();
      await p.goto(ROOT + '/tests/fixtures/phone-folded-forms.html');
      const nativeOk = await p.evaluate(() => {
        const forms = [...document.querySelectorAll('#collect-wide > form')];
        const f0 = forms[0], b0 = f0 && f0.querySelector('button.menu-action[type="submit"]');
        const fields = f0 ? [...new FormData(f0, b0).entries()] : [];
        return {
          formCount: forms.length,
          action: f0 && f0.getAttribute('action'),
          method: f0 && f0.getAttribute('method'),
          btnOwned: !!(b0 && b0.form === f0),
          fields
        };
      });
      check('folded forms no-script retains native forms, hidden fields and submitter ownership',
        nativeOk.formCount === 4 && nativeOk.action === '/collections/7/items' &&
        nativeOk.method === 'post' && nativeOk.btnOwned &&
        JSON.stringify(nativeOk.fields) === '[["entry","42"],["back","/entries/42"]]', nativeOk);
      await ctx.close();
    }

    /* =========================================================================
       PART 3: EXTENDED FORM CASES (OVERRIDES, DISABLED, HIDDEN, NOTICES,
       UNSUPPORTED FORMS, KEPT UNSUPPORTED FORM, CANCELLATION, REPEATED FOLD)
       ========================================================================= */
    {
      const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
      await guardNetwork(ctx, blocked);
      const p = await ctx.newPage();
      p.on('pageerror', e => errors.push(`folded-form-cases: ${e.message}`));
      await p.goto(ROOT + '/tests/fixtures/phone-folded-form-cases.html');
      await settled(p);

      const setBoxWidth = async w => {
        await p.evaluate(w => {
          const box = document.getElementById('cases-box');
          const bar = document.getElementById('cases-bar');
          box.style.width = w + 'px';
          pudlToolbar.fit(bar);
        }, w);
        await settled(p);
      };

      /* Fold Collect group at 330px (repeated fold check: fold -> unfold -> fold). */
      await setBoxWidth(330);
      await setBoxWidth(820);
      await setBoxWidth(330);

      const stages = await p.evaluate(() => ({
        collect: document.querySelector('#cases-bar [data-toolbar-group="Collect"]').getAttribute('data-toolbar-stage'),
        kept: document.querySelector('#cases-bar [data-toolbar-group="Quick note"]').getAttribute('data-toolbar-stage')
      }));
      check('folded form cases: Collect folds while data-toolbar-keep unsupported form group stays at stage 1',
        Number(stages.collect) >= 3 && stages.kept === '1', stages);

      const foldBtn = p.locator('#cases-bar [data-toolbar-group="Collect"] > .toolbar-fold > .menu-btn');
      const casesPanelSel = '#cases-bar [data-toolbar-group="Collect"] > .toolbar-fold > .menu-panel';
      await foldBtn.click();
      await p.waitForSelector(casesPanelSel + ':popover-open');

      const inspect = await p.evaluate(() => {
        const panel = document.querySelector('#cases-bar [data-toolbar-group="Collect"] > .toolbar-fold > .menu-panel');
        const rows = [...panel.children].map(c => {
          const glyph = c.querySelector('.glyph');
          return {
            tag: c.tagName.toLowerCase(),
            classes: [...c.classList],
            text: c.textContent.replace(/\s+/g, ' ').trim(),
            ariaLabel: c.getAttribute('aria-label'),
            disabled: !!c.disabled || c.getAttribute('aria-disabled') === 'true',
            glyph: glyph ? glyph.style.getPropertyValue('--glyph').trim() : null,
            interactiveInside: !!c.querySelector('a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
          };
        });
        const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
        return {
          rows,
          dupIds: ids.filter((id, i) => ids.indexOf(id) !== i),
          formsInFold: panel.querySelectorAll('form').length,
          inputsInFold: panel.querySelectorAll('input').length
        };
      });

      const texts = inspect.rows.map(r => r.text);
      const expectedTexts = [
        'Add item',
        'Archive',
        'Disabled submit',
        'Aria disabled submit',
        'Visible sibling',
        'Form passive notice',
        'Direct passive notice',
        'Ordinary longer label',
        '',
        'Manage items…'
      ];
      check('folded form cases: exact row order includes named submitters, disabled submitters, visible sibling, passive form/direct notices and ordinary action while skipping hidden and unsupported forms',
        JSON.stringify(texts) === JSON.stringify(expectedTexts), { texts, expectedTexts, rows: inspect.rows });

      const archiveRow = inspect.rows.find(r => r.text === 'Archive');
      const formNotice = inspect.rows.find(r => r.text === 'Form passive notice');
      const directNotice = inspect.rows.find(r => r.text === 'Direct passive notice');
      const disRow = inspect.rows.find(r => r.text === 'Disabled submit');
      const ariaDisRow = inspect.rows.find(r => r.text === 'Aria disabled submit');

      check('folded form cases: Archive form action keeps visible label, longer aria-label and check glyph; ordinary non-form label retains existing behavior',
        !!archiveRow && archiveRow.ariaLabel === 'Archive item 99 to vault' && /glyph-check/.test(archiveRow.glyph || '') &&
        texts.includes('Ordinary longer label'), { archiveRow, texts });

      check('folded form cases: both form notice and direct .menu-empty notice are passive text without interactive descendants (and form with link inside notice is skipped)',
        !!formNotice && formNotice.classes.includes('menu-empty') && !formNotice.interactiveInside &&
        !!directNotice && directNotice.classes.includes('menu-empty') && !directNotice.interactiveInside &&
        !texts.some(t => /nested link/.test(t)),
        { formNotice, directNotice, texts });

      check('folded form cases: disabled and aria-disabled submitters stay disabled in folded menu',
        !!disRow && disRow.disabled && !!ariaDisRow && ariaDisRow.disabled, { disRow, ariaDisRow });

      check('folded form cases: no duplicate forms, inputs or IDs in document',
        inspect.dupIds.length === 0 && inspect.formsInFold === 0 && inspect.inputsInFold === 0, inspect);

      /* Disabled and aria-disabled submitters fire 0 submits when clicked. */
      await p.evaluate(() => { window.__submits.length = 0; });
      const disLoc = p.locator(casesPanelSel + ' .menu-action', { hasText: /^Disabled submit$/ });
      const ariaDisLoc = p.locator(casesPanelSel + ' .menu-action', { hasText: /^Aria disabled submit$/ });
      const disCount = await disLoc.count();
      const ariaDisCount = await ariaDisLoc.count();
      if (disCount) {
        await disLoc.click({ force: true });
        await settled(p);
      }
      if (ariaDisCount) {
        await ensureOpen(p, foldBtn, casesPanelSel);
        await ariaDisLoc.click({ force: true });
        await settled(p);
      }
      check('folded form cases: disabled and aria-disabled folded submitters fire zero submissions',
        disCount === 1 && ariaDisCount === 1 && await p.evaluate(() => window.__submits.length === 0), { disCount, ariaDisCount });

      /* Two named submitters with different overrides (formaction/formmethod/name/value). */
      await p.evaluate(() => { window.__submits.length = 0; });
      await ensureOpen(p, foldBtn, casesPanelSel);
      const addLoc = p.locator(casesPanelSel + ' .menu-action', { hasText: 'Add item' });
      if (await addLoc.count()) {
        await addLoc.click();
        await settled(p);
      }
      const subAdd = await p.evaluate(() => {
        const s = window.__submits[0];
        return s ? {
          count: window.__submits.length,
          sameForm: s.form === document.getElementById('form-multi'),
          sameSubmitter: s.submitter === document.getElementById('sub-add'),
          formAction: s.formAction,
          formMethod: s.formMethod,
          fields: s.fields
        } : { count: 0 };
      });
      check('folded form cases: first named submitter (Add item) submits exact override and fields once after repeated folding',
        subAdd.count === 1 && subAdd.sameForm && subAdd.sameSubmitter &&
        subAdd.formAction === '/items/add' && subAdd.formMethod === 'post' &&
        JSON.stringify(subAdd.fields) === '[["entry","99"],["intent","add"]]', subAdd);

      await p.evaluate(() => { window.__submits.length = 0; });
      await ensureOpen(p, foldBtn, casesPanelSel);
      const archLoc = p.locator(casesPanelSel + ' .menu-action', { hasText: 'Archive' });
      if (await archLoc.count()) {
        await archLoc.click();
        await settled(p);
      }
      const subArch = await p.evaluate(() => {
        const s = window.__submits[0];
        return s ? {
          count: window.__submits.length,
          sameForm: s.form === document.getElementById('form-multi'),
          sameSubmitter: s.submitter === document.getElementById('sub-archive'),
          formAction: s.formAction,
          formMethod: s.formMethod,
          fields: s.fields
        } : { count: 0 };
      });
      check('folded form cases: second named submitter (Archive) submits its distinct override and fields',
        subArch.count === 1 && subArch.sameForm && subArch.sameSubmitter &&
        subArch.formAction === '/items/archive' && subArch.formMethod === 'get' &&
        JSON.stringify(subArch.fields) === '[["entry","99"],["intent","archive"]]', subArch);

      /* Click cancellation on original submitter prevents submission. */
      await p.evaluate(() => {
        window.__submits.length = 0;
        const btn = document.getElementById('sub-visible-sibling');
        btn.addEventListener('click', e => { e.preventDefault(); }, { once: true });
      });
      await ensureOpen(p, foldBtn, casesPanelSel);
      const sibLoc = p.locator(casesPanelSel + ' .menu-action', { hasText: 'Visible sibling' });
      const sibCount = await sibLoc.count();
      if (sibCount) {
        await sibLoc.click();
        await settled(p);
      }
      check('folded form cases: canceled click on original submitter fires zero submissions',
        sibCount === 1 && await p.evaluate(() => window.__submits.length === 0), { sibCount });

      await ensureClosed(p, casesPanelSel);

      /* Kept unsupported form (data-toolbar-keep) stays reachable at 330px; invalid required field blocks submit, valid field submits once. */
      await p.evaluate(() => { window.__submits.length = 0; });
      await p.locator('#kept-form-btn').click();
      await p.waitForSelector('#kept-form-menu:popover-open');
      await p.locator('#sub-kept-editable').click();
      await settled(p);
      const invalidCount = await p.evaluate(() => window.__submits.length);
      check('folded form cases: kept unsupported form blocks submission when required field is invalid', invalidCount === 0, invalidCount);

      if (!(await p.locator('#kept-form-menu:popover-open').count())) {
        await p.locator('#kept-form-btn').click();
        await p.waitForSelector('#kept-form-menu:popover-open');
      }
      await p.locator('#kept-note-input').fill('hello');
      await p.locator('#sub-kept-editable').click();
      await settled(p);
      const keptValid = await p.evaluate(() => {
        const s = window.__submits[0];
        return s ? {
          count: window.__submits.length,
          sameForm: s.form === document.getElementById('form-kept-editable'),
          sameSubmitter: s.submitter === document.getElementById('sub-kept-editable'),
          fields: s.fields
        } : { count: 0 };
      });
      check('folded form cases: kept unsupported form submits once through original form and submitter when valid',
        keptValid.count === 1 && keptValid.sameForm && keptValid.sameSubmitter &&
        JSON.stringify(keptValid.fields) === '[["entry","99"],["note","hello"],["save","note"]]', keptValid);

      await ctx.close();
    }

    const expCss = expectedAsset('pudl.css');
    const expJs = expectedAsset('pudl-toolbar.js');
    console.log(`INFO assets mode=${expCss.min ? 'min' : 'readable'} cssDisk=${expCss.diskHash.slice(0, 8)} cssServed=${(loadedAssets['pudl.css'] || '').slice(0, 8)} jsDisk=${expJs.diskHash.slice(0, 8)} jsServed=${(loadedAssets['pudl-toolbar.js'] || '').slice(0, 8)}`);
    check('loaded expected distribution assets for pudl.css and pudl-toolbar.js',
      loadedAssets['pudl.css'] === expCss.servedHash && loadedAssets['pudl-toolbar.js'] === expJs.servedHash,
      { expCss, expJs, loadedAssets });
    check('no blocked outbound or non-GET network requests attempted', blocked.length === 0, blocked);
    check('no page errors', errors.length === 0, errors);
  } finally {
    await browser.close();
  }
  console.log(failures ? failures + ' check(s) failed' : 'all checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
