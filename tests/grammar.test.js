/* The web implementation keeps the grammar of PUDL specification 0.2.0,
   as drafting the specification's component sections found it did not:
   the chosen segment pressed in, a field's edge at 3:1, a disabled field
   still sunken, handles that show their grip, glyphs drawn rather than
   typed, and a toast raised over a modal dialog that the reader can
   reach. */
const { launch, ROOT } = require('./lib');
let failures = 0;
function check(name, ok, extra) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  if (!ok) failures++;
}
(async () => {
  const b = await launch();
  const errors = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on('pageerror', e => errors.push(e.message));

  for (const theme of ['light', 'dark']) {
    await p.goto(ROOT + '/reference.html');
    await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);

    const seg = await p.evaluate(() => {
      const [on, off] = document.querySelectorAll('.seg')[0].querySelectorAll('button');
      const cs = el => {
        const s = getComputedStyle(el);
        return { shadow: s.boxShadow, borderTopColor: s.borderTopColor, borderTopWidth: s.borderTopWidth, borderTopStyle: s.borderTopStyle };
      };
      const probe = document.createElement('span');
      document.body.appendChild(probe);
      const resolve = token => {
        probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(token);
        return getComputedStyle(probe).color;
      };
      const tokens = { raiseBorder: resolve('--raise-border'), raiseBorderHover: resolve('--raise-border-hover') };
      probe.remove();
      return { on: cs(on), off: cs(off), tokens };
    });
    const parseShadows = value => {
      if (!value || value === 'none') return [];
      return value.split(/,(?![^(]*\))/).map(part => {
        const raw = part.trim();
        const inset = /\binset\b/.test(raw);
        const invisible = /\b(?:rgba|hsla)\([^)]*,\s*0(?:\.0+)?\s*\)|\/\s*0(?:\.0+)?\s*\)/.test(raw);
        const stripped = raw
          .replace(/\b(?:rgba?|hsla?|color|oklab|oklch|lab|lch)\([^)]*\)/gi, ' ')
          .replace(/#[0-9a-f]+/gi, ' ')
          .replace(/\binset\b/g, ' ');
        const nums = (stripped.match(/-?\d+(?:\.\d+)?(?:px)?/g) || []).map(n => parseFloat(n));
        return { inset, invisible, x: nums[0] || 0, y: nums[1] || 0, blur: nums[2] || 0, spread: nums[3] || 0, raw };
      });
    };
    const isRaised = value => {
      const layers = parseShadows(value);
      if (layers.length < 3 || layers.some(l => l.invisible)) return false;
      const hasHighlight = layers.some(l => l.inset && l.y > 0 && l.blur === 0);
      const hasFoot = layers.some(l => l.inset && l.y < 0);
      const hasCast = layers.some(l => !l.inset && l.y > 0);
      return hasHighlight && hasFoot && hasCast;
    };
    const isPressed = value => {
      const layers = parseShadows(value);
      if (layers.length < 2 || layers.some(l => l.invisible)) return false;
      const noCast = layers.every(l => l.inset);
      const hasHollow = layers.some(l => l.inset && l.y > 0 && l.blur > 0);
      const hasEcho = layers.some(l => l.inset && l.y < 0);
      return noCast && hasHollow && hasEcho;
    };
    /* A segmented control is a row of keys: unselected keys are raised with an
       upper inset highlight, lower inset foot, and outer cast shadow; the
       chosen key is pressed in with a reversed upper hollow, lower reflection,
       no outer cast shadow, and a stronger selected outline. */
    const selectedOutlineOk =
      seg.on.borderTopStyle === 'solid' && parseFloat(seg.on.borderTopWidth) >= 1 &&
      seg.on.borderTopColor === seg.tokens.raiseBorderHover &&
      seg.off.borderTopColor === seg.tokens.raiseBorder &&
      seg.on.borderTopColor !== seg.off.borderTopColor;
    /* Negative controls ensure flattened, partial, or reversed shadows cannot pass. */
    const negControlsOk =
      !isRaised('none') && !isPressed('none') &&
      !isRaised('0px 0px 0px 1px rgb(0, 0, 0)') && !isPressed('0px 0px 0px 1px rgb(0, 0, 0)') &&
      !isRaised(seg.on.shadow) && !isPressed(seg.off.shadow) &&
      !isRaised('inset 0px 1px 0px rgb(255, 255, 255), inset 0px -1px 0px rgb(0, 0, 0)') &&
      !isPressed('inset 0px 2px 4px rgb(0, 0, 0), inset 0px -1px 0px rgb(255, 255, 255), 0px 2px 3px rgb(0, 0, 0)');
    check(theme + ': the other segments are raised and the chosen one is pressed in with its selected outline',
          isRaised(seg.off.shadow) && isPressed(seg.on.shadow) && selectedOutlineOk && negControlsOk,
          JSON.stringify({ seg, selectedOutlineOk, negControlsOk }));

    /* A segmented control of links on the topbar keeps its own text colour. */
    const onBar = await p.evaluate(() => {
      const bar = document.querySelector('.topbar');
      const seg = document.createElement('nav');
      seg.className = 'seg';
      seg.innerHTML = '<a href="#a" aria-current="page">Window</a><a href="#b">Classic</a>';
      bar.appendChild(seg);
      const c = getComputedStyle(seg.querySelectorAll('a')[1]).color;
      const text = getComputedStyle(document.documentElement).getPropertyValue('--text');
      const probe = document.createElement('span'); probe.style.color = text; document.body.appendChild(probe);
      const want = getComputedStyle(probe).color;
      probe.remove(); seg.remove();
      return { c, want };
    });
    check(theme + ': a segmented control of links on the topbar keeps its own text colour', onBar.c === onBar.want, JSON.stringify(onBar));

    /* The contrast of a field's edge against what it sits on, measured
       from the colours the browser computes. */
    const ratio = await p.evaluate(() => {
      const probe = document.createElement('div');
      document.body.appendChild(probe);
      function rgb(c) { probe.style.color = c; const m = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number); return m[0] <= 1 && /color\(/.test(getComputedStyle(probe).color) ? m.slice(0, 3).map(v => v * 255) : m.slice(0, 3); }
      function lum(c) { return c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0); }
      function cr(a, b) { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
      const cs = getComputedStyle(document.documentElement);
      const border = cs.getPropertyValue('--input-border');
      const out = {};
      ['--surface', '--surface-alt', '--bg', '--input-bg'].forEach(t => { out[t] = Math.round(cr(border, cs.getPropertyValue(t)) * 100) / 100; });
      probe.remove();
      return out;
    });
    check(theme + ': a field\'s edge reaches 3:1 on every surface it sits on', Object.values(ratio).every(r => r >= 3), JSON.stringify(ratio));
  }

  await p.goto(ROOT + '/reference.html');
  const placeholder = await p.evaluate(() => {
    const i = document.createElement('input'); i.className = 'form-input'; i.placeholder = 'x'; document.body.appendChild(i);
    const o = getComputedStyle(i, '::placeholder').opacity; i.remove(); return o;
  });
  check('placeholder text is not faded below its colour', placeholder === '1', placeholder);

  /* WebKit draws a native select without the box shadow, enabled or not,
     so the test is that disabling one changes nothing but its dimming. */
  const disabled = await p.evaluate(() => {
    const look = off => {
      const s = document.createElement('select'); s.className = 'form-select'; s.disabled = off; document.body.appendChild(s);
      const cs = getComputedStyle(s); const o = cs.boxShadow + '|' + cs.borderTopColor + '|' + cs.backgroundColor + '|' + cs.paddingLeft; s.remove(); return o;
    };
    return { on: look(false), off: look(true) };
  });
  check('a disabled select keeps the look of an enabled one', disabled.on === disabled.off, JSON.stringify(disabled));

  const grips = await p.evaluate(() => Array.from(document.querySelectorAll('.md-resize, .split-handle')).map(h => {
    const a = getComputedStyle(h, '::after'); return a.content !== 'none' && /glyph|svg/.test(a.maskImage || a.webkitMaskImage || '') ;
  }));
  check('every handle shows its grip at rest', grips.length >= 3 && grips.every(Boolean), JSON.stringify(grips));

  const typed = await p.evaluate(() => Array.from(document.querySelectorAll('.filter-chip-x, .theme-toggle, .icon-btn')).filter(el => el.textContent.trim() !== '').map(el => el.outerHTML.slice(0, 80)));
  check('no chip remove button, theme toggle or glyph button holds a typed character', typed.length === 0, typed.join(' | '));
  const drawn = await p.evaluate(() => { const x = document.querySelector('.filter-chip-x'); const s = getComputedStyle(x, '::before'); return s.content !== 'none' && /svg/.test(s.maskImage || s.webkitMaskImage || ''); });
  check('the chip remove button draws the close glyph', drawn);

  /* A toast raised while a modal dialog is open. */
  await p.evaluate(() => document.getElementById('demo-dialog').showModal());
  await p.evaluate(() => pudlToast('Saved inside', { sticky: true }));
  await p.waitForFunction(() => Array.from(document.querySelectorAll('.toast-text')).some(t => t.textContent === 'Saved inside'), null, { timeout: 3000 }).catch(() => {});
  const inside = await p.evaluate(() => {
    const t = Array.from(document.querySelectorAll('.toast')).find(x => x.textContent.includes('Saved inside'));
    if (!t) return { found: false };
    const r = t.querySelector('.toast-close').getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { found: true, inDialog: !!t.closest('dialog'), reachable: !!hit && !!hit.closest('.toast-close') };
  });
  check('a toast raised over a modal dialog sits in the dialog, above its backdrop, where it can be dismissed', inside.found && inside.inDialog && inside.reachable, JSON.stringify(inside));
  await p.evaluate(() => document.getElementById('demo-dialog').close());
  const home = await p.waitForFunction(() => { const t = Array.from(document.querySelectorAll('.toast')).find(x => x.textContent.includes('Saved inside')); return !!t && !t.closest('dialog') && !document.querySelector('dialog .toast-region'); }, null, { timeout: 3000 }).then(() => true, () => false);
  check('and when the dialog closes it moves back to the page', home);

  check('no errors', errors.length === 0, errors.join(' | '));
  await b.close();
  console.log(failures ? failures + ' FAILED' : 'ALL PASSED');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
