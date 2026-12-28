/* Focused regression suite for window title and detail spacing across title
   bars, collapsed side docks, taskbar entries, stack rows, shared dock tabs
   and Window menu rows. Measures painted text edges rather than element box
   edges so empty space inside a growing title is detected directly. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { launch, ROOT, settled, resize } = require('./lib');

let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
  if (!ok) failures++;
}

function inRange(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function fmt(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(1) : String(value);
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
}

function expectedAssets() {
  const min = process.env.PUDL_MIN === '1';
  const cssPath = path.join(__dirname, '..', 'dist', min ? 'min' : '', 'pudl-windows.css');
  const jsPath = path.join(__dirname, '..', 'dist', min ? 'min' : '', 'pudl-windows.js');
  const cssDisk = fs.readFileSync(cssPath);
  const cssServed = min
    ? Buffer.from(cssDisk.toString('utf8').replace(/url\((["']?)\.\.\//g, 'url($1/dist/'), 'utf8')
    : cssDisk;
  const jsDisk = fs.readFileSync(jsPath);
  return {
    min,
    cssDiskHash: sha256(cssDisk),
    cssServedHash: sha256(cssServed),
    jsDiskHash: sha256(jsDisk),
    jsServedHash: sha256(jsDisk)
  };
}

async function measureTitlePair(page, winSelector) {
  return page.evaluate(sel => {
    const win = document.querySelector(sel);
    const head = win.querySelector(':scope > .win-head');
    const title = head.querySelector(':scope > .win-title');
    const detail = head.querySelector(':scope > .win-title-detail');
    const statuses = head.querySelector(':scope > .win-statuses');
    const chrome = head.querySelector(':scope > .win-chrome');
    const hcs = getComputedStyle(head);
    const rtl = hcs.direction === 'rtl';
    const hr = head.getBoundingClientRect();
    const tr = title.getBoundingClientRect();
    const cr = chrome.getBoundingClientRect();
    const sr = statuses && !statuses.hidden ? statuses.getBoundingClientRect() : null;

    const range = document.createRange();
    range.selectNodeContents(title);
    const textRect = range.getBoundingClientRect();

    let detailTextWidth = 0;
    let probe7ch = 0;
    if (detail && !detail.hidden) {
      const dRange = document.createRange();
      dRange.selectNodeContents(detail);
      detailTextWidth = dRange.getBoundingClientRect().width;
      const dcs = getComputedStyle(detail);
      const probe = document.createElement('span');
      probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;display:inline-block;width:7ch;padding:0;border:0;';
      probe.style.font = dcs.font;
      document.body.appendChild(probe);
      probe7ch = probe.getBoundingClientRect().width;
      probe.remove();
    }

    const innerStart = rtl
      ? hr.right - parseFloat(hcs.borderRightWidth) - parseFloat(hcs.paddingRight)
      : hr.left + parseFloat(hcs.borderLeftWidth) + parseFloat(hcs.paddingLeft);
    const innerEnd = rtl
      ? hr.left + parseFloat(hcs.borderLeftWidth) + parseFloat(hcs.paddingLeft)
      : hr.right - parseFloat(hcs.borderRightWidth) - parseFloat(hcs.paddingRight);
    const innerWidth = Math.abs(innerEnd - innerStart);

    const dr = detail && !detail.hidden ? detail.getBoundingClientRect() : null;
    const textToDetail = dr
      ? (rtl ? textRect.left - dr.right : dr.left - textRect.right)
      : null;
    const titleBoxExcess = rtl ? (textRect.left - tr.left) : (tr.right - textRect.right);
    const chromeEndOffset = rtl ? (cr.left - innerEnd) : (innerEnd - cr.right);
    const statusesBeforeChrome = sr
      ? (rtl ? (sr.left - cr.right) : (cr.left - sr.right))
      : null;
    const spareStart = dr ? (rtl ? dr.left : dr.right) : (rtl ? tr.left : tr.right);
    const spareEnd = sr ? (rtl ? sr.right : sr.left) : (rtl ? cr.right : cr.left);
    const spareMidX = (spareStart + spareEnd) / 2;
    const spareMidY = (hr.top + hr.bottom) / 2;

    return {
      dir: hcs.direction,
      rtl,
      winWidth: Math.round(win.getBoundingClientRect().width),
      headWidth: hr.width,
      innerWidth,
      headScroll: head.scrollWidth,
      headClient: head.clientWidth,
      titleWidth: tr.width,
      titleTextWidth: textRect.width,
      titleScroll: title.scrollWidth,
      titleClient: title.clientWidth,
      titleFlexGrow: parseFloat(getComputedStyle(title).flexGrow),
      titleText: title.textContent.trim(),
      titleBoxExcess,
      detailShown: !!dr,
      detailWidth: dr ? dr.width : 0,
      detailTextWidth,
      detailMinWidth: detail ? parseFloat(getComputedStyle(detail).minWidth) : 0,
      probe7ch,
      detailScroll: detail ? detail.scrollWidth : 0,
      detailClient: detail ? detail.clientWidth : 0,
      detailSep: detail ? getComputedStyle(detail, '::before').content : null,
      textToDetail,
      chromeEndOffset,
      statusesHidden: !sr,
      statusesCompact: !!(statuses && statuses.hasAttribute('data-win-status-compact')),
      statusesBeforeChrome,
      spareSpan: Math.abs(spareEnd - spareStart),
      spareMidX,
      spareMidY
    };
  }, winSelector);
}

async function measureItemPair(page, itemSelector) {
  return page.evaluate(sel => {
    const item = document.querySelector(sel);
    if (!item) return null;
    const title = item.querySelector('.win-item-title');
    const detail = item.querySelector('.win-item-detail');
    const attention = item.querySelector('.win-item-attention');
    const state = item.querySelector('.win-item-state');
    const glyph = item.querySelector('.win-item-glyph, .win-item-icon');
    const bar = item.closest('.win-bar');
    const dock = item.closest('.win-dock');
    const cs = getComputedStyle(item);
    const tcs = getComputedStyle(title);
    const dcs = detail ? getComputedStyle(detail) : null;
    const rtl = cs.direction === 'rtl';
    const ir = item.getBoundingClientRect();
    const tr = title.getBoundingClientRect();
    const titleClipped = tr.width <= 1.5 && tr.height <= 1.5 && (tcs.clipPath !== 'none' || tcs.overflow === 'hidden');
    const titleVisible = tcs.display !== 'none' && tr.width > 1.5 && !titleClipped;
    const range = document.createRange();
    range.selectNodeContents(title);
    const textRect = range.getBoundingClientRect();
    const detailHidden = !detail || detail.hidden;
    const detailClientRects = detail ? detail.getClientRects().length : 0;
    const dr = detail && !detail.hidden && dcs && dcs.display !== 'none' && detailClientRects > 0
      ? detail.getBoundingClientRect()
      : null;
    const detailVisible = !!(dr && dr.width > 1.5);
    let probe7ch = 0;
    if (detail && dcs) {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;display:inline-block;width:7ch;padding:0;border:0;';
      probe.style.font = dcs.font;
      document.body.appendChild(probe);
      probe7ch = probe.getBoundingClientRect().width;
      probe.remove();
    }
    const ar = attention && !attention.hidden && getComputedStyle(attention).display !== 'none' && attention.getClientRects().length
      ? attention.getBoundingClientRect()
      : null;
    const sr = state && state.getClientRects().length ? state.getBoundingClientRect() : null;
    const gr = glyph && !glyph.hidden && getComputedStyle(glyph).display !== 'none' && glyph.getClientRects().length
      ? glyph.getBoundingClientRect()
      : null;
    const detailRange = document.createRange();
    if (detail) detailRange.selectNodeContents(detail);
    const detailTextRect = detailVisible ? detailRange.getBoundingClientRect() : null;
    const paintedTitleEdge = rtl ? Math.max(textRect.left, tr.left) : Math.min(textRect.right, tr.right);
    const glyphToTitle = (gr && titleVisible) ? (rtl ? gr.left - tr.right : tr.left - gr.right) : null;
    const textToDetail = (titleVisible && detailVisible) ? (rtl ? paintedTitleEdge - dr.right : dr.left - paintedTitleEdge) : null;
    const titleToAttention = (titleVisible && !detailVisible && ar) ? (rtl ? paintedTitleEdge - ar.right : ar.left - paintedTitleEdge) : null;
    const titleBoxToAttention = (titleVisible && !detailVisible && ar) ? (rtl ? tr.left - ar.right : ar.left - tr.right) : null;
    const detailToAttention = (detailVisible && ar) ? (rtl ? dr.left - ar.right : ar.left - dr.right) : null;
    const detailTextToAttention = (detailTextRect && ar) ? (rtl ? detailTextRect.left - ar.right : ar.left - detailTextRect.right) : null;
    const attentionToState = (ar && sr) ? (rtl ? ar.left - sr.right : sr.left - ar.right) : null;
    const glyphToAttention = (gr && ar) ? (rtl ? gr.left - ar.right : ar.left - gr.right) : null;
    const inside = r => !!r && r.left >= ir.left - 1 && r.right <= ir.right + 1 && r.top >= ir.top - 1 && r.bottom <= ir.bottom + 1;
    const visibleParts = [gr, titleVisible ? tr : null, detailVisible ? dr : null, ar, sr].filter(Boolean);
    let noOverlaps = true;
    for (let i = 1; i < visibleParts.length; i++) {
      const a = visibleParts[i - 1], b = visibleParts[i];
      if (rtl ? a.left < b.right - 1 : a.right > b.left + 1) { noOverlaps = false; break; }
    }
    const barAttrs = bar
      ? [...bar.attributes].filter(a => a.name.startsWith('data-win-')).map(a => a.name + (a.value ? '=' + a.value : '')).sort()
      : [];
    const tabAttrs = [...item.attributes]
      .filter(a => a.name.startsWith('data-win-') || a.name.startsWith('data-dock-') || a.name === 'aria-current')
      .map(a => a.name + (a.value ? '=' + a.value : ''))
      .sort();
    const tabGlyph = item.hasAttribute('data-win-tab-glyph');
    const barGlyphs = !!(bar && bar.hasAttribute('data-win-bar-glyphs') && !bar.hasAttribute('data-win-bar-priority'));
    return {
      folded: item.hasAttribute('data-dock-label-folded'),
      tabGlyph,
      barGlyphs,
      glyphFolded: tabGlyph || barGlyphs,
      detailOver: item.hasAttribute('data-win-tab-detail-over'),
      barWidth: bar ? bar.getBoundingClientRect().width : null,
      dockWidth: dock ? dock.getBoundingClientRect().width : null,
      barAttrs,
      tabAttrs,
      itemWidth: ir.width,
      itemScroll: item.scrollWidth,
      itemClient: item.clientWidth,
      itemRect: { left: ir.left, right: ir.right, width: ir.width },
      titleDisplay: tcs.display,
      titleClipped,
      titleVisible,
      titleWidth: tr.width,
      titleClient: title.clientWidth,
      titleScroll: title.scrollWidth,
      titleTextWidth: textRect.width,
      titleInside: inside(tr),
      detailHidden,
      detailClientRects,
      detailDisplay: dcs ? dcs.display : null,
      detailVisible,
      detailWidth: dr ? dr.width : 0,
      detailMinWidth: dcs ? (parseFloat(dcs.minWidth) || 0) : 0,
      probe7ch,
      detailTextWidth: detailTextRect ? detailTextRect.width : 0,
      detailInside: dr ? inside(dr) : false,
      detailSep: detail ? getComputedStyle(detail, '::before').content : null,
      glyphInside: gr ? inside(gr) : true,
      attentionInside: ar ? inside(ar) : false,
      stateInside: sr ? inside(sr) : false,
      noOverlaps,
      glyphToTitle,
      textToDetail,
      titleToAttention,
      titleBoxToAttention,
      detailToAttention,
      detailTextToAttention,
      attentionToState,
      glyphToAttention,
      glyphRect: gr ? { left: gr.left, right: gr.right, width: gr.width, height: gr.height } : null,
      attentionRect: ar ? { left: ar.left, right: ar.right, width: ar.width, height: ar.height } : null,
      stateRect: sr ? { left: sr.left, right: sr.right, width: sr.width, height: sr.height } : null,
      ariaLabel: item.getAttribute('aria-label'),
      titleAttr: item.getAttribute('title')
    };
  }, itemSelector);
}

function shortTitleFits(m) {
  return !!m && m.titleVisible && m.titleInside &&
    m.titleWidth >= 16 && m.titleClient >= 16 &&
    m.titleScroll <= m.titleClient &&
    m.titleWidth >= m.titleTextWidth - 0.5;
}

function chromeContained(m) {
  return !!m && m.glyphInside &&
    !!m.attentionRect && m.attentionRect.width > 0 && m.attentionRect.height > 0 && m.attentionInside &&
    !!m.stateRect && m.stateRect.width > 0 && m.stateRect.height > 0 && m.stateInside &&
    m.noOverlaps &&
    inRange(m.attentionToState, 0, 12) &&
    m.itemScroll <= m.itemClient + 1;
}

function detailSuppressed(m) {
  return !!m && !m.detailVisible && m.detailDisplay === 'none' &&
    m.detailClientRects === 0 && m.detailWidth === 0;
}

function detailShownCleanly(m) {
  return !!m && m.detailVisible && m.detailDisplay !== 'none' &&
    m.detailClientRects > 0 && m.detailInside &&
    m.detailWidth > 10 && m.detailTextWidth > 10 &&
    typeof m.detailSep === 'string' && m.detailSep.includes('\u00b7') &&
    inRange(m.textToDetail, 0, 12) &&
    inRange(m.detailToAttention, 0, 10) &&
    (m.probe7ch <= 0 || m.detailWidth >= m.probe7ch - 1);
}

function soloNamesIntact(m, titleRe = /Solo/, detailRe = /Feed/) {
  return !!m &&
    titleRe.test(m.ariaLabel || '') && detailRe.test(m.ariaLabel || '') &&
    titleRe.test(m.titleAttr || '') && detailRe.test(m.titleAttr || '');
}

async function checkFrameStability(page, itemSelector, frames = 3) {
  return page.evaluate(async ([sel, count]) => {
    const snapshots = [];
    for (let i = 0; i < count; i++) {
      await new Promise(r => requestAnimationFrame(r));
      const item = document.querySelector(sel);
      const title = item && item.querySelector('.win-item-title');
      const detail = item && item.querySelector('.win-item-detail');
      snapshots.push({
        detailOver: !!(item && item.hasAttribute('data-win-tab-detail-over')),
        detailDisp: detail ? getComputedStyle(detail).display : null,
        titleW: title ? Math.round(title.getBoundingClientRect().width * 10) / 10 : null
      });
    }
    const first = snapshots[0];
    const stable = snapshots.every(s =>
      s.detailOver === first.detailOver &&
      s.detailDisp === first.detailDisp &&
      Math.abs((s.titleW || 0) - (first.titleW || 0)) <= 0.5
    );
    return { stable, snapshots };
  }, [itemSelector, frames]);
}

async function measureVerticalHead(page, winSelector) {
  return page.evaluate(sel => {
    const win = document.querySelector(sel);
    const head = win && win.querySelector(':scope > .win-head');
    if (!win || !head) return null;
    const title = head.querySelector(':scope > .win-title');
    const detail = head.querySelector(':scope > .win-title-detail');
    const statuses = head.querySelector(':scope > .win-statuses');
    const chrome = head.querySelector(':scope > .win-chrome');
    const hcs = getComputedStyle(head);
    const hr = head.getBoundingClientRect();
    const tr = title.getBoundingClientRect();
    const dr = detail && !detail.hidden ? detail.getBoundingClientRect() : null;
    const sr = statuses && !statuses.hidden && getComputedStyle(statuses).display !== 'none' && statuses.getBoundingClientRect().height > 0
      ? statuses.getBoundingClientRect() : null;
    const cr = chrome.getBoundingClientRect();

    const range = document.createRange();
    range.selectNodeContents(title);
    const textRect = range.getBoundingClientRect();
    let detailTextRect = null;
    let probe7ch = 0;
    let detailMinInline = 0;
    if (dr) {
      const dRange = document.createRange();
      dRange.selectNodeContents(detail);
      detailTextRect = dRange.getBoundingClientRect();
      const dcs = getComputedStyle(detail);
      detailMinInline = parseFloat(dcs.minInlineSize) || 0;
      const probe = document.createElement('span');
      probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;display:inline-block;writing-mode:vertical-rl;inline-size:7ch;padding:0;border:0;';
      probe.style.font = dcs.font;
      document.body.appendChild(probe);
      probe7ch = probe.getBoundingClientRect().height;
      probe.remove();
    }

    const innerStart = hr.top + parseFloat(hcs.borderTopWidth) + parseFloat(hcs.paddingTop);
    const innerEnd = hr.bottom - parseFloat(hcs.borderBottomWidth) - parseFloat(hcs.paddingBottom);
    const innerInline = innerEnd - innerStart;

    const buttons = [...chrome.querySelectorAll('.win-btn')]
      .filter(b => getComputedStyle(b).display !== 'none')
      .map(b => {
        const r = b.getBoundingClientRect();
        return { action: b.getAttribute('data-win-action'), top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
      })
      .sort((a, b) => a.top - b.top);
    let buttonsNonOverlapping = buttons.length >= 2;
    for (let i = 1; i < buttons.length; i++) {
      if (buttons[i - 1].bottom > buttons[i].top + 1) buttonsNonOverlapping = false;
    }
    const buttonsInsideHead = buttons.every(b =>
      b.top >= hr.top - 1 && b.bottom <= hr.bottom + 1 &&
      b.left >= hr.left - 1 && b.right <= hr.right + 1
    );

    const textToDetail = dr ? (dr.top - textRect.bottom) : null;
    const titleBoxExcess = tr.bottom - textRect.bottom;
    const chromeEndOffset = innerEnd - cr.bottom;
    const detailBeforeTrailing = dr ? ((sr ? sr.top : cr.top) - dr.bottom) : null;
    const statusesBeforeChrome = sr ? (cr.top - sr.bottom) : null;
    const detailInsideCross = !!dr && dr.left >= hr.left - 1 && dr.right <= hr.right + 1 && dr.width <= hr.width + 1;
    const detailInsideInline = !!dr && dr.top >= hr.top - 1 && dr.bottom <= hr.bottom + 1;

    return {
      edge: win.getAttribute('data-win-edge'),
      collapsed: win.classList.contains('win-collapsed'),
      shared: win.hasAttribute('data-win-dock-shared'),
      winHidden: win.hidden,
      writingMode: hcs.writingMode,
      headWidth: hr.width,
      headHeight: hr.height,
      innerInline,
      headScrollHeight: head.scrollHeight,
      headClientHeight: head.clientHeight,
      headScrollWidth: head.scrollWidth,
      headClientWidth: head.clientWidth,
      titleInline: tr.height,
      titleTextInline: textRect.height,
      titleScrollInline: title.scrollHeight,
      titleClientInline: title.clientHeight,
      titleBoxExcess,
      detailShown: !!dr,
      detailInline: dr ? dr.height : 0,
      detailBlock: dr ? dr.width : 0,
      detailTextInline: detailTextRect ? detailTextRect.height : 0,
      detailScrollInline: detail ? detail.scrollHeight : 0,
      detailClientInline: detail ? detail.clientHeight : 0,
      detailMinInline,
      probe7ch,
      detailSep: detail ? getComputedStyle(detail, '::before').content : null,
      detailLeft: dr ? dr.left : null,
      detailRight: dr ? dr.right : null,
      headLeft: hr.left,
      headRight: hr.right,
      detailInsideCross,
      detailInsideInline,
      detailInsideStrip: detailInsideCross && detailInsideInline,
      textToDetail,
      detailBeforeTrailing,
      statusesShown: !!sr,
      statusesBeforeChrome,
      chromeEndOffset,
      buttonCount: buttons.length,
      buttonsNonOverlapping,
      buttonsInsideHead
    };
  }, winSelector);
}

(async () => {
  const browser = await launch();
  const errors = [];
  let loadedCssHash = '';
  let loadedJsHash = '';

  try {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    p.on('response', async res => {
      try {
        const u = new URL(res.url());
        if (u.pathname === '/dist/pudl-windows.css' && res.status() === 200 && !loadedCssHash) {
          loadedCssHash = sha256(await res.body());
        } else if (u.pathname === '/dist/pudl-windows.js' && res.status() === 200 && !loadedJsHash) {
          loadedJsHash = sha256(await res.body());
        }
      } catch (_) {}
    });

    await p.goto(ROOT + '/tests/fixtures/window-title-detail-spacing.html');
    await p.waitForFunction(() => window.pudlWindows && document.querySelector('[data-win="feed"] .win-title-detail') && document.querySelector('[data-menubar].menubar-ready'));
    await settled(p);

    /* 1. 620px window ("Fixture Channel" + "Feed") and 960px wider window in LTR and RTL. */
    for (const dir of ['ltr', 'rtl']) {
      await p.evaluate(d => {
        document.documentElement.dir = d;
        const w = document.querySelector('[data-win="feed"]');
        w.style.setProperty('--win-w', '0.62');
      }, dir);
      await settled(p);

      const m620 = await measureTitlePair(p, '[data-win="feed"]');
      console.log(`INFO title-620-${dir} winW=${m620.winWidth} textToDetail=${fmt(m620.textToDetail)} titleBoxExcess=${fmt(m620.titleBoxExcess)} detailW=${fmt(m620.detailWidth)} chromeEnd=${fmt(m620.chromeEndOffset)} statusToChrome=${fmt(m620.statusesBeforeChrome)}`);
      check(`620px ${dir.toUpperCase()} keeps painted title text close to detail separator and trailing controls aligned`,
        m620.winWidth === 620 && m620.detailShown &&
        m620.titleTextWidth > 10 && m620.detailTextWidth > 10 &&
        typeof m620.detailSep === 'string' && m620.detailSep.includes('\u00b7') &&
        inRange(m620.textToDetail, 0, 12) &&
        inRange(m620.titleBoxExcess, -1, 4) &&
        inRange(Math.abs(m620.chromeEndOffset), 0, 2) &&
        inRange(m620.statusesBeforeChrome, 6, 14) &&
        m620.titleText === 'Fixture Channel' &&
        m620.headScroll <= m620.headClient + 1, m620);

      /* Status hidden (data-win-state-title="none" + host status hidden) keeps chrome pinned at trailing edge. */
      await p.evaluate(() => {
        const w = document.querySelector('[data-win="feed"]');
        w.setAttribute('data-win-state-title', 'none');
        document.getElementById('feed-host-status').hidden = true;
      });
      await settled(p);
      const m620NoStatus = await measureTitlePair(p, '[data-win="feed"]');
      check(`620px ${dir.toUpperCase()} with hidden .win-statuses keeps .win-chrome aligned at trailing edge`,
        m620NoStatus.statusesHidden &&
        m620NoStatus.titleTextWidth > 10 && m620NoStatus.detailTextWidth > 10 &&
        inRange(m620NoStatus.textToDetail, 0, 12) &&
        inRange(Math.abs(m620NoStatus.chromeEndOffset), 0, 2), m620NoStatus);

      await p.evaluate(() => {
        const w = document.querySelector('[data-win="feed"]');
        w.removeAttribute('data-win-state-title');
        document.getElementById('feed-host-status').hidden = false;
        w.style.setProperty('--win-w', '0.96');
      });
      await settled(p);

      const m960 = await measureTitlePair(p, '[data-win="feed"]');
      console.log(`INFO title-960-${dir} winW=${m960.winWidth} textToDetail=${fmt(m960.textToDetail)} titleBoxExcess=${fmt(m960.titleBoxExcess)} detailW=${fmt(m960.detailWidth)} chromeEnd=${fmt(m960.chromeEndOffset)}`);
      check(`960px wider ${dir.toUpperCase()} keeps painted title text close to detail separator and trailing controls aligned`,
        m960.winWidth === 960 && m960.detailShown &&
        m960.titleTextWidth > 10 && m960.detailTextWidth > 10 &&
        typeof m960.detailSep === 'string' && m960.detailSep.includes('\u00b7') &&
        inRange(m960.textToDetail, 0, 12) &&
        inRange(m960.titleBoxExcess, -1, 4) &&
        inRange(Math.abs(m960.chromeEndOffset), 0, 2) &&
        inRange(m960.statusesBeforeChrome, 6, 14), m960);
    }

    /* Reset to LTR and 620px. */
    await p.evaluate(() => {
      document.documentElement.dir = 'ltr';
      document.querySelector('[data-win="feed"]').style.setProperty('--win-w', '0.62');
    });
    await settled(p);

    /* 2. Dragging from the spare trailing title bar area moves the window. */
    const preDrag = await measureTitlePair(p, '[data-win="feed"]');
    const spareHit = await p.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return el ? { tag: el.tagName.toLowerCase(), isHead: el.classList.contains('win-head') } : null;
    }, [preDrag.spareMidX, preDrag.spareMidY]);
    const beforeRect = await p.locator('[data-win="feed"]').boundingBox();
    await p.mouse.move(preDrag.spareMidX, preDrag.spareMidY);
    await p.mouse.down();
    await p.mouse.move(preDrag.spareMidX + 60, preDrag.spareMidY + 40, { steps: 4 });
    await p.mouse.up();
    await settled(p);
    const afterRect = await p.locator('[data-win="feed"]').boundingBox();
    check('dragging from the spare title bar area after the detail moves the window',
      inRange(preDrag.spareSpan, 10, 600) && spareHit && spareHit.isHead &&
      Math.abs((afterRect.x - beforeRect.x) - 60) <= 4 &&
      Math.abs((afterRect.y - beforeRect.y) - 40) <= 4,
      { spareSpan: preDrag.spareSpan, spareHit, dx: afterRect.x - beforeRect.x, dy: afterRect.y - beforeRect.y });

    /* Move back to original spot for naming and truncation checks. */
    await p.evaluate(() => {
      const w = document.querySelector('[data-win="feed"]');
      w.style.setProperty('--win-x', '0.02');
      w.style.setProperty('--win-y', '0.04');
      w.style.setProperty('--win-w', '0.62');
    });
    await settled(p);

    /* 3. Heading accessible name excludes detail while Window menu row displays full title and detail. */
    await p.locator('[data-menubar] .menubar-title', { hasText: 'Window' }).click();
    await p.waitForSelector('.menubar-panel:popover-open');
    await settled(p);
    const naming = await p.evaluate(() => {
      const title = document.querySelector('[data-win="feed"] .win-title');
      const win = document.querySelector('[data-win="feed"]');
      const rows = [...document.querySelectorAll('.menubar-panel:popover-open .menu-action')].map(r => r.textContent.replace(/\s+/g, ' ').trim());
      return {
        detailOf: pudlWindows.detailOf('feed'),
        headingText: title.textContent.trim(),
        headingAria: title.getAttribute('aria-label'),
        winLabelledBy: win.getAttribute('aria-labelledby'),
        titleId: title.id,
        windowMenuRows: rows
      };
    });
    await p.keyboard.press('Escape');
    await settled(p);
    check('detail does not join heading name while Window menu retains full title and detail text',
      naming.detailOf === 'Feed' &&
      naming.headingText === 'Fixture Channel' && !naming.headingAria &&
      naming.winLabelledBy === naming.titleId &&
      naming.windowMenuRows.some(r => r.includes('Fixture Channel \u00b7 Feed')),
      naming);

    /* 4. Truncation combinations:
       4A. Long title + short detail (narrow 440px).
       4B. Short title + long detail (wide 620px: detail reaches 40% cap within rounding, title intact).
       4C. Narrow window with both long (400px: detail matches independent 7ch probe floor, title keeps majority). */
    await p.evaluate(() => {
      const w = document.querySelector('[data-win="feed"]');
      w.style.setProperty('--win-w', '0.44');
      pudlWindows.retitle('feed', 'Report 12 Summary: Quarterly Sales by Every Region', 'Feed');
    });
    await settled(p);
    const longShort = await measureTitlePair(p, '[data-win="feed"]');
    check('long title with short detail truncates title without pushing title off bar and keeps chrome aligned',
      longShort.titleTextWidth > 10 && longShort.detailTextWidth > 10 &&
      longShort.titleScroll > longShort.titleClient &&
      longShort.titleWidth > longShort.detailWidth &&
      longShort.titleWidth >= 100 &&
      longShort.headScroll <= longShort.headClient + 1 &&
      inRange(Math.abs(longShort.chromeEndOffset), 0, 2), longShort);

    await p.evaluate(() => {
      const w = document.querySelector('[data-win="feed"]');
      w.style.setProperty('--win-w', '0.62');
      pudlWindows.retitle('feed', 'Fixture Channel', 'Very Long Workspace Detail Description That Exceeds Forty Percent');
    });
    await settled(p);
    const shortLong = await measureTitlePair(p, '[data-win="feed"]');
    const capTarget = shortLong.innerWidth * 0.40;
    check('short title with long detail reaches 40% cap within rounding, keeps title intact, keeps separator adjacent and keeps chrome aligned',
      shortLong.titleTextWidth > 10 && shortLong.detailTextWidth > 10 &&
      shortLong.titleScroll <= shortLong.titleClient + 1 &&
      inRange(shortLong.textToDetail, 0, 12) &&
      Math.abs(shortLong.detailWidth - capTarget) <= 3 &&
      shortLong.detailScroll > shortLong.detailClient &&
      inRange(Math.abs(shortLong.chromeEndOffset), 0, 2),
      { capTarget, detailWidth: shortLong.detailWidth, textToDetail: shortLong.textToDetail, chromeEndOffset: shortLong.chromeEndOffset });

    await p.evaluate(() => {
      const w = document.querySelector('[data-win="feed"]');
      w.style.setProperty('--win-w', '0.40');
      pudlWindows.retitle('feed', 'Report 12 Summary: Quarterly Sales by Every Region', 'Very Long Workspace Detail Description');
    });
    await settled(p);
    const bothLong = await measureTitlePair(p, '[data-win="feed"]');
    check('narrow window with both long honors independent 7ch detail floor, title priority and aligned chrome',
      bothLong.titleTextWidth > 10 && bothLong.detailTextWidth > 10 &&
      bothLong.probe7ch > 30 &&
      Math.abs(bothLong.detailMinWidth - bothLong.probe7ch) <= 1.5 &&
      bothLong.detailWidth >= bothLong.probe7ch - 1 &&
      bothLong.titleWidth > bothLong.detailWidth &&
      bothLong.headScroll <= bothLong.headClient + 1 &&
      inRange(Math.abs(bothLong.chromeEndOffset), 0, 2), bothLong);

    /* Restore feed title/detail. */
    await p.evaluate(() => {
      const w = document.querySelector('[data-win="feed"]');
      w.style.setProperty('--win-w', '0.62');
      pudlWindows.retitle('feed', 'Fixture Channel', 'Feed');
    });
    await settled(p);

    /* 5. No-detail control, retitle add/clear detail, and custom separator. */
    const plainBefore = await measureTitlePair(p, '[data-win="plain"]');
    check('window without detail keeps existing growing title and aligned chrome',
      !plainBefore.detailShown && plainBefore.titleTextWidth > 10 &&
      plainBefore.titleFlexGrow === 1 &&
      inRange(Math.abs(plainBefore.chromeEndOffset), 0, 2), plainBefore);

    await p.evaluate(() => {
      document.getElementById('layer').setAttribute('data-win-text-title-sep', ' / ');
      pudlWindows.retitle('plain', 'Plain Window', 'Notes');
    });
    await settled(p);
    const plainAdded = await measureTitlePair(p, '[data-win="plain"]');
    check('adding detail via retitle honors custom separator with tight spacing and aligned chrome',
      plainAdded.detailShown && plainAdded.titleTextWidth > 10 && plainAdded.detailTextWidth > 10 &&
      plainAdded.detailSep === '" / "' &&
      inRange(plainAdded.textToDetail, 0, 12) &&
      inRange(Math.abs(plainAdded.chromeEndOffset), 0, 2), plainAdded);

    await p.evaluate(() => {
      document.getElementById('layer').removeAttribute('data-win-text-title-sep');
      pudlWindows.retitle('plain', 'Plain Window', '');
    });
    await settled(p);
    const plainCleared = await measureTitlePair(p, '[data-win="plain"]');
    check('clearing detail via retitle restores no-detail title growth and aligned chrome',
      !plainCleared.detailShown && plainCleared.titleTextWidth > 10 &&
      plainCleared.titleFlexGrow === 1 &&
      inRange(Math.abs(plainCleared.chromeEndOffset), 0, 2), plainCleared);

    /* 6. Item surfaces: taskbar tab, wide stack popover row, shared dock tab and icon-only rail tooltip. */
    /* 6A. Taskbar tab: normal width, 520px viewport, restoration, repeated resize,
       constrained 150px tab, nearby boundary sweep, min-width 220px spare-space check,
       and long-title narrow/boundary/wide/retitle checks. */
    const soloWide = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    console.log(`INFO tab-solo-normal itemW=${fmt(soloWide && soloWide.itemWidth)} titleW=${fmt(soloWide && soloWide.titleWidth)}/${fmt(soloWide && soloWide.titleTextWidth)} textToDetail=${fmt(soloWide && soloWide.textToDetail)} detailW=${fmt(soloWide && soloWide.detailWidth)} detailToAttention=${fmt(soloWide && soloWide.detailToAttention)} detailTextToAttention=${fmt(soloWide && soloWide.detailTextToAttention)} attentionToState=${fmt(soloWide && soloWide.attentionToState)}`);
    check('taskbar tab keeps detail beside title, badge beside detail and compact state after badge without overlap',
      !!soloWide && !soloWide.glyphFolded && !soloWide.detailOver &&
      shortTitleFits(soloWide) && detailShownCleanly(soloWide) &&
      inRange(soloWide.detailTextToAttention, 0, 28) &&
      chromeContained(soloWide) && soloNamesIntact(soloWide), soloWide);

    /* 6A.2 Current composition at 520px viewport: short Solo title must fit visibly;
       if detail cannot fit, whole detail including separator is suppressed before sacrificing Solo. */
    await resize(p, { width: 520, height: 800 });
    const soloNarrow = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    const stable520 = await checkFrameStability(p, '#dock [data-win-tab="solo"]', 3);
    console.log(`INFO tab-solo-520 barW=${fmt(soloNarrow && soloNarrow.barWidth)} dockW=${fmt(soloNarrow && soloNarrow.dockWidth)} itemW=${fmt(soloNarrow && soloNarrow.itemWidth)} glyphFolded=${soloNarrow && soloNarrow.glyphFolded} detailOver=${soloNarrow && soloNarrow.detailOver} titleW=${fmt(soloNarrow && soloNarrow.titleWidth)} titleClient=${soloNarrow && soloNarrow.titleClient} titleScroll=${soloNarrow && soloNarrow.titleScroll} titleTextW=${fmt(soloNarrow && soloNarrow.titleTextWidth)} detailDisp=${soloNarrow && soloNarrow.detailDisplay} detailRects=${soloNarrow && soloNarrow.detailClientRects} detailW=${fmt(soloNarrow && soloNarrow.detailWidth)} titleBoxToAttn=${fmt(soloNarrow && soloNarrow.titleBoxToAttention)} attnToState=${fmt(soloNarrow && soloNarrow.attentionToState)} stable=${stable520.stable} barAttrs=[${soloNarrow ? soloNarrow.barAttrs.join(',') : ''}] tabAttrs=[${soloNarrow ? soloNarrow.tabAttrs.join(',') : ''}]`);
    check('narrow viewport taskbar tab (520px) keeps short Solo title visibly whole, suppresses whole detail when space is tight, contains badge/state without overlap and preserves full name/tooltip',
      !!soloNarrow && !soloNarrow.glyphFolded && !soloNarrow.tabGlyph &&
      shortTitleFits(soloNarrow) && chromeContained(soloNarrow) && soloNamesIntact(soloNarrow) &&
      stable520.stable &&
      ((detailSuppressed(soloNarrow) && inRange(soloNarrow.titleBoxToAttention, 0, 12)) ||
       detailShownCleanly(soloNarrow)),
      { soloNarrow, stable520 });

    /* 6A.3 Restoration when room returns (520px -> 1000px). */
    await resize(p, { width: 1000, height: 800 });
    const soloRestored = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    console.log(`INFO tab-solo-restored-1000 itemW=${fmt(soloRestored && soloRestored.itemWidth)} detailOver=${soloRestored && soloRestored.detailOver} titleW=${fmt(soloRestored && soloRestored.titleWidth)} textToDetail=${fmt(soloRestored && soloRestored.textToDetail)} detailW=${fmt(soloRestored && soloRestored.detailWidth)}`);
    check('widening viewport from 520px back to 1000px restores taskbar tab detail cleanly without overlap',
      !!soloRestored && !soloRestored.glyphFolded && !soloRestored.detailOver &&
      shortTitleFits(soloRestored) && detailShownCleanly(soloRestored) &&
      chromeContained(soloRestored) && soloNamesIntact(soloRestored), soloRestored);

    /* 6A.4 Repeated viewport resize cycles (1000 <-> 520). */
    const viewportCycles = [];
    for (let cycle = 1; cycle <= 3; cycle++) {
      await resize(p, { width: 520, height: 800 });
      const n = await measureItemPair(p, '#dock [data-win-tab="solo"]');
      await resize(p, { width: 1000, height: 800 });
      const w = await measureItemPair(p, '#dock [data-win-tab="solo"]');
      viewportCycles.push({
        cycle,
        narrowOk: !!n && !n.glyphFolded && shortTitleFits(n) && chromeContained(n) && soloNamesIntact(n) &&
          ((detailSuppressed(n) && inRange(n.titleBoxToAttention, 0, 12)) || detailShownCleanly(n)),
        wideOk: !!w && !w.glyphFolded && !w.detailOver && shortTitleFits(w) && detailShownCleanly(w) && chromeContained(w) && soloNamesIntact(w),
        narrowDetailOver: n && n.detailOver,
        wideDetailOver: w && w.detailOver,
        narrowTitleW: n && n.titleWidth,
        wideDetailW: w && w.detailWidth
      });
    }
    check('repeated narrow/wide viewport resize cycles keep Solo readable at 520px and restore detail at 1000px without drift',
      viewportCycles.every(c => c.narrowOk && c.wideOk), viewportCycles);

    /* 6A.5 Constrained 150px tab in a wide 1000px bar. */
    async function setSoloWidth(px) {
      await p.evaluate(w => {
        const tab = document.querySelector('#dock [data-win-tab="solo"]');
        tab.style.minWidth = w ? w + 'px' : '';
        tab.style.maxWidth = w ? w + 'px' : '';
        window.dispatchEvent(new Event('resize'));
      }, px);
      await settled(p);
    }

    await setSoloWidth(150);
    const soloConstrained = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    const stable150 = await checkFrameStability(p, '#dock [data-win-tab="solo"]', 3);
    console.log(`INFO tab-solo-constrained150 itemW=${fmt(soloConstrained && soloConstrained.itemWidth)} glyphFolded=${soloConstrained && soloConstrained.glyphFolded} detailOver=${soloConstrained && soloConstrained.detailOver} titleW=${fmt(soloConstrained && soloConstrained.titleWidth)} titleClient=${soloConstrained && soloConstrained.titleClient} titleScroll=${soloConstrained && soloConstrained.titleScroll} titleTextW=${fmt(soloConstrained && soloConstrained.titleTextWidth)} detailDisp=${soloConstrained && soloConstrained.detailDisplay} detailRects=${soloConstrained && soloConstrained.detailClientRects} detailW=${fmt(soloConstrained && soloConstrained.detailWidth)} titleBoxToAttn=${fmt(soloConstrained && soloConstrained.titleBoxToAttention)} attnToState=${fmt(soloConstrained && soloConstrained.attentionToState)} stable=${stable150.stable}`);
    check('constrained 150px taskbar tab suppresses whole detail before sacrificing Solo, fits Solo visibly, contains badge/state without overlap and keeps full name/tooltip',
      !!soloConstrained && !soloConstrained.glyphFolded && !soloConstrained.tabGlyph &&
      inRange(soloConstrained.itemWidth, 145, 155) &&
      shortTitleFits(soloConstrained) &&
      detailSuppressed(soloConstrained) &&
      inRange(soloConstrained.titleBoxToAttention, 0, 12) &&
      chromeContained(soloConstrained) && soloNamesIntact(soloConstrained) &&
      stable150.stable,
      { soloConstrained, stable150 });

    /* 6A.6 Nearby boundary sweep across detail suppression -> restoration (150px..220px)
       plus repeated constrained resize cycles. */
    const boundaryWidths = [150, 165, 175, 182, 186, 187, 188, 189, 190, 194, 205, 220];
    const boundaryRows = [];
    let firstShownWidth = null;
    let monotonic = true;
    let seenShown = false;
    for (const w of boundaryWidths) {
      await setSoloWidth(w);
      const m = await measureItemPair(p, '#dock [data-win-tab="solo"]');
      const stab = await checkFrameStability(p, '#dock [data-win-tab="solo"]', 2);
      const suppressed = detailSuppressed(m);
      const shown = detailShownCleanly(m);
      if (shown && !seenShown) { seenShown = true; firstShownWidth = w; }
      if (seenShown && suppressed) monotonic = false;
      const ok = !!m && !m.glyphFolded && shortTitleFits(m) && chromeContained(m) && soloNamesIntact(m) &&
        stab.stable && ((suppressed && inRange(m.titleBoxToAttention, 0, 12)) || shown);
      boundaryRows.push({
        w,
        ok,
        itemW: m && Math.round(m.itemWidth * 10) / 10,
        detailOver: m && m.detailOver,
        suppressed,
        shown,
        titleW: m && Math.round(m.titleWidth * 10) / 10,
        titleClient: m && m.titleClient,
        titleScroll: m && m.titleScroll,
        titleTextW: m && Math.round(m.titleTextWidth * 10) / 10,
        detailW: m && Math.round(m.detailWidth * 10) / 10,
        textToDetail: m && m.textToDetail !== null ? Math.round(m.textToDetail * 10) / 10 : null,
        stable: stab.stable
      });
    }
    console.log('INFO tab-solo-boundary ' + boundaryRows.map(r => `${r.w}:${r.suppressed ? 'sup' : r.shown ? 'show' : 'BAD'}(t=${r.titleW}/${r.titleScroll}/${r.titleClient}/${r.titleTextW},d=${r.detailW})`).join(' '));
    check('nearby boundary widths (150px..220px) transition monotonically from suppressed detail to shown detail without crushing Solo, clipping, overlap or oscillation',
      boundaryRows.every(r => r.ok) &&
      boundaryRows[0].suppressed &&
      boundaryRows[boundaryRows.length - 1].shown &&
      firstShownWidth !== null && monotonic,
      { firstShownWidth, monotonic, boundaryRows });

    const constrainedCycles = [];
    for (let cycle = 1; cycle <= 2; cycle++) {
      await setSoloWidth(150);
      const n = await measureItemPair(p, '#dock [data-win-tab="solo"]');
      await setSoloWidth(220);
      const w = await measureItemPair(p, '#dock [data-win-tab="solo"]');
      constrainedCycles.push({
        cycle,
        narrowOk: !!n && !n.glyphFolded && shortTitleFits(n) && detailSuppressed(n) && chromeContained(n) && soloNamesIntact(n),
        wideOk: !!w && !w.glyphFolded && !w.detailOver && shortTitleFits(w) && detailShownCleanly(w) && chromeContained(w) && soloNamesIntact(w)
      });
    }
    check('repeated constrained tab resize cycles (150px <-> 220px) suppress and restore detail reliably',
      constrainedCycles.every(c => c.narrowOk && c.wideOk), constrainedCycles);

    /* 6A.7 Minimum-width 220px taskbar tab with spare space. */
    await p.evaluate(() => {
      const tab = document.querySelector('#dock [data-win-tab="solo"]');
      tab.style.minWidth = '220px';
      tab.style.maxWidth = '';
      window.dispatchEvent(new Event('resize'));
    });
    await settled(p);
    const soloMinWide = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    console.log(`INFO tab-solo-min220 itemW=${fmt(soloMinWide && soloMinWide.itemWidth)} textToDetail=${fmt(soloMinWide && soloMinWide.textToDetail)} detailW=${fmt(soloMinWide && soloMinWide.detailWidth)} detailToAttention=${fmt(soloMinWide && soloMinWide.detailToAttention)} detailTextToAttention=${fmt(soloMinWide && soloMinWide.detailTextToAttention)} attentionToState=${fmt(soloMinWide && soloMinWide.attentionToState)} stateL=${soloMinWide && soloMinWide.stateRect ? fmt(soloMinWide.stateRect.left) : 'none'}`);
    check('minimum-width taskbar tab with spare space keeps detail beside title and badge/state grouped tightly beside detail',
      !!soloMinWide && !soloMinWide.glyphFolded && !soloMinWide.detailOver &&
      shortTitleFits(soloMinWide) && detailShownCleanly(soloMinWide) &&
      inRange(soloMinWide.detailTextToAttention, 0, 28) &&
      chromeContained(soloMinWide) && soloNamesIntact(soloMinWide), soloMinWide);

    /* 6A.8 Long title in narrow, boundary, wide, retitle-restore and 520px viewport taskbar tab. */
    const longSoloTitle = 'Very Long Solo Workspace Title';
    await p.evaluate(t => pudlWindows.retitle('solo', t, 'Feed'), longSoloTitle);
    await setSoloWidth(150);
    const long150 = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    console.log(`INFO tab-solo-long-150 itemW=${fmt(long150 && long150.itemWidth)} detailOver=${long150 && long150.detailOver} titleW=${fmt(long150 && long150.titleWidth)} titleClient=${long150 && long150.titleClient} titleScroll=${long150 && long150.titleScroll} detailDisp=${long150 && long150.detailDisplay} titleBoxToAttn=${fmt(long150 && long150.titleBoxToAttention)}`);
    check('constrained 150px taskbar tab with long title suppresses detail so title remains visibly readable with contained badge/state and full name/tooltip',
      !!long150 && !long150.glyphFolded &&
      inRange(long150.itemWidth, 145, 155) &&
      long150.titleVisible && long150.titleInside &&
      long150.titleWidth >= 24 && long150.titleClient >= 24 &&
      long150.titleScroll > long150.titleClient &&
      detailSuppressed(long150) &&
      inRange(long150.titleBoxToAttention, 0, 12) &&
      chromeContained(long150) &&
      soloNamesIntact(long150, /Very Long Solo Workspace Title/, /Feed/), long150);

    /* At the width where short Solo just restored detail (+2px margin), the long title
       still has < 7ch beside a shown detail so detail yields; retitling back to short Solo
       restores detail without resizing. */
    const retitleBoundaryW = Math.max(200, (firstShownWidth || 198) + 2);
    await setSoloWidth(retitleBoundaryW);
    const longBoundary = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    await p.evaluate(() => pudlWindows.retitle('solo', 'Solo', 'Feed'));
    await settled(p);
    const shortRestoredByRetitle = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    console.log(`INFO tab-solo-retitle-boundary w=${retitleBoundaryW} longDetailOver=${longBoundary && longBoundary.detailOver} longTitleW=${fmt(longBoundary && longBoundary.titleWidth)} probe7ch=${fmt(longBoundary && longBoundary.probe7ch)} shortDetailOver=${shortRestoredByRetitle && shortRestoredByRetitle.detailOver} shortDetailW=${fmt(shortRestoredByRetitle && shortRestoredByRetitle.detailWidth)}`);
    check('long title suppresses detail when title would fall below 7ch floor and retitling back to short Solo restores detail without resizing',
      !!longBoundary && !longBoundary.glyphFolded &&
      longBoundary.titleVisible && longBoundary.titleInside &&
      longBoundary.titleWidth >= longBoundary.probe7ch - 1 &&
      detailSuppressed(longBoundary) &&
      chromeContained(longBoundary) &&
      soloNamesIntact(longBoundary, /Very Long Solo Workspace Title/, /Feed/) &&
      !!shortRestoredByRetitle && !shortRestoredByRetitle.glyphFolded && !shortRestoredByRetitle.detailOver &&
      shortTitleFits(shortRestoredByRetitle) && detailShownCleanly(shortRestoredByRetitle) &&
      chromeContained(shortRestoredByRetitle) && soloNamesIntact(shortRestoredByRetitle),
      { retitleBoundaryW, longBoundary, shortRestoredByRetitle });

    /* Widening with the long title restores detail while keeping at least 7ch for both title and detail. */
    await p.evaluate(t => pudlWindows.retitle('solo', t, 'Feed'), longSoloTitle);
    await setSoloWidth(260);
    const longWide = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    console.log(`INFO tab-solo-long-260 itemW=${fmt(longWide && longWide.itemWidth)} detailOver=${longWide && longWide.detailOver} titleW=${fmt(longWide && longWide.titleWidth)} detailW=${fmt(longWide && longWide.detailWidth)} probe7ch=${fmt(longWide && longWide.probe7ch)} textToDetail=${fmt(longWide && longWide.textToDetail)}`);
    check('widening taskbar tab with long title restores detail while keeping at least 7ch rendered title and detail without overlap',
      !!longWide && !longWide.glyphFolded && !longWide.detailOver &&
      longWide.titleVisible && longWide.titleInside &&
      longWide.titleWidth >= longWide.probe7ch - 1 &&
      detailShownCleanly(longWide) &&
      chromeContained(longWide) &&
      soloNamesIntact(longWide, /Very Long Solo Workspace Title/, /Feed/), longWide);

    /* Unconstrained long title at 520px viewport. */
    await setSoloWidth(0);
    await resize(p, { width: 520, height: 800 });
    const long520 = await measureItemPair(p, '#dock [data-win-tab="solo"]');
    console.log(`INFO tab-solo-long-520 itemW=${fmt(long520 && long520.itemWidth)} glyphFolded=${long520 && long520.glyphFolded} detailOver=${long520 && long520.detailOver} titleW=${fmt(long520 && long520.titleWidth)} titleClient=${long520 && long520.titleClient} detailDisp=${long520 && long520.detailDisplay}`);
    check('narrow viewport (520px) taskbar tab with long title keeps title visibly readable with suppressed detail (or valid glyph fold) and full name/tooltip',
      !!long520 && soloNamesIntact(long520, /Very Long Solo Workspace Title/, /Feed/) &&
      (long520.glyphFolded
        ? (!long520.titleVisible && long520.titleClipped && detailSuppressed(long520) && chromeContained(long520))
        : (long520.titleVisible && long520.titleInside && long520.titleWidth >= 24 && long520.titleClient >= 24 &&
           ((detailSuppressed(long520) && inRange(long520.titleBoxToAttention, 0, 12)) ||
            (detailShownCleanly(long520) && long520.titleWidth >= long520.probe7ch - 1)) &&
           chromeContained(long520))), long520);

    /* Restore solo title and 1000px viewport cleanly before remaining surface checks. */
    await p.evaluate(() => pudlWindows.retitle('solo', 'Solo', 'Feed'));
    await resize(p, { width: 1000, height: 800 });

    /* 6B. Wide stack popover row: short "Fixture Channel" + "Feed" stays tight with badge, while state & Close keep columns. */
    await p.locator('#dock [data-win-stack="feeds"]').click();
    await p.waitForSelector('.win-stack-panel:popover-open');
    await settled(p);
    const stackRow = await p.evaluate(() => {
      const row = document.querySelector('.win-stack-panel [data-stack-row="feed"]');
      const longRow = document.querySelector('.win-stack-panel [data-stack-row="feedlong"]');
      if (!row || !longRow) return null;
      const link = row.firstChild, close = row.lastChild;
      const longClose = longRow.lastChild;
      const title = link.querySelector('.win-item-title');
      const detail = link.querySelector('.win-item-detail');
      const attention = link.querySelector('.win-item-attention');
      const state = link.querySelector('.win-item-state');
      const longState = longRow.firstChild.querySelector('.win-item-state');
      const range = document.createRange();
      range.selectNodeContents(title);
      const textRect = range.getBoundingClientRect();
      const dRange = document.createRange();
      dRange.selectNodeContents(detail);
      const dTextRect = dRange.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      const dr = detail.getBoundingClientRect();
      const ar = attention.getBoundingClientRect();
      const sr = state.getBoundingClientRect();
      const lsr = longState.getBoundingClientRect();
      const cr = close.getBoundingClientRect();
      const lcr = longClose.getBoundingClientRect();
      return {
        panelWidth: document.querySelector('.win-stack-panel').getBoundingClientRect().width,
        titleWidth: tr.width,
        titleTextWidth: textRect.width,
        detailTextWidth: dTextRect.width,
        detailSep: getComputedStyle(detail, '::before').content,
        textToDetail: dr.left - textRect.right,
        detailW: dr.width,
        detailToAttention: ar.left - dr.right,
        detailTextToAttention: ar.left - dTextRect.right,
        attentionToState: sr.left - ar.right,
        stateLeft: sr.left,
        closeLeft: cr.left,
        stateAligned: Math.abs(sr.left - lsr.left) <= 1 && Math.abs(sr.right - lsr.right) <= 1,
        closeAligned: Math.abs(cr.left - lcr.left) <= 1 && Math.abs(cr.right - lcr.right) <= 1,
        stateBeforeClose: sr.right <= cr.left + 1
      };
    });
    console.log(`INFO stack-row panelW=${fmt(stackRow && stackRow.panelWidth)} textToDetail=${fmt(stackRow && stackRow.textToDetail)} detailW=${fmt(stackRow && stackRow.detailW)} detailToAttention=${fmt(stackRow && stackRow.detailToAttention)} detailTextToAttention=${fmt(stackRow && stackRow.detailTextToAttention)} attentionToState=${fmt(stackRow && stackRow.attentionToState)} stateL=${fmt(stackRow && stackRow.stateLeft)} closeL=${fmt(stackRow && stackRow.closeLeft)}`);
    check('wide stack popover row keeps short title, detail and attention badge together while state and Close retain columns',
      !!stackRow && stackRow.panelWidth > 300 &&
      stackRow.titleWidth > 10 && stackRow.detailW > 10 &&
      stackRow.titleTextWidth > 10 && stackRow.detailTextWidth > 10 &&
      typeof stackRow.detailSep === 'string' && stackRow.detailSep.includes('\u00b7') &&
      inRange(stackRow.textToDetail, 0, 14) &&
      inRange(stackRow.detailToAttention, 0, 14) &&
      inRange(stackRow.detailTextToAttention, 0, 32) &&
      stackRow.stateAligned && stackRow.closeAligned && stackRow.stateBeforeClose, stackRow);
    await p.keyboard.press('Escape');
    await settled(p);

    /* 6C. Shared dock tab (unfolded in full-width top dock, labels really visible) and left icon-only rail tooltip retention. */
    await p.evaluate(() => {
      pudlWindows.dock('feed', 'top');
    });
    await settled(p);
    const dockTab = await measureItemPair(p, '.win-dock-group[data-dock-edge="top"] [role="tab"][data-dock-key="feed"]');
    console.log(`INFO dock-tab folded=${dockTab && dockTab.folded} titleVis=${dockTab && dockTab.titleVisible} detailVis=${dockTab && dockTab.detailVisible} textToDetail=${fmt(dockTab && dockTab.textToDetail)} detailToAttention=${fmt(dockTab && dockTab.detailToAttention)} attentionToState=${fmt(dockTab && dockTab.attentionToState)}`);
    check('shared dock tab renders visible title and detail together with badge and state adjacent',
      !!dockTab && !dockTab.folded && shortTitleFits(dockTab) && detailShownCleanly(dockTab) &&
      chromeContained(dockTab), dockTab);

    /* Dock to left side and collapse to icon-only rail (auto -> open -> rail via toggle button). */
    await p.evaluate(() => {
      pudlWindows.dock('feed', 'left');
    });
    await settled(p);
    const toggle = p.locator('.win-dock-group[data-dock-edge="left"] .win-dock-toggle');
    for (let i = 0; i < 2; i++) {
      const isRailNow = await p.evaluate(() => document.querySelector('.win-dock-group[data-dock-edge="left"]').hasAttribute('data-dock-rail'));
      if (isRailNow) break;
      await toggle.click();
      await settled(p);
    }
    const railTab = await p.evaluate(() => {
      const grp = document.querySelector('.win-dock-group[data-dock-edge="left"]');
      const tab = grp && grp.querySelector('[role="tab"][data-dock-key="feed"]');
      if (!tab) return null;
      return {
        isRail: grp.hasAttribute('data-dock-rail'),
        titleHidden: getComputedStyle(tab.querySelector('.win-item-title')).display === 'none',
        detailHidden: getComputedStyle(tab.querySelector('.win-item-detail')).display === 'none',
        tooltip: tab.getAttribute('title') || tab.getAttribute('data-tooltip') || '',
        ariaLabel: tab.getAttribute('aria-label') || ''
      };
    });
    check('collapsed icon-only dock rail hides inline labels and retains full title and detail in tooltip',
      !!railTab && railTab.isRail && railTab.titleHidden && railTab.detailHidden &&
      railTab.tooltip.includes('Fixture Channel') && railTab.tooltip.includes('Feed') &&
      railTab.ariaLabel.includes('Fixture Channel') && railTab.ariaLabel.includes('Feed'), railTab);

    /* 6D. Collapsed single side docks (left and right) with visible vertical-rl headers,
       checking cross-axis containment, 40% inline cap and independent 7ch inline floor. */
    await p.goto(ROOT + '/tests/fixtures/window-title-detail-spacing.html?dock=single');
    await p.waitForFunction(() => window.pudlWindows && document.querySelector('[data-win="feed"] .win-title-detail') && document.querySelector('[data-win="solo"] .win-title-detail'));
    await settled(p);
    await p.evaluate(() => {
      pudlWindows.dock('feed', 'left');
      pudlWindows.minimize('feed');
      pudlWindows.dock('solo', 'right');
      pudlWindows.minimize('solo');
    });
    await settled(p);

    for (const [edge, winKey] of [['left', 'feed'], ['right', 'solo']]) {
      const vd = await measureVerticalHead(p, `[data-win="${winKey}"]`);
      const cap40 = vd ? vd.innerInline * 0.40 : null;
      console.log(`INFO vertical-dock-${edge} head=${fmt(vd && vd.headWidth)}x${fmt(vd && vd.headHeight)} writingMode=${vd && vd.writingMode} textToDetail=${fmt(vd && vd.textToDetail)} titleBoxExcess=${fmt(vd && vd.titleBoxExcess)} detailInline=${fmt(vd && vd.detailInline)}/${fmt(cap40)} detailBlock=${fmt(vd && vd.detailBlock)} detailBeforeTrailing=${fmt(vd && vd.detailBeforeTrailing)} chromeEnd=${fmt(vd && vd.chromeEndOffset)} statusToChrome=${vd && vd.statusesBeforeChrome !== null ? fmt(vd.statusesBeforeChrome) : 'none'} btns=${vd && vd.buttonCount} headScrollW=${vd && vd.headScrollWidth}/${vd && vd.headClientWidth} headScrollH=${vd && vd.headScrollHeight}/${vd && vd.headClientHeight}`);
      check(`collapsed single ${edge} side dock keeps vertical-rl title/detail tight, within strip cross bounds and 40% inline cap with trailing buttons aligned`,
        !!vd && vd.edge === edge && vd.collapsed && !vd.shared && !vd.winHidden &&
        vd.writingMode === 'vertical-rl' && vd.headHeight > 300 &&
        vd.detailShown && vd.titleTextInline > 10 && vd.detailTextInline > 10 &&
        typeof vd.detailSep === 'string' && vd.detailSep.includes('\u00b7') &&
        inRange(vd.textToDetail, 0, 12) &&
        inRange(vd.titleBoxExcess, -1, 4) &&
        vd.detailInsideStrip &&
        vd.detailInline <= cap40 + 3 &&
        inRange(vd.detailBeforeTrailing, 0, 1000) &&
        (vd.statusesBeforeChrome === null || inRange(vd.statusesBeforeChrome, 4, 14)) &&
        inRange(Math.abs(vd.chromeEndOffset), 0, 2) &&
        vd.buttonsNonOverlapping && vd.buttonsInsideHead &&
        vd.headScrollWidth <= vd.headClientWidth + 1 &&
        vd.headScrollHeight <= vd.headClientHeight + 1, vd);
    }

    /* Vertical 40% inline cap under long detail (left collapsed dock). */
    await p.evaluate(() => {
      pudlWindows.retitle('feed', 'Fixture Channel', 'Very Long Workspace Detail Description That Exceeds Forty Percent Of The Vertical Strip');
    });
    await settled(p);
    const vCap = await measureVerticalHead(p, '[data-win="feed"]');
    const vCapTarget = vCap ? vCap.innerInline * 0.40 : null;
    console.log(`INFO vertical-dock-cap40 innerInline=${fmt(vCap && vCap.innerInline)} detailInline=${fmt(vCap && vCap.detailInline)} cap40=${fmt(vCapTarget)} detailBlock=${fmt(vCap && vCap.detailBlock)} textToDetail=${fmt(vCap && vCap.textToDetail)} chromeEnd=${fmt(vCap && vCap.chromeEndOffset)} headScrollW=${vCap && vCap.headScrollWidth}/${vCap && vCap.headClientWidth}`);
    check('collapsed single side dock with long detail reaches 40% inline cap within rounding, stays inside strip and keeps trailing buttons aligned',
      !!vCap && vCap.writingMode === 'vertical-rl' &&
      vCap.titleTextInline > 10 && vCap.detailTextInline > 10 &&
      vCap.titleScrollInline <= vCap.titleClientInline + 1 &&
      inRange(vCap.textToDetail, 0, 12) &&
      Math.abs(vCap.detailInline - vCapTarget) <= 3 &&
      vCap.detailScrollInline > vCap.detailClientInline &&
      vCap.detailInsideStrip &&
      vCap.headScrollWidth <= vCap.headClientWidth + 1 &&
      vCap.headScrollHeight <= vCap.headClientHeight + 1 &&
      inRange(Math.abs(vCap.chromeEndOffset), 0, 2) &&
      vCap.buttonsNonOverlapping && vCap.buttonsInsideHead,
      { vCapTarget, vCap });

    /* Vertical 7ch inline floor under tight strip height with both title and detail long. */
    await resize(p, { width: 1000, height: 370 });
    await p.evaluate(() => {
      pudlWindows.retitle('feed', 'Report 12 Summary: Quarterly Sales by Every Region', 'Very Long Workspace Detail Description');
    });
    await settled(p);
    const vFloor = await measureVerticalHead(p, '[data-win="feed"]');
    console.log(`INFO vertical-dock-floor7ch head=${fmt(vFloor && vFloor.headWidth)}x${fmt(vFloor && vFloor.headHeight)} titleInline=${fmt(vFloor && vFloor.titleInline)} detailInline=${fmt(vFloor && vFloor.detailInline)} detailMinInline=${fmt(vFloor && vFloor.detailMinInline)} probe7ch=${fmt(vFloor && vFloor.probe7ch)} detailBlock=${fmt(vFloor && vFloor.detailBlock)} chromeEnd=${fmt(vFloor && vFloor.chromeEndOffset)} headScrollW=${vFloor && vFloor.headScrollWidth}/${vFloor && vFloor.headClientWidth} headScrollH=${vFloor && vFloor.headScrollHeight}/${vFloor && vFloor.headClientHeight}`);
    check('tight collapsed single side dock with both long honors independent 7ch inline floor, stays inside strip and keeps trailing buttons aligned',
      !!vFloor && vFloor.writingMode === 'vertical-rl' &&
      vFloor.titleTextInline > 10 && vFloor.detailTextInline > 10 &&
      vFloor.probe7ch > 30 &&
      Math.abs(vFloor.detailMinInline - vFloor.probe7ch) <= 1.5 &&
      vFloor.detailInline >= vFloor.probe7ch - 1 &&
      vFloor.titleInline > vFloor.detailInline &&
      vFloor.detailInsideStrip &&
      vFloor.headScrollWidth <= vFloor.headClientWidth + 1 &&
      vFloor.headScrollHeight <= vFloor.headClientHeight + 1 &&
      inRange(Math.abs(vFloor.chromeEndOffset), 0, 2) &&
      vFloor.buttonsNonOverlapping && vFloor.buttonsInsideHead, vFloor);

    const exp = expectedAssets();
    console.log(`INFO assets mode=${exp.min ? 'min' : 'readable'} cssDisk=${exp.cssDiskHash.slice(0, 8)} cssServed=${loadedCssHash.slice(0, 8)} jsDisk=${exp.jsDiskHash.slice(0, 8)} jsServed=${loadedJsHash.slice(0, 8)}`);
    check('loaded expected distribution pudl-windows.css asset', loadedCssHash === exp.cssServedHash, { exp, loadedCssHash });
    check('loaded expected distribution pudl-windows.js asset', loadedJsHash === exp.jsServedHash, { exp, loadedJsHash });
    check('no page errors', errors.length === 0, errors);

    await ctx.close();
  } finally {
    await browser.close();
  }
  console.log(failures ? failures + ' check(s) failed' : 'all checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
