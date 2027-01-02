/* Window updates and placement, PUDL 0.58.0:
   - a form marked data-win-submit is sent in place, and pudlWindows.reload
     and update change a window's content without the page loading again;
   - data-win-place="own", data-win-opens, data-win-undock, and the link in
     pudl:window-place;
   - data-win-beside, and Ctrl or Cmd on a replacing link where the layer
     asks for it;
   - the narrow rule leaves a docked window docked;
   - a strip the server drew works without script, and the script adopts
     it; without a strip, no empty band;
   - a window's attention count keeps 4.5:1 on the taskbar and the tabs. */
const { launch, ROOT, engine, settled } = require('./lib');
const { png } = require('./glyph-paint');
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined && !ok ? ' ' + JSON.stringify(detail) : ''));
  if (!ok) failures++;
}
const PAGE = ROOT + '/tests/fixtures/window-updates.html';
const TAGS = n => `<section class="win" data-win="tags" data-win-attention="${n}"><header class="win-head"><h2 class="win-title">Tags (${n})</h2></header>
  <div class="win-body"><div class="notice positive" role="status"><div class="notice-content"><p class="notice-body">Tag added.</p></div></div>
  <ul id="tag-list"><li>travel</li><li>food</li></ul>
  <form method="post" action="/api/tags" data-win-submit id="tag-form"><label class="form-label" for="tag-name">New Tag</label><input class="form-input" id="tag-name" name="tag"><button class="btn" type="submit">Add</button></form></div></section>`;

(async () => {
  const browser = await launch();
  const context = await browser.newContext({ viewport: { width: 1300, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const win = key => page.locator('.win[data-win="' + key + '"]');
  const place = key => page.evaluate(k => pudlWindows.state().place[k], key);
  const ready = async url => { await page.goto(url); await page.waitForFunction(() => window.pudlWindows && pudlWindows.state().open.length > 0); };

  /* A form sent in place. */
  const posts = [];
  await page.route('**/api/tags', async route => {
    posts.push({ header: route.request().headers()['x-pudl-window'], body: route.request().postData() });
    await route.fulfill({ status: 200, contentType: 'text/html', body: TAGS(3) });
  });
  /* Playwright's WebKit cannot answer a routed request with a redirect, so
     there the redirect is checked as the page loading again instead. */
  const canRedirect = engine !== 'webkit';
  await page.route('**/api/elsewhere', route => canRedirect
    ? route.fulfill({ status: 303, headers: { Location: ROOT + '/tests/fixtures/window-updates.html?open=day' } })
    : route.fulfill({ status: 200, contentType: 'text/plain', body: 'done' }));
  await page.route('**/api/plain', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Plain</title><p id="plain-answer">Posted the ordinary way.</p>' }));
  await ready(PAGE);
  await page.evaluate(() => { window.marker = 'kept'; pudlWindows.raise('tags'); });
  let updated = 0;
  await page.exposeFunction('sawUpdate', () => { updated++; });
  await page.evaluate(() => document.querySelector('.win[data-win="tags"]').addEventListener('pudl:window-update', () => sawUpdate()));
  const before = await page.evaluate(() => JSON.stringify(pudlWindows.state().place));
  await page.locator('#tag-name').fill('food');
  await page.locator('#tag-name').press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#tag-list li').length === 2);
  check('a data-win-submit form posts with the window named in X-PUDL-Window', posts.length === 1 && posts[0].header === 'tags' && posts[0].body === 'tag=food', posts);
  check('the page did not load again', await page.evaluate(() => window.marker === 'kept'));
  check('the window takes the answer\'s body', await win('tags').locator('.notice').isVisible());
  check('the window keeps its placement and the others theirs', before === await page.evaluate(() => JSON.stringify(pudlWindows.state().place)));
  check('the title and the attention count follow the answer', await win('tags').locator('.win-title').textContent() === 'Tags (3)' && await win('tags').getAttribute('data-win-attention') === '3');
  check('focus stays on the same field', await page.evaluate(() => document.activeElement && document.activeElement.id === 'tag-name'));
  await page.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some(r => r.textContent.includes('Tag added.') && !r.closest('.win')));
  check('the notice is announced', true);
  check('pudl:window-update fires on the window', updated === 1);
  check('the swapped body is still a tab stop', await win('tags').locator('.win-body').getAttribute('tabindex') === '0');

  await page.evaluate(() => pudlWindows.update('tags', '<p id="replaced">Plain body.</p>'));
  check('update() with markup alone replaces the body and keeps the marks', await page.locator('#replaced').isVisible() && await win('tags').getAttribute('data-win-attention') === '3');
  await page.evaluate(() => pudlWindows.reload('tags'));
  await page.waitForSelector('#tag-form');
  check('reload() takes the content again from its source', await win('tags').getAttribute('data-win-attention') === '2' && await win('tags').locator('.win-title').textContent() === 'Tags');

  if (canRedirect) {
    await Promise.all([page.waitForURL(/open=day/), page.locator('#away-form button').click()]);
    check('an answer that redirects elsewhere is followed', await page.evaluate(() => /[?&]open=day(&|$)/.test(location.search)));
  } else {
    await page.locator('#away-form button').click();
    await page.waitForFunction(() => window.marker === undefined && window.pudlWindows);
    check('an answer that is not the window loads the page again', await page.evaluate(() => window.marker === undefined));
  }
  await ready(PAGE);
  await page.evaluate(() => pudlWindows.raise('tags'));
  await Promise.all([page.waitForSelector('#plain-answer'), page.locator('#plain-form button').click()]);
  check('a form without data-win-submit posts the ordinary way', await page.evaluate(() => location.pathname.endsWith('/api/plain')));

  /* Where windows open. */
  await ready(PAGE);
  const told = [];
  await page.exposeFunction('sawPlace', d => told.push(d));
  await page.evaluate(() => document.querySelector('[data-win-layer]').addEventListener('pudl:window-place', e => sawPlace({ key: e.detail.key, link: e.detail.link && e.detail.link.id })));
  await page.evaluate(() => pudlWindows.raise('report'));
  await page.locator('#day-link').click();
  await page.waitForSelector('.win[data-win="day"]');
  check('pudl:window-place is told the link that was followed', told.some(d => d.key === 'day' && d.link === 'day-link'), told);
  check('data-win-opens puts the windows a window opens in its zone', (await place('day')).mode === 'right');
  await page.evaluate(() => pudlWindows.raise('report'));
  await page.locator('#editor-link').click();
  await page.waitForSelector('.win[data-win="editor"]');
  check('data-win-place="own" keeps the window\'s own placement over its opener\'s', (await place('editor')).mode === 'left');

  /* Open beside. */
  await page.evaluate(() => pudlWindows.raise('drafts'));
  await page.locator('#beside-link').click();
  await page.waitForSelector('.win[data-win="drafts-deleted"]');
  check('a data-win-beside link opens a new window and keeps its opener', await win('drafts').count() === 1 && await win('drafts-deleted').count() === 1);
  check('the new window takes the half the opener\'s middle is not in', (await place('drafts-deleted')).mode === 'right', await place('drafts-deleted'));
  await page.evaluate(() => pudlWindows.close('drafts-deleted'));
  await page.evaluate(() => pudlWindows.raise('drafts'));
  await page.locator('#deleted-tab').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
  await page.waitForSelector('.win[data-win="drafts-deleted"]');
  check('Ctrl or Cmd on a replacing link opens beside on a layer that asks', await win('drafts').count() === 1 && (await place('drafts-deleted')).mode === 'right');
  await page.evaluate(() => pudlWindows.close('drafts-deleted'));
  await page.evaluate(() => pudlWindows.raise('drafts'));
  await page.locator('#deleted-tab').click();
  await page.waitForSelector('.win[data-win="drafts-deleted"]');
  check('a plain click on a replacing link still replaces', await win('drafts').count() === 0);

  /* The narrow rule and data-win-undock. */
  await page.evaluate(() => pudlWindows.open('site'));
  await page.waitForSelector('.win[data-win="site"]');
  await page.setViewportSize({ width: 500, height: 800 });
  await settled(page);
  check('the layer\'s narrow policy fills the workspace with its windows', await page.evaluate(() => pudlWindows.effectivePlacement('tags').mode) === 'maximized');
  check('data-win-narrow="keep" leaves a docked strip docked', await win('site').getAttribute('data-win-edge') === 'bottom' && await page.evaluate(() => pudlWindows.effectivePlacement('site').mode) === 'dock-bottom');
  check('a window that keeps its placement has no restricted mark', await win('site').getAttribute('data-win-restricted') === null);
  await page.setViewportSize({ width: 1300, height: 800 });
  await settled(page);
  await page.evaluate(() => pudlWindows.dock('site', null));
  check('data-win-undock sends a window to its zone when it leaves its dock', (await place('site')).mode === 'left');

  /* A strip the server drew. */
  const STRIP = ROOT + '/tests/fixtures/server-strip.html?open=moderation,pending&top=moderation';
  const noScript = await browser.newContext({ viewport: { width: 1300, height: 800 }, javaScriptEnabled: false });
  const plain = await noScript.newPage();
  await plain.goto(STRIP);
  const strip = await plain.locator('.win-dock-group').boundingBox(), mod = await plain.locator('.win[data-win="moderation"]').boundingBox();
  check('without script, a strip the server drew sits above its window', mod.y >= strip.y + strip.height - 1, { strip, mod });
  check('without script, a strip\'s tab is a link to the address that selects it', await plain.locator('[data-dock-key="pending"]').getAttribute('href') === '?open=moderation,pending&top=pending');
  await plain.route('**/server-strip.html*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/<div class="win-dock-group"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/, '') });
  });
  await plain.goto(STRIP);
  const bare = await plain.locator('.win[data-win="moderation"]').boundingBox(), host = await plain.locator('.win-host').boundingBox();
  check('without script or a strip, a shared window leaves no empty band', Math.abs(bare.y - host.y) < 1, { bare, host });
  check('without script or a strip, a shared window keeps its title bar', await plain.locator('.win[data-win="moderation"] .win-head').isVisible());
  await noScript.close();

  await ready(STRIP);
  check('the script adopts the strip the server drew', await page.locator('.win-dock-group[data-dock-edge="left"]').count() === 1 && await page.locator('a[data-dock-key="pending"]').count() === 1);
  await page.locator('a[data-dock-key="pending"]').click();
  check('with script, a tab that is a link selects in place', await win('pending').isVisible() && !(await win('moderation').isVisible()) && await page.evaluate(() => /top=pending/.test(location.search)));
  check('the link follows the state', /top=moderation/.test(await page.locator('a[data-dock-key="moderation"]').getAttribute('href')));
  await page.locator('a[data-dock-key="pending"]').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press(' ');
  check('Space selects a tab that is a link', await win('moderation').isVisible());
  const adopted = await page.evaluate(() => ({ menus: document.querySelectorAll('[data-dock-menu="pending"]').length, toggles: document.querySelectorAll('.win-dock-group[data-dock-edge="left"] .win-dock-toggle').length, groups: document.querySelectorAll('.win-dock-group').length }));
  check('an adopted strip gains its menu buttons and toggle', adopted.menus === 1 && adopted.toggles === 1, adopted);

  /* Room to ask for. The document asks for 1000px; beside two docks
     of 24% of a 1400px layer it would get 728px, so the widest automatic
     side dock gives way, and one is enough. */
  await page.setViewportSize({ width: 1400, height: 850 });
  await page.route('**/samples/shared-docks.html*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('data-win="note" data-win-mode="maximized"', 'data-win="note" data-win-mode="maximized" data-win-room="1000px"') });
  });
  await ready(ROOT + '/samples/shared-docks.html');
  await page.evaluate(() => pudlWindows.raise('note'));
  const rails = () => page.evaluate(() => [...document.querySelectorAll('.win-dock-group[data-dock-rail]')].map(g => g.getAttribute('data-dock-edge')));
  check('a window asking for room collapses one side dock to a rail', JSON.stringify(await rails()) === '["left"]', await rails());
  check('the document has the room it asked for', (await win('note').boundingBox()).width >= 1000, await win('note').boundingBox());
  check('the room is not written to the address', await page.evaluate(() => !/d\.left=rail/.test(location.search) && pudlWindows.state().docks.left.mode === 'auto'));
  await page.locator('[data-dock-key="chats"]').click();
  check('a rail tab still slides its window out', await win('chats').isVisible());
  await page.evaluate(() => pudlWindows.raise('flows'));
  check('the dock opens again once the window loses the front', JSON.stringify(await rails()) === '[]', await rails());
  await page.evaluate(() => pudlWindows.raise('note'));
  check('and gives way again when it comes back', JSON.stringify(await rails()) === '["left"]');
  await page.evaluate(() => pudlWindows.dockMode('left', 'open'));
  await page.evaluate(() => pudlWindows.raise('note'));
  check('a dock pinned open stays open', JSON.stringify(await rails()) === '["right"]', await rails());
  await page.evaluate(() => pudlWindows.dockMode('right', 'open'));
  check('with both pinned, nothing gives way', JSON.stringify(await rails()) === '[]');
  await page.evaluate(() => { pudlWindows.dockMode('left', 'auto'); pudlWindows.dockMode('right', 'auto'); pudlWindows.close('note'); });
  check('closing the window gives the docks back', JSON.stringify(await rails()) === '[]');
  await page.unroute('**/samples/shared-docks.html*');

  /* The attention count's contrast, on every ground it sits on. */
  for (const theme of ['light', 'dark']) {
    const ratios = await page.evaluate(theme => {
      document.documentElement.dataset.theme = theme;
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const probe = document.createElement('div'); document.body.appendChild(probe);
      const rgba = c => { probe.style.color = c; ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = getComputedStyle(probe).color; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const lum = c => c.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      const over = (fg, bg) => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const cs = getComputedStyle(document.documentElement);
      const badge = document.createElement('span');
      badge.className = 'badge warn win-item-attention';
      badge.textContent = '3';
      document.body.appendChild(badge);
      const fg = rgba(getComputedStyle(badge).color), bg = rgba(getComputedStyle(badge).backgroundColor);
      const out = {};
      ['--raise-top', '--surface-alt', '--surface', '--recess-bg', '--raise-active-bg'].forEach(g => { out[g] = Math.round(cr(fg, over(bg, rgba(cs.getPropertyValue(g)))) * 100) / 100; });
      badge.remove(); probe.remove();
      return out;
    }, theme);
    check(theme + ': a window\'s attention count reaches 4.5:1 on every ground it sits on', Object.values(ratios).every(r => r >= 4.5), ratios);
  }

  /* Focused attention badge coverage: all four variants (warn, danger, positive,
     accent) across light and dark modes, all four palettes, all relief and
     surface grounds, retained category cues, rendered stroke-background
     contrast in ordinary modes, and solid badge borders in forced colors. */
  for (const pal of ['bevel', 'gel', 'glaze']) {
    await page.addStyleTag({ url: ROOT + '/dist/pudl-theme-' + pal + '.css' });
  }
  const groundFailures = [];
  const cueFailures = [];
  for (const theme of ['light', 'dark']) {
    for (const palette of ['standard', 'bevel', 'gel', 'glaze']) {
      const res = await page.evaluate(({ theme, palette }) => {
        const root = document.documentElement;
        root.dataset.theme = theme;
        if (palette === 'standard') root.removeAttribute('data-palette');
        else root.dataset.palette = palette;
        const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const probe = document.createElement('div'); document.body.appendChild(probe);
        const resolveColor = c => {
          probe.style.color = '';
          probe.style.color = c;
          if (!probe.style.color) return null;
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = getComputedStyle(probe).color;
          ctx.fillRect(0, 0, 1, 1);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          return [d[0], d[1], d[2], d[3] / 255];
        };
        const lum = c => c.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
          .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
        const over = (fg, bg) => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
        const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const cs = getComputedStyle(root);
        const grounds = ['--raise-top', '--relief-face-mid', '--relief-face-foot', '--relief-face-hard', '--surface-alt', '--surface', '--recess-bg', '--raise-active-bg'];
        const variants = ['warn', 'danger', 'positive', 'accent'];
        const fails = [];
        const sigs = {};
        for (const v of variants) {
          const badge = document.createElement('span');
          badge.className = 'badge ' + v + ' win-item-attention';
          badge.textContent = '3';
          document.body.appendChild(badge);
          const bs = getComputedStyle(badge);
          const fg = resolveColor(bs.color), bg = resolveColor(bs.backgroundColor);
          if (!fg || !bg) {
            fails.push({ theme, palette, variant: v, missingBadgeColor: true });
            badge.remove();
            continue;
          }
          sigs[v] = fg.slice(0, 3).join(',') + '|' + bg.slice(0, 3).join(',');
          for (const g of grounds) {
            const rawG = cs.getPropertyValue(g).trim();
            if (!rawG) {
              fails.push({ theme, palette, variant: v, ground: g, missing: true });
              continue;
            }
            const groundColor = resolveColor(rawG);
            if (!groundColor) {
              fails.push({ theme, palette, variant: v, ground: g, missing: true, rawG });
              continue;
            }
            const rawRatio = cr(fg, over(bg, groundColor));
            if (rawRatio < 4.5) fails.push({ theme, palette, variant: v, ground: g, ratio: rawRatio });
          }
          badge.remove();
        }
        probe.remove();
        return { fails, uniqueSigs: new Set(Object.values(sigs)).size, sigs };
      }, { theme, palette });
      groundFailures.push(...res.fails);
      if (res.uniqueSigs < 4) cueFailures.push({ theme, palette, sigs: res.sigs });
    }
  }
  check('all four attention badge variants reach 4.5:1 on every required ground across light, dark, and companion palettes',
    groundFailures.length === 0, groundFailures.slice(0, 12));
  check('all four attention badge variants retain distinct category cues across modes and palettes',
    cueFailures.length === 0, cueFailures);

  /* Rendered stroke-background contrast on representative taskbar, stack, and dock states
     in ordinary modes, followed by the separate solid badge border check in forced colors.
     The dock row clones the live .win-dock-group structure emitted by pudl-windows.js. */
  const strokeFailures = [];
  const dockStructureFailures = [];
  const probeStates = ['taskbar-raised', 'taskbar-active', 'stack', 'dock-rest', 'dock-selected'];
  const probeVariants = ['warn', 'danger', 'positive', 'accent'];
  const expectedProbeIds = probeStates.flatMap(st => probeVariants.map(v => st + '-' + v));
  const dockCloned = await page.evaluate(variants => {
    document.documentElement.removeAttribute('data-palette');
    const liveDock = document.querySelector('.win-dock-group[data-dock-edge="left"]');
    const liveList = liveDock && liveDock.querySelector('.tablist.win-dock-tablist');
    const liveEntry = liveList && liveList.querySelector('.section-tab.win-dock-entry');
    if (!liveDock || !liveList || !liveEntry) return { ok: false, reason: 'missing live dock DOM' };
    const st = document.createElement('style');
    st.id = '__wu-attn-probe';
    st.textContent = 'body.__wu-hide-badge .__wu-probe-badge { color: transparent !important; } ' +
      'body.__wu-hide-badge .__wu-probe-badge::before { opacity: 0 !important; } ' +
      '#__wu-specimen { position: fixed; top: 8px; left: 8px; z-index: 9999; display: flex; flex-direction: column; gap: 6px; padding: 8px; background: var(--surface); border: 1px solid var(--border); } ' +
      '#__wu-specimen .win-bar, #__wu-specimen .win-dock-group { position: static; width: auto; }';
    document.head.appendChild(st);
    const box = document.createElement('div');
    box.id = '__wu-specimen';
    const mkBadges = prefix => variants.map(v =>
      `<span class="badge ${v} win-item-attention __wu-probe-badge" data-probe="${prefix}-${v}">8</span>`).join('');
    box.innerHTML =
      `<footer class="win-bar"><nav class="win-dock">` +
      `<a class="win-tab" href="#r"><span class="win-item-title">Raised</span>${mkBadges('taskbar-raised')}</a>` +
      `<a class="win-tab active" aria-current="true" href="#a"><span class="win-item-title">Active</span>${mkBadges('taskbar-active')}</a>` +
      `<button class="win-tab" type="button" data-win-stack="grp"><span class="win-item-title">Stack</span>${mkBadges('stack')}</button>` +
      `</nav></footer>`;
    const dockGroup = liveDock.cloneNode(false);
    dockGroup.hidden = false;
    dockGroup.removeAttribute('id');
    dockGroup.removeAttribute('style');
    dockGroup.removeAttribute('data-dock-rail');
    dockGroup.removeAttribute('data-dock-collapsed');
    const tablist = liveList.cloneNode(false);
    tablist.removeAttribute('id');
    const makeDockEntry = (key, label, selected) => {
      const entry = liveEntry.cloneNode(false);
      entry.removeAttribute('id');
      entry.setAttribute('data-dock-entry', key);
      entry.toggleAttribute('data-selected', selected);
      entry.removeAttribute('data-dock-only');
      entry.removeAttribute('data-dock-boundary');
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('data-dock-key', key);
      tab.setAttribute('aria-selected', String(selected));
      tab.innerHTML = `<span class="win-item-title">${label}</span>${mkBadges(key)}`;
      entry.appendChild(tab);
      return entry;
    };
    tablist.appendChild(makeDockEntry('dock-rest', 'Dock', false));
    tablist.appendChild(makeDockEntry('dock-selected', 'Selected', true));
    dockGroup.appendChild(tablist);
    box.appendChild(dockGroup);
    document.body.appendChild(box);
    return { ok: true };
  }, probeVariants);
  if (!dockCloned.ok) dockStructureFailures.push(dockCloned);
  const relLum = rgb => rgb.map(v => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); })
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrastRgb = (a, b) => { const la = relLum(a), lb = relLum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const compositeOver = (fg, bg) => [0, 1, 2].map(i => Math.round(fg[i] * fg[3] + bg[i] * (1 - fg[3])));
  for (const [theme, palette] of [['light', 'standard'], ['dark', 'standard'], ['dark', 'bevel'], ['dark', 'gel'], ['dark', 'glaze']]) {
    await page.evaluate(({ theme, palette }) => {
      document.documentElement.dataset.theme = theme;
      if (palette === 'standard') document.documentElement.removeAttribute('data-palette');
      else document.documentElement.dataset.palette = palette;
    }, { theme, palette });
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const specBox = await page.locator('#__wu-specimen').boundingBox();
    const clip = { x: Math.floor(specBox.x), y: Math.floor(specBox.y), width: Math.ceil(specBox.width), height: Math.ceil(specBox.height) };
    const snap = await page.evaluate(c => {
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const probe = document.createElement('span'); document.body.appendChild(probe);
      const rgba = col => { probe.style.color = ''; probe.style.color = col; ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = getComputedStyle(probe).color; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const boxEl = document.getElementById('__wu-specimen');
      const boxRect = boxEl.getBoundingClientRect();
      const dockGroup = boxEl.querySelector('.win-dock-group');
      const tablist = dockGroup && dockGroup.querySelector('.tablist.win-dock-tablist');
      const restEntry = tablist && tablist.querySelector('.section-tab.win-dock-entry[data-dock-entry="dock-rest"]:not([data-selected])');
      const selEntry = tablist && tablist.querySelector('.section-tab.win-dock-entry[data-dock-entry="dock-selected"][data-selected]');
      const structureIssues = [];
      if (!dockGroup || !tablist || !restEntry || !selEntry) {
        structureIssues.push('missing dock structure elements');
      } else {
        const restCs = getComputedStyle(restEntry);
        const selCs = getComputedStyle(selEntry);
        const surfaceRgb = rgba(getComputedStyle(document.documentElement).getPropertyValue('--surface').trim());
        const selBgRgb = rgba(selCs.backgroundColor);
        const surfaceMatch = [0, 1, 2].every(i => Math.abs(surfaceRgb[i] - selBgRgb[i]) <= 1);
        const listRect = tablist.getBoundingClientRect();
        const restRect = restEntry.getBoundingClientRect();
        const selRect = selEntry.getBoundingClientRect();
        if (restCs.backgroundImage === 'none') structureIssues.push('inactive dock tab lacks raised gradient paint');
        if (restCs.boxShadow === 'none') structureIssues.push('inactive dock tab lacks raised relief shadow');
        if (parseFloat(restCs.marginBottom) < 1) structureIssues.push('inactive dock tab does not stand above baseline: marginBottom=' + restCs.marginBottom);
        if (selCs.backgroundImage !== 'none') structureIssues.push('selected dock tab should use flat surface, got backgroundImage=' + selCs.backgroundImage);
        if (selCs.boxShadow !== 'none') structureIssues.push('selected dock tab should have flat boxShadow=none, got ' + selCs.boxShadow);
        if (!surfaceMatch) structureIssues.push('selected dock tab background does not match --surface: ' + selBgRgb.join(',') + ' vs ' + surfaceRgb.join(','));
        if (parseFloat(selCs.borderBottomWidth) !== 0 || parseFloat(selCs.marginBottom) !== 0) {
          structureIssues.push('selected dock tab lacks open bottom join: borderBottom=' + selCs.borderBottomWidth + ' marginBottom=' + selCs.marginBottom);
        }
        if (Math.abs(selRect.bottom - listRect.bottom) > 0.5 || selRect.bottom <= restRect.bottom + 0.5) {
          structureIssues.push('selected dock tab bottom does not open the baseline past inactive tab: sel=' + selRect.bottom + ' rest=' + restRect.bottom + ' list=' + listRect.bottom);
        }
        if (tablist.scrollWidth > tablist.clientWidth + 1) {
          structureIssues.push('dock tablist overflows horizontally: scrollWidth=' + tablist.scrollWidth + ' clientWidth=' + tablist.clientWidth);
        }
      }
      const fitsInside = (inner, outer) =>
        inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5 &&
        inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5;
      const items = [...document.querySelectorAll('.__wu-probe-badge')].map(el => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const tabEl = el.closest('[role="tab"], .win-tab');
        const entryEl = el.closest('.win-dock-entry');
        if (r.width <= 0 || r.height <= 0 || cs.visibility !== 'visible' || parseFloat(cs.opacity) <= 0) {
          structureIssues.push('badge hidden or empty: ' + el.dataset.probe);
        }
        if (!fitsInside(r, boxRect) || (tabEl && !fitsInside(r, tabEl.getBoundingClientRect())) ||
            (entryEl && (!fitsInside(r, entryEl.getBoundingClientRect()) || !fitsInside(r, tablist.getBoundingClientRect()) || !fitsInside(r, dockGroup.getBoundingClientRect())))) {
          structureIssues.push('badge clipped: ' + el.dataset.probe);
        }
        return { id: el.dataset.probe, fg: rgba(cs.color), x: r.left - c.x, y: r.top - c.y, w: r.width, h: r.height };
      });
      probe.remove();
      return { items, structureIssues };
    }, clip);
    if (snap.structureIssues.length > 0) {
      dockStructureFailures.push({ theme, palette, issues: snap.structureIssues });
    }
    const meta = snap.items;
    const foundIds = new Set(meta.map(item => item.id));
    const missingIds = expectedProbeIds.filter(id => !foundIds.has(id));
    if (meta.length !== expectedProbeIds.length || missingIds.length > 0) {
      strokeFailures.push({ theme, palette, found: meta.length, expected: expectedProbeIds.length, missingIds });
    }
    const normImg = png(await page.screenshot({ clip }));
    await page.evaluate(() => document.body.classList.add('__wu-hide-badge'));
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const bgImg = png(await page.screenshot({ clip }));
    await page.evaluate(() => document.body.classList.remove('__wu-hide-badge'));
    for (const item of meta) {
      const x0 = Math.max(0, Math.floor(item.x) + 1), x1 = Math.min(normImg.width - 1, Math.ceil(item.x + item.w) - 2);
      const y0 = Math.max(0, Math.floor(item.y) + 1), y1 = Math.min(normImg.height - 1, Math.ceil(item.y + item.h) - 2);
      let strokes = 0, minCr = Infinity;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const n = normImg.pixel(x, y), b = bgImg.pixel(x, y);
          if (Math.max(Math.abs(n[0] - b[0]), Math.abs(n[1] - b[1]), Math.abs(n[2] - b[2])) >= 10) {
            strokes++;
            const cr = contrastRgb(compositeOver(item.fg, b), b);
            if (cr < minCr) minCr = cr;
          }
        }
      }
      if (strokes === 0 || minCr < 4.5) {
        strokeFailures.push({ theme, palette, id: item.id, strokes, minCr: strokes ? minCr : 0 });
      }
    }
  }
  check('dock specimen uses real dock tab structure with raised inactive tab, flat open-join selected tab, and unclipped badges',
    dockStructureFailures.length === 0, dockStructureFailures.slice(0, 10));
  check('rendered attention badge strokes reach 4.5:1 across taskbar, stack, and dock states in ordinary modes',
    strokeFailures.length === 0, strokeFailures.slice(0, 10));

  await page.evaluate(() => document.documentElement.removeAttribute('data-palette'));
  await page.emulateMedia({ forcedColors: 'active' });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const fcResult = await page.evaluate(expectedIds => {
    const active = matchMedia('(forced-colors: active)').matches;
    const badges = [...document.querySelectorAll('.__wu-probe-badge')];
    const foundIds = new Set(badges.map(el => el.dataset.probe));
    const missingIds = expectedIds.filter(id => !foundIds.has(id));
    if (!active) {
      return { active: false, found: badges.length, expected: expectedIds.length, missingIds, missingBorder: [] };
    }
    const missingBorder = [];
    for (const el of badges) {
      const s = getComputedStyle(el);
      const ok = parseFloat(s.borderTopWidth) >= 1 && s.borderTopStyle === 'solid' &&
        parseFloat(s.borderRightWidth) >= 1 && s.borderRightStyle === 'solid' &&
        parseFloat(s.borderBottomWidth) >= 1 && s.borderBottomStyle === 'solid' &&
        parseFloat(s.borderLeftWidth) >= 1 && s.borderLeftStyle === 'solid';
      if (!ok) {
        missingBorder.push({
          id: el.dataset.probe,
          border: [s.borderTopWidth, s.borderTopStyle, s.borderRightWidth, s.borderRightStyle, s.borderBottomWidth, s.borderBottomStyle, s.borderLeftWidth, s.borderLeftStyle].join(' ')
        });
      }
    }
    return { active: true, found: badges.length, expected: expectedIds.length, missingIds, missingBorder };
  }, expectedProbeIds);
  await page.emulateMedia({ forcedColors: 'none' });
  await page.evaluate(() => { const s = document.getElementById('__wu-specimen'); if (s) s.remove(); const st = document.getElementById('__wu-attn-probe'); if (st) st.remove(); });
  if (!fcResult.active) {
    if (fcResult.found !== fcResult.expected || fcResult.missingIds.length > 0) {
      check('forced colors: expected attention badges are present', false, { engine, ...fcResult });
    }
    console.log('SKIP forced colors: emulation unsupported (forced-colors: active is inactive in ' + engine + ') ' + JSON.stringify({ engine, found: fcResult.found, expected: fcResult.expected }));
  } else {
    check('forced colors: all expected attention badges keep a solid border',
      fcResult.found === fcResult.expected && fcResult.missingIds.length === 0 && fcResult.missingBorder.length === 0, fcResult);
  }

  check('no page errors occurred', !errors.length, errors);
  await browser.close();
  process.exit(failures ? 1 : 0);
})().catch(err => { console.error(err); process.exit(1); });
