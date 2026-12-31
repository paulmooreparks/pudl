/* Painted selection borders for segmented controls, shared docks, ordinary
   tabs, ribbons, and the no-script tabs fallback. Decodes PNG screenshots
   to inspect actual painted border pixels alongside computed styles and
   layout metrics across light/dark and Gel/standard themes. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { launch, ROOT, settled } = require('./lib');
const { png } = require('./glyph-paint');

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
function expectedAssetHash(fileName) {
  const min = process.env.PUDL_MIN === '1';
  const file = path.join(__dirname, '..', 'dist', min ? 'min' : '', fileName);
  let raw = fs.readFileSync(file);
  if (min && fileName.endsWith('.css')) raw = Buffer.from(raw.toString('utf8').replace(/url\((["']?)\.\.\//g, 'url($1/dist/'), 'utf8');
  return sha256(raw);
}

/* Rounded-coordinate wrapper over the shared validated PNG decoder in tests/glyph-paint.js. */
function decodePng(buf) {
  const img = png(buf);
  return {
    width: img.width,
    height: img.height,
    at(x, y) {
      return img.pixel(
        Math.max(0, Math.min(img.width - 1, Math.round(x))),
        Math.max(0, Math.min(img.height - 1, Math.round(y)))
      );
    }
  };
}

const colorDist = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
function bestBandMatch(img, x, y, target, dxRange = [0], dyRange = [-1, 0, 1]) {
  let best = { dist: Infinity, px: null, x, y };
  for (const dx of dxRange) {
    for (const dy of dyRange) {
      const px = img.at(x + dx, y + dy);
      const d = colorDist(px, target);
      if (d < best.dist) best = { dist: d, px, x: x + dx, y: y + dy };
    }
  }
  return best;
}

(async () => {
  const b = await launch();
  let failed = 0;
  const errors = [];
  const servedAssets = {};
  const check = (name, ok, detail) => {
    console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || detail === undefined ? '' : ' :: ' + JSON.stringify(detail)));
    if (!ok) failed++;
  };
  try {
    const p = await b.newPage({ viewport: { width: 1120, height: 760 }, deviceScaleFactor: 1 });
    p.on('pageerror', e => errors.push(e.message));
    p.on('response', async res => {
      try {
        const m = res.url().match(/\/dist\/(pudl(?:-[\w-]+)?\.css)(?:$|\?)/);
        if (m && res.status() === 200) servedAssets[m[1]] = sha256(await res.body());
      } catch (e) {}
    });

    const resolveTokens = () => p.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.display = 'none';
      document.body.appendChild(probe);
      const c = document.createElement('canvas');
      c.width = 1; c.height = 1;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const rgb = cssColor => {
        probe.style.color = '';
        probe.style.color = cssColor;
        const resolved = getComputedStyle(probe).color;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = resolved;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2]];
      };
      const cssStr = cssColor => {
        probe.style.color = '';
        probe.style.color = cssColor;
        return getComputedStyle(probe).color;
      };
      const out = {
        border: rgb('var(--border)'),
        borderCss: cssStr('var(--border)'),
        raiseBorder: rgb('var(--raise-border)'),
        raiseBorderCss: cssStr('var(--raise-border)'),
        raiseBorderHover: rgb('var(--raise-border-hover)'),
        surface: rgb('var(--surface)'),
        surfaceAlt: rgb('var(--surface-alt)'),
        recessBg: rgb('var(--recess-bg)'),
        raiseActiveBg: rgb('var(--raise-active-bg)'),
        focusRing: rgb('var(--focus-ring)')
      };
      probe.remove();
      return out;
    });

    const themes = [
      { label: 'gel-palette-light', query: '?theme=light&palette=gel' },
      { label: 'gel-light', query: '?theme=light&palette=gel&skin=gel' },
      { label: 'gel-dark', query: '?theme=dark&palette=gel&skin=gel' },
      { label: 'standard-light', query: '?theme=light' },
      { label: 'standard-dark', query: '?theme=dark' }
    ];

    for (const mode of themes) {
      await p.goto(ROOT + '/tests/fixtures/selection-borders.html' + mode.query);
      await p.waitForFunction(() => window.__fixtureReady &&
        document.querySelector('.win-dock-group[data-dock-edge="right"] .win-dock-entry[data-selected]') &&
        document.querySelector('.win-dock-group[data-dock-edge="top"]:not([data-dock-collapsed]) .win-dock-entry[data-selected]') &&
        document.querySelector('.win-dock-group[data-dock-edge="bottom"]:not([data-dock-collapsed]) .win-dock-entry[data-selected]') &&
        document.querySelector('#ordinary-tabs.tabs-ready') && document.querySelector('#sample-ribbon.ribbon-ready'));
      await settled(p);
      const tok = await resolveTokens();

      /* 1. Toolbar pressed button vs selected segment + all 3 documented states across buttons and links. */
      const segStyles = await p.evaluate(() => {
        const snap = sel => {
          const el = document.querySelector(sel);
          const s = getComputedStyle(el), r = el.getBoundingClientRect();
          return {
            borderTop: s.borderTopColor, borderRight: s.borderRightColor,
            borderBottom: s.borderBottomColor, borderLeft: s.borderLeftColor,
            bw: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth],
            bg: s.backgroundColor, shadow: s.boxShadow,
            w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
            left: r.left, right: r.right, top: r.top, bottom: r.bottom
          };
        };
        return {
          readBtn: snap('#btn-read'),
          feedSeg: snap('#seg-feed'),
          fullSeg: snap('#seg-full'),
          btnChecked: snap('#bc-0'),
          btnCurrent: snap('#bu-1'),
          linkCurrent: snap('#lu-1'),
          linkPressed: snap('#lp-0'),
          linkChecked: snap('#lc-1'),
          tri0: snap('#tri-0'),
          tri1: snap('#tri-1'),
          tri2: snap('#tri-2')
        };
      });
      const allSelected = [segStyles.fullSeg, segStyles.btnChecked, segStyles.btnCurrent, segStyles.linkCurrent, segStyles.linkPressed, segStyles.linkChecked, segStyles.tri0];
      const outlineMatchesRead = allSelected.every(s =>
        s.borderTop === segStyles.readBtn.borderTop &&
        s.borderRight === segStyles.readBtn.borderTop &&
        s.borderBottom === segStyles.readBtn.borderTop &&
        s.borderLeft === segStyles.readBtn.borderTop &&
        s.bw.every(w => w === '1px') &&
        s.bg === segStyles.readBtn.bg &&
        s.shadow === segStyles.readBtn.shadow
      );
      const sharedDividerOk =
        Math.abs((segStyles.feedSeg.right - segStyles.fullSeg.left) - 1) <= 0.5 &&
        Math.abs((segStyles.tri0.right - segStyles.tri1.left) - 1) <= 0.5 &&
        Math.abs((segStyles.tri1.right - segStyles.tri2.left) - 1) <= 0.5;
      check(mode.label + ': all three segment states (aria-pressed, aria-checked, aria-current) across buttons and links match pressed button outline and keep 1px shared divider',
        outlineMatchesRead && sharedDividerOk, { readBtn: segStyles.readBtn.borderTop, fullSeg: segStyles.fullSeg.borderTop, linkPressed: segStyles.linkPressed.borderTop, linkChecked: segStyles.linkChecked.borderTop, sharedDividerOk });

      /* Capture page pixels to verify actual painted borders for toolbar segment, dock, ordinary tabs, and ribbon. */
      const img = decodePng(await p.screenshot());

      /* Painted pixel check on pressed Read button vs selected Full article segment (top, bottom, left, right). */
      const rBtn = segStyles.readBtn, fSeg = segStyles.fullSeg;
      const readTop = bestBandMatch(img, (rBtn.left + rBtn.right) / 2, rBtn.top, tok.raiseBorderHover);
      const segTop = bestBandMatch(img, (fSeg.left + fSeg.right) / 2, fSeg.top, tok.raiseBorderHover);
      const segBot = bestBandMatch(img, (fSeg.left + fSeg.right) / 2, fSeg.bottom - 1, tok.raiseBorderHover);
      const segLeft = bestBandMatch(img, fSeg.left, (fSeg.top + fSeg.bottom) / 2, tok.raiseBorderHover, [-1, 0, 1], [0]);
      const segRight = bestBandMatch(img, fSeg.right - 1, (fSeg.top + fSeg.bottom) / 2, tok.raiseBorderHover, [-1, 0, 1], [0]);
      check(mode.label + ': selected Full article segment paints all four outer/divider borders matching pressed Read outline',
        readTop.dist <= 28 && segTop.dist <= 28 && segBot.dist <= 28 && segLeft.dist <= 28 && segRight.dist <= 28 &&
        colorDist(segTop.px, tok.raiseActiveBg) >= 40,
        { tok: tok.raiseBorderHover, activeBg: tok.raiseActiveBg, readTop, segTop, segBot, segLeft, segRight });

      /* Switch 3-segment selection first -> middle -> last: verify dimensions stay fixed, divider stays 1px, and painted borders follow selection. */
      const triSizesBefore = [segStyles.tri0, segStyles.tri1, segStyles.tri2].map(s => [s.w, s.h]);
      let triSwitchOk = true;
      const triDiag = [];
      for (const idx of [1, 2, 0]) {
        await p.evaluate(i => {
          [0, 1, 2].forEach(k => document.getElementById('tri-' + k).setAttribute('aria-pressed', String(k === i)));
        }, idx);
        const triRects = await p.evaluate(() => [0, 1, 2].map(k => {
          const el = document.getElementById('tri-' + k), r = el.getBoundingClientRect(), s = getComputedStyle(el);
          return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, left: r.left, right: r.right, top: r.top, bottom: r.bottom, bc: s.borderTopColor };
        }));
        const sizesMatch = triRects.every((r, k) => r.w === triSizesBefore[k][0] && r.h === triSizesBefore[k][1]);
        const dividersMatch = Math.abs((triRects[0].right - triRects[1].left) - 1) <= 0.5 && Math.abs((triRects[1].right - triRects[2].left) - 1) <= 0.5;
        const shot = decodePng(await p.screenshot());
        const selR = triRects[idx];
        const tPx = bestBandMatch(shot, (selR.left + selR.right) / 2, selR.top, tok.raiseBorderHover);
        const lPx = bestBandMatch(shot, selR.left, (selR.top + selR.bottom) / 2, tok.raiseBorderHover, [-1, 0, 1], [0]);
        const rPx = bestBandMatch(shot, selR.right - 1, (selR.top + selR.bottom) / 2, tok.raiseBorderHover, [-1, 0, 1], [0]);
        const ok = sizesMatch && dividersMatch && selR.bc === segStyles.readBtn.borderTop && tPx.dist <= 28 && lPx.dist <= 28 && rPx.dist <= 28;
        if (!ok) triSwitchOk = false;
        triDiag.push({ idx, sizesMatch, dividersMatch, tPx, lPx, rPx });
      }
      check(mode.label + ': switching selected segment first/middle/last keeps fixed box sizes, 1px dividers, and painted borders', triSwitchOk, triDiag);

      /* 2. Right-hand shared dock: Stories selected beside inactive Feeds, each with arrow, space past last tab. */
      const dockGeom = await p.evaluate(() => {
        const g = document.querySelector('.win-dock-group[data-dock-edge="right"]');
        const list = g.querySelector('.win-dock-tablist');
        const toggle = g.querySelector('.win-dock-toggle');
        const entries = Array.from(list.querySelectorAll('.win-dock-entry'));
        const byKey = k => entries.find(e => e.querySelector('[data-dock-key="' + k + '"]'));
        const feeds = byKey('feeds'), stories = byKey('stories');
        const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }; };
        return {
          group: rect(g),
          list: rect(list),
          toggle: rect(toggle),
          feeds: rect(feeds),
          stories: rect(stories),
          feedsSelected: feeds.hasAttribute('data-selected'),
          storiesSelected: stories.hasAttribute('data-selected'),
          arrowCount: g.querySelectorAll('.win-dock-menu').length,
          storiesBorderTop: getComputedStyle(stories).borderTopColor
        };
      });
      const yLine = Math.round(dockGeom.group.bottom) - 1;
      const beforeFirstX = (dockGeom.group.left + dockGeom.feeds.left) / 2;
      const underFeedsX = (dockGeom.feeds.left + dockGeom.feeds.right) / 2;
      const betweenX = (dockGeom.feeds.right + dockGeom.stories.left) / 2;
      const underStoriesX = (dockGeom.stories.left + dockGeom.stories.right) / 2;
      const afterLastX = (dockGeom.stories.right + dockGeom.list.right) / 2;
      const underToggleX = (dockGeom.toggle.left + dockGeom.toggle.right) / 2;

      const storiesTopNotClipped = dockGeom.stories.top >= dockGeom.list.top - 0.5 && dockGeom.stories.top >= dockGeom.group.top - 0.5;
      const storiesTopPx = bestBandMatch(img, underStoriesX, dockGeom.stories.top, tok.raiseBorder);
      const storiesLeftPx = bestBandMatch(img, dockGeom.stories.left, (dockGeom.stories.top + dockGeom.stories.bottom) / 2, tok.raiseBorder, [-1, 0, 1], [0]);
      const storiesRightPx = bestBandMatch(img, dockGeom.stories.right - 1, (dockGeom.stories.top + dockGeom.stories.bottom) / 2, tok.raiseBorder, [-1, 0, 1], [0]);
      const lineBeforeFirst = bestBandMatch(img, beforeFirstX, yLine, tok.raiseBorder);
      const lineUnderFeeds = bestBandMatch(img, underFeedsX, yLine, tok.raiseBorder);
      const lineBetween = bestBandMatch(img, betweenX, yLine, tok.raiseBorder);
      const lineAfterLast = bestBandMatch(img, afterLastX, yLine, tok.raiseBorder);
      const lineUnderToggle = bestBandMatch(img, underToggleX, yLine, tok.raiseBorder);
      /* Open seam under Stories: every pixel across [yLine-1, yLine, yLine+1] at Stories center must match --surface. */
      const seamPixels = [-1, 0, 1].map(dy => ({ dy, px: img.at(underStoriesX, yLine + dy), dist: colorDist(img.at(underStoriesX, yLine + dy), tok.surface) }));
      const seamOpen = seamPixels.every(s => s.dist <= 18);

      check(mode.label + ': shared dock Stories tab paints unclipped top/left/right border, open bottom seam, and continuous pane top line across full dock width',
        !dockGeom.feedsSelected && dockGeom.storiesSelected && dockGeom.arrowCount === 2 &&
        storiesTopNotClipped &&
        storiesTopPx.dist <= 28 && storiesLeftPx.dist <= 28 && storiesRightPx.dist <= 28 &&
        lineBeforeFirst.dist <= 28 && lineUnderFeeds.dist <= 28 && lineBetween.dist <= 28 &&
        lineAfterLast.dist <= 28 && lineUnderToggle.dist <= 28 && seamOpen,
        {
          tokRaiseBorder: tok.raiseBorder, tokSurface: tok.surface, storiesTopNotClipped,
          storiesTopPx, storiesLeftPx, storiesRightPx,
          lineBeforeFirst, lineUnderFeeds, lineBetween, lineAfterLast, lineUnderToggle, seamPixels
        });

      /* Switch dock selection to Feeds: verify Feeds gets top/left/right border + open seam, Stories now sits above the continuous pane line. */
      await p.click('.win-dock-group[data-dock-edge="right"] [data-dock-key="feeds"]');
      await p.waitForSelector('.win-dock-group[data-dock-edge="right"] .win-dock-entry[data-selected] [data-dock-key="feeds"]');
      await settled(p);
      const imgSwitched = decodePng(await p.screenshot());
      const dockSwitched = await p.evaluate(() => {
        const g = document.querySelector('.win-dock-group[data-dock-edge="right"]');
        const list = g.querySelector('.win-dock-tablist');
        const entries = Array.from(list.querySelectorAll('.win-dock-entry'));
        const byKey = k => entries.find(e => e.querySelector('[data-dock-key="' + k + '"]'));
        const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
        return { group: rect(g), feeds: rect(byKey('feeds')), stories: rect(byKey('stories')) };
      });
      const ySw = Math.round(dockSwitched.group.bottom) - 1;
      const feedsTopSw = bestBandMatch(imgSwitched, (dockSwitched.feeds.left + dockSwitched.feeds.right) / 2, dockSwitched.feeds.top, tok.raiseBorder);
      const feedsSeamSw = [-1, 0, 1].every(dy => colorDist(imgSwitched.at((dockSwitched.feeds.left + dockSwitched.feeds.right) / 2, ySw + dy), tok.surface) <= 18);
      const underStoriesSw = bestBandMatch(imgSwitched, (dockSwitched.stories.left + dockSwitched.stories.right) / 2, ySw, tok.raiseBorder);
      check(mode.label + ': switching shared dock tab moves painted top border and open seam to Feeds and closes line under Stories',
        feedsTopSw.dist <= 28 && feedsSeamSw && underStoriesSw.dist <= 28,
        { feedsTopSw, feedsSeamSw, underStoriesSw });

      /* 3. Ordinary connected .tabs + standalone .ribbon painted checks. */
      const tabGeom = await p.evaluate(() => {
        const list = document.querySelector('#ordinary-tabs > .tablist');
        const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
        const panel = document.querySelector('#op-details');
        const rbBar = document.querySelector('#sample-ribbon .ribbon-bar');
        const rbSel = document.querySelector('#rt-view');
        const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
        return {
          list: rect(list),
          t0: rect(tabs[0]), t1: rect(tabs[1]), t2: rect(tabs[2]),
          panel: rect(panel),
          panelBorders: { top: getComputedStyle(panel).borderTopWidth, left: getComputedStyle(panel).borderLeftColor, right: getComputedStyle(panel).borderRightColor, bottom: getComputedStyle(panel).borderBottomColor },
          rbBar: rect(rbBar), rbSel: rect(rbSel)
        };
      });
      const yTab = Math.round(tabGeom.list.bottom) - 1;
      const otTop = bestBandMatch(img, (tabGeom.t1.left + tabGeom.t1.right) / 2, tabGeom.t1.top, tok.raiseBorder);
      const otLeft = bestBandMatch(img, tabGeom.t1.left, (tabGeom.t1.top + tabGeom.t1.bottom) / 2, tok.raiseBorder, [-1, 0, 1], [0]);
      const otRight = bestBandMatch(img, tabGeom.t1.right - 1, (tabGeom.t1.top + tabGeom.t1.bottom) / 2, tok.raiseBorder, [-1, 0, 1], [0]);
      const otBefore = bestBandMatch(img, (tabGeom.list.left + tabGeom.t0.left) / 2, yTab, tok.raiseBorder);
      const otUnderInactive = bestBandMatch(img, (tabGeom.t0.left + tabGeom.t0.right) / 2, yTab, tok.raiseBorder);
      const otAfterLast = bestBandMatch(img, (tabGeom.t2.right + tabGeom.list.right) / 2, yTab, tok.raiseBorder);
      const otSeamOpen = [-1, 0, 1].every(dy => colorDist(img.at((tabGeom.t1.left + tabGeom.t1.right) / 2, yTab + dy), tok.surface) <= 18);
      const rbY = Math.round(tabGeom.rbBar.bottom) - 1;
      const rbTop = bestBandMatch(img, (tabGeom.rbSel.left + tabGeom.rbSel.right) / 2, tabGeom.rbSel.top, tok.raiseBorder);
      const rbAfter = bestBandMatch(img, (tabGeom.rbSel.right + tabGeom.rbBar.right) / 2, rbY, tok.raiseBorder);
      const rbSeamOpen = [-1, 0, 1].every(dy => colorDist(img.at((tabGeom.rbSel.left + tabGeom.rbSel.right) / 2, rbY + dy), tok.surface) <= 18);
      check(mode.label + ': ordinary connected tabs and standalone ribbon paint top/side borders, full-width pane line, and open seam',
        otTop.dist <= 28 && otLeft.dist <= 28 && otRight.dist <= 28 &&
        otBefore.dist <= 28 && otUnderInactive.dist <= 28 && otAfterLast.dist <= 28 && otSeamOpen &&
        tabGeom.panelBorders.top === '0px' &&
        rbTop.dist <= 28 && rbAfter.dist <= 28 && rbSeamOpen,
        { otTop, otLeft, otRight, otBefore, otUnderInactive, otAfterLast, otSeamOpen, rbTop, rbAfter, rbSeamOpen });

      /* 4. Focus visibility without layout shift on selected segment: verify keyboard focus adds an outer ring beyond the unfocused depression shadow. */
      const beforeFocus = await p.evaluate(() => {
        const el = document.getElementById('seg-full');
        const r = el.getBoundingClientRect();
        const unfocusedShadow = getComputedStyle(el).boxShadow;
        document.getElementById('seg-feed').focus();
        return { w: r.width, h: r.height, unfocusedShadow };
      });
      await p.keyboard.press('ArrowRight');
      const focusRes = await p.evaluate(before => {
        const splitShadows = s => {
          if (!s || s === 'none') return [];
          const out = []; let depth = 0, start = 0;
          for (let i = 0; i < s.length; i++) {
            if (s[i] === '(') depth++;
            else if (s[i] === ')') depth--;
            else if (s[i] === ',' && depth === 0) { out.push(s.slice(start, i).trim()); start = i + 1; }
          }
          out.push(s.slice(start).trim());
          return out.filter(Boolean);
        };
        const isOuterRing = layer => !/\binset\b/.test(layer) && /\b0px\s+0px\s+0px\s+[1-9]\d*(?:\.\d+)?px\b/.test(layer);
        const el = document.activeElement;
        const r = el && el.getBoundingClientRect();
        const shadow = el && getComputedStyle(el).boxShadow;
        const beforeLayers = splitShadows(before.unfocusedShadow);
        const afterLayers = splitShadows(shadow);
        return {
          id: el && el.id,
          focusVisible: !!(el && el.matches(':focus-visible')),
          sameBox: !!(r && r.width === before.w && r.height === before.h),
          unfocusedShadow: before.unfocusedShadow,
          shadow,
          addedLayer: afterLayers.length > beforeLayers.length,
          beforeOuterRings: beforeLayers.filter(isOuterRing).length,
          afterOuterRings: afterLayers.filter(isOuterRing).length
        };
      }, beforeFocus);
      check(mode.label + ': keyboard focus on selected segment preserves dimensions and adds a focus ring beyond unfocused depression shadow',
        focusRes.id === 'seg-full' && focusRes.focusVisible && focusRes.sameBox &&
        focusRes.shadow !== focusRes.unfocusedShadow && focusRes.addedLayer &&
        focusRes.afterOuterRings > focusRes.beforeOuterRings, focusRes);

      /* 4b. Open top and bottom horizontal docks: joined line across strip including past tabs, open join at selected tab, ordinary far edge. */
      const splitShadowLayers = s => {
        if (!s || s === 'none') return [];
        const out = []; let depth = 0, start = 0;
        for (let i = 0; i < s.length; i++) {
          if (s[i] === '(') depth++;
          else if (s[i] === ')') depth--;
          else if (s[i] === ',' && depth === 0) { out.push(s.slice(start, i).trim()); start = i + 1; }
        }
        out.push(s.slice(start).trim());
        return out.filter(Boolean);
      };
      const hasInsetLine = (shadow, offsetY, cssColor) => splitShadowLayers(shadow).some(layer =>
        layer.includes('inset') && layer.includes(cssColor) && new RegExp('\\b0px\\s+' + offsetY + '\\b').test(layer)
      );
      const isCloserTo = (px, target, other, maxDist) => colorDist(px, target) <= maxDist && colorDist(px, target) < colorDist(px, other);
      const isSurfaceJoin = px => colorDist(px, tok.surface) <= 4 && colorDist(px, tok.surface) < colorDist(px, tok.surfaceAlt);

      const horizGeom = await p.evaluate(() => {
        const readEdge = (edge, k0, k1) => {
          const g = document.querySelector('.win-dock-group[data-dock-edge="' + edge + '"]');
          const list = g.querySelector('.win-dock-tablist');
          const toggle = g.querySelector('.win-dock-toggle');
          const entries = Array.from(list.querySelectorAll('.win-dock-entry'));
          const byKey = k => entries.find(e => e.querySelector('[data-dock-key="' + k + '"]'));
          const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }; };
          const e0 = byKey(k0), e1 = byKey(k1);
          return {
            collapsed: g.hasAttribute('data-dock-collapsed'),
            group: rect(g), list: rect(list), toggle: rect(toggle),
            t0: rect(e0), t1: rect(e1),
            t0Selected: e0.hasAttribute('data-selected'),
            t1Selected: e1.hasAttribute('data-selected'),
            arrowCount: g.querySelectorAll('.win-dock-menu').length,
            groupShadow: getComputedStyle(g).boxShadow,
            listShadow: getComputedStyle(list).boxShadow
          };
        };
        return {
          top: readEdge('top', 'outline', 'notes'),
          bottom: readEdge('bottom', 'console', 'alerts')
        };
      });

      /* Open top dock (pane above strip): joined line at UPPER edge (yTop), ordinary far edge at LOWER edge (yBot). */
      const topG = horizGeom.top;
      const topYJoin = Math.round(topG.group.top);
      const topYFar = Math.round(topG.group.bottom) - 1;
      const topBeforeX = (topG.group.left + topG.t0.left) / 2;
      const topInactiveX = (topG.t0.left + topG.t0.right) / 2;
      const topBetweenX = (topG.t0.right + topG.t1.left) / 2;
      const topSelX = (topG.t1.left + topG.t1.right) / 2;
      const topAfterX = (topG.t1.right + topG.list.right) / 2;
      const topToggleX = (topG.toggle.left + topG.toggle.right) / 2;
      const topJoinBefore = bestBandMatch(img, topBeforeX, topYJoin, tok.raiseBorder, [0], [0, 1]);
      const topJoinInactive = bestBandMatch(img, topInactiveX, topYJoin, tok.raiseBorder, [0], [0, 1]);
      const topJoinBetween = bestBandMatch(img, topBetweenX, topYJoin, tok.raiseBorder, [0], [0, 1]);
      const topJoinAfter = bestBandMatch(img, topAfterX, topYJoin, tok.raiseBorder, [0], [0, 1]);
      const topJoinToggle = bestBandMatch(img, topToggleX, topYJoin, tok.raiseBorder, [0], [0, 1]);
      const topSeamRows = [-2, -1, 0, 1].map(dy => ({ dy, y: topYJoin + dy, px: img.at(topSelX, topYJoin + dy) }));
      const topSeamOpen = topSeamRows.every(r => isSurfaceJoin(r.px));
      const topSelBot = bestBandMatch(img, topSelX, topG.t1.bottom - 1, tok.raiseBorder);
      const topSelLeft = bestBandMatch(img, topG.t1.left, (topG.t1.top + topG.t1.bottom) / 2, tok.raiseBorder, [-1, 0, 1], [0]);
      const topSelRight = bestBandMatch(img, topG.t1.right - 1, (topG.t1.top + topG.t1.bottom) / 2, tok.raiseBorder, [-1, 0, 1], [0]);
      const topFarTogglePx = img.at(topToggleX, topYFar);
      const topFarAfterPx = img.at(topAfterX, topYFar);
      const topShadowOk = hasInsetLine(topG.groupShadow, '1px', tok.raiseBorderCss) && hasInsetLine(topG.groupShadow, '-1px', tok.borderCss) && hasInsetLine(topG.listShadow, '1px', tok.raiseBorderCss);
      check(mode.label + ': open top dock paints upper joined line across strip past tabs, open join at selected tab, hanging tab outline, and ordinary lower far edge',
        !topG.collapsed && !topG.t0Selected && topG.t1Selected && topG.arrowCount === 2 &&
        topG.t1.bottom <= topG.group.bottom + 0.5 && topShadowOk &&
        isCloserTo(topJoinBefore.px, tok.raiseBorder, tok.border, 16) &&
        isCloserTo(topJoinInactive.px, tok.raiseBorder, tok.border, 16) &&
        isCloserTo(topJoinBetween.px, tok.raiseBorder, tok.border, 16) &&
        isCloserTo(topJoinAfter.px, tok.raiseBorder, tok.border, 16) &&
        isCloserTo(topJoinToggle.px, tok.raiseBorder, tok.border, 16) &&
        topSeamOpen &&
        topSelBot.dist <= 28 && topSelLeft.dist <= 28 && topSelRight.dist <= 28 &&
        isCloserTo(topFarTogglePx, tok.border, tok.raiseBorder, 10) &&
        colorDist(topFarAfterPx, tok.recessBg) < colorDist(topFarAfterPx, tok.raiseBorder),
        {
          tokBorder: tok.border, tokRaiseBorder: tok.raiseBorder, tokSurface: tok.surface, tokSurfaceAlt: tok.surfaceAlt, tokRecessBg: tok.recessBg,
          groupShadow: topG.groupShadow, listShadow: topG.listShadow, topShadowOk,
          topJoinBefore, topJoinInactive, topJoinBetween, topJoinAfter, topJoinToggle, topSeamOpen, topSeamRows,
          topSelBot, topSelLeft, topSelRight, topFarTogglePx, topFarAfterPx
        });

      /* Open bottom dock (pane below strip): joined line at LOWER edge (yBot), ordinary far edge at UPPER edge (yTop). */
      const botG = horizGeom.bottom;
      const botYFar = Math.round(botG.group.top);
      const botYJoin = Math.round(botG.group.bottom) - 1;
      const botBeforeX = (botG.group.left + botG.t0.left) / 2;
      const botInactiveX = (botG.t0.left + botG.t0.right) / 2;
      const botBetweenX = (botG.t0.right + botG.t1.left) / 2;
      const botSelX = (botG.t1.left + botG.t1.right) / 2;
      const botAfterX = (botG.t1.right + botG.list.right) / 2;
      const botToggleX = (botG.toggle.left + botG.toggle.right) / 2;
      const botJoinBefore = bestBandMatch(img, botBeforeX, botYJoin, tok.raiseBorder, [0], [-1, 0]);
      const botJoinInactive = bestBandMatch(img, botInactiveX, botYJoin, tok.raiseBorder, [0], [-1, 0]);
      const botJoinBetween = bestBandMatch(img, botBetweenX, botYJoin, tok.raiseBorder, [0], [-1, 0]);
      const botJoinAfter = bestBandMatch(img, botAfterX, botYJoin, tok.raiseBorder, [0], [-1, 0]);
      const botJoinToggle = bestBandMatch(img, botToggleX, botYJoin, tok.raiseBorder, [0], [-1, 0]);
      const botSeamRows = [-1, 0, 1, 2].map(dy => ({ dy, y: botYJoin + dy, px: img.at(botSelX, botYJoin + dy) }));
      const botSeamOpen = botSeamRows.every(r => isSurfaceJoin(r.px));
      const botSelTop = bestBandMatch(img, botSelX, botG.t1.top, tok.raiseBorder);
      const botSelLeft = bestBandMatch(img, botG.t1.left, (botG.t1.top + botG.t1.bottom) / 2, tok.raiseBorder, [-1, 0, 1], [0]);
      const botSelRight = bestBandMatch(img, botG.t1.right - 1, (botG.t1.top + botG.t1.bottom) / 2, tok.raiseBorder, [-1, 0, 1], [0]);
      const botFarTogglePx = img.at(botToggleX, botYFar);
      const botFarAfterPx = img.at(botAfterX, botYFar);
      const botShadowOk = hasInsetLine(botG.groupShadow, '1px', tok.borderCss) && hasInsetLine(botG.groupShadow, '-1px', tok.raiseBorderCss) && hasInsetLine(botG.listShadow, '-1px', tok.raiseBorderCss);
      check(mode.label + ': open bottom dock paints lower joined line across strip past tabs, open join at selected tab, standing tab outline, and ordinary upper far edge',
        !botG.collapsed && !botG.t0Selected && botG.t1Selected && botG.arrowCount === 2 &&
        botG.t1.top >= botG.group.top - 0.5 && botShadowOk &&
        isCloserTo(botJoinBefore.px, tok.raiseBorder, tok.border, 16) &&
        isCloserTo(botJoinInactive.px, tok.raiseBorder, tok.border, 16) &&
        isCloserTo(botJoinBetween.px, tok.raiseBorder, tok.border, 16) &&
        isCloserTo(botJoinAfter.px, tok.raiseBorder, tok.border, 16) &&
        isCloserTo(botJoinToggle.px, tok.raiseBorder, tok.border, 16) &&
        botSeamOpen &&
        botSelTop.dist <= 28 && botSelLeft.dist <= 28 && botSelRight.dist <= 28 &&
        isCloserTo(botFarTogglePx, tok.border, tok.raiseBorder, 10) &&
        colorDist(botFarAfterPx, tok.raiseBorder) > 10,
        {
          tokBorder: tok.border, tokRaiseBorder: tok.raiseBorder, tokSurface: tok.surface, tokSurfaceAlt: tok.surfaceAlt, tokRecessBg: tok.recessBg,
          groupShadow: botG.groupShadow, listShadow: botG.listShadow, botShadowOk,
          botJoinBefore, botJoinInactive, botJoinBetween, botJoinAfter, botJoinToggle, botSeamOpen, botSeamRows,
          botSelTop, botSelLeft, botSelRight, botFarTogglePx, botFarAfterPx
        });

      /* Switch top and bottom dock selection: verify open join follows selected tab and joined line closes at previously selected tab. */
      await p.click('.win-dock-group[data-dock-edge="top"] [data-dock-key="outline"]');
      await p.click('.win-dock-group[data-dock-edge="bottom"] [data-dock-key="console"]');
      await p.waitForFunction(() =>
        document.querySelector('.win-dock-group[data-dock-edge="top"] .win-dock-entry[data-selected] [data-dock-key="outline"]') &&
        document.querySelector('.win-dock-group[data-dock-edge="bottom"] .win-dock-entry[data-selected] [data-dock-key="console"]'));
      await settled(p);
      const imgTbSwitched = decodePng(await p.screenshot());
      const topOutlineRows = [-2, -1, 0, 1].map(dy => ({ dy, y: topYJoin + dy, px: imgTbSwitched.at(topInactiveX, topYJoin + dy) }));
      const topOutlineOpen = topOutlineRows.every(r => isSurfaceJoin(r.px));
      const topNotesClosed = bestBandMatch(imgTbSwitched, topSelX, topYJoin, tok.raiseBorder, [0], [0, 1]);
      const botConsoleRows = [-1, 0, 1, 2].map(dy => ({ dy, y: botYJoin + dy, px: imgTbSwitched.at(botInactiveX, botYJoin + dy) }));
      const botConsoleOpen = botConsoleRows.every(r => isSurfaceJoin(r.px));
      const botAlertsClosed = bestBandMatch(imgTbSwitched, botSelX, botYJoin, tok.raiseBorder, [0], [-1, 0]);
      check(mode.label + ': switching top and bottom dock tabs moves open join to newly selected tab and closes joined line on prior tab',
        topOutlineOpen && isCloserTo(topNotesClosed.px, tok.raiseBorder, tok.border, 16) &&
        botConsoleOpen && isCloserTo(botAlertsClosed.px, tok.raiseBorder, tok.border, 16),
        { tokSurface: tok.surface, tokSurfaceAlt: tok.surfaceAlt, topOutlineOpen, topOutlineRows, topNotesClosed, botConsoleOpen, botConsoleRows, botAlertsClosed });

      /* 4c. Collapsed top and bottom docks + vertical rail: keep v0.117.1 --border rules and painted edges (never --raise-border). */
      await p.evaluate(() => {
        pudlWindows.dockMode('top', 'rail');
        pudlWindows.dockMode('bottom', 'rail');
        pudlWindows.dockMode('right', 'rail');
      });
      await p.waitForFunction(() =>
        document.querySelector('.win-dock-group[data-dock-edge="top"][data-dock-collapsed]') &&
        document.querySelector('.win-dock-group[data-dock-edge="bottom"][data-dock-collapsed]') &&
        document.querySelector('.win-dock-group[data-dock-edge="right"][data-dock-rail]'));
      await settled(p);
      const imgCollapsed = decodePng(await p.screenshot());
      const colGeom = await p.evaluate(() => {
        const read = edge => {
          const g = document.querySelector('.win-dock-group[data-dock-edge="' + edge + '"]');
          const list = g.querySelector('.win-dock-tablist');
          const toggle = g.querySelector('.win-dock-toggle');
          const entries = Array.from(list.querySelectorAll('.win-dock-entry'));
          const last = entries[entries.length - 1];
          const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
          return {
            collapsed: g.hasAttribute('data-dock-collapsed'),
            rail: g.hasAttribute('data-dock-rail'),
            group: rect(g), list: rect(list), toggle: rect(toggle), last: rect(last),
            groupShadow: getComputedStyle(g).boxShadow,
            listShadow: getComputedStyle(list).boxShadow
          };
        };
        return { top: read('top'), bottom: read('bottom'), right: read('right') };
      });
      const checkCollapsedHoriz = (cg) => {
        const yT = Math.round(cg.group.top), yB = Math.round(cg.group.bottom) - 1;
        const tx = (cg.toggle.left + cg.toggle.right) / 2;
        const ax = (cg.last.right + cg.list.right) / 2;
        const topTogglePx = imgCollapsed.at(tx, yT);
        const botTogglePx = imgCollapsed.at(tx, yB);
        const topAfterPx = imgCollapsed.at(ax, yT);
        const botAfterPx = imgCollapsed.at(ax, yB);
        const shadowOk = cg.collapsed && !cg.rail &&
          hasInsetLine(cg.groupShadow, '1px', tok.borderCss) &&
          hasInsetLine(cg.groupShadow, '-1px', tok.borderCss) &&
          !cg.groupShadow.includes(tok.raiseBorderCss) &&
          cg.listShadow === 'none';
        const pxOk =
          isCloserTo(topTogglePx, tok.border, tok.raiseBorder, 10) &&
          isCloserTo(botTogglePx, tok.border, tok.raiseBorder, 10) &&
          colorDist(topAfterPx, tok.recessBg) < colorDist(topAfterPx, tok.raiseBorder) &&
          colorDist(botAfterPx, tok.recessBg) < colorDist(botAfterPx, tok.raiseBorder);
        return { ok: shadowOk && pxOk, shadowOk, pxOk, groupShadow: cg.groupShadow, listShadow: cg.listShadow, topTogglePx, botTogglePx, topAfterPx, botAfterPx };
      };
      const colTopRes = checkCollapsedHoriz(colGeom.top);
      const colBotRes = checkCollapsedHoriz(colGeom.bottom);
      const railG = colGeom.right;
      const railBotY = Math.round(railG.list.bottom) - 1;
      const railCenterX = (railG.list.left + railG.list.right) / 2;
      const railBotPx = imgCollapsed.at(railCenterX, railBotY);
      const railShadowOk = railG.rail &&
        hasInsetLine(railG.groupShadow, '-1px', tok.borderCss) &&
        !railG.groupShadow.includes(tok.raiseBorderCss) &&
        hasInsetLine(railG.listShadow, '-1px', tok.borderCss) &&
        !railG.listShadow.includes(tok.raiseBorderCss);
      const railPxOk = isCloserTo(railBotPx, tok.border, tok.raiseBorder, 10);
      check(mode.label + ': collapsed top and bottom docks and vertical rail preserve v0.117.1 --border rules and painted edges',
        colTopRes.ok && colBotRes.ok && railShadowOk && railPxOk,
        { tokBorder: tok.border, tokRaiseBorder: tok.raiseBorder, colTopRes, colBotRes, railShadowOk, railPxOk, railGroupShadow: railG.groupShadow, railListShadow: railG.listShadow, railBotPx });
    }

    /* 5. No-script .tabs fallback keeps uniform var(--border) on all four sides of stacked panels. */
    const noScriptRoute = /selection-borders-noscript\.html/;
    await p.route(noScriptRoute, route => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html lang="en" data-theme="light" data-palette="gel" data-skin="gel"><head><meta charset="utf-8">' +
        '<link rel="stylesheet" href="/dist/pudl.css"><link rel="stylesheet" href="/dist/pudl-theme-gel.css"><link rel="stylesheet" href="/dist/pudl-skin-gel.css">' +
        '</head><body><div class="tabs" id="ns"><div class="tablist" role="tablist"><button role="tab" aria-selected="true">One</button></div>' +
        '<section role="tabpanel" id="ns-p1"><p>Stacked panel without scripts.</p></section></div></body></html>'
    }));
    try {
      await p.goto(ROOT + '/tests/fixtures/selection-borders-noscript.html');
      await p.waitForSelector('#ns-p1');
      const nsCheck = await p.evaluate(() => {
        const p1 = document.getElementById('ns-p1');
        const s = getComputedStyle(p1);
        const probe = document.createElement('div');
        probe.style.color = 'var(--border)';
        document.body.appendChild(probe);
        const borderColor = getComputedStyle(probe).color;
        probe.remove();
        return {
          borderColor,
          sides: [s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor],
          widths: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth],
          tablistHidden: getComputedStyle(document.querySelector('#ns > .tablist')).display === 'none'
        };
      });
      check('no-script tabs fallback keeps uniform var(--border) on all four sides of stacked panels',
        nsCheck.tablistHidden && nsCheck.sides.every(c => c === nsCheck.borderColor) && nsCheck.widths.every(w => w === '1px'),
        nsCheck);
    } finally {
      await p.unroute(noScriptRoute);
    }

    /* 6. Confirm served CSS assets match expected distribution mode. */
    const assetChecks = ['pudl.css', 'pudl-windows.css'].map(name => ({
      name,
      expected: expectedAssetHash(name),
      actual: servedAssets[name] || null
    }));
    console.log('INFO assets mode=' + (process.env.PUDL_MIN === '1' ? 'min' : 'readable') + ' ' + assetChecks.map(a => a.name + '=' + (a.actual ? a.actual.slice(0, 8) : 'none')).join(' '));
    check('served pudl.css and pudl-windows.css match expected distribution',
      assetChecks.every(a => a.actual && a.actual === a.expected), assetChecks);
  } finally {
    await b.close();
  }
  check('no page errors occurred', errors.length === 0, errors);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
