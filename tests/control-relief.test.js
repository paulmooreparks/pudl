/* Painted control relief verification across Standard and all 8 shipped skins
   (including Alloy Bold), all 4 palettes, and light/dark modes.
   Verifies strong control relief (raised upper bevel, shading, cast shadow;
   reversed pressed inset upper shadow, darker face, fine lower reflection),
   Gel square circle depth with preserved capsule radius, Ink hard-edged relief,
   transient :active vs persistent selection, hover/pressed legibility, same-size
   geometry, raised/sunken/flat hierarchy, connected tab seams, keyboard focus,
   disabled state, and forced-colors handling. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { launch, ROOT, engine, settled } = require('./lib');
const { png } = require('./glyph-paint');

const SKINS = ['standard', 'alloy', 'alloy-bold', 'bevel', 'gel', 'glass', 'glaze', 'ink', 'matte'];
const PALETTES = ['standard', 'bevel', 'gel', 'glaze'];
const MODES = ['light', 'dark'];

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
function expectedAssetHash(fileName) {
  const min = process.env.PUDL_MIN === '1';
  const file = path.join(__dirname, '..', 'dist', min ? 'min' : '', fileName);
  let raw = fs.readFileSync(file);
  if (min && fileName.endsWith('.css')) raw = Buffer.from(raw.toString('utf8').replace(/url\((["']?)\.\.\//g, 'url($1/dist/'), 'utf8');
  return sha256(raw);
}

function relLum(rgb) {
  const c = rgb.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function contrastRatio(rgbA, rgbB) {
  const la = relLum(rgbA), lb = relLum(rgbB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const colorDist = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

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

function composite(fgRgba, opacity, bgRgb) {
  const a = (fgRgba[3] / 255) * opacity;
  return [0, 1, 2].map(i => Math.round(fgRgba[i] * a + bgRgb[i] * (1 - a)));
}

function evalStrokeContrast(normalImg, bgImg, fgRgba, opacity, searchRect) {
  const x0 = Math.max(0, Math.floor(searchRect.left));
  const x1 = Math.min(normalImg.width - 1, Math.ceil(searchRect.right));
  const y0 = Math.max(0, Math.floor(searchRect.top));
  const y1 = Math.min(normalImg.height - 1, Math.ceil(searchRect.bottom));
  let minCr = Infinity, strokePixels = 0, worstBg = null, worstAt = null;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const n = normalImg.at(x, y);
      const b = bgImg.at(x, y);
      const diff = Math.max(Math.abs(n[0] - b[0]), Math.abs(n[1] - b[1]), Math.abs(n[2] - b[2]));
      if (diff >= 10) {
        strokePixels++;
        const ef = composite(fgRgba, opacity, b);
        const cr = contrastRatio(ef, b);
        if (cr < minCr) {
          minCr = cr;
          worstBg = b;
          worstAt = [x, y];
        }
      }
    }
  }
  return { cr: strokePixels ? +minCr.toFixed(2) : 0, strokePixels, worstBg, worstAt };
}

/* Sample vertical relief profile along horizontal center on a glyph-hidden capture
   (avoids rounded corners and glyph ink). */
function sampleProfile(img, rect) {
  const xBevel = (rect.left + rect.right) / 2;
  const xFace = (rect.left + rect.right) / 2;
  const topBevel = img.at(xBevel, rect.top + 1);
  const topBevel2 = img.at(xBevel, rect.top + 2);
  const upper = img.at(xFace, rect.top + Math.max(3, rect.height * 0.24));
  const mid = img.at(xFace, (rect.top + rect.bottom) / 2);
  const lower = img.at(xFace, rect.bottom - Math.max(4, rect.height * 0.24));
  const botBevel = img.at(xBevel, rect.bottom - 2);
  const botBevel2 = img.at(xBevel, rect.bottom - 3);
  const below = img.at(xBevel, rect.bottom + 1);
  const lumTop = Math.max(relLum(topBevel), relLum(topBevel2));
  const lumTopMin = Math.min(relLum(topBevel), relLum(topBevel2));
  const lumBotMax = Math.max(relLum(botBevel), relLum(botBevel2));
  const y0 = Math.round(rect.top + rect.height * 0.22), y1 = Math.round(rect.bottom - rect.height * 0.22);
  let meanSum = 0, meanN = 0;
  for (let y = y0; y <= y1; y++) { meanSum += relLum(img.at(xFace, y)); meanN++; }
  const lumMean = meanN ? meanSum / meanN : relLum(mid);
  return {
    topBevel, topBevel2, upper, mid, lower, botBevel, below,
    lumTopBevel: +relLum(topBevel).toFixed(4),
    lumTopMax: +lumTop.toFixed(4),
    lumTopMin: +lumTopMin.toFixed(4),
    lumUpper: +relLum(upper).toFixed(4),
    lumMid: +relLum(mid).toFixed(4),
    lumMean: +lumMean.toFixed(4),
    lumLower: +relLum(lower).toFixed(4),
    lumBotBevel: +relLum(botBevel).toFixed(4),
    lumBotMax: +lumBotMax.toFixed(4),
    lumBelow: +relLum(below).toFixed(4),
    bevelDelta: +(relLum(topBevel) - relLum(botBevel)).toFixed(4),
    faceGradDelta: +(relLum(upper) - relLum(lower)).toFixed(4)
  };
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
    const p = await b.newPage({ viewport: { width: 1160, height: 1080 }, deviceScaleFactor: 1 });
    p.on('pageerror', e => errors.push(e.message));
    p.on('response', async res => {
      try {
        const m = res.url().match(/\/dist\/(pudl(?:-[\w-]+)?\.css)(?:$|\?)/);
        if (m && res.status() === 200) servedAssets[m[1]] = sha256(await res.body());
      } catch (e) {}
    });

    await p.goto(ROOT + '/tests/fixtures/control-relief.html?theme=dark');
    await p.waitForFunction(() => window.__fixtureReady && document.querySelector('#cr-tabs.tabs-ready') && document.querySelector('.win-dock-group[data-dock-edge="right"] .win-dock-entry[data-selected]'));
    await settled(p);

    /* 1. Confirm every candidate stylesheet loaded and actually rendered (non-empty rules + expected distribution hashes). */
    const loadedSheets = await p.evaluate(() =>
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(l => ({
        href: l.getAttribute('href'),
        loaded: !!(l.sheet && l.sheet.cssRules && l.sheet.cssRules.length > 0),
        rules: l.sheet && l.sheet.cssRules ? l.sheet.cssRules.length : 0
      }))
    );
    const expectedFiles = [
      'pudl.css', 'pudl-windows.css',
      'pudl-skin-alloy.css', 'pudl-skin-alloy-bold.css', 'pudl-skin-bevel.css',
      'pudl-skin-gel.css', 'pudl-skin-glass.css', 'pudl-skin-glaze.css',
      'pudl-skin-ink.css', 'pudl-skin-matte.css',
      'pudl-theme-bevel.css', 'pudl-theme-gel.css', 'pudl-theme-glaze.css'
    ];
    const hashReport = expectedFiles.map(name => ({
      name,
      expected: expectedAssetHash(name),
      actual: servedAssets[name] || null
    }));
    console.log('INFO assets mode=' + (process.env.PUDL_MIN === '1' ? 'min' : 'readable') + ' engine=' + engine + ' count=' + hashReport.filter(a => a.actual === a.expected).length + '/' + expectedFiles.length);
    check('all candidate stylesheets loaded with non-empty rules and matched expected distribution hashes',
      loadedSheets.every(s => s.loaded) && hashReport.every(a => a.actual && a.actual === a.expected),
      { unloaded: loadedSheets.filter(s => !s.loaded), mismatched: hashReport.filter(a => a.actual !== a.expected) });

    /* Helper to resolve CSS color strings into sRGB [r,g,b,a] via 1x1 canvas. */
    const resolveColors = (specs) => p.evaluate(items => {
      const probe = document.createElement('div');
      probe.style.display = 'none';
      document.body.appendChild(probe);
      const c = document.createElement('canvas');
      c.width = 1; c.height = 1;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const toRgba = col => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = col;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2], d[3]];
      };
      const out = {};
      for (const [k, expr] of Object.entries(items)) {
        if (expr.startsWith('#')) {
          const el = document.querySelector(expr);
          out[k] = toRgba(getComputedStyle(el).color);
        } else {
          probe.style.color = '';
          probe.style.color = expr;
          out[k] = toRgba(getComputedStyle(probe).color);
        }
      }
      probe.remove();
      return out;
    }, specs);

    const setMode = async (mode, palette, skin) => {
      await p.evaluate(({ mode, palette, skin }) => window.__setMode(mode, palette, skin), { mode, palette, skin });
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    };

    /* 2. Broad matrix: Chromium checks all 72 (9 skins x 4 palettes x 2 modes);
          Firefox and WebKit check focused 20 (9 skins x 2 modes + paired palettes). */
    const combos = [];
    if (engine === 'chromium') {
      for (const mode of MODES) for (const skin of SKINS) for (const palette of PALETTES) combos.push({ mode, skin, palette });
    } else {
      for (const mode of MODES) {
        for (const skin of SKINS) {
          combos.push({ mode, skin, palette: 'standard' });
          if (skin === 'bevel' || skin === 'gel' || skin === 'glaze') combos.push({ mode, skin, palette: skin });
        }
      }
    }

    const matrixFailures = [];
    const contrastFailures = [];
    const gelChecks = [];
    const skinFingerprints = {};
    const boxBaselines = {};

    await p.evaluate(() => {
      const st = document.createElement('style');
      st.id = '__cr-hide-glyphs';
      st.textContent = 'body.__cr-h button, body.__cr-h a { -webkit-text-fill-color: transparent !important; text-shadow: none !important; } body.__cr-h .icon-btn svg { visibility: hidden !important; }';
      document.head.appendChild(st);
    });
    const takeBgShot = async () => {
      await p.evaluate(() => document.body.classList.add('__cr-h'));
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const shot = decodePng(await p.screenshot());
      await p.evaluate(() => document.body.classList.remove('__cr-h'));
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      return shot;
    };

    for (const combo of combos) {
      await setMode(combo.mode, combo.palette, combo.skin);
      const normalShot = decodePng(await p.screenshot());
      const shot = await takeBgShot();
      const snap = await p.evaluate(() => {
        const ids = [
          'btn-wide', 'btn-wide-pressed', 'btn-wide-disabled',
          'btn-sq', 'btn-sq-pressed',
          'btn-primary', 'btn-primary-pressed',
          'btn-danger', 'btn-danger-pressed',
          'seg-feed', 'seg-full', 'seg-unread', 'seg-all',
          'icon-rest', 'icon-pressed', 'icon-disabled',
          'btn-disclosure', 'btn-menu', 'split-primary',
          'inp-text', 'inp-readonly', 'flat-surface',
          'cr-t0', 'cr-t1'
        ];
        const effOp = el => { let o = 1, n = el; while (n && n.nodeType === 1) { o *= parseFloat(getComputedStyle(n).opacity || '1'); n = n.parentElement; } return +o.toFixed(3); };
        const strokeSearchRect = (el, r) => {
          const svg = el.querySelector('svg');
          if (svg) {
            const sr = svg.getBoundingClientRect();
            return { left: sr.left - 1, top: sr.top - 1, right: sr.right + 1, bottom: sr.bottom + 1 };
          }
          const range = document.createRange();
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let node, best = null;
          while ((node = walker.nextNode())) {
            if (!node.nodeValue || !node.nodeValue.trim()) continue;
            range.selectNodeContents(node);
            const tr = range.getBoundingClientRect();
            if (tr.width > 0 && tr.height > 0) { best = tr; break; }
          }
          if (best) {
            return {
              left: Math.max(r.left + 2, best.left - 2),
              top: Math.max(r.top + 2, best.top - 2),
              right: Math.min(r.right - 2, best.right + 2),
              bottom: Math.min(r.bottom - 2, best.bottom + 2)
            };
          }
          return { left: r.left + 2, top: r.top + 2, right: r.right - 2, bottom: r.bottom - 2 };
        };
        const out = {};
        for (const id of ids) {
          const el = document.getElementById(id);
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          out[id] = {
            left: r.left, top: r.top, right: r.right, bottom: r.bottom,
            width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10,
            bg: s.backgroundColor, bgImg: s.backgroundImage, shadow: s.boxShadow,
            radius: s.borderTopLeftRadius, opacity: s.opacity, effOpacity: effOp(el),
            borderTop: s.borderTopWidth, borderBottom: s.borderBottomWidth,
            strokeRect: strokeSearchRect(el, r)
          };
        }
        const tablist = document.querySelector('#cr-tabs > .tablist').getBoundingClientRect();
        out._tablistBottom = tablist.bottom;
        return out;
      });

      const colors = await resolveColors({
        surface: 'var(--surface)',
        text: '#btn-wide',
        textPressed: '#btn-wide-pressed',
        segText: '#seg-feed',
        segPressedText: '#seg-full',
        primaryText: '#btn-primary',
        primaryPressedText: '#btn-primary-pressed',
        dangerText: '#btn-danger',
        dangerPressedText: '#btn-danger-pressed',
        iconText: '#icon-rest',
        iconPressedText: '#icon-pressed'
      });

      if (combo.palette === 'standard' && combo.mode === 'dark') {
        skinFingerprints[combo.skin] = snap['btn-wide'].radius + '|' + snap['btn-wide'].shadow + '|' + snap['btn-wide'].bgImg;
      }

      const isInk = combo.skin === 'ink';
      const isGel = combo.skin === 'gel';

      /* Representative pairs: segmented control, wide push button, square key. */
      const pairs = [
        { name: 'seg', r: sampleProfile(shot, snap['seg-feed']), p: sampleProfile(shot, snap['seg-full']) },
        { name: 'wide', r: sampleProfile(shot, snap['btn-wide'], { pill: isGel }), p: sampleProfile(shot, snap['btn-wide-pressed'], { pill: isGel }) },
        { name: 'square', r: sampleProfile(shot, snap['btn-sq'], { circle: isGel }), p: sampleProfile(shot, snap['btn-sq-pressed'], { circle: isGel }) }
      ];

      for (const pair of pairs) {
        const faceDarker = pair.r.lumMean > pair.p.lumMean + 0.008;
        let reliefOk;
        if (isInk) {
          /* Ink: hard-edged relief without blur; raised has hard inset bevel + non-inset drop cast,
             pressed reverses bevel (top darker than bottom) with inset-only shadow (no drop cast) and darker face. */
          const splitLayers = s => s.split(/,(?![^(]*\))/).map(t => t.trim()).filter(Boolean);
          const raisedLayers = splitLayers(snap[pair.name === 'seg' ? 'seg-feed' : pair.name === 'wide' ? 'btn-wide' : 'btn-sq'].shadow);
          const pressedLayers = splitLayers(snap[pair.name === 'seg' ? 'seg-full' : pair.name === 'wide' ? 'btn-wide-pressed' : 'btn-sq-pressed'].shadow);
          const isZeroBlur = layer => {
            const px = layer.match(/-?\d+(?:\.\d+)?px/g) || [];
            return px.length < 3 || parseFloat(px[2]) === 0;
          };
          const hasHardCast = raisedLayers.some(l => !/\binset\b/.test(l)) && raisedLayers.every(isZeroBlur);
          const hasInsetOnlyPress = pressedLayers.length > 0 && pressedLayers.every(l => /\binset\b/.test(l) && isZeroBlur(l));
          const raisedLitTop = pair.r.lumTopMax > pair.r.lumBotBevel + 0.004;
          const pressedReversed = pair.p.lumTopMin < pair.p.lumBotMax - 0.002;
          reliefOk = faceDarker && hasHardCast && hasInsetOnlyPress && raisedLitTop && pressedReversed;
        } else {
          /* Raised: upper bevel brighter than lower bevel (same top-down light source).
             Pressed: reversed bevel (upper inset shadow darker than lower reflection) and darker face. */
          const raisedLitTop = pair.r.lumTopMax > pair.r.lumBotBevel + 0.004;
          const pressedReversed = pair.p.lumTopMin < pair.p.lumBotMax - 0.002;
          reliefOk = faceDarker && raisedLitTop && pressedReversed;
        }
        if (!reliefOk) {
          matrixFailures.push({
            combo: `${combo.mode}/${combo.skin}/${combo.palette}`,
            pair: pair.name,
            faceGap: +(pair.r.lumMean - pair.p.lumMean).toFixed(4),
            rBevel: pair.r.bevelDelta, rTopMax: pair.r.lumTopMax, rBot: pair.r.lumBotBevel,
            pBevel: pair.p.bevelDelta, pTopMin: pair.p.lumTopMin, pBotMax: pair.p.lumBotMax,
            rShadow: isInk ? snap['btn-wide'].shadow : undefined,
            pShadow: isInk ? snap['btn-wide-pressed'].shadow : undefined
          });
        }
      }

      /* Gel square key check: keep circular capsule radius while preserving visible raised/pressed depth. */
      if (isGel && (combo.palette === 'standard' || combo.palette === 'gel')) {
        const sqRad = parseFloat(snap['btn-sq'].radius);
        const wideRad = parseFloat(snap['btn-wide'].radius);
        const sqPair = pairs[2];
        gelChecks.push({
          combo: `${combo.mode}/${combo.palette}`,
          sqRadius: sqRad, wideRadius: wideRad,
          circleKept: sqRad >= 16 && wideRad >= 16,
          sqFaceGap: +(sqPair.r.lumMean - sqPair.p.lumMean).toFixed(4),
          sqRaisedLit: sqPair.r.lumTopMax > sqPair.r.lumBotBevel + 0.004,
          sqPressedRev: sqPair.p.lumTopMin < sqPair.p.lumBotMax - 0.002
        });
      }

      /* Same-size geometry across paired states (rest vs pressed) and vs Standard baseline box sizes. */
      const sizeKey = `${combo.mode}:${combo.skin}`;
      if (!boxBaselines[sizeKey]) boxBaselines[sizeKey] = { wide: [snap['btn-wide'].width, snap['btn-wide'].height], sq: [snap['btn-sq'].width, snap['btn-sq'].height] };
      const samePairSizes =
        Math.abs(snap['btn-sq'].width - snap['btn-sq-pressed'].width) <= 0.5 &&
        Math.abs(snap['btn-sq'].height - snap['btn-sq-pressed'].height) <= 0.5 &&
        Math.abs(snap['btn-wide'].height - snap['btn-wide-pressed'].height) <= 0.5 &&
        Math.abs(snap['seg-feed'].height - snap['seg-full'].height) <= 0.5;
      if (!samePairSizes) matrixFailures.push({ combo: `${combo.mode}/${combo.skin}/${combo.palette}`, issue: 'pair-height-mismatch' });

      /* Legibility checks on every skin in light and dark (standard palette + paired palette),
         measured strictly at actual painted letter/glyph stroke pixels via paired normal vs hidden-glyph captures. */
      if (combo.palette === 'standard' || combo.palette === combo.skin) {
        const checks = [
          ['btn-wide', colors.text, snap['btn-wide'], 4.5],
          ['btn-wide-pressed', colors.textPressed, snap['btn-wide-pressed'], 4.5],
          ['seg-feed', colors.segText, snap['seg-feed'], 4.5],
          ['seg-full', colors.segPressedText, snap['seg-full'], 4.5],
          ['btn-primary', colors.primaryText, snap['btn-primary'], 4.5],
          ['btn-primary-pressed', colors.primaryPressedText, snap['btn-primary-pressed'], 4.5],
          ['btn-danger', colors.dangerText, snap['btn-danger'], 4.5],
          ['btn-danger-pressed', colors.dangerPressedText, snap['btn-danger-pressed'], 4.5],
          /* Icon buttons use --text-muted at rest; UI icons require >= 3:1. */
          ['icon-rest', colors.iconText, snap['icon-rest'], 3.0],
          ['icon-pressed', colors.iconPressedText, snap['icon-pressed'], 3.0]
        ];
        for (const [id, fg, item, minReq] of checks) {
          const res = evalStrokeContrast(normalShot, shot, fg, item.effOpacity, item.strokeRect);
          if (res.strokePixels === 0 || res.cr < minReq) {
            contrastFailures.push({ combo: `${combo.mode}/${combo.skin}/${combo.palette}`, id, cr: res.cr, minReq, strokePixels: res.strokePixels, fg, worstBg: res.worstBg, worstAt: res.worstAt });
          }
        }
      }

      /* Wider control inventory checks on every skin in light and dark (standard palette):
         hierarchy (raised vs sunken vs flat), connected tab seam, disabled state. */
      if (combo.palette === 'standard') {
        const inpShadow = snap['inp-text'].shadow;
        const flatShadow = snap['flat-surface'].shadow;
        const tab1SeamY = Math.round(snap._tablistBottom) - 1;
        const tab1X = (snap['cr-t1'].left + snap['cr-t1'].right) / 2;
        const tab1Open = [-1, 0, 1].every(dy => colorDist(shot.at(tab1X, tab1SeamY + dy), colors.surface) <= 18);
        const tab0Raised = isInk
          ? snap['cr-t0'].shadow !== 'none' || snap['cr-t0'].bg !== snap['cr-t1'].bg
          : sampleProfile(shot, snap['cr-t0']).lumTopMax > sampleProfile(shot, snap['cr-t0']).lumBotBevel;
        const disabledMuted = parseFloat(snap['btn-wide-disabled'].opacity) < 0.8 && parseFloat(snap['icon-disabled'].opacity) < 0.8;
        const sunkenKept = /\binset\b/.test(inpShadow) && flatShadow === 'none';
        if (!tab1Open || !tab0Raised || !disabledMuted || !sunkenKept) {
          matrixFailures.push({
            combo: `${combo.mode}/${combo.skin}`,
            issue: 'wider-inventory',
            tab1Open, tab0Raised, disabledMuted, sunkenKept, inpShadow, flatShadow
          });
        }
      }
    }

    const distinctSkins = Object.entries(skinFingerprints).filter(([k, v]) => k !== 'standard' && v !== skinFingerprints.standard).length;
    check('every optional skin (8/8) renders distinct styling from Standard', distinctSkins === 8, { distinctSkins, skinFingerprints });
    check('raised/pressed relief polarity, Ink hard-edge relief, and wider control inventory pass across all ' + combos.length + ' combinations',
      matrixFailures.length === 0, matrixFailures.slice(0, 10));
    check('Gel square key keeps circular capsule radius with clear raised/pressed depth in light and dark',
      gelChecks.length > 0 && gelChecks.every(g => g.circleKept && g.sqFaceGap > 0.008 && g.sqRaisedLit && g.sqPressedRev), gelChecks);
    check('control legibility (AA 4.5:1 text, 3:1 icon) holds across raised, primary, danger, and pressed faces',
      contrastFailures.length === 0, contrastFailures.slice(0, 10));

    /* 2b. Dedicated top-bevel highlight regression: independently of face gap,
           verify the top inner highlight (inset 0 1px 0) is painted and visibly brighter than
           the face row immediately beneath it in both light and dark modes (catches --relief-sheen loss). */
    const highlightFailures = [];
    for (const mode of MODES) {
      await setMode(mode, 'standard', 'standard');
      const shot = decodePng(await p.screenshot());
      const info = await p.evaluate(() => {
        const el = document.getElementById('btn-wide');
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return { box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }, shadow: s.boxShadow };
      });
      const x = Math.round(info.box.left + 8);
      const topHighlight = shot.at(x, info.box.top + 1);
      const upperFace = shot.at(x, info.box.top + 4);
      const highlightLift = +(relLum(topHighlight) - relLum(upperFace)).toFixed(4);
      /* Extract alpha of the inset 0px 1px 0px highlight layer from computed box-shadow. */
      const insetLayers = info.shadow.split(/,(?![^(]*\))/).map(t => t.trim()).filter(l => /\binset\b/.test(l) && /0px\s+1px\s+0px/.test(l));
      let highlightAlpha = 0;
      for (const l of insetLayers) {
        const slash = l.match(/\/\s*([0-9.]+)\s*\)/);
        const rgba = l.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/);
        const solid = /^rgb\(/.test(l) || /^color\(srgb\s+[0-9.\s]+\)/.test(l);
        const a = slash ? parseFloat(slash[1]) : rgba ? parseFloat(rgba[1]) : solid ? 1 : 0;
        if (a > highlightAlpha) highlightAlpha = a;
      }
      const minAlpha = mode === 'light' ? 0.75 : 0.25;
      const minLift = mode === 'light' ? 0.015 : 0.015;
      if (highlightAlpha < minAlpha || highlightLift < minLift) {
        highlightFailures.push({ mode, highlightAlpha, minAlpha, highlightLift, minLift, topHighlight, upperFace, shadow: info.shadow });
      }
    }
    check('top inner bevel highlight (inset 0 1px 0) stays painted and visibly lifted in both light and dark modes',
      highlightFailures.length === 0, highlightFailures);

    /* 3. Interactive states on representative skins (standard, gel, ink, bevel) in both light and dark:
          transient :active press vs persistent aria-pressed, hover legibility, and keyboard :focus-visible without layout shift. */
    const interactiveFailures = [];
    for (const mode of MODES) {
      for (const skin of ['standard', 'gel', 'ink', 'bevel']) {
        await setMode(mode, skin === 'standard' || skin === 'ink' ? 'standard' : skin, skin);

        /* Rest snapshot */
        const restShot = await takeBgShot();
        const btnBox = await p.locator('#btn-wide').boundingBox();
        const restProf = sampleProfile(restShot, { left: btnBox.x, top: btnBox.y, right: btnBox.x + btnBox.width, bottom: btnBox.y + btnBox.height, width: btnBox.width, height: btnBox.height }, { pill: skin === 'gel' });

        /* Hover legibility (stroke-diff under actual letters) + stable size */
        await p.hover('#btn-wide');
        await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const hoverInfo = await p.evaluate(() => {
          const el = document.getElementById('btn-wide');
          const r = el.getBoundingClientRect();
          const range = document.createRange();
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let node, best = null;
          while ((node = walker.nextNode())) {
            if (!node.nodeValue || !node.nodeValue.trim()) continue;
            range.selectNodeContents(node);
            const tr = range.getBoundingClientRect();
            if (tr.width > 0 && tr.height > 0) { best = tr; break; }
          }
          const sr = best
            ? { left: Math.max(r.left + 2, best.left - 2), top: Math.max(r.top + 2, best.top - 2), right: Math.min(r.right - 2, best.right + 2), bottom: Math.min(r.bottom - 2, best.bottom + 2) }
            : { left: r.left + 2, top: r.top + 2, right: r.right - 2, bottom: r.bottom - 2 };
          return { box: { x: r.left, y: r.top, width: r.width, height: r.height }, sr, hovered: el.matches(':hover') };
        });
        const hoverBox = hoverInfo.box;
        const hoverNormalShot = decodePng(await p.screenshot());
        const hoverShot = await takeBgShot();
        const hoverFg = (await resolveColors({ fg: '#btn-wide' })).fg;
        const hoverRes = evalStrokeContrast(hoverNormalShot, hoverShot, hoverFg, 1, hoverInfo.sr);
        const hoverCr = hoverInfo.hovered && hoverRes.strokePixels > 0 ? hoverRes.cr : 0;

        /* Transient :active press via pointer down */
        await p.mouse.move(btnBox.x + btnBox.width / 2, btnBox.y + btnBox.height / 2);
        await p.mouse.down();
        await p.evaluate(() => new Promise(r => requestAnimationFrame(r)));
        const activeBox = await p.locator('#btn-wide').boundingBox();
        const activeShot = await takeBgShot();
        const activeProf = sampleProfile(activeShot, { left: activeBox.x, top: activeBox.y, right: activeBox.x + activeBox.width, bottom: activeBox.y + activeBox.height, width: activeBox.width, height: activeBox.height }, { pill: skin === 'gel' });
        const activeShadow = await p.evaluate(() => getComputedStyle(document.getElementById('btn-wide')).boxShadow);
        await p.mouse.up();
        await p.mouse.move(2, 2);

        const activeDarker = restProf.lumMean > activeProf.lumMean + 0.008;
        const activeInset = /\binset\b/.test(activeShadow);
        const sizesFixed = Math.abs(btnBox.width - hoverBox.width) <= 0.5 && Math.abs(btnBox.height - hoverBox.height) <= 0.5 &&
          Math.abs(btnBox.width - activeBox.width) <= 0.5 && Math.abs(btnBox.height - activeBox.height) <= 0.5;

        /* Keyboard :focus-visible on both raised and persistent-pressed buttons preserves dimensions and adds focus ring without flattening pressed shadow. */
        const preFocus = await p.evaluate(() => {
          const el = document.getElementById('btn-wide-pressed');
          const r = el.getBoundingClientRect();
          document.getElementById('btn-wide').focus();
          return { w: r.width, h: r.height, shadow: getComputedStyle(el).boxShadow };
        });
        await p.keyboard.press('Tab');
        const postFocus = await p.evaluate(() => {
          const el = document.activeElement;
          const r = el && el.getBoundingClientRect();
          return {
            id: el && el.id,
            focusVisible: !!(el && el.matches(':focus-visible')),
            w: r && r.width, h: r && r.height,
            shadow: el && getComputedStyle(el).boxShadow
          };
        });
        const focusOk = postFocus.id === 'btn-wide-pressed' && postFocus.focusVisible &&
          Math.abs(postFocus.w - preFocus.w) <= 0.5 && Math.abs(postFocus.h - preFocus.h) <= 0.5 &&
          postFocus.shadow !== preFocus.shadow && /\binset\b/.test(postFocus.shadow);

        if (!activeDarker || !activeInset || !sizesFixed || hoverCr < 4.5 || !focusOk) {
          interactiveFailures.push({ mode, skin, activeDarker, activeInset, sizesFixed, hoverCr: +hoverCr.toFixed(2), focusOk, restLum: restProf.lumMid, activeLum: activeProf.lumMid });
        }
      }
    }
    check('transient :active press, hover legibility (>=4.5:1), and :focus-visible on pressed controls hold without layout shift',
      interactiveFailures.length === 0, interactiveFailures);

    /* 4. Forced-colors mode preserves system outlines and strips decorative shadows cleanly. */
    await setMode('dark', 'standard', 'standard');
    await p.emulateMedia({ forcedColors: 'active' });
    await p.evaluate(() => new Promise(r => requestAnimationFrame(r)));
    const fc = await p.evaluate(() => {
      const w = getComputedStyle(document.getElementById('btn-wide'));
      const wp = getComputedStyle(document.getElementById('btn-wide-pressed'));
      const sf = getComputedStyle(document.getElementById('seg-full'));
      return {
        wideBorder: w.borderTopWidth,
        pressedBg: wp.backgroundColor,
        wideBg: w.backgroundColor,
        segPressedBg: sf.backgroundColor,
        wideBorderColor: w.borderTopColor
      };
    });
    await p.emulateMedia({ forcedColors: 'none' });
    check('forced-colors mode retains 1px borders and distinguishes pressed/selected controls',
      fc.wideBorder === '1px' && (fc.pressedBg !== fc.wideBg || fc.segPressedBg !== fc.wideBg), fc);

    /* 5. Durable minimized taskbar ring regression:
          verifies hollow ring in leading padding on minimized entries with glyphs (roomy,
          non-priority 6px compact, forced colors) without overlap or extra width, and clean removal on restore. */
    const minRingFailures = [];
    await p.evaluate(() => {
      const st = document.createElement('style');
      st.id = '__cr-hide-min-ring';
      st.textContent = 'body.__cr-hmr .win-tab.minimized::before { visibility: hidden !important; }';
      document.head.appendChild(st);
    });
    const measureMinRing = async (scopeSel = '#win-host .win-bar') => {
      const info = await p.evaluate(sel => {
        const arch = document.querySelector(sel + ' [data-win-tab="minwin"]');
        const notes = document.querySelector(sel + ' [data-win-tab="bgwin"]');
        const ar = arch.getBoundingClientRect();
        const gr = arch.querySelector('.win-item-glyph').getBoundingClientRect();
        const ab = getComputedStyle(arch, '::before');
        const nb = notes ? getComputedStyle(notes, '::before') : { display: 'none' };
        return {
          minimized: arch.classList.contains('minimized'),
          padL: getComputedStyle(arch).paddingLeft,
          beforeDisp: ab.display, beforePos: ab.position, beforeW: parseFloat(ab.width),
          beforeBg: ab.backgroundColor, beforeMask: ab.maskImage || ab.webkitMaskImage,
          notesBeforeDisp: nb.display,
          rect: { left: ar.left, top: ar.top, right: ar.right, bottom: ar.bottom, width: ar.width },
          glyphLeft: gr.left
        };
      }, scopeSel);
      const norm = decodePng(await p.screenshot());
      await p.evaluate(() => document.body.classList.add('__cr-hmr'));
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const hid = decodePng(await p.screenshot());
      await p.evaluate(() => document.body.classList.remove('__cr-hmr'));
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      let changed = 0, maxX = -1;
      for (let y = Math.floor(info.rect.top); y <= Math.ceil(info.rect.bottom); y++) {
        for (let x = Math.floor(info.rect.left); x <= Math.ceil(info.rect.right); x++) {
          const a = norm.at(x, y), b = hid.at(x, y);
          if (Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) >= 8) {
            changed++;
            if (x > maxX) maxX = x;
          }
        }
      }
      return { ...info, changed, maxX };
    };
    for (const mode of MODES) {
      await setMode(mode, 'standard', 'standard');
      const roomy = await measureMinRing('#win-host .win-bar');
      if (!roomy.minimized || roomy.beforeDisp !== 'block' || roomy.beforePos !== 'absolute' ||
          !/url\(/.test(roomy.beforeMask) || roomy.notesBeforeDisp !== 'none' ||
          roomy.changed < 8 || roomy.maxX >= roomy.glyphLeft) {
        minRingFailures.push({ case: `${mode}/roomy`, roomy });
      }
      /* Non-priority 6px compact glyph-only state: static bar specimen (not overwritten by priority script)
         verifies the 7px ring fits cleanly inside the 6px padding with no glyph overlap. */
      await p.evaluate(() => {
        const clone = document.querySelector('#win-host .win-bar').cloneNode(true);
        clone.id = '__cr-compact6-bar';
        clone.removeAttribute('data-win-bar-priority');
        clone.setAttribute('data-win-bar-glyphs', '');
        clone.querySelectorAll('[data-win-dock]').forEach(el => el.removeAttribute('data-win-dock'));
        clone.querySelectorAll('[data-win-tab-glyph]').forEach(el => el.removeAttribute('data-win-tab-glyph'));
        document.getElementById('win-host').after(clone);
      });
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const compact6 = await measureMinRing('#__cr-compact6-bar');
      if (compact6.padL !== '6px' || compact6.beforeW > 7.5 || compact6.changed < 8 || compact6.maxX >= compact6.glyphLeft) {
        minRingFailures.push({ case: `${mode}/compact6px`, compact6 });
      }
      await p.evaluate(() => {
        const clone = document.getElementById('__cr-compact6-bar');
        if (clone) clone.remove();
      });
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    /* Forced colors retains painted minimized ring. */
    await setMode('dark', 'standard', 'standard');
    await p.emulateMedia({ forcedColors: 'active' });
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const fcActive = await p.evaluate(() => matchMedia('(forced-colors: active)').matches);
    if (fcActive) {
      const fcRing = await measureMinRing();
      if (fcRing.changed < 8 || fcRing.beforeBg === 'rgba(0, 0, 0, 0)') {
        minRingFailures.push({ case: 'forced-colors', fcRing });
      }
    }
    await p.emulateMedia({ forcedColors: 'none' });
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    /* Restore removes minimized ring cleanly without width jump. */
    const preRestoreW = await p.evaluate(() => document.querySelector('#win-host .win-dock [data-win-tab="minwin"]').getBoundingClientRect().width);
    await p.click('#win-host .win-dock [data-win-tab="minwin"]');
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const postRestore = await p.evaluate(() => {
      const arch = document.querySelector('#win-host .win-dock [data-win-tab="minwin"]');
      return {
        minimized: arch.classList.contains('minimized'),
        beforeDisp: getComputedStyle(arch, '::before').display,
        width: arch.getBoundingClientRect().width
      };
    });
    if (postRestore.minimized || postRestore.beforeDisp !== 'none' || Math.abs(postRestore.width - preRestoreW) > 1) {
      minRingFailures.push({ case: 'restore', preRestoreW, postRestore });
    }
    await p.evaluate(() => window.pudlWindows.minimize('minwin'));
    check('minimized taskbar ring renders cleanly in roomy, 6px compact, and forced-colors modes and clears on restore',
      minRingFailures.length === 0, minRingFailures);

    /* Public --lit and --depth theme tuning: varying either setting alone via host CSS
       must visibly change raised and pushed control relief in both light and dark modes,
       including companion palettes (whose dark --lit defaults to 1%) and shared skin relief.
       Also verifies dark companions at --lit: 7% keep a readable label and visible face
       gradient on Standard, and 0% / 100% endpoints remain valid for both variables. */
    const tuningFailures = [];
    const luma = rgb => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    const parseRgb = str => {
      const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(str || '');
      return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
    };
    const regionDiff = (imgA, imgB, rect) => {
      const x0 = Math.max(0, Math.floor(rect.x));
      const y0 = Math.max(0, Math.floor(rect.y));
      const x1 = Math.min(imgA.width - 1, Math.ceil(rect.x + rect.w) - 1);
      const y1 = Math.min(imgA.height - 1, Math.ceil(rect.y + rect.h) - 1);
      let maxDiff = 0, sumLA = 0, sumLB = 0, n = 0;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const a = imgA.at(x, y), b = imgB.at(x, y);
          const d = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
          if (d > maxDiff) maxDiff = d;
          sumLA += luma(a); sumLB += luma(b); n++;
        }
      }
      return { maxDiff, deltaLuma: n ? (sumLB - sumLA) / n : 0 };
    };
    const meanBandRgb = (img, rect) => {
      const x0 = Math.max(0, Math.floor(rect.x));
      const y0 = Math.max(0, Math.floor(rect.y));
      const x1 = Math.min(img.width - 1, Math.ceil(rect.x + rect.w) - 1);
      const y1 = Math.min(img.height - 1, Math.ceil(rect.y + rect.h) - 1);
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = img.at(x, y);
          r += px[0]; g += px[1]; b += px[2]; n++;
        }
      }
      return n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : [0, 0, 0];
    };
    const captureTunedPanel = async (mode, palette, skin, css) => {
      await setMode(mode, palette, skin);
      await p.evaluate(text => {
        let el = document.getElementById('__cr-host-tuning');
        if (!el) {
          el = document.createElement('style');
          el.id = '__cr-host-tuning';
          document.head.appendChild(el);
        }
        el.textContent = text;
      }, css);
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const panelBox = await p.locator('#core-panel').boundingBox();
      const clip = {
        x: Math.floor(panelBox.x), y: Math.floor(panelBox.y),
        width: Math.ceil(panelBox.width), height: Math.ceil(panelBox.height)
      };
      const meta = await p.evaluate(c => {
        const rel = sel => {
          const r = document.querySelector(sel).getBoundingClientRect();
          return { x: r.left - c.x, y: r.top - c.y, w: r.width, h: r.height };
        };
        const st = sel => {
          const s = getComputedStyle(document.querySelector(sel));
          return { bgImage: s.backgroundImage, boxShadow: s.boxShadow, color: s.color };
        };
        return { raised: rel('#btn-wide'), pushed: rel('#btn-wide-pressed'), raisedStyle: st('#btn-wide'), pushedStyle: st('#btn-wide-pressed') };
      }, clip);
      return { img: decodePng(await p.screenshot({ clip })), meta };
    };
    const tuneSel = ':root, :root[data-theme], :root[data-palette], :root[data-palette][data-theme]';
    const tuneCases = [
      { skin: 'standard', palette: 'standard', mode: 'light', hasEcho: true },
      { skin: 'standard', palette: 'standard', mode: 'dark', hasEcho: true },
      { skin: 'standard', palette: 'bevel', mode: 'light', hasEcho: true },
      { skin: 'standard', palette: 'bevel', mode: 'dark', hasEcho: true },
      { skin: 'standard', palette: 'gel', mode: 'dark', hasEcho: true },
      { skin: 'standard', palette: 'glaze', mode: 'dark', hasEcho: true },
      { skin: 'alloy', palette: 'standard', mode: 'dark', hasEcho: true },
      { skin: 'bevel', palette: 'bevel', mode: 'dark', hasEcho: false }
    ];
    for (const tc of tuneCases) {
      const tag = `${tc.skin}/${tc.palette}/${tc.mode}`;
      const stock = await captureTunedPanel(tc.mode, tc.palette, tc.skin, '');
      const litLow = await captureTunedPanel(tc.mode, tc.palette, tc.skin, `${tuneSel} { --lit: 0%; }`);
      const litHigh = await captureTunedPanel(tc.mode, tc.palette, tc.skin, `${tuneSel} { --lit: ${tc.mode === 'light' ? '100%' : '35%'}; }`);
      const litMax = await captureTunedPanel(tc.mode, tc.palette, tc.skin, `${tuneSel} { --lit: 100%; }`);
      const depthLow = await captureTunedPanel(tc.mode, tc.palette, tc.skin, `${tuneSel} { --depth: 0%; }`);
      const depthHigh = await captureTunedPanel(tc.mode, tc.palette, tc.skin, `${tuneSel} { --depth: ${tc.mode === 'light' ? '60%' : '100%'}; }`);
      const depthMax = await captureTunedPanel(tc.mode, tc.palette, tc.skin, `${tuneSel} { --depth: 100%; }`);
      const rBox = stock.meta.raised, pBox = stock.meta.pushed;
      const litBevel = regionDiff(litLow.img, litHigh.img, { x: rBox.x + 4, y: rBox.y + 1, w: rBox.w - 8, h: 3 });
      const litEcho = regionDiff(litLow.img, litHigh.img, { x: pBox.x + 4, y: pBox.y + pBox.h - 2, w: pBox.w - 8, h: 1 });
      const depthCast = regionDiff(depthLow.img, depthHigh.img, { x: rBox.x + 4, y: rBox.y + rBox.h + 1, w: rBox.w - 8, h: 3 });
      const depthRaisedInt = regionDiff(depthLow.img, depthHigh.img, { x: rBox.x + 4, y: rBox.y + 1, w: rBox.w - 8, h: rBox.h - 2 });
      const depthPushedInt = regionDiff(depthLow.img, depthHigh.img, { x: pBox.x + 4, y: pBox.y + 1, w: pBox.w - 8, h: pBox.h - 2 });
      if (!(litBevel.maxDiff >= 4 && litBevel.deltaLuma > 0)) {
        tuningFailures.push({ tag, check: 'lit-raised', litBevel });
      }
      if (tc.hasEcho && !(litEcho.maxDiff >= 3 && litEcho.deltaLuma > 0)) {
        tuningFailures.push({ tag, check: 'lit-pushed-echo', litEcho });
      }
      if (!((depthCast.maxDiff >= 4 && depthCast.deltaLuma < 0) || (depthRaisedInt.maxDiff >= 4 && depthRaisedInt.deltaLuma < 0))) {
        tuningFailures.push({ tag, check: 'depth-raised', depthCast, depthRaisedInt });
      }
      if (!(depthPushedInt.maxDiff >= 4 && depthPushedInt.deltaLuma < 0)) {
        tuningFailures.push({ tag, check: 'depth-pushed', depthPushedInt });
      }
      const endpointsOk = [litLow, litMax, depthLow, depthMax].every(s => {
        const rs = s.meta.raisedStyle, ps = s.meta.pushedStyle;
        return (tc.skin !== 'standard' || (rs.bgImage && rs.bgImage.includes('gradient'))) &&
          rs.boxShadow && rs.boxShadow !== 'none' && ps.boxShadow && ps.boxShadow !== 'none';
      });
      if (!endpointsOk) tuningFailures.push({ tag, check: 'endpoints-0-100' });
      if (tc.skin === 'standard' && tc.mode === 'dark' && tc.palette !== 'standard') {
        const lit7 = await captureTunedPanel(tc.mode, tc.palette, tc.skin, `${tuneSel} { --lit: 7%; } #btn-wide { color: transparent !important; }`);
        const lit7Fg = parseRgb(stock.meta.raisedStyle.color);
        const topRgb = meanBandRgb(lit7.img, { x: rBox.x + 6, y: rBox.y + 3, w: rBox.w - 12, h: 3 });
        const midRgb = meanBandRgb(lit7.img, { x: rBox.x + 6, y: rBox.y + Math.floor(rBox.h * 0.45), w: rBox.w - 12, h: 4 });
        const botRgb = meanBandRgb(lit7.img, { x: rBox.x + 6, y: rBox.y + rBox.h - 6, w: rBox.w - 12, h: 3 });
        const minCr = Math.min(contrastRatio(lit7Fg, topRgb), contrastRatio(lit7Fg, midRgb), contrastRatio(lit7Fg, botRgb));
        const gradDelta = luma(topRgb) - luma(botRgb);
        if (!(minCr >= 4.5 && gradDelta >= 4 && luma(topRgb) < 180)) {
          tuningFailures.push({ tag, check: 'dark-companion-lit7', minCr, gradDelta, topRgb, midRgb, botRgb });
        }
      }
    }
    await p.evaluate(() => { const el = document.getElementById('__cr-host-tuning'); if (el) el.remove(); });
    check('public --lit and --depth host overrides visibly tune raised and pushed relief with bounded dark companion response',
      tuningFailures.length === 0, tuningFailures);
  } finally {
    await b.close();
  }

  check('no page errors occurred', errors.length === 0, errors);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
