/* The shared text registry, window.pudlText (0.117.0). Every script that
   writes words into the page asks the registry for them: the nearest
   data-<scope>-text-<key> attribute on the element or an ancestor comes
   first, then the words the page configured with configure() (a table or a
   function), then the English default. configure() and refresh() dispatch
   pudl:text-change on the document, and the words a script has already
   drawn are drawn again from the new answers. A '' fallback stays ''.
   These checks cover the registry itself, the launcher's eight words, the
   Start control's Applications label, the menu bar's ribbon words with a
   distinct ribbon-off wording, the toolbar's More button, Menus label and
   live fold group titles, a standalone ribbon, window title-bar, taskbar
   and dock words, native window controls, a few of the smaller controls,
   and the input-method guard (keyCode 229) on the launcher and Start. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { launch, ROOT, settled, resize } = require('./lib');

const CASE = ROOT + '/tests/fixtures/i18n-text-case.html';
const HEAD = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="../../dist/pudl.css"><link rel="stylesheet" href="../../dist/pudl-windows.css">';
const script = name => '<script src="../../dist/pudl-' + name + '.js" defer></script>';
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
function expectedAssetHash(fileName) {
  const min = process.env.PUDL_MIN === '1';
  const file = path.join(__dirname, '..', 'dist', min ? 'min' : '', fileName);
  let raw = fs.readFileSync(file);
  if (min && fileName.endsWith('.css')) raw = Buffer.from(raw.toString('utf8').replace(/url\((["']?)\.\.\//g, 'url($1/dist/'), 'utf8');
  return sha256(raw);
}

(async () => {
  const b = await launch();
  let failed = 0;
  const check = (name, pass, detail) => { console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass || detail === undefined ? '' : ' :: ' + JSON.stringify(detail))); if (!pass) failed++; };
  const errors = [];
  const servedScripts = {};
  /* A check that throws, because the runtime it needs is missing, fails
     and the rest still run. */
  const test = async (name, fn) => { try { await fn(); } catch (err) { check(name + ' (threw)', false, String(err && err.stack || err && err.message || err).split('\n').slice(0, 3).join(' | ')); } };
  try {
    const p = await b.newPage({ viewport: { width: 1000, height: 640 } });
    p.on('pageerror', e => errors.push(e.message));
    p.on('response', async res => {
      try {
        const m = res.url().match(/\/dist\/(pudl(?:-[\w-]+)?\.(?:js|css))(?:$|\?)/);
        if (m && res.status() === 200) servedScripts[m[1]] = sha256(await res.body());
      } catch (e) {}
    });
    /* One route serves whatever page the check builds, from the fixtures
       directory, so every script loads from the same origin as the suite. */
    let current = '';
    await p.route(/i18n-text-case\.html/, route => route.fulfill({ contentType: 'text/html', body: current }));
    async function load(body, scripts, opts) {
      opts = opts || {};
      current = '<!doctype html><html lang="en"' + (opts.htmlAttrs || '') + '><head>' + HEAD + (scripts || []).map(script).join('') + '<style>body{margin:0}</style></head><body>' + body + (opts.after || '') + '</body></html>';
      await p.goto(CASE + (opts.query || ''));
      await p.waitForFunction(() => document.readyState === 'complete');
    }
    const ev = (fn, arg) => p.evaluate(fn, arg);
    const configure = words => p.evaluate(w => window.pudlText.configure(w), words);
    const configureFn = body => p.evaluate(b => window.pudlText.configure(new Function('scope', 'key', b)), body);
    const settle = () => p.waitForTimeout(150);
    const until = async (fn, arg) => { try { await p.waitForFunction(fn, arg, { timeout: 2500 }); return true; } catch (e) { return false; } };

    /* ---- The registry ---------------------------------------------- */
    await test('registry', async () => {
      await load('<div id="outer"><p id="inner">x</p></div><p id="alone">y</p>', ['menu']);
      check('window.pudlText has configure, resolve and refresh', await ev(() => !!window.pudlText && ['configure', 'resolve', 'refresh'].every(k => typeof pudlText[k] === 'function')));
      await ev(() => { window.__changes = 0; document.addEventListener('pudl:text-change', () => { window.__changes++; }); });
      check('resolve gives the fallback when nothing supplies words', await ev(() => pudlText.resolve('demo', 'word', 'Fallback', null, document.getElementById('inner')) === 'Fallback'));
      check('an empty fallback stays empty', await ev(() => pudlText.resolve('demo', 'mnemonic', '', null, document.getElementById('inner')) === ''));
      check('{token} substitution reads the variables', await ev(() => pudlText.resolve('demo', 'word', 'Move {name} to {n}', { name: 'Edit', n: 3 }, null) === 'Move Edit to 3'));
      await configure({ demo: { word: 'Mot', groups: { Edit: 'Edition' }, blank: '' } });
      check('configure(table) answers resolve by scope and key', await ev(() => pudlText.resolve('demo', 'word', 'Fallback') === 'Mot'));
      check('configure(table) answers a nested key given as an array', await ev(() => pudlText.resolve('demo', ['groups', 'Edit'], 'Fallback') === 'Edition' && pudlText.resolve('demo', ['groups', 'Other'], 'Fallback') === 'Fallback'));
      check('an empty string in the table is ignored in favour of the fallback', await ev(() => pudlText.resolve('demo', 'blank', 'Fallback') === 'Fallback'));
      check('configure dispatches pudl:text-change on the document', await ev(() => window.__changes >= 1));
      await ev(() => { document.getElementById('outer').setAttribute('data-demo-text-word', 'Ancestral'); });
      check('a data-<scope>-text-<key> attribute on an ancestor beats the table', await ev(() => pudlText.resolve('demo', 'word', 'Fallback', null, document.getElementById('inner')) === 'Ancestral'));
      check('an element outside that ancestor still reads the table', await ev(() => pudlText.resolve('demo', 'word', 'Fallback', null, document.getElementById('alone')) === 'Mot'));
      await ev(() => { document.getElementById('alone').setAttribute('data-demo-alias', 'Alias'); });
      check('extra attribute names are checked as well', await ev(() => pudlText.resolve('demo', 'other', 'Fallback', null, document.getElementById('alone'), ['data-demo-alias']) === 'Alias'));
      await ev(() => { window.__calls = []; pudlText.configure(function (scope, key, vars, fallback, element) { window.__calls.push([scope, key, fallback, !!element]); return key === 'word' ? 'Fonction ' + (vars && vars.n) : null; }); });
      check('configure(fn) is asked with scope and key, and its answer is used', await ev(() => pudlText.resolve('demo', 'word', 'Fallback', { n: 7 }, null) === 'Fonction 7' && __calls[0][0] === 'demo' && __calls[0][1] === 'word' && __calls[0][2] === 'Fallback'));
      check('a function that answers nothing leaves the fallback', await ev(() => pudlText.resolve('demo', 'nothing', 'Fallback') === 'Fallback'));
      check('a nested key reaches the function as a dotted key', await ev(() => { __calls.length = 0; pudlText.resolve('demo', ['groups', 'Edit'], 'F'); return __calls[0][1] === 'groups.Edit'; }));
      check('a function that throws leaves the fallback', await ev(() => { pudlText.configure(() => { throw new Error('no'); }); return pudlText.resolve('demo', 'word', 'Fallback') === 'Fallback'; }));
      check('the function sees the element', await ev(() => { let seen = false; pudlText.configure((s, k, v, f, el) => { seen = el === document.getElementById('alone'); return null; }); pudlText.resolve('demo', 'x', 'F', null, document.getElementById('alone')); return seen; }));
      check('refresh dispatches pudl:text-change without changing the words', await ev(() => { const before = window.__changes; pudlText.refresh(); return window.__changes === before + 1; }));
      await configure(null);
      check('configure(null) clears the words', await ev(() => pudlText.resolve('demo', 'word', 'Fallback') === 'Fallback'));
    });

    /* ---- The launcher ---------------------------------------------- */
    const launcherBody = '<button class="btn" id="invoker" type="button" popovertarget="catalog">Open</button><footer class="win-bar"></footer>' +
      '<div class="split" id="layout" data-split-pane="second" style="height:300px"><div class="split-pane" id="pane"></div><div class="split-handle" aria-label="Resize"></div><main class="split-pane"><button class="btn" id="outside">Outside</button></main></div>' +
      '<section class="menu-panel start-menu" id="catalog" data-start popover role="dialog" aria-label="Catalog">' +
      '<header class="popover-head start-header"><h2 class="popover-title">Catalog</h2><button class="icon-btn" type="button" data-launcher-pin aria-pressed="false"><span class="glyph" aria-hidden="true"></span></button>' +
      '<button class="icon-btn" type="button" data-launcher-size><span class="glyph" aria-hidden="true"></span></button><button class="icon-btn popover-close" type="button" data-launcher-close aria-label="Close"></button></header>' +
      '<div data-launcher-size-panel><label>Width<input type="number" data-launcher-width></label><label>Height<input type="number" data-launcher-height></label><div class="popover-actions"></div></div>' +
      '<div class="start-search"><form role="search"><input class="md-filter" data-start-query type="search" aria-label="Find"></form><button class="btn" type="button" data-start-clear>Clear</button></div>' +
      '<div class="split start-content"><div class="split-pane start-items-pane"><ul class="row-list start-items" data-start-items><li class="md-row" data-start-item><button class="md-item" id="item" type="button">Editor</button></li></ul><p data-start-empty hidden>No matches</p></div>' +
      '<div class="split-handle" aria-label="Resize categories"></div><nav class="split-pane start-categories" data-start-categories aria-label="Categories"><a href="?category=" data-start-category-key="">All</a></nav></div></section>';
    const launcherAfter = compactAt => '<script>window.addEventListener("load",function(){pudlLauncher.enhance(document.getElementById("catalog"),{compactAt:' + compactAt + ',pane:document.getElementById("pane"),layout:document.getElementById("layout"),invoker:document.getElementById("invoker"),size:{width:520,height:420}});window.ready=true;});</script>';
    const launcherScripts = ['split', 'menu', 'start', 'launcher'];
    const launcherWords = () => ev(() => {
      const root = document.getElementById('catalog'), tb = document.querySelector('.win-bar-launcher'), pin = root.querySelector('[data-launcher-pin]'), size = root.querySelector('[data-launcher-size]'), reset = root.querySelector('[data-launcher-reset]'), note = root.querySelector('[data-launcher-size-note]');
      return { taskbarLabel: tb && tb.getAttribute('aria-label'), taskbarTitle: tb && tb.title, pin: pin && pin.title, size: size && size.title, resetLabel: reset && reset.getAttribute('aria-label'), resetTitle: reset && reset.title, resetText: reset && reset.textContent, note: note && note.textContent };
    });
    await test('launcher defaults', async () => {
      await load(launcherBody, launcherScripts, { after: launcherAfter('false') });
      await p.waitForFunction(() => window.ready);
      const w = await launcherWords();
      check('the launcher keeps its English words with no configuration', w.taskbarLabel === 'Open launcher' && w.taskbarTitle === 'Open launcher' && w.pin === 'Pin launcher' && w.size === 'Set launcher size' && w.resetLabel === 'Reset size' && w.resetText === 'Reset size', w);
    });
    await test('launcher configure(table)', async () => {
      await load(launcherBody, launcherScripts, { after: launcherAfter('false') });
      await p.waitForFunction(() => window.ready);
      await configure({ launcher: { open: 'Ouvrir', pin: 'Epingler', size: 'Taille', 'reset-size': 'Retablir', 'reset-pane-width': 'Largeur', 'reset-pane-height': 'Hauteur', 'reset-saved-size': 'Taille enregistree' } });
      let w = await launcherWords();
      check('configure(table) draws the taskbar button, pin, size button and reset button again', w.taskbarLabel === 'Ouvrir' && w.taskbarTitle === 'Ouvrir' && w.pin === 'Epingler' && w.size === 'Taille' && w.resetLabel === 'Retablir' && w.resetTitle === 'Retablir' && w.resetText === 'Retablir', w);
      await ev(() => pudlLauncher.pin(document.getElementById('catalog'), true));
      await settle();
      w = await launcherWords();
      check('a pinned launcher says which pane size Reset restores, in the configured words', w.resetLabel === 'Largeur' || w.resetLabel === 'Hauteur', w);
      check('the generated reset button text follows its label', w.resetText === w.resetLabel, w);
      await ev(() => document.getElementById('catalog').removeAttribute('data-x'));
      await configureFn('return null;');
      w = await launcherWords();
      check('configure(fn) answering nothing returns the English words', w.taskbarLabel === 'Open launcher' && w.size === 'Set launcher size', w);
      await configureFn("return scope === 'launcher' && key === 'open' ? 'Primero' : null;");
      check('configure(fn) answers the launcher scope', (await launcherWords()).taskbarLabel === 'Primero');
      await ev(() => { window.__word = 'Segundo'; pudlText.configure((scope, key) => scope === 'launcher' && key === 'open' ? window.__word : null); });
      await ev(() => { window.__word = 'Tercero'; pudlText.refresh(); });
      check('refresh() asks again and redraws the words', (await launcherWords()).taskbarLabel === 'Tercero');
    });
    await test('launcher ancestor attribute', async () => {
      await load(launcherBody, launcherScripts, { after: launcherAfter('false'), htmlAttrs: ' data-launcher-text-open="Ancestor open" data-launcher-text-size="Ancestor size"' });
      await p.waitForFunction(() => window.ready);
      await configure({ launcher: { open: 'Table open', size: 'Table size', pin: 'Table pin' } });
      const w = await launcherWords();
      check('data-launcher-text-* on an ancestor of the launcher beats the configured words', w.taskbarLabel === 'Ancestor open' && w.size === 'Ancestor size' && w.pin === 'Table pin', w);
      await ev(() => document.documentElement.setAttribute('data-launcher-text-pin', 'Ancestor pin'));
      await ev(() => pudlText.refresh());
      check('an attribute added later is read on the next refresh', (await launcherWords()).pin === 'Ancestor pin');
    });
    await test('launcher compact', async () => {
      await load(launcherBody, launcherScripts, { after: launcherAfter('100000') });
      await p.waitForFunction(() => window.ready);
      let w = await launcherWords();
      check('a compact launcher shows the English note and saved-size reset by default', w.note === 'The launcher uses the available workspace. Reset restores saved desktop sizes.' && w.resetLabel === 'Reset saved desktop size', w);
      await configure({ launcher: { 'compact-note': 'Note compacte', 'reset-saved-size': 'Taille enregistree' } });
      w = await launcherWords();
      check('configure(table) redraws the compact note, which is no longer written only once', w.note === 'Note compacte', w);
      check('configure(table) redraws the saved-size reset label', w.resetLabel === 'Taille enregistree' && w.resetText === 'Taille enregistree', w);
      await configure({ launcher: { 'compact-note': 'Autre note' } });
      check('a later change replaces the note again', (await launcherWords()).note === 'Autre note');
    });
    await test('launcher destroy', async () => {
      await load(launcherBody, launcherScripts, { after: launcherAfter('false') });
      await p.waitForFunction(() => window.ready);
      const before = errors.length;
      await ev(() => pudlLauncher.destroy(document.getElementById('catalog')));
      await configure({ launcher: { open: 'Apres' } });
      check('after destroy a text change draws nothing and throws nothing', errors.length === before && await ev(() => !document.querySelector('.win-bar-launcher')), errors.slice(before));
    });

    /* ---- The Start control ----------------------------------------- */
    const startBody = attrs => '<button class="btn" id="open" popovertarget="catalog">Start</button><div id="catalog" role="dialog" popover class="menu-panel start-menu" data-start ' + (attrs || '') + '><header class="popover-head start-header"><h2 class="popover-title">Start</h2></header>' +
      '<div class="start-search"><form class="md-filter-group start-search-form" role="search"><input class="md-filter" data-start-query type="search" aria-label="Search items"><button class="icon-btn md-filter-go" aria-label="Open first matching item"></button></form><button class="btn btn-sm" data-start-clear type="button">Clear</button></div>' +
      '<div class="split start-content"><div class="split-pane start-items-pane"><ul class="row-list start-items" data-start-items><li class="md-row" data-start-item><a class="md-item start-item" id="files" href="#files">Files</a></li><li class="md-row" data-start-item><a class="md-item start-item" href="#notes">Notes</a></li></ul><p data-start-empty hidden>No matching items.</p></div>' +
      '<div class="split-handle" aria-label="Resize categories"></div><nav class="split-pane start-categories" data-start-categories aria-label="Categories"><ul class="row-list"><li class="md-row"><a class="md-item" href="?category=" data-start-category-key="" aria-current="page">All</a></li></ul></nav></div></div>';
    const startScripts = ['split', 'md', 'start'];
    const startLabel = () => ev(() => document.getElementById('catalog').getAttribute('aria-label'));
    await test('start applications', async () => {
      await load(startBody(), startScripts);
      await p.waitForFunction(() => document.getElementById('catalog').hasAttribute('aria-label'));
      check('a Start control with no name is called Applications', await startLabel() === 'Applications');
      await configure({ start: { applications: 'Applications FR' } });
      check('configure(table) renames a Start control the script named', await startLabel() === 'Applications FR');
      await configure({ start: { applications: 'Anwendungen' } });
      check('a second change renames it again', await startLabel() === 'Anwendungen');
      await ev(() => document.getElementById('catalog').setAttribute('aria-label', 'Mine'));
      await configure({ start: { applications: 'Aplicaciones' } });
      check('a name the page set since is left alone', await startLabel() === 'Mine');
      await load(startBody('aria-label="Authored"'), startScripts);
      await configure({ start: { applications: 'Aplicaciones' } });
      check('an authored aria-label is never replaced', await startLabel() === 'Authored');
      await load(startBody(), startScripts, { htmlAttrs: ' data-start-text-applications="Ancestral"' });
      await p.waitForFunction(() => document.getElementById('catalog').hasAttribute('aria-label'));
      await configure({ start: { applications: 'Table' } });
      check('data-start-text-applications on an ancestor beats the table', await startLabel() === 'Ancestral');
    });

    /* ---- Input method guards on Start and the launcher -------------- */
    const keyEvent = (selector, init) => p.evaluate(([sel, i]) => {
      const el = sel === 'active' ? document.activeElement : document.querySelector(sel);
      const e = new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, i));
      el.dispatchEvent(e);
      return { prevented: e.defaultPrevented, active: document.activeElement && (document.activeElement.id || document.activeElement.tagName), value: (document.querySelector('[data-start-query]') || {}).value };
    }, [selector, init]);
    await test('start IME guards', async () => {
      await load(startBody(), startScripts);
      await p.waitForFunction(() => window.pudlStart);
      await p.click('#open');
      await p.waitForFunction(() => document.getElementById('catalog').matches(':popover-open'));
      await p.focus('[data-start-query]');
      let r = await keyEvent('[data-start-query]', { key: 'ArrowDown', keyCode: 229 });
      check('ArrowDown during composition does not leave the search field', r.active !== 'files' && await ev(() => document.activeElement === document.querySelector('[data-start-query]')), r);
      r = await keyEvent('[data-start-query]', { key: 'Enter', keyCode: 229 });
      check('Enter during composition is cancelled so it cannot submit the search form', r.prevented === true, r);
      r = await keyEvent('[data-start-query]', { key: 'Enter', keyCode: 13 });
      check('a real Enter is not cancelled by the guard', r.prevented === false, r);
      await p.focus('#files');
      r = await keyEvent('#files', { key: 'a', keyCode: 229 });
      check('a composing key on an item does not type into the search field', r.value === '', r);
      r = await keyEvent('#files', { key: 'a', keyCode: 65 });
      check('a plain key on an item still types into the search field', r.value === 'a', r);
    });
    await test('launcher IME guards', async () => {
      await load(launcherBody, launcherScripts, { after: launcherAfter('100000') });
      await p.waitForFunction(() => window.ready);
      await ev(() => pudlLauncher.open(document.getElementById('catalog'), { focus: 'search' }));
      await p.waitForFunction(() => pudlLauncher.state(document.getElementById('catalog')).visible);
      let r = await keyEvent('[data-start-query]', { key: 'Escape', keyCode: 229 });
      check('Escape during composition does not close a compact launcher', await ev(() => pudlLauncher.state(document.getElementById('catalog')).visible), r);
      await ev(() => document.querySelector('.win-bar-launcher').focus());
      r = await keyEvent('.win-bar-launcher', { key: 'Escape', keyCode: 229 });
      check('nor from the taskbar button', await ev(() => pudlLauncher.state(document.getElementById('catalog')).visible), r);
      await keyEvent('.win-bar-launcher', { key: 'Escape', keyCode: 27 });
      check('a real Escape still closes it', await until(() => pudlLauncher.state(document.getElementById('catalog')).visible === false));
    });

    /* ---- The menu bar ---------------------------------------------- */
    const menubarBody = attrs => '<header class="topbar"' + (attrs || '') + '><nav class="menubar" data-menubar data-menubar-ribbon aria-label="Test menus"><ul data-menubar-source hidden><li>Test</li><li>File<ul><li><button type="button">Open</button></li></ul></li><li>Edit<ul><li><button type="button">Copy</button></li></ul></li></ul></nav></header>';
    const menubarScripts = ['split', 'menu', 'toolbar', 'menubar'];
    const ribbonToggle = () => ev(() => { const t = document.querySelector('.menubar-ribbon-toggle'); return t && { words: t.querySelector('.toolbar-words').textContent, label: t.getAttribute('aria-label'), tip: t.getAttribute('data-tooltip'), pressed: t.getAttribute('aria-pressed') }; });
    await test('menubar ribbon words', async () => {
      await load(menubarBody(), menubarScripts);
      await p.waitForSelector('.menubar-ribbon-toggle');
      let t = await ribbonToggle();
      check('the ribbon toggle says Show as ribbon by default', t.words === 'Show as ribbon' && t.label === 'Show as ribbon' && t.pressed === 'false', t);
      await configure({ menubar: { ribbon: 'Afficher en ruban' } });
      t = await ribbonToggle();
      check('configure(table) rewords the toggle text, label and tooltip', t.words === 'Afficher en ruban' && t.label === 'Afficher en ruban' && t.tip === 'Afficher en ruban', t);
      await p.click('.menubar-ribbon-toggle');
      await p.waitForFunction(() => document.querySelector('.menubar-ribbon-toggle').getAttribute('aria-pressed') === 'true');
      t = await ribbonToggle();
      check('with no ribbon-off words the pressed toggle keeps the ribbon words', t.words === 'Afficher en ruban', t);
      await configure({ menubar: { ribbon: 'Afficher en ruban', 'ribbon-off': 'Masquer le ruban', 'ribbon-tabs': 'Onglets' } });
      t = await ribbonToggle();
      check('a pressed toggle shows the distinct ribbon-off words in text, label and tooltip', t.words === 'Masquer le ruban' && t.label === 'Masquer le ruban' && t.tip === 'Masquer le ruban', t);
      check('the ribbon tabs button follows ribbon-tabs live', await ev(() => document.querySelector('.menubar-ribbon-tabs').textContent === 'Onglets'));
      await p.click('.menubar-ribbon-toggle');
      await p.waitForFunction(() => document.querySelector('.menubar-ribbon-toggle').getAttribute('aria-pressed') === 'false');
      t = await ribbonToggle();
      check('turning the ribbon off again returns the ribbon words', t.words === 'Afficher en ruban' && t.label === 'Afficher en ruban', t);
      check('the menu bar still has its titles after the text changes', await ev(() => document.querySelectorAll('.menubar-title').length >= 2));
    });
    await test('menubar attributes', async () => {
      await load(menubarBody(' data-menubar-text-ribbon="From header" data-menubar-text-ribbon-off="Off from header"'), menubarScripts);
      await p.waitForSelector('.menubar-ribbon-toggle');
      await configure({ menubar: { ribbon: 'Table on', 'ribbon-off': 'Table off' } });
      let t = await ribbonToggle();
      check('data-menubar-text-ribbon on an ancestor of the bar beats the table', t.words === 'From header', t);
      await p.click('.menubar-ribbon-toggle');
      await p.waitForFunction(() => document.querySelector('.menubar-ribbon-toggle').getAttribute('aria-pressed') === 'true');
      t = await ribbonToggle();
      check('data-menubar-text-ribbon-off on an ancestor words the pressed toggle', t.words === 'Off from header' && t.label === 'Off from header', t);
    });
    await test('menubar launcher label', async () => {
      await p.goto(ROOT + '/tests/fixtures/menubar-launcher-ribbon.html');
      await p.waitForFunction(() => window.fixtureReady && document.querySelector('.menubar-menu:first-child > .menubar-glyph'));
      const label = () => ev(() => document.querySelector('.menubar-menu:first-child > .menubar-glyph').getAttribute('aria-label'));
      check('the folded launcher button says Open launcher by default', await label() === 'Open launcher');
      await configure({ menubar: { 'open-launcher': 'Ouvrir le lanceur' } });
      check('configure(table) rewords the folded launcher button live', await label() === 'Ouvrir le lanceur');
    });

    /* ---- The toolbar ------------------------------------------------ */
    const toolbarBody = (wrapAttrs, barAttrs, groupAttrs) => '<div id="wrap" ' + (wrapAttrs || '') + '><div class="toolbar" id="bar" data-toolbar-fold role="toolbar" aria-label="Planner" style="width:150px" ' + (barAttrs || '') + '>' +
      '<div class="toolbar-group" id="edit" data-toolbar-group="Edit" ' + (groupAttrs || '') + '><button class="btn" type="button">Cut</button><button class="btn" type="button">Copy</button><button class="btn" type="button">Paste</button></div>' +
      '<div class="toolbar-group" id="view" data-toolbar-group="View"><button class="btn" type="button">Zoom in</button><button class="btn" type="button">Zoom out</button></div>' +
      '<div class="toolbar-group" id="menus" data-toolbar-menus><button class="btn" type="button">File</button><button class="btn" type="button">Help</button></div></div></div>';
    const toolbarScripts = ['menu', 'toolbar'];
    const toolbarWords = () => ev(() => {
      const bar = document.getElementById('bar'), more = bar.querySelector(':scope > .toolbar-more > .menu-btn'), words = more && more.querySelector('.toolbar-words');
      const label = id => { const l = document.querySelector('#' + id + ' > .toolbar-label'); return l && l.textContent; };
      const fold = id => { const b = document.querySelector('#' + id + ' > .toolbar-fold > .menu-btn'); return b && { aria: b.getAttribute('aria-label'), words: (b.querySelector('.toolbar-words') || {}).textContent }; };
      return { more: more && more.getAttribute('aria-label'), moreWords: words && words.textContent, editLabel: label('edit'), viewLabel: label('view'), editFold: fold('edit'), menusFold: fold('menus'), menusAria: document.getElementById('menus').getAttribute('aria-label'), editAria: document.getElementById('edit').getAttribute('aria-label') };
    });
    await test('toolbar defaults', async () => {
      await load(toolbarBody(), toolbarScripts);
      await p.waitForSelector('#bar > .toolbar-more', { state: 'attached' });
      const w = await toolbarWords();
      check('the toolbar keeps More, Menus and its group captions by default', w.more === 'More' && w.menusAria === 'Menus' && w.editLabel === 'Edit' && w.viewLabel === 'View', w);
    });
    await test('toolbar configure(table)', async () => {
      await load(toolbarBody(), toolbarScripts);
      await p.waitForSelector('#bar > .toolbar-more', { state: 'attached' });
      await configure({ toolbar: { more: 'Plus', menus: 'Menus FR', groups: { Edit: 'Edition' }, 'group:View': 'Affichage' } });
      check('the More button follows toolbar.more live', await until(() => document.querySelector('#bar > .toolbar-more > .menu-btn').getAttribute('aria-label') === 'Plus'));
      const w = await toolbarWords();
      check('the More button words follow too', w.moreWords === 'Plus', w);
      check('a group caption follows toolbar.groups[name] live', w.editLabel === 'Edition', w);
      check('a group caption follows toolbar["group:" + name] live', w.viewLabel === 'Affichage', w);
      check('the group fold button follows the caption', w.editFold && w.editFold.aria === 'Edition', w);
      check('the Menus group follows toolbar.menus where the page gave it no name', w.menusAria === 'Menus FR' && w.menusFold && w.menusFold.aria === 'Menus FR', w);
      await configure({ toolbar: { more: 'Mas', groups: { Edit: 'Editar' } } });
      const again = await toolbarWords();
      check('a second change redraws More and the captions again', again.more === 'Mas' && again.editLabel === 'Editar' && again.viewLabel === 'View' && again.menusAria === 'Menus', again);
    });
    await test('toolbar attributes', async () => {
      await load(toolbarBody('data-toolbar-text-more="Plus (ancestor)" data-toolbar-text-menus="Menus (ancestor)"', '', 'data-toolbar-group-text="Edition (attribute)"'), toolbarScripts);
      await p.waitForSelector('#bar > .toolbar-more', { state: 'attached' });
      await configure({ toolbar: { more: 'Table more', menus: 'Table menus', groups: { Edit: 'Table edit' } } });
      const w = await toolbarWords();
      check('data-toolbar-text-more on an ancestor beats the table', w.more === 'Plus (ancestor)', w);
      check('data-toolbar-text-menus on an ancestor beats the table', w.menusAria === 'Menus (ancestor)', w);
      check('data-toolbar-group-text on a group beats the table', w.editLabel === 'Edition (attribute)', w);
      await load(toolbarBody('', 'data-toolbar-more-text="More (bar)"'), toolbarScripts);
      await p.waitForSelector('#bar > .toolbar-more', { state: 'attached' });
      check('data-toolbar-more-text on the bar still works', (await toolbarWords()).more === 'More (bar)');
      await load(toolbarBody('', '').replace('data-toolbar-menus>', 'data-toolbar-menus data-toolbar-menus-text="Menus (group)">'), toolbarScripts);
      await p.waitForSelector('#bar > .toolbar-more', { state: 'attached' });
      check('data-toolbar-menus-text on the Menus group words its label', (await toolbarWords()).menusAria === 'Menus (group)');
    });
    await test('toolbar live titles', async () => {
      await load(toolbarBody(), toolbarScripts);
      await p.waitForSelector('#bar > .toolbar-more', { state: 'attached' });
      await ev(() => document.getElementById('edit').setAttribute('data-toolbar-group', 'Modify'));
      check('an authored group name changed later redraws the caption', await until(() => document.querySelector('#edit > .toolbar-label').textContent === 'Modify'));
      await configure({ toolbar: { groups: { Modify: 'Modifier' } } });
      check('a configured title for the new raw name applies', await until(() => document.querySelector('#edit > .toolbar-label').textContent === 'Modifier'));
      await ev(() => document.getElementById('edit').setAttribute('data-toolbar-group-text', 'Attribute wins'));
      check('data-toolbar-group-text set later wins over the table', await until(() => document.querySelector('#edit > .toolbar-label').textContent === 'Attribute wins'));
      await ev(() => document.getElementById('edit').removeAttribute('data-toolbar-group-text'));
      check('and the table applies again once it is removed', await until(() => document.querySelector('#edit > .toolbar-label').textContent === 'Modifier'));
      await ev(() => document.getElementById('bar').remove());
      const before = errors.length;
      await configure({ toolbar: { more: 'Apres' } });
      check('a toolbar removed from the page ignores later text changes', errors.length === before, errors.slice(before));
    });

    /* ---- A standalone ribbon --------------------------------------- */
    const ribbonBody = (wrap, attrs) => '<div ' + (wrap || '') + '><div class="ribbon" id="rb" ' + (attrs || '') + '><div class="tablist" role="tablist"><button role="tab" aria-controls="r1" aria-selected="true">First</button><button role="tab" aria-controls="r2">Second</button></div>' +
      '<div class="toolbar" id="r1"><div class="toolbar-group" data-toolbar-group="One"><button>Cmd</button></div></div><div class="toolbar" id="r2"><div class="toolbar-group" data-toolbar-group="Two"><button>Cmd2</button></div></div></div></div>';
    const ribbonWords = () => ev(() => {
      const r = document.getElementById('rb'), inTabs = r.querySelector('.ribbon-bar .ribbon-toggle .toolbar-words'), chooser = r.querySelector('.ribbon-tabs');
      return { inTabs: inTabs && inTabs.textContent, chooser: chooser && chooser.textContent };
    });
    await test('standalone ribbon', async () => {
      await load(ribbonBody(), ['menu', 'toolbar']);
      await p.waitForSelector('#rb .ribbon-toggle', { state: 'attached' });
      let w = await ribbonWords();
      check('the ribbon toggle and tabs button keep their English words', w.inTabs === 'Show as ribbon' && w.chooser === 'Ribbon tabs', w);
      await configure({ ribbon: { toggle: 'Ruban', tabs: 'Onglets' } });
      w = await ribbonWords();
      check('configure(table) rewords the toggle and tabs button live', w.inTabs === 'Ruban' && w.chooser === 'Onglets', w);
      await configure({ ribbon: { toggle: 'Ruban', 'toggle-off': 'Sans ruban', tabs: 'Onglets' } });
      w = await ribbonWords();
      check('an unfolded ribbon shows the distinct toggle-off words', w.inTabs === 'Sans ruban', w);
      await configure({ menubar: { ribbon: 'Menubar on', 'ribbon-off': 'Menubar off', 'ribbon-tabs': 'Menubar tabs' } });
      w = await ribbonWords();
      check('without ribbon words the standalone ribbon uses the menubar ribbon words', w.inTabs === 'Menubar off' && w.chooser === 'Menubar tabs', w);
    });
    await test('standalone ribbon attributes', async () => {
      await load(ribbonBody('data-ribbon-text-toggle="Toggle (ancestor)" data-ribbon-text-toggle-off="Off (ancestor)" data-ribbon-text-tabs="Tabs (ancestor)"'), ['menu', 'toolbar']);
      await p.waitForSelector('#rb .ribbon-toggle', { state: 'attached' });
      await configure({ ribbon: { toggle: 'Table', 'toggle-off': 'Table off', tabs: 'Table tabs' } });
      let w = await ribbonWords();
      check('data-ribbon-text-* on an ancestor beats the table', w.inTabs === 'Off (ancestor)' && w.chooser === 'Tabs (ancestor)', w);
      await load(ribbonBody('', 'data-ribbon-toggle-text="Toggle (own)" data-ribbon-toggle-off-text="Off (own)" data-ribbon-tabs-text="Tabs (own)"'), ['menu', 'toolbar']);
      await p.waitForSelector('#rb .ribbon-toggle', { state: 'attached' });
      w = await ribbonWords();
      check('data-ribbon-toggle-off-text and data-ribbon-tabs-text on the ribbon word its controls', w.inTabs === 'Off (own)' && w.chooser === 'Tabs (own)', w);
      await load(ribbonBody('', 'data-ribbon-toggle-text="Toggle (own)"'), ['menu', 'toolbar']);
      await p.waitForSelector('#rb .ribbon-toggle', { state: 'attached' });
      check('with no toggle-off words the unfolded toggle uses data-ribbon-toggle-text', (await ribbonWords()).inTabs === 'Toggle (own)');
    });

    /* ---- Windows ----------------------------------------------------- */
    const winWords = () => ev(() => {
      const note = document.querySelector('.win[data-win="note"]'), act = n => { const a = note && note.querySelector('[data-win-action="' + n + '"]'); return a && { aria: a.getAttribute('aria-label'), title: a.title }; };
      const tablist = document.querySelector('.win-dock-tablist');
      return { minimize: act('minimize'), maximize: act('maximize'), dock: act('dock'), tablist: tablist && tablist.getAttribute('aria-label') };
    });
    const dockText = () => ev(() => Array.from(document.querySelectorAll('[data-win-dock] a, [data-win-dock] button')).map(a => [a.getAttribute('aria-label'), a.title, a.textContent].join('|')).join(' ## '));
    await test('windows title bar and dock', async () => {
      await p.goto(ROOT + '/tests/fixtures/docked.html?open=site,note');
      await p.waitForSelector('.win[data-win="note"] [data-win-action="minimize"]');
      let w = await winWords();
      check('the window buttons keep their English words', w.minimize.aria === 'Minimize' && w.maximize.aria === 'Restore' && w.dock.aria === 'Dock at the bottom', w);
      await configure({ win: { minimize: 'Reduire', restore: 'Restaurer', dock: 'Ancrer', 'dock-bottom': 'Bas' } });
      w = await winWords();
      check('configure(table) redraws the title-bar button labels and tooltips live', w.minimize.aria === 'Reduire' && w.minimize.title === 'Reduire' && w.maximize.aria === 'Restaurer' && w.dock.aria === 'Ancrer', w);
      check('the dock tab strip follows the edge words', w.tablist === null || w.tablist === 'Bas', w);
      await ev(() => document.querySelector('.win-layer').setAttribute('data-win-text-minimize', 'Layer words'));
      await ev(() => pudlText.refresh());
      w = await winWords();
      check('data-win-text-* on the layer beats the table', w.minimize.aria === 'Layer words', w);
      await ev(() => document.querySelector('.win-layer').removeAttribute('data-win-text-minimize'));
      await configure({ win: { minimize: 'Replier' } });
      check('removing the attribute returns the table words', (await winWords()).minimize.aria === 'Replier');
    });
    await test('windows taskbar minimized', async () => {
      await p.goto(ROOT + '/tests/fixtures/docked.html?open=site,note');
      await p.waitForSelector('.win[data-win="note"] [data-win-action="minimize"]');
      await p.click('.win[data-win="note"] [data-win-action="minimize"]');
      await p.waitForFunction(() => /minimized/i.test(Array.from(document.querySelectorAll('[data-win-dock] a')).map(a => a.getAttribute('aria-label') + ' ' + a.title + ' ' + a.textContent).join(' ')));
      check('a minimized window is marked "(minimized)" in the taskbar by default', /A note \(minimized\)/.test(await dockText()), await dockText());
      await configure({ win: { minimized: '{title} (reduite)' } });
      check('configured words with {title} replace the whole mark', /A note \(reduite\)/.test(await dockText()) && !/minimized/.test(await dockText()), await dockText());
      await configure({ win: { minimized: 'reduite' } });
      check('a bare word is wrapped as "title (word)"', /A note \(reduite\)/.test(await dockText()), await dockText());
      await configure({ win: { minimized: 'Reduite', 'window-minimized': 'Fenetre reduite' } });
      check('the stack words do not show a duplicated word', !/\(Reduite\) \(Reduite\)/.test(await dockText()), await dockText());
    });

    /* ---- Native window controls ------------------------------------- */
    const nativeBody = '<header class="topbar" id="top"><nav class="menubar" data-menubar aria-label="App"><ul data-menubar-source hidden><li>App</li></ul></nav></header><div id="wrap"></div>';
    const nativeAttach = options => p.evaluate(o => { const opts = Object.assign({ title: 'Demo', state: { fullscreen: true }, actions: { minimize() {}, restore() {}, close() {} } }, o); window.__native = pudlNative.attach(document.getElementById('top'), opts); return true; }, options || {});
    const nativeWords = () => ev(() => {
      const top = document.getElementById('top'), act = n => { const b = top.querySelector('[data-native-action="' + n + '"]'); return b && { aria: b.getAttribute('aria-label'), tip: b.getAttribute('data-tooltip'), title: b.title }; };
      const rows = Array.from(top.querySelectorAll('.native-window-menu .menu-action')).map(r => r.textContent.trim());
      const trigger = top.querySelector('.native-window-menu .menu-btn');
      return { group: top.querySelector('.native-window-controls').getAttribute('aria-label'), trigger: trigger.getAttribute('aria-label'), triggerTip: trigger.getAttribute('data-tooltip'), minimize: act('minimize'), restore: act('restore'), close: act('close'), rows };
    });
    await test('native controls', async () => {
      await load(nativeBody, ['menu', 'native']);
      await p.waitForFunction(() => window.pudlNative);
      await nativeAttach();
      let w = await nativeWords();
      check('native controls keep their English words', w.group === 'Application window menu' && w.minimize.aria === 'Minimize application window' && w.restore.aria === 'Leave full screen' && w.close.aria === 'Close application window', w);
      await configure({ native: { menu: 'Menu FR', minimize: 'Reduire FR', restore: 'Quitter FR', close: 'Fermer FR' } });
      w = await nativeWords();
      check('configure(table) redraws every control label and tooltip', w.group === 'Menu FR' && w.minimize.aria === 'Reduire FR' && w.minimize.tip === 'Reduire FR' && w.minimize.title === 'Reduire FR' && w.restore.aria === 'Quitter FR' && w.close.aria === 'Fermer FR', w);
      check('the trigger names the title and the menu words', w.trigger === 'Demo: Menu FR' && w.triggerTip === 'Demo: Menu FR', w);
      check('the menu rows follow the words', w.rows.indexOf('Reduire FR') >= 0 && w.rows.indexOf('Quitter FR') >= 0 && w.rows.indexOf('Fermer FR') >= 0, w);
      await ev(() => window.__native.destroy());
      const before = errors.length;
      await configure({ native: { menu: 'Apres' } });
      check('a destroyed control ignores later text changes', errors.length === before, errors.slice(before));
    });
    await test('native precedence', async () => {
      await load(nativeBody, ['menu', 'native'], { htmlAttrs: ' data-native-text-minimize="Attr minimize" data-native-text-close="Attr close"' });
      await p.waitForFunction(() => window.pudlNative);
      await configure({ native: { minimize: 'Table minimize', close: 'Table close', restore: 'Table restore' } });
      await nativeAttach({ words: { close: 'Option close' } });
      const w = await nativeWords();
      check('options.words beats the attribute, the attribute beats the table, the table beats the default', w.close.aria === 'Option close' && w.minimize.aria === 'Attr minimize' && w.restore.aria === 'Table restore' && w.group === 'Application window menu', w);
      await configure({ native: { minimize: 'Later', close: 'Later close', restore: 'Later restore', menu: 'Later menu' } });
      const later = await nativeWords();
      check('a later change keeps that order', later.close.aria === 'Option close' && later.minimize.aria === 'Attr minimize' && later.restore.aria === 'Later restore' && later.group === 'Later menu', later);
    });

    /* ---- A few of the smaller controls ------------------------------ */
    await test('tree', async () => {
      await load('<div id="host"><ul class="tree" data-tree-toggles="buttons" aria-label="Folders"><li><a href="#a" aria-expanded="false">Docs</a><ul><li><a href="#b">Q3</a></li></ul></li><li><a href="#c" aria-expanded="true">Open</a><ul><li><a href="#d">Q4</a></li></ul></li></ul></div>', ['tree']);
      const labels = () => ev(() => Array.from(document.querySelectorAll('.tree [aria-expanded] > .tree-toggle, .tree .tree-toggle[aria-label]')).map(m => m.getAttribute('aria-label')));
      await p.waitForFunction(() => document.querySelector('.tree-toggle[aria-label]'));
      check('the tree toggles say Expand and Collapse by default', JSON.stringify(await labels()) === JSON.stringify(['Expand Docs', 'Collapse Open']), await labels());
      await configure({ tree: { expand: 'Ouvrir', collapse: 'Fermer' } });
      check('configure(table) rewords the toggles live', JSON.stringify(await labels()) === JSON.stringify(['Ouvrir Docs', 'Fermer Open']), await labels());
      await ev(() => document.getElementById('host').setAttribute('data-tree-text-expand', 'Aufklappen'));
      await ev(() => pudlText.refresh());
      check('data-tree-text-expand on an ancestor of the tree beats the table', JSON.stringify(await labels()) === JSON.stringify(['Aufklappen Docs', 'Fermer Open']), await labels());
    });
    await test('password and number fields', async () => {
      await load('<div id="host"><span class="password-field"><input class="form-input" type="password" id="pw" value="x" autocomplete="current-password"></span><span class="number-field"><input class="form-input" type="number" id="n" value="3"></span></div>', ['fields']);
      const words = () => ev(() => ({ pw: (document.querySelector('.password-toggle') || {}).ariaLabel, up: (document.querySelector('.number-increase') || {}).ariaLabel, down: (document.querySelector('.number-decrease') || {}).ariaLabel }));
      await p.waitForFunction(() => document.querySelector('.password-toggle') && document.querySelector('.number-increase'));
      let w = await words();
      check('the field buttons keep their English words', w.pw === 'Show the password' && w.up === 'Increase' && w.down === 'Decrease', w);
      await configure({ password: { 'show-label': 'Montrer le mot de passe' }, number: { increase: 'Plus' }, fields: { 'number-decrease': 'Moins' } });
      w = await words();
      check('configure(table) rewords the password and number buttons live', w.pw === 'Montrer le mot de passe' && w.up === 'Plus', w);
      check('the shared fields table answers where the scope table does not', w.down === 'Moins', w);
      await ev(() => document.getElementById('host').setAttribute('data-number-text-increase', 'Mehr'));
      await ev(() => pudlText.refresh());
      check('data-number-text-* on an ancestor beats the table', (await words()).up === 'Mehr');
    });
    await test('date', async () => {
      await load('<div id="host"><input class="form-input" type="date" id="d" value="2026-10-22" data-date aria-label="Due"></div>', ['menu', 'date']);
      const opener = () => ev(() => (document.querySelector('.combo-open') || {}).ariaLabel);
      await p.waitForFunction(() => document.querySelector('.combo-open'));
      check('the date opener says Choose a date by default', await opener() === 'Choose a date');
      await configure({ date: { open: 'Choisir une date' } });
      check('configure(table) rewords the opener live', await opener() === 'Choisir une date');
      await ev(() => document.getElementById('host').setAttribute('data-date-text-open', 'Datum waehlen'));
      await ev(() => pudlText.refresh());
      check('data-date-text-open on an ancestor beats the table', await opener() === 'Datum waehlen');
    });
    await test('reorder', async () => {
      await load('<div id="host"><ul id="list" data-reorder="on" aria-label="Sections"><li data-reorder-id="a">Alpha</li><li data-reorder-id="b">Beta</li></ul></div>', ['reorder']);
      const grips = () => ev(() => Array.from(document.querySelectorAll('.reorder-grip')).map(g => g.getAttribute('aria-label')));
      await p.waitForFunction(() => document.querySelectorAll('.reorder-grip').length === 2);
      check('the grips say Move and the name by default', JSON.stringify(await grips()) === JSON.stringify(['Move Alpha', 'Move Beta']), await grips());
      await configure({ reorder: { grip: 'Deplacer {name}' } });
      check('configure(table) rewords the grips live, with the name filled in', JSON.stringify(await grips()) === JSON.stringify(['Deplacer Alpha', 'Deplacer Beta']), await grips());
      await ev(() => document.getElementById('host').setAttribute('data-reorder-text-grip', 'Verschieben {name}'));
      await ev(() => pudlText.refresh());
      check('data-reorder-text-grip on an ancestor of the list beats the table', JSON.stringify(await grips()) === JSON.stringify(['Verschieben Alpha', 'Verschieben Beta']), await grips());
      const desc = await ev(() => ({
        list: document.getElementById('list').getAttribute('aria-roledescription'),
        item: document.querySelector('#list > li').getAttribute('aria-roledescription')
      }));
      await configure({ reorder: { list: 'Liste ordonnee', item: 'Element mobile', moved: '{name} -> {position}/{count}' } });
      const desc2 = await ev(() => ({
        list: document.getElementById('list').getAttribute('aria-roledescription'),
        item: document.querySelector('#list > li').getAttribute('aria-roledescription')
      }));
      check('reorder list and item roledescriptions update live when present', (desc.list === null || desc2.list === 'Liste ordonnee') && (desc.item === null || desc2.item === 'Element mobile'), { desc, desc2 });
    });

    /* ---- Resolver edge cases & browser load order (0.117.0) -------- */
    await test('registry edge cases and load order', async () => {
      await load('<div id="anc" data-demo-text-word="Ancestral" data-demo-alias="Ancestral alias"><div id="mid" data-demo-text-word=""><span id="leaf" data-demo-text-word="" data-demo-alias="">x</span></div><div id="prec" data-demo-text-word="Local standard"><span id="prec-leaf">y</span></div></div>', ['code', 'toast', 'md', 'menu']);
      const edge = await ev(() => {
        const leaf = document.getElementById('leaf');
        const precLeaf = document.getElementById('prec-leaf');
        pudlText.configure({
          toolbar: { groups: { 'Save & Close': 'Speichern & Schließen' } },
          demo: { MixedCase: 'Gemischt', num: 42, obj: { a: 1 }, word: 'Table word' }
        });
        let threw = false, punct = null;
        try { punct = pudlText.resolve('toolbar', ['groups', 'Save & Close'], 'Fallback', null, leaf); } catch (e) { threw = true; }
        const punctFallback = pudlText.resolve('toolbar', ['groups', 'Missing & Group'], 'Save & Close', null, leaf);
        const emptyLocalStd = pudlText.resolve('demo', 'word', 'Fallback', null, leaf);
        const emptyLocalExtra = pudlText.resolve('demo', 'word', 'Fallback', null, leaf, ['data-demo-alias']);
        const extraOutermost = pudlText.resolve('demo', 'word', 'Fallback', null, precLeaf, ['data-demo-alias']);
        const mixed = pudlText.resolve('demo', 'MixedCase', 'Fallback', null, leaf);
        const nonStr = pudlText.resolve('demo', 'num', 'Fallback', null, null) + '|' + pudlText.resolve('demo', 'obj', 'Fallback', null, null);
        const unknownTok = pudlText.resolve('demo', 'missing', 'Keep {unknown} and {ok}', { ok: 'yes' }, null);
        return { threw, punct, punctFallback, emptyLocalStd, emptyLocalExtra, extraOutermost, mixed, nonStr, unknownTok };
      });
      check('resolve with punctuated nested key and element does not throw and resolves table/fallback', !edge.threw && edge.punct === 'Speichern & Schließen' && edge.punctFallback === 'Save & Close', edge);
      check('empty local standard attribute does not mask nonempty ancestor', edge.emptyLocalStd === 'Ancestral', edge);
      check('empty local extra attribute does not mask nonempty ancestor extra attribute', edge.emptyLocalExtra === 'Ancestral alias', edge);
      check('extra attribute name order is outermost before standard attribute', edge.extraOutermost === 'Ancestral alias', edge);
      check('mixed-case key, non-string table entries and unknown {token} behave as documented', edge.mixed === 'Gemischt' && edge.nonStr === 'Fallback|Fallback' && edge.unknownTok === 'Keep {unknown} and yes', edge);
      /* Reversed script load order: windows/actions/split before menu. */
      await load('<div id="anc" data-demo-text-word="Up"><span id="leaf" data-demo-text-word=""></span></div>', ['windows', 'actions', 'split', 'menu']);
      const alt = await ev(() => {
        pudlText.configure({ toolbar: { groups: { 'Save & Close': 'OK' } } });
        return {
          a: pudlText.resolve('demo', 'word', 'F', null, document.getElementById('leaf')),
          b: pudlText.resolve('toolbar', ['groups', 'Save & Close'], 'F', null, document.getElementById('leaf'))
        };
      });
      check('different word-producing script load orders share the same resolver behaviour', alt.a === 'Up' && alt.b === 'OK', alt);
    });

    /* ---- Launcher authored preservation & Start destroy / isComposing */
    await test('launcher authored preservation', async () => {
      const authored = launcherBody
        .replace('data-launcher-pin aria-pressed="false"', 'data-launcher-pin aria-pressed="false" aria-label="Host pin" title="Host pin tip"')
        .replace('<div class="popover-actions"></div>', '<div class="popover-actions"><button type="button" class="btn" data-launcher-reset>Host Reset</button></div><p data-launcher-size-note>Host Note</p>');
      await load(authored, launcherScripts, { after: launcherAfter('100000') });
      await p.waitForFunction(() => window.ready);
      await configure({ launcher: { open: 'Oeffnen', pin: 'Anheften', 'reset-saved-size': 'Zuruecksetzen', 'compact-note': 'Kompakt' } });
      const w = await ev(() => ({
        pinAria: document.querySelector('[data-launcher-pin]').getAttribute('aria-label'),
        resetText: document.querySelector('[data-launcher-reset]').textContent.trim(),
        noteText: document.querySelector('[data-launcher-size-note]').textContent.trim(),
        openLabel: document.querySelector('.win-bar-launcher').getAttribute('aria-label')
      }));
      check('launcher preserves host-authored pin aria-label, Reset button text and note while translating generated controls',
        w.pinAria === 'Host pin' && w.resetText === 'Host Reset' && w.noteText === 'Host Note' && w.openLabel === 'Oeffnen', w);
    });

    await test('start aria-labelledby, destroy and isComposing', async () => {
      await load('<h2 id="host-heading">Host Apps</h2>' + startBody('aria-labelledby="host-heading"'), startScripts);
      await p.waitForFunction(() => window.pudlStart);
      await configure({ start: { applications: 'Anwendungen' } });
      check('start preserves authored aria-labelledby and does not add aria-label', await ev(() => document.getElementById('catalog').getAttribute('aria-labelledby') === 'host-heading' && !document.getElementById('catalog').hasAttribute('aria-label')));
      await load(startBody(), startScripts);
      await p.waitForFunction(() => document.getElementById('catalog').hasAttribute('aria-label'));
      await configure({ start: { applications: 'Anwendungen' } });
      await ev(() => pudlStart.destroy(document.getElementById('catalog')));
      const afterDestroy = await ev(() => document.getElementById('catalog').getAttribute('aria-label'));
      await configure({ start: { applications: 'Nachher' } });
      const afterChange = await ev(() => document.getElementById('catalog').getAttribute('aria-label'));
      check('start destroy removes generated aria-label and stops listening to text changes', afterDestroy === null && afterChange === null, { afterDestroy, afterChange });
      /* isComposing: true (without keyCode 229) on Start & compact launcher. */
      await load(startBody(), startScripts);
      await p.waitForFunction(() => window.pudlStart);
      await p.click('#open');
      await p.waitForFunction(() => document.getElementById('catalog').matches(':popover-open'));
      await p.focus('[data-start-query]');
      const comp = await ev(() => {
        const q = document.querySelector('[data-start-query]');
        const eDown = new KeyboardEvent('keydown', { key: 'ArrowDown', isComposing: true, bubbles: true, cancelable: true });
        q.dispatchEvent(eDown);
        const stayedOnQuery = document.activeElement === q;
        const eEnter = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true });
        q.dispatchEvent(eEnter);
        return { stayedOnQuery, enterPrevented: eEnter.defaultPrevented };
      });
      check('Start ignores ArrowDown and cancels Enter when event.isComposing is true', comp.stayedOnQuery && comp.enterPrevented, comp);
      await load(launcherBody, launcherScripts, { after: launcherAfter('100000') });
      await p.waitForFunction(() => window.ready);
      await ev(() => pudlLauncher.open(document.getElementById('catalog'), { focus: 'search' }));
      await p.waitForFunction(() => pudlLauncher.state(document.getElementById('catalog')).visible);
      const stillOpen = await ev(() => {
        const q = document.querySelector('[data-start-query]');
        q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true }));
        return pudlLauncher.state(document.getElementById('catalog')).visible;
      });
      check('compact launcher ignores Escape when event.isComposing is true', stillOpen === true);
    });

    /* ---- Toolbar punctuated group, authored aria-label, drilled back-from, folded forms, disconnect */
    await test('toolbar punctuated group, authored label, drilled back-from, folded forms and disconnect', async () => {
      const html = '<div id="wrap"><div class="toolbar" id="bar" data-toolbar-fold role="toolbar" aria-label="Editor" style="width:120px">' +
        '<div class="toolbar-group" id="sc" data-toolbar-group="Save & Close"><button class="btn" type="button">Save</button></div>' +
        '<div class="toolbar-group" id="authored" data-toolbar-group="Tools" aria-label="Host Tools Label"><button class="btn" type="button">Tool</button></div>' +
        '<div class="toolbar-group" id="fmenu" data-toolbar-menus><span class="menu"><button class="btn menu-btn" type="button" popovertarget="p-act">Actions</button>' +
        '<div class="menu-panel" id="p-act" popover><form method="post" action="#post"><input type="hidden" name="k" value="1"><button class="menu-action" type="submit">Host Submit</button><p class="menu-empty">Host Notice</p></form></div></span></div>' +
        '</div></div>';
      await load(html, toolbarScripts);
      await p.waitForSelector('#bar > .toolbar-more', { state: 'attached' });
      await configure({ toolbar: { more: 'Mehr', menus: 'Menues', groups: { 'Save & Close': 'Speichern & Schliessen', Tools: 'Werkzeuge' }, 'back-from': 'Zurueck von {name}' } });
      await settled(p);
      const g = await ev(() => ({
        scLabel: document.querySelector('#sc > .toolbar-label').textContent,
        scAria: document.getElementById('sc').getAttribute('aria-label'),
        authLabel: document.querySelector('#authored > .toolbar-label').textContent,
        authAria: document.getElementById('authored').getAttribute('aria-label'),
        more: document.querySelector('#bar > .toolbar-more > .menu-btn').getAttribute('aria-label')
      }));
      check('toolbar resolves punctuated group name and preserves authored group aria-label while updating PUDL-supplied aria-label',
        g.scLabel === 'Speichern & Schliessen' && g.scAria === 'Speichern & Schliessen' && g.authLabel === 'Werkzeuge' && g.authAria === 'Host Tools Label' && g.more === 'Mehr', g);
      /* Check folded form/notice preservation in More panel, then test narrow drilled submenu back-from live redraw (including outer level after Back). */
      await p.click('#bar > .toolbar-more > .menu-btn');
      await p.waitForSelector('#bar > .toolbar-more > .menu-panel:popover-open');
      const foldedForm = await ev(() => {
        const panel = document.querySelector('#bar > .toolbar-more > .menu-panel');
        return { hasSubmit: /Host Submit/.test(panel.textContent), hasNotice: /Host Notice/.test(panel.textContent) };
      });
      check('folded toolbar preserves v0.116.5 form submit button and notice words while translating chrome',
        foldedForm.hasSubmit && foldedForm.hasNotice, foldedForm);
      /* Narrow viewport (<=640px) with nested submenu to exercise drillIn() and live back-from redraw on both inner and outer levels. */
      await resize(p, { width: 500, height: 640 });
      const drillHtml = '<div id="dwrap"><div class="toolbar" id="dbar" data-toolbar-fold role="toolbar" aria-label="Drill" style="width:120px">' +
        '<div class="toolbar-group" id="dg" data-toolbar-group="Outer"><button class="btn" type="button">Sibling</button><span class="menu"><button class="btn menu-btn" type="button" popovertarget="dp-outer">OuterMenu</button>' +
        '<div class="menu-panel" id="dp-outer" popover><button class="menu-action" type="button" popovertarget="dp-inner">InnerMenu</button></div>' +
        '<div class="menu-panel" id="dp-inner" popover><button class="menu-action" type="button">LeafAction</button></div></span></div>' +
        '<div class="toolbar-group" id="dg2" data-toolbar-group="Other"><button class="btn" type="button">One</button><button class="btn" type="button">Two</button></div>' +
        '</div></div>';
      await load(drillHtml, toolbarScripts);
      await p.waitForSelector('#dbar > .toolbar-more', { state: 'attached' });
      await configure({ toolbar: { 'back-from': 'Zurueck von {name}' } });
      await p.click('#dbar > .toolbar-more > .menu-btn');
      await p.waitForSelector('#dbar > .toolbar-more > .menu-panel:popover-open');
      const drilled = await ev(() => {
        const panel = document.querySelector('#dbar > .toolbar-more > .menu-panel');
        const findBtn = re => Array.from(panel.querySelectorAll('button')).find(b => re.test(b.textContent));
        const b1 = findBtn(/OuterMenu/);
        if (!b1) return { step: 'no-outer', text: panel.textContent };
        b1.click();
        const backBefore = panel.querySelector('.menubar-back') && panel.querySelector('.menubar-back').getAttribute('aria-label');
        pudlText.configure({ toolbar: { 'back-from': 'Retour de {name}' } });
        const backAfter = panel.querySelector('.menubar-back') && panel.querySelector('.menubar-back').getAttribute('aria-label');
        const backBtn = panel.querySelector('.menubar-back');
        if (backBtn) backBtn.click();
        const returnedToTop = !panel.querySelector('.menubar-back') && /OuterMenu/.test(panel.textContent);
        return { backBefore, backAfter, returnedToTop };
      });
      check('drilled toolbar submenu redraws back-from live while open and returns cleanly on Back',
        drilled.backBefore === 'Zurueck von OuterMenu' && drilled.backAfter === 'Retour de OuterMenu' && drilled.returnedToTop, drilled);
      /* Disconnect cleanup: retain observable More button and confirm it stops redrawing and throws nothing. */
      const moreBeforeDisconnect = await ev(() => {
        window.__retainedMore = document.querySelector('#dbar > .toolbar-more > .menu-btn');
        return window.__retainedMore && window.__retainedMore.getAttribute('aria-label');
      });
      await ev(() => pudlToolbar.disconnect(document.getElementById('dwrap')));
      const errBefore = errors.length;
      await configure({ toolbar: { more: 'AfterDisconnect' } });
      const moreAfterDisconnect = await ev(() => window.__retainedMore && window.__retainedMore.getAttribute('aria-label'));
      check('pudlToolbar.disconnect stops redrawing the retained More button and throws nothing on text changes',
        errors.length === errBefore && moreBeforeDisconnect && moreAfterDisconnect === moreBeforeDisconnect && moreAfterDisconnect !== 'AfterDisconnect',
        { moreBeforeDisconnect, moreAfterDisconnect, errs: errors.slice(errBefore) });
      await resize(p, { width: 1000, height: 640 });
    });

    /* ---- Menu: empty, open edit context menu, row actions, translated error vs host error */
    await test('menu empty, open edit menu, row actions and error display', async () => {
      const html = '<div id="host" data-menu-empty="Legacy Empty" data-menu-text-empty="Std Empty">' +
        '<span class="menu"><button class="btn menu-btn" id="mb" type="button" popovertarget="mp">Menu</button>' +
        '<div class="menu-panel" id="mp" popover><input class="md-filter" id="mf" type="search"><button class="menu-action" type="button">Alpha</button></div></span>' +
        '<button class="icon-btn" id="ra-empty" data-row-actions type="button"></button>' +
        '<button class="icon-btn" id="ra-auth" data-row-actions aria-label="Row Options" type="button"></button>' +
        '<input id="ed-text" type="text" value="Hello world">' +
        '<input id="ed-email" type="email" value="a@b.example">' +
        '</div>';
      await load(html, ['toast', 'menu']);
      await p.waitForFunction(() => window.pudlMenu && document.getElementById('ra-empty').getAttribute('aria-label') === 'Actions');
      check('empty data-row-actions gets Actions and authored one keeps its name',
        await ev(() => document.getElementById('ra-empty').getAttribute('aria-label') === 'Actions' && document.getElementById('ra-auth').getAttribute('aria-label') === 'Row Options'));
      await configure({ menu: { actions: 'Aktionen', empty: 'Keine Treffer.' } });
      check('row-actions fallback updates live while authored name stays intact',
        await ev(() => document.getElementById('ra-empty').getAttribute('aria-label') === 'Aktionen' && document.getElementById('ra-auth').getAttribute('aria-label') === 'Row Options'));
      /* Open filtered menu -> empty message uses data-menu-empty over data-menu-text-empty & table, and updates live when legacy removed. */
      await p.click('#mb');
      await p.waitForSelector('#mp:popover-open');
      await p.fill('#mf', 'zzzz');
      await p.waitForFunction(() => { const e = document.querySelector('#mp .menu-empty'); return e && !e.hidden; });
      const emp1 = await ev(() => document.querySelector('#mp .menu-empty').textContent);
      await ev(() => { document.getElementById('host').removeAttribute('data-menu-empty'); pudlText.refresh(); });
      const emp2 = await ev(() => document.querySelector('#mp .menu-empty').textContent);
      await ev(() => { document.getElementById('host').removeAttribute('data-menu-text-empty'); pudlText.refresh(); });
      const emp3 = await ev(() => document.querySelector('#mp .menu-empty').textContent);
      check('menu.empty honors data-menu-empty > data-menu-text-empty > configure and redraws while open',
        emp1 === 'Legacy Empty' && emp2 === 'Std Empty' && emp3 === 'Keine Treffer.', { emp1, emp2, emp3 });
      await ev(() => { const mp = document.getElementById('mp'); if (mp && mp.matches(':popover-open')) mp.hidePopover(); });
      /* Open editing context menu on email input (no selection positions -> edit-no-positions reason) with a host row carrying relabel(); redraw live while open. */
      await p.focus('#ed-email');
      await ev(() => {
        window.__hostRelabelCalled = false;
        const el = document.getElementById('ed-email');
        el.addEventListener('pudl:contextmenu', e => {
          e.detail.add({ label: 'Host Row', relabel: () => { window.__hostRelabelCalled = true; }, run: () => {} });
        }, { once: true });
        el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
      });
      await p.waitForSelector('.context-menu:popover-open .menubar-words');
      const editLive = await ev(() => {
        const panel = document.querySelector('.context-menu:popover-open');
        const rows = () => Array.from(panel.querySelectorAll('.menubar-words')).map(n => n.textContent.trim());
        const reason = () => { const d = panel.querySelector('.menubar-detail, .visually-hidden'); return d && d.textContent.trim(); };
        const before = { rows: rows(), reason: reason() };
        const firstBtn = panel.querySelector('button:not([disabled])');
        if (firstBtn) firstBtn.focus();
        const focusedBefore = document.activeElement;
        pudlText.configure({
          menu: {
            'edit-cut': 'Ausschneiden', 'edit-copy': 'Kopieren', 'edit-paste': 'Einfügen',
            'edit-select-all': 'Alles auswählen', 'edit-no-positions': 'Keine Auswahlpositionen verfügbar.'
          }
        });
        const after = { rows: rows(), reason: reason(), focusKept: document.activeElement === focusedBefore, hostRelabelCalled: window.__hostRelabelCalled };
        return { before, after };
      });
      check('open editing context menu redraws edit labels and no-positions reason in place, preserves focus and skips host row relabel',
        editLive.before.rows.includes('Select All') && editLive.before.rows.includes('Host Row') &&
        editLive.after.rows.includes('Ausschneiden') && editLive.after.rows.includes('Kopieren') &&
        editLive.after.rows.includes('Einfügen') && editLive.after.rows.includes('Alles auswählen') &&
        editLive.after.rows.includes('Host Row') && !editLive.after.hostRelabelCalled &&
        editLive.after.reason === 'Keine Auswahlpositionen verfügbar.' && editLive.after.focusKept, editLive);
      await ev(() => pudlMenu.closeContext());
      /* Translated PUDL-generated edit error toast while pudl:edit-error stays English, plus host-provided message unchanged (condition-based waits). */
      await ev(() => {
        window.__editErrs = [];
        document.addEventListener('pudl:edit-error', e => window.__editErrs.push(e.detail && e.detail.error && e.detail.error.message));
        pudlText.configure({ menu: { 'error-clipboard-text': 'Zwischenablage muss Text liefern.' } });
        pudlClipboard.setTransport({ readText: () => Promise.resolve(12345), writeText: () => Promise.resolve() });
        const t = document.getElementById('ed-text');
        t.focus(); t.setSelectionRange(0, 5);
        t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
        const panel = document.querySelector('.context-menu:popover-open');
        const pasteBtn = panel && Array.from(panel.querySelectorAll('button')).find(b => /Paste|Einfügen/.test(b.textContent));
        if (pasteBtn) pasteBtn.click();
      });
      await p.waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some(x => x.textContent.includes('Zwischenablage muss Text liefern.')));
      const translatedToast = await ev(() => Array.from(document.querySelectorAll('.toast')).map(x => x.textContent).join(' | '));
      await ev(() => {
        pudlClipboard.setTransport({ readText: () => Promise.reject(new Error('Host vault locked')), writeText: () => Promise.resolve() });
        const t = document.getElementById('ed-text');
        t.focus(); t.setSelectionRange(0, 5);
        t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
        const panel2 = document.querySelector('.context-menu:popover-open');
        const pasteBtn2 = panel2 && Array.from(panel2.querySelectorAll('button')).find(b => /Paste|Einfügen/.test(b.textContent));
        if (pasteBtn2) pasteBtn2.click();
      });
      await p.waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some(x => x.textContent.includes('Host vault locked')));
      const errCheck = await ev(() => {
        const allToasts = Array.from(document.querySelectorAll('.toast')).map(x => x.textContent).join(' | ');
        pudlClipboard.setTransport(null);
        return { allToasts, editErrs: window.__editErrs };
      });
      check('PUDL-generated edit error toast translates while Error.message stays English, and host error passes through unchanged',
        translatedToast.includes('Zwischenablage muss Text liefern.') &&
        errCheck.editErrs.some(m => /must return text/.test(m)) &&
        errCheck.allToasts.includes('Host vault locked'), { translatedToast, errCheck });
    });

    /* ---- Native fallback Application title & same-word host override - */
    await test('native application fallback title and native.update ownership', async () => {
      await load(nativeBody, ['menu', 'native']);
      await p.waitForFunction(() => window.pudlNative);
      const res = await ev(() => {
        const trig = () => document.querySelector('.native-window-menu .menu-btn').getAttribute('aria-label');
        const n1 = pudlNative.attach(document.getElementById('top'), { state: { fullscreen: false }, actions: { close() {} } });
        const defTrig = trig();
        pudlText.configure({ native: { application: 'Anwendung', menu: 'Fenstermenü' } });
        const cfgTrig = trig();
        /* Updating only non-title fields preserves PUDL fallback ownership. */
        n1.update({ state: { fullscreen: true } });
        pudlText.configure({ native: { application: 'Programm', menu: 'Fenstermenü' } });
        const afterStateOnly = trig();
        /* Explicitly supplying title equal to the current translated fallback retires PUDL ownership. */
        n1.update({ title: 'Programm' });
        pudlText.configure({ native: { application: 'Überschrieben', menu: 'Fenstermenü' } });
        const afterSameTranslated = trig();
        n1.destroy();
        /* Explicitly supplying literal "Application" also retires PUDL ownership. */
        pudlText.configure(null);
        const n2 = pudlNative.attach(document.getElementById('top'), { state: { fullscreen: false }, actions: { close() {} } });
        n2.update({ title: 'Application' });
        pudlText.configure({ native: { application: 'Anwendung', menu: 'Fenstermenü' } });
        const afterSameEnglish = trig();
        n2.destroy();
        /* Explicit attach title always wins. */
        const n3 = pudlNative.attach(document.getElementById('top'), { title: 'Real App', state: { fullscreen: false }, actions: { close() {} } });
        const realTrig = trig();
        n3.destroy();
        return { defTrig, cfgTrig, afterStateOnly, afterSameTranslated, afterSameEnglish, realTrig };
      });
      check('native.application supplies fallback, non-title update keeps ownership, same-word host title retires ownership, real title wins',
        res.defTrig === 'Application: Application window menu' &&
        res.cfgTrig === 'Anwendung: Fenstermenü' &&
        res.afterStateOnly === 'Programm: Fenstermenü' &&
        res.afterSameTranslated === 'Programm: Fenstermenü' &&
        res.afterSameEnglish === 'Application: Fenstermenü' &&
        res.realTrig === 'Real App: Fenstermenü', res);
    });

    /* ---- Combo and token field (including open searching & more notes) */
    await test('combo, token field, and open searching/more live refresh', async () => {
      const opts = Array.from({ length: 105 }, (_, i) => '<option value="v' + i + '">Item ' + i + '</option>').join('');
      const html = '<div id="host"><select class="form-select" id="c1" data-combo aria-label="Currency">' + opts + '</select>' +
        '<span class="combo" id="remote" data-combo-src="/tests/fixtures/i18n-combo-slow?q={q}"><input class="form-input" id="r-in" list="r-list" aria-label="Search remote"></span><datalist id="r-list"></datalist>' +
        '<span class="form-select-wrap"><select class="form-select" id="r-sel" data-combo data-combo-src="/tests/fixtures/i18n-combo-slow?q={q}" data-combo-text-searching="Legacy loading\u2026" aria-label="Search remote select"><option value="init">Initial</option></select></span>' +
        '<span class="combo" id="tok" data-combo-tokens><input class="form-input" value="Alpha, Beta" aria-label="Tags"></span></div>';
      let remoteFetches = 0, releaseRemote = null, waitFetchResolve = null;
      const expectFetch = () => new Promise((resolve, reject) => {
        const timer = setTimeout(() => { waitFetchResolve = null; reject(new Error('Timed out waiting for remote combo fetch')); }, 5000);
        waitFetchResolve = () => { clearTimeout(timer); waitFetchResolve = null; resolve(); };
      });
      await p.route(/i18n-combo-slow/, route => {
        remoteFetches++;
        releaseRemote = () => route.fulfill({ contentType: 'text/html', body: '<option value="ab-ok">AB OK</option>' });
        if (waitFetchResolve) waitFetchResolve();
      });
      try {
        await load(html, ['combo']);
        await p.waitForFunction(() => document.querySelector('.combo-open') && document.querySelector('.tokens .filter-chip-x'));
        const def = await ev(() => ({
          open: document.querySelector('.combo-open').getAttribute('aria-label'),
          rm: document.querySelector('.tokens .filter-chip-x').getAttribute('aria-label')
        }));
        await configure({ combo: { open: 'Vorschläge anzeigen', remove: '{v} entfernen', more: '{n} weitere Einträge.', searching: 'Suche läuft\u2026' } });
        const cfg = await ev(() => ({
          open: document.querySelector('.combo-open').getAttribute('aria-label'),
          rm: document.querySelector('.tokens .filter-chip-x').getAttribute('aria-label')
        }));
        await ev(() => { document.getElementById('host').setAttribute('data-combo-text-open', 'Vorfahre öffnen'); pudlText.refresh(); });
        const anc = await ev(() => document.querySelector('.combo-open').getAttribute('aria-label'));
        check('combo opener and token remove button keep English defaults, update live and honor ancestor attribute',
          def.open === 'Show the suggestions' && def.rm === 'Remove Alpha' &&
          cfg.open === 'Vorschläge anzeigen' && cfg.rm === 'Alpha entfernen' && anc === 'Vorfahre öffnen', { def, cfg, anc });
        /* Open local combo (>LIMIT) to inspect open "more" note live refresh and exact English reset. */
        await p.click('.combo-open');
        await p.waitForSelector('.combo-list:popover-open .combo-note');
        const moreDe = await ev(() => document.querySelector('.combo-list:popover-open .combo-note').textContent.trim());
        await configure(null);
        const moreEn = await ev(() => document.querySelector('.combo-list:popover-open .combo-note').textContent.trim());
        await p.keyboard.press('Escape');
        check('open combo more note redraws live and resets to exact English on configure(null)',
          /^\d+ weitere Einträge\.$/.test(moreDe) && /^\d+ more; type to narrow them\.$/.test(moreEn), { moreDe, moreEn });
        /* Trigger stalled remote combo search: verify exact default "Searching…" (single U+2026) visible during pending query,
           legacy attribute and registry precedence, live language change, and reset to exact default without extra requests. */
        const noteState = inputSelector => ev(sel => {
          const input = document.querySelector(sel);
          const panel = input && document.getElementById(input.getAttribute('aria-controls'));
          const note = panel && panel.querySelector('.combo-note');
          const rect = note && note.getBoundingClientRect();
          const style = note && getComputedStyle(note);
          const text = note ? note.textContent : null;
          return {
            open: !!(panel && panel.matches(':popover-open')),
            visible: !!(rect && rect.width > 0 && rect.height > 0 && style && style.display !== 'none' && style.visibility !== 'hidden'),
            text,
            codePoints: text ? Array.from(text).map(ch => ch.codePointAt(0)) : []
          };
        }, inputSelector);
        const firstFetch = expectFetch();
        await p.click('#r-in');
        await p.keyboard.type('ab');
        await Promise.all([
          firstFetch,
          p.waitForFunction(() => {
            const panel = document.getElementById(document.getElementById('r-in').getAttribute('aria-controls'));
            return !!(panel && panel.matches(':popover-open') && panel.querySelector('.combo-note'));
          })
        ]);
        const searchDefault = await noteState('#r-in');
        const fetchesBefore = remoteFetches;
        await configure({ combo: { searching: 'Suche läuft\u2026' } });
        const searchDe = await noteState('#r-in');
        await ev(() => { document.getElementById('host').setAttribute('data-combo-text-searching', 'Ancestor searching\u2026'); pudlText.refresh(); });
        const searchAncestor = await noteState('#r-in');
        await ev(() => { document.getElementById('remote').setAttribute('data-combo-text-searching', 'Host searching\u2026'); pudlText.refresh(); });
        const searchHost = await noteState('#r-in');
        await ev(() => { document.getElementById('remote').setAttribute('data-combo-text-searching', ''); pudlText.refresh(); });
        const searchEmptyHost = await noteState('#r-in');
        await ev(() => {
          document.getElementById('remote').removeAttribute('data-combo-text-searching');
          document.getElementById('host').removeAttribute('data-combo-text-searching');
          pudlText.refresh();
        });
        const searchRegistryRestored = await noteState('#r-in');
        await configure(null);
        const searchReset = await noteState('#r-in');
        const fetchesAfter = remoteFetches;
        if (releaseRemote) { const r = releaseRemote; releaseRemote = null; await r(); }
        await p.waitForFunction(() => {
          const panel = document.getElementById(document.getElementById('r-in').getAttribute('aria-controls'));
          return !!(panel && panel.matches(':popover-open') && !panel.querySelector('.combo-note') && panel.querySelector('.combo-row'));
        });
        const resolvedRemote = await ev(() => {
          const panel = document.getElementById(document.getElementById('r-in').getAttribute('aria-controls'));
          return {
            open: !!(panel && panel.matches(':popover-open')),
            hasNote: !!(panel && panel.querySelector('.combo-note')),
            rowText: panel && panel.querySelector('.combo-row') && panel.querySelector('.combo-row').textContent.trim()
          };
        });
        await p.keyboard.press('Escape');
        check('open combo searching note shows exact Searching… default during pending query, honors attribute/registry precedence, updates live, resets without extra requests, and resolves cleanly',
          fetchesBefore === 1 && fetchesAfter === 1 && remoteFetches === 1 &&
          searchDefault.open && searchDefault.visible && searchDefault.text === 'Searching\u2026' &&
          searchDe.open && searchDe.visible && searchDe.text === 'Suche läuft\u2026' &&
          searchAncestor.text === 'Ancestor searching\u2026' &&
          searchHost.text === 'Host searching\u2026' &&
          searchEmptyHost.text === 'Ancestor searching\u2026' &&
          searchRegistryRestored.text === 'Suche läuft\u2026' &&
          searchReset.open && searchReset.visible && searchReset.text === 'Searching\u2026' &&
          resolvedRemote.open && !resolvedRemote.hasNote && /ab-ok/i.test(resolvedRemote.rowText || ''),
          { fetchesBefore, fetchesAfter, remoteFetches, searchDefault, searchDe, searchAncestor, searchHost, searchEmptyHost, searchRegistryRestored, searchReset, resolvedRemote });
        /* Searchable select carrying initial data-combo-text-searching beats active registry on first render, then follows registry and exact default on removal/reset without a second request. */
        await configure({ combo: { searching: 'Registry searching\u2026' } });
        const selInputSelector = '#r-sel-combo';
        const secondFetch = expectFetch();
        await p.click(selInputSelector);
        await p.fill(selInputSelector, '');
        await p.keyboard.type('ab');
        await Promise.all([
          secondFetch,
          p.waitForFunction(sel => {
            const input = document.querySelector(sel);
            const panel = input && document.getElementById(input.getAttribute('aria-controls'));
            return !!(panel && panel.matches(':popover-open') && panel.querySelector('.combo-note'));
          }, selInputSelector)
        ]);
        const selLegacyInit = await noteState(selInputSelector);
        const selFetchesBefore = remoteFetches;
        await ev(() => { document.getElementById('r-sel').removeAttribute('data-combo-text-searching'); pudlText.refresh(); });
        const selRegistry = await noteState(selInputSelector);
        await configure(null);
        const selDefault = await noteState(selInputSelector);
        const selFetchesAfter = remoteFetches;
        if (releaseRemote) { const r = releaseRemote; releaseRemote = null; await r(); }
        await p.waitForFunction(sel => {
          const input = document.querySelector(sel);
          const panel = input && document.getElementById(input.getAttribute('aria-controls'));
          return !!(panel && panel.matches(':popover-open') && !panel.querySelector('.combo-note') && panel.querySelector('.combo-row'));
        }, selInputSelector);
        const selResolved = await ev(sel => {
          const input = document.querySelector(sel);
          const panel = input && document.getElementById(input.getAttribute('aria-controls'));
          return {
            open: !!(panel && panel.matches(':popover-open')),
            hasNote: !!(panel && panel.querySelector('.combo-note')),
            rowText: panel && panel.querySelector('.combo-row') && panel.querySelector('.combo-row').textContent.trim()
          };
        }, selInputSelector);
        await p.keyboard.press('Escape');
        check('searchable select data-combo-text-searching beats active registry on initial pending query, falls back cleanly without extra requests, and resolves to an option',
          selFetchesBefore === 2 && selFetchesAfter === 2 && remoteFetches === 2 &&
          selLegacyInit.open && selLegacyInit.visible && selLegacyInit.text === 'Legacy loading\u2026' &&
          selRegistry.text === 'Registry searching\u2026' &&
          selDefault.text === 'Searching\u2026' &&
          selResolved.open && !selResolved.hasNote && /AB OK/.test(selResolved.rowText || ''),
          { selFetchesBefore, selFetchesAfter, remoteFetches, selLegacyInit, selRegistry, selDefault, selResolved });
      } finally {
        if (releaseRemote) { const r = releaseRemote; releaseRemote = null; await r().catch(() => {}); }
        await p.unroute(/i18n-combo-slow/);
      }
    });

    /* ---- Applet scope: split into independent checks so no failure suppresses later checks */
    await test('applet ask dialog live refresh and English machine catalog descriptors', async () => {
      await p.goto(ROOT + '/samples/commands.html');
      await p.waitForSelector('.applet-toolbars .toolbar [data-command="bold"] .glyph');
      /* Open ask dialog and reword live while open, keeping typed text, host labels and raw {action}/{kind}. */
      const askPromise = p.evaluate(() => pudlApplets.run('sample.notes/ask-title@1', { suggestion: 'Groceries' }, { grant: ['attention.request'], owner: { kind: 'agent', id: 'verify' } }).catch(e => ({ err: e.message })));
      await p.waitForSelector('dialog.applet-ask[open]');
      await p.fill('dialog.applet-ask[open] textarea', 'My typed draft');
      const before = await ev(() => {
        const d = document.querySelector('dialog.applet-ask[open]');
        return {
          title: d.querySelector('.dialog-title') && d.querySelector('.dialog-title').textContent.trim(),
          by: d.querySelector('[data-ask="by"]').textContent.trim(),
          cancel: d.querySelector('[data-ask="cancel"]').textContent.trim(),
          answer: d.querySelector('[data-ask="answer"]').textContent.trim()
        };
      });
      await configure({
        applet: {
          'ask-choose': 'Auswählen…',
          'ask-by-for': 'Angefragt von {action} für {kind}.',
          'ask-decline': 'Nicht antworten',
          'ask-answer': 'Antworten'
        }
      });
      const after = await ev(() => {
        const d = document.querySelector('dialog.applet-ask[open]');
        return {
          title: d.querySelector('.dialog-title') && d.querySelector('.dialog-title').textContent.trim(),
          by: d.querySelector('[data-ask="by"]').textContent.trim(),
          cancel: d.querySelector('[data-ask="cancel"]').textContent.trim(),
          answer: d.querySelector('[data-ask="answer"]').textContent.trim(),
          typed: d.querySelector('textarea').value
        };
      });
      await p.click('dialog.applet-ask[open] [data-ask="cancel"]');
      await askPromise;
      const cat = await ev(async () => {
        const c = await pudlApplets.catalog();
        const notes = c.find(m => m.id === 'notes');
        return notes && notes.actions && notes.actions[0];
      });
      check('open ask dialog redraws live while keeping typed text, host title and raw identifiers',
        before.by === 'Asked by sample.notes/ask-title@1 for agent.' &&
        before.cancel === "Don't Answer" && before.answer === 'Answer' &&
        after.by === 'Angefragt von sample.notes/ask-title@1 für agent.' &&
        after.cancel === 'Nicht antworten' && after.answer === 'Antworten' &&
        after.title === before.title && after.typed === 'My typed draft', { before, after });
      check('machine-facing catalog action descriptors stay English after configure',
        !!cat && /Open-note in notes/i.test(cat.title) && /Asks notes to open-note/i.test(cat.description), cat);
    });

    await test('applet app-action toast failure wrappers, literal braces and English rejections', async () => {
      await p.goto(ROOT + '/samples/commands.html');
      await p.waitForSelector('.applet-toolbars .toolbar [data-command="bold"] .glyph');
      /* App-action failure displayed in toast:
         1) Detail-only translation with default English outer wrapper (error-unanswered without error-cancelled).
         2) Translated outer wrapper wrapping a host error containing literal {action}/{detail} braces (never substituted).
         3) Programmatic rejections stay English. */
      await p.addScriptTag({ url: ROOT + '/dist/pudl-toast.js' });
      await p.waitForFunction(() => typeof window.pudlToast === 'function');
      const manifestRoute = /i18n-host-fail\.json(\?|$)/;
      const moduleRoute = /i18n-host-fail\.js(\?|$)/;
      await p.route(manifestRoute, route => route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'host.fail', version: '1.0.0', apiVersion: 1, title: 'Host Fail',
          description: 'Synthetic host failure manifest for i18n verification.',
          module: 'i18n-host-fail.js',
          actions: [{
            ref: 'host.fail/boom@1', title: 'Boom', description: 'Throws a host error.',
            inputSchema: { type: 'object', additionalProperties: false, properties: {} },
            outputSchema: { type: 'object', additionalProperties: false, properties: {} },
            capabilities: [], replay: 'once'
          }]
        })
      }));
      await p.route(moduleRoute, route => route.fulfill({
        contentType: 'application/javascript',
        body: 'window.pudlApplets.provide("host.fail", { "boom@1": function () { throw new Error("Host quota {action} {detail} exceeded"); } });'
      }));
      try {
        /* 1) Detail-only translation with default English outer wrapper via cancelling ask-title@1. */
        const progCancelPromise = p.evaluate(() => pudlApplets.run('sample.notes/ask-title@1', { suggestion: 'X' }, { grant: ['attention.request'] }).then(() => '', e => e.message));
        await p.waitForSelector('dialog.applet-ask[open]');
        await p.click('dialog.applet-ask[open] [data-ask="cancel"]');
        const progCancelMsg = await progCancelPromise;
        await configure({ applet: { 'error-unanswered': 'Frage nicht beantwortet' } });
        await ev(() => {
          pudlToast('Run cancel detail-only', {
            sticky: true,
            action: { label: 'RunDetailOnly', run: () => pudlApplets.run('sample.notes/ask-title@1', { suggestion: 'Y' }, { grant: ['attention.request'] }) }
          });
          Array.from(document.querySelectorAll('.toast .toast-action')).find(b => b.textContent.trim() === 'RunDetailOnly').click();
        });
        await p.waitForSelector('dialog.applet-ask[open]');
        await p.click('dialog.applet-ask[open] [data-ask="cancel"]');
        await p.waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some(t => t.textContent.includes('Frage nicht beantwortet')));
        const toastDetailOnly = await ev(() => Array.from(document.querySelectorAll('.toast')).map(t => t.textContent).join(' | '));
        /* 2) Translated outer wrapper + host handler error containing literal {action}/{detail} braces. */
        await ev(() => {
          pudlApplets.define('host-fail-mod', { src: '/tests/fixtures/i18n-host-fail.js', actions: '/tests/fixtures/i18n-host-fail.json' });
        });
        const hostCheck = await ev(async () => {
          const problems = await pudlApplets.problems();
          let msg = '';
          try { await pudlApplets.run('host.fail/boom@1', {}); } catch (e) { msg = e.message; }
          return { problems, msg };
        });
        check('synthetic host.fail action registers without manifest problems and keeps programmatic rejection English',
          hostCheck.problems.length === 0 && hostCheck.msg === 'host.fail/boom@1 failed: Host quota {action} {detail} exceeded',
          hostCheck);
        if (hostCheck.problems.length || hostCheck.msg !== 'host.fail/boom@1 failed: Host quota {action} {detail} exceeded') return;
        const hostProgMsg = hostCheck.msg;
        await configure({ applet: { 'error-failed': '{action} fehlgeschlagen: {detail}' } });
        await ev(() => {
          pudlToast('Run host fail', {
            sticky: true,
            action: { label: 'RunHostFail', run: () => pudlApplets.run('host.fail/boom@1', {}) }
          });
          Array.from(document.querySelectorAll('.toast .toast-action')).find(b => b.textContent.trim() === 'RunHostFail').click();
        });
        await p.waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some(t => t.textContent.includes('fehlgeschlagen:')));
        const toastHost = await ev(() => Array.from(document.querySelectorAll('.toast')).map(t => t.textContent).join(' | '));
        check('app-action toast failure handles detail-only default wrapper, translated wrapper, literal braces in host message, and keeps rejections English',
          progCancelMsg === 'sample.notes/ask-title@1 was cancelled: the question was not answered' &&
          hostProgMsg === 'host.fail/boom@1 failed: Host quota {action} {detail} exceeded' &&
          toastDetailOnly.includes('sample.notes/ask-title@1 was cancelled: Frage nicht beantwortet') &&
          toastHost.includes('host.fail/boom@1 fehlgeschlagen: Host quota {action} {detail} exceeded'),
          { progCancelMsg, hostProgMsg, toastDetailOnly, toastHost });
      } finally {
        await p.unroute(manifestRoute);
        await p.unroute(moduleRoute);
      }
    });

    await test('real parked applet loading line and open no-commands menu live refresh', async () => {
      /* Real parked applet waiting line (.loading.applet-waiting) & real open no-commands menu live redraw without starting or touching host content. */
      await load('<div id="ahost"></div>', ['menu', 'applets']);
      await p.waitForFunction(() => window.pudlApplets && typeof window.pudlApplets.boot === 'function');
      await ev(() => {
        window.pudlWindows = { seen: function () { return false; } };
        window.__parkedInit = 0;
        pudlApplets.register('parked-mod', { init: function () { window.__parkedInit++; } });
        pudlApplets.register('empty-cmd-mod', { init: function (el) { el.textContent = 'Host Body'; return { commands: function () { return []; } }; } });
        const host = document.getElementById('ahost');
        host.innerHTML = '<div class="win" data-win="bg"><div id="m-wait" data-applet="parked-mod" data-applet-start="seen"></div></div><div id="m-empty" data-applet="empty-cmd-mod"></div>';
        pudlApplets.boot(host);
      });
      await p.waitForFunction(() => document.querySelector('.applet-waiting') && document.querySelector('.applet-commands .menu-btn'));
      const waitBefore = await ev(() => document.querySelector('.applet-waiting').textContent.trim());
      await p.click('.applet-commands .menu-btn');
      await p.waitForSelector('.applet-commands .menu-panel:popover-open .menu-empty');
      const cmdBefore = await ev(() => ({
        btn: document.querySelector('.applet-commands .menu-btn').textContent.trim(),
        empty: document.querySelector('.applet-commands .menu-panel:popover-open .menu-empty').textContent.trim()
      }));
      await configure({ applet: { loading: 'Wird geladen…', commands: 'Befehle', 'no-commands': 'Gerade keine Befehle' } });
      const liveApplet = await ev(() => ({
        waiting: document.querySelector('.applet-waiting').textContent.trim(),
        btn: document.querySelector('.applet-commands .menu-btn').textContent.trim(),
        empty: document.querySelector('.applet-commands .menu-panel:popover-open .menu-empty').textContent.trim(),
        hostBody: document.getElementById('m-empty').textContent,
        parkedInit: window.__parkedInit
      }));
      check('real parked applet loading line and already-open no-commands menu refresh live without starting parked applet or touching host content',
        waitBefore === 'Loading…' && cmdBefore.btn === 'Commands' && cmdBefore.empty === 'No commands just now' &&
        liveApplet.waiting === 'Wird geladen…' && liveApplet.btn === 'Befehle' && liveApplet.empty === 'Gerade keine Befehle' &&
        liveApplet.hostBody.includes('Host Body') && liveApplet.parkedInit === 0,
        { waitBefore, cmdBefore, liveApplet });
    });

    /* ---- Notes (pudl-annotations.js) -------------------------------- */
    await test('notes scope and legacy precedence', async () => {
      await p.goto(ROOT + '/samples/annotations.html');
      await p.waitForFunction(() => window.pudlAnnotations && document.querySelector('.note-marker') && document.querySelector('.note-back'));
      await ev(() => document.getElementById('note-two').setAttribute('data-note-label', 'Authored Note Label'));
      await ev(() => pudlText.refresh());
      const def = await ev(() => ({
        m1: document.querySelectorAll('.note-marker')[0].getAttribute('aria-label'),
        m2: document.querySelectorAll('.note-marker')[1].getAttribute('aria-label'),
        back: document.querySelector('.note-back').textContent.trim()
      }));
      await configure({ notes: { note: 'Anmerkung {n}', back: 'Textstelle zeigen' } });
      const cfg = await ev(() => ({
        m1: document.querySelectorAll('.note-marker')[0].getAttribute('aria-label'),
        m2: document.querySelectorAll('.note-marker')[1].getAttribute('aria-label'),
        back: document.querySelector('.note-back').textContent.trim()
      }));
      await ev(() => { document.getElementById('article').setAttribute('data-notes-back-text', 'Legacy Zurueck'); pudlText.refresh(); });
      const leg = await ev(() => document.querySelector('.note-back').textContent.trim());
      check('notes marker and back button translate live while preserving data-note-label and data-notes-back-text precedence',
        def.m1 === 'Note 1' && def.m2 === 'Authored Note Label' && def.back === 'Show passage' &&
        cfg.m1 === 'Anmerkung 1' && cfg.m2 === 'Authored Note Label' && cfg.back === 'Textstelle zeigen' &&
        leg === 'Legacy Zurueck', { def, cfg, leg });
    });

    /* ---- md, split, code, toast ------------------------------------- */
    await test('md and split live redraw without spurious events', async () => {
      const html = '<div class="md-layout" id="md1" data-md-persistent style="width:900px;height:300px"><div class="md-body">' +
        '<aside class="md-sidebar" id="mds" style="width:240px">Side</aside><div class="md-resize" id="mdh"></div><main class="md-detail">Main</main></div></div>' +
        '<div class="md-layout" id="md2" style="width:900px;height:200px"><div class="md-body"><aside class="md-sidebar" id="mds2" style="width:220px">Side2</aside>' +
        '<div class="md-resize" id="mdh2" aria-label="Host Divider" data-md-valuetext="Host {n}px"></div><main class="md-detail">Main2</main></div></div>' +
        '<div class="split" id="sp1" style="width:600px;height:150px"><div class="split-pane">A</div><div class="split-handle" id="sph1" aria-label="Split"></div><div class="split-pane">B</div></div>' +
        '<div class="split" id="sp2" style="width:600px;height:150px"><div class="split-pane">A</div><div class="split-handle" id="sph2" aria-label="Split2" data-split-valuetext="Custom {n}px"></div><div class="split-pane">B</div></div>';
      await load(html, ['md', 'split']);
      await p.waitForFunction(() => document.getElementById('mdh').getAttribute('aria-label') === 'Sidebar' && document.getElementById('sph1').hasAttribute('aria-valuetext'));
      await ev(() => {
        window.__spurious = 0;
        ['pudl:md-resize', 'pudl:md-collapse', 'pudl:split'].forEach(evName => document.addEventListener(evName, () => { window.__spurious++; }));
      });
      await configure({ md: { sidebar: 'Seitenleiste', resize: 'Breite aendern', valuetext: '{n} Pixel breit', collapsed: 'Eingeklappt' }, split: { valuetext: '{n} Pixel' } });
      const res = await ev(() => ({
        h1Aria: document.getElementById('mdh').getAttribute('aria-label'),
        h1Vt: document.getElementById('mdh').getAttribute('aria-valuetext'),
        h2Aria: document.getElementById('mdh2').getAttribute('aria-label'),
        h2Vt: document.getElementById('mdh2').getAttribute('aria-valuetext'),
        sp1Vt: document.getElementById('sph1').getAttribute('aria-valuetext'),
        sp2Vt: document.getElementById('sph2').getAttribute('aria-valuetext'),
        spurious: window.__spurious
      }));
      check('md and split update generated labels and valuetext live while preserving authored overrides and firing no resize events',
        res.h1Aria === 'Seitenleiste' && /Pixel breit$/.test(res.h1Vt) &&
        res.h2Aria === 'Host Divider' && /^Host \d+px$/.test(res.h2Vt) &&
        /Pixel$/.test(res.sp1Vt) && /^Custom \d+px$/.test(res.sp2Vt) && res.spurious === 0, res);
    });

    await test('code scope, pudlCode.words precedence and no duplicate listeners', async () => {
      const html = '<div id="cwrap"><pre data-code-actions data-filename="demo.js"><code class="language-js">const x = 1;</code></pre></div>';
      await load(html, ['code']);
      await p.waitForSelector('.code-head [data-code-copy]');
      const def = await ev(() => ({
        copy: document.querySelector('[data-code-copy]').getAttribute('aria-label'),
        dl: document.querySelector('[data-code-download]').getAttribute('aria-label')
      }));
      await configure({ code: { copy: 'Code kopieren', download: 'Code herunterladen', copied: 'Kopiert' } });
      const cfg = await ev(() => ({
        copy: document.querySelector('[data-code-copy]').getAttribute('aria-label'),
        dl: document.querySelector('[data-code-download]').getAttribute('aria-label')
      }));
      /* Mutated pudlCode.words beats configure(). */
      await ev(() => { pudlCode.words.copy = 'Legacy Copy'; pudlText.refresh(); });
      const leg = await ev(() => ({
        copy: document.querySelector('[data-code-copy]').getAttribute('aria-label'),
        dl: document.querySelector('[data-code-download]').getAttribute('aria-label')
      }));
      /* Re-enhancing does not duplicate listeners or repeat spoken copy status on text change. */
      const statusCheck = await ev(() => {
        pudlCode.enhance(document.getElementById('cwrap'));
        const live = document.querySelector('.code-block .visually-hidden[aria-live], .code-block [role="status"]');
        const beforeLive = live ? live.textContent : '';
        pudlText.configure({ code: { copied: 'Neu kopiert', download: 'Herunterladen 2' } });
        return { beforeLive, afterLive: live ? live.textContent : '', dl: document.querySelector('[data-code-download]').getAttribute('aria-label') };
      });
      check('code buttons translate live, mutated pudlCode.words wins, and language change does not repeat spoken status',
        def.copy === 'Copy code' && def.dl === 'Download code' &&
        cfg.copy === 'Code kopieren' && cfg.dl === 'Code herunterladen' &&
        leg.copy === 'Legacy Copy' && leg.dl === 'Code herunterladen' &&
        statusCheck.dl === 'Herunterladen 2' && statusCheck.afterLive === statusCheck.beforeLive, { def, cfg, leg, statusCheck });
    });

    await test('toast dismiss, dialog toast-region, authored dismiss and commands scope', async () => {
      const html = '<div class="toast-region" id="tr"></div>' +
        '<div class="toast-region" id="tr-leg" data-toast-close-label="Legacy Close"><div class="toast"><button class="toast-close" id="auth-close" aria-label="Keep Authored"></button></div></div>' +
        '<dialog id="tdlg"><p>In dialog</p></dialog>';
      await load(html, ['commands', 'toast']);
      await p.waitForFunction(() => window.pudlToast && window.pudlCommands);
      const tRes1 = await ev(() => {
        pudlToast('Hello', { sticky: true });
        const b = document.querySelector('#tr .toast-close');
        const defLabel = b && b.getAttribute('aria-label');
        pudlText.configure({ toast: { dismiss: 'Schliessen' }, commands: { missing: 'Befehl {id} fehlt' } });
        const cfgLabel = b && b.getAttribute('aria-label');
        const authLabel = document.getElementById('auth-close').getAttribute('aria-label');
        const dlg = document.getElementById('tdlg');
        dlg.showModal();
        pudlToast('Inside dialog', { sticky: true });
        return { defLabel, cfgLabel, authLabel };
      });
      await p.waitForSelector('#tdlg .toast-close');
      const tRes2 = await ev(async () => {
        const dlg = document.getElementById('tdlg');
        const dlgBtn = dlg.querySelector('.toast-close');
        const dlgLabel1 = dlgBtn && dlgBtn.getAttribute('aria-label');
        pudlText.configure({ toast: { dismiss: 'Zumachen' }, commands: { missing: 'Befehl {id} fehlt' } });
        const dlgLabel2 = dlgBtn && dlgBtn.getAttribute('aria-label');
        dlg.close();
        /* Dynamic disabled reason getter is read once (not twice) when command runs. */
        let reasonReads = 0;
        pudlCommands.register(document.body, [{
          id: 'verify.disabled.once',
          label: 'Disabled Once',
          disabled: true,
          reason: () => { reasonReads++; return 'Host dynamic reason'; },
          run: () => {}
        }]);
        let disabledErr = '';
        try { await pudlCommands.run('verify.disabled.once'); } catch (e) { disabledErr = e.message; }
        pudlToast('Run missing', { sticky: true, action: { label: 'Go', run: 'no.such.cmd' } });
        Array.from(document.querySelectorAll('#tr .toast button')).find(x => x.textContent.trim() === 'Go').click();
        return { dlgLabel1, dlgLabel2, reasonReads, disabledErr };
      });
      await p.waitForFunction(() => Array.from(document.querySelectorAll('#tr .toast')).some(x => x.textContent.includes('Befehl no.such.cmd fehlt')));
      const toastsAfter = await ev(() => Array.from(document.querySelectorAll('#tr .toast')).map(x => x.textContent).join(' | '));
      check('toast dismiss translates live in page and dialog, preserves authored dismiss, translates commands.missing and reads disabled reason once',
        tRes1.defLabel === 'Dismiss' && tRes1.cfgLabel === 'Schliessen' && tRes1.authLabel === 'Keep Authored' &&
        tRes2.dlgLabel1 === 'Schliessen' && tRes2.dlgLabel2 === 'Zumachen' &&
        toastsAfter.includes('Befehl no.such.cmd fehlt') &&
        tRes2.reasonReads === 1 && tRes2.disabledErr === 'Host dynamic reason', { tRes1, tRes2, toastsAfter });
    });

    /* ---- Fields lookup order & Date open calendar + validation hint live refresh */
    await test('fields precedence, open date picker and date validation hint live refresh', async () => {
      await load('<div id="host"><span class="password-field"><input class="form-input" type="password" id="pw" value="x" autocomplete="current-password"></span><span class="number-field"><input class="form-input" type="number" id="n" value="3"></span><input class="form-input" type="date" id="d" value="2026-10-22" min="2026-10-01" data-date aria-label="Due"></div>', ['menu', 'fields', 'date']);
      await p.waitForFunction(() => document.querySelector('.password-toggle') && document.querySelector('.number-increase') && document.querySelector('.combo-open'));
      /* Fields scope order: specific number/password > fields['number-'+k] > fields[k]. */
      await configure({ fields: { increase: 'PlainIncrease', 'number-increase': 'PrefixedIncrease', 'number-decrease': 'PrefixedDecrease' } });
      const f1 = await ev(() => ({ up: document.querySelector('.number-increase').ariaLabel, down: document.querySelector('.number-decrease').ariaLabel }));
      await configure({ number: { increase: 'SpecificIncrease' }, fields: { increase: 'PlainIncrease', 'number-increase': 'PrefixedIncrease', decrease: 'PlainDecrease' } });
      const f2 = await ev(() => ({ up: document.querySelector('.number-increase').ariaLabel, down: document.querySelector('.number-decrease').ariaLabel }));
      /* Password hide text updates live while aria-label stays show-label (toggle button pattern). */
      await p.click('.password-toggle');
      await configure({ password: { hide: 'Verbergen', 'show-label': 'Passwort anzeigen' } });
      const pw = await ev(() => ({ text: document.querySelector('.password-toggle').textContent.trim(), aria: document.querySelector('.password-toggle').ariaLabel }));
      check('fields honors specific scope > prefixed fields > plain fields and password hide word updates live',
        f1.up === 'PrefixedIncrease' && f1.down === 'PrefixedDecrease' && f2.up === 'SpecificIncrease' && f2.down === 'PlainDecrease' && pw.text === 'Verbergen' && pw.aria === 'Passwort anzeigen',
        { f1, f2, pw });
      /* Open date picker and live-update its internal buttons while open. */
      await p.click('.combo-open');
      await p.waitForSelector('.date-panel:popover-open');
      await configure({ date: { previous: 'Vorheriger Monat', next: 'Nächster Monat' } });
      const dBtns = await ev(() => Array.from(document.querySelectorAll('.date-panel:popover-open button[aria-label]')).map(b => b.getAttribute('aria-label')));
      check('open date picker redraws navigation buttons live',
        dBtns.includes('Vorheriger Monat') && dBtns.includes('Nächster Monat'), dBtns);
      await p.keyboard.press('Escape');
      /* Date validation hint updates live on language change. */
      await configure(null);
      const hintRes = await ev(() => {
        const textIn = document.querySelector('.date-field input.form-input:not([hidden]), input[aria-label="Due"]:not([hidden])');
        if (!textIn) return { missingInput: true };
        textIn.value = 'not-a-date';
        textIn.dispatchEvent(new Event('input', { bubbles: true }));
        const descId = (textIn.getAttribute('aria-describedby') || '').trim().split(/\s+/).pop();
        const hintEl = descId ? document.getElementById(descId) : null;
        const before = hintEl ? hintEl.textContent.trim() : '';
        pudlText.configure({ date: { unknown: 'Noch kein Datum' } });
        const after = hintEl ? hintEl.textContent.trim() : '';
        pudlText.configure(null);
        const back = hintEl ? hintEl.textContent.trim() : '';
        return { before, after, back };
      });
      check('date validation hint rewrites live on language change and restores on configure(null)',
        !hintRes.missingInput && /^Not a date yet/.test(hintRes.before) && /^Noch kein Datum/.test(hintRes.after) && hintRes.back === hintRes.before, hintRes);
    });

    /* ---- Long German geometry, exact translated labels, bidirectional switch, bevel palette & narrow 360px/520px */
    await test('long German geometry, exact translated labels, bidirectional switch, bevel palette and narrow viewports', async () => {
      const german = {
        win: {
          minimize: 'Fenster minimieren', maximize: 'Fenster maximieren', restore: 'Wiederherstellen',
          close: 'Fenster schließen', dock: 'Fenster andocken', 'dock-menu': 'Andocken',
          menu: 'Fensteroptionen', 'snap-menu': 'Ausrichten',
          'taskbar-windows': 'Geöffnete Fenster', 'taskbar-pinned': 'Angeheftete Einträge',
          'taskbar-arrange': 'Taskleiste anordnen', 'taskbar-apply': 'Übernehmen', 'taskbar-cancel': 'Abbrechen',
          'title-sep': ' · ', minimized: '{title} (minimiert)',
          status: 'Ausführliche Informationen', 'status-dismiss': 'Hinweis ausblenden', 'state-running': 'Wird ausgeführt'
        },
        menubar: { ribbon: 'Als Menüband anzeigen', 'ribbon-off': 'Menüband ausblenden', 'ribbon-tabs': 'Menüband-Registerkarten', 'open-launcher': 'Anwendungsstarter öffnen' },
        toolbar: { more: 'Weitere Aktionen', menus: 'Anwendungsmenüs', groups: { Actions: 'Ausführliche Aktionen', View: 'Ansichtsoptionen' } }
      };
      const french = {
        win: {
          minimize: 'Réduire la fenêtre', maximize: 'Agrandir la fenêtre', close: 'Fermer la fenêtre',
          menu: 'Menu de la fenêtre', status: 'État de la fenêtre', 'taskbar-windows': 'Fenêtres ouvertes'
        }
      };
      /* 1. v0.116.6 window title-detail spacing with real German + loaded bevel palette + custom close preservation + open window menu + bidirectional EN->DE->FR->EN. */
      await resize(p, { width: 1280, height: 720 });
      await p.goto(ROOT + '/tests/fixtures/window-title-detail-spacing.html');
      await p.waitForFunction(() => window.pudlWindows && document.querySelector('[data-win="feed"] .win-title-detail'));
      await settled(p);
      /* Give the plain window a genuine custom host close label while keeping feed's literal "Close" translatable. */
      await ev(() => {
        const customClose = document.querySelector('[data-win="plain"] [data-win-action="close"]');
        if (customClose) { customClose.setAttribute('aria-label', 'Discard Draft'); customClose.title = 'Discard Draft'; }
      });
      /* Load bevel stylesheet and wait for onload + verify actual --tb-bg token changed to bevel (#005858 light or #003f3f dark). */
      const bevelToken = await ev(async () => {
        document.documentElement.setAttribute('data-palette', 'bevel');
        await new Promise((resolve, reject) => {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = '../../dist/pudl-theme-bevel.css';
          link.onload = resolve;
          link.onerror = () => reject(new Error('bevel css failed'));
          document.head.appendChild(link);
        });
        return getComputedStyle(document.documentElement).getPropertyValue('--tb-bg').trim().toLowerCase();
      });
      await configure(german);
      await settled(p);
      const geom1280 = await ev(() => {
        const win = document.querySelector('[data-win="feed"]');
        const head = win.querySelector(':scope > .win-head');
        const title = head.querySelector(':scope > .win-title');
        const detail = head.querySelector(':scope > .win-title-detail');
        const chrome = head.querySelector(':scope > .win-chrome');
        const btns = Array.from(chrome.querySelectorAll('button')).filter(b => !b.hidden && b.getClientRects().length);
        const tr = title.getBoundingClientRect(), dr = detail.getBoundingClientRect();
        let overlap = false;
        for (let i = 1; i < btns.length; i++) if (btns[i - 1].getBoundingClientRect().right > btns[i].getBoundingClientRect().left + 0.5) overlap = true;
        const plainClose = document.querySelector('[data-win="plain"] [data-win-action="close"]');
        return {
          docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          headOverflow: head.scrollWidth > head.clientWidth + 1,
          detailRightOfTitle: dr.left >= tr.left && dr.right <= chrome.getBoundingClientRect().left + 1,
          overlap,
          hostTitleKept: title.textContent.trim() === 'Fixture Channel' && detail.textContent.trim() === 'Feed',
          menuAria: head.querySelector('[data-win-action="menu"]').getAttribute('aria-label'),
          minAria: head.querySelector('[data-win-action="minimize"]').getAttribute('aria-label'),
          maxAria: head.querySelector('[data-win-action="maximize"]').getAttribute('aria-label'),
          closeAria: head.querySelector('[data-win-action="close"]').getAttribute('aria-label'),
          customCloseKept: plainClose && plainClose.getAttribute('aria-label') === 'Discard Draft',
          palette: document.documentElement.getAttribute('data-palette')
        };
      });
      check('long German window titlebar with loaded bevel palette translates menu/min/max/stock-Close, keeps custom Close and host title, and stays contained',
        !geom1280.docOverflow && !geom1280.headOverflow && geom1280.detailRightOfTitle && !geom1280.overlap &&
        geom1280.hostTitleKept && geom1280.customCloseKept &&
        geom1280.menuAria === 'Fensteroptionen' && geom1280.minAria === 'Fenster minimieren' &&
        geom1280.maxAria === 'Fenster maximieren' && geom1280.closeAria === 'Fenster schließen' &&
        geom1280.palette === 'bevel' && (bevelToken === '#005858' || bevelToken === '#003f3f'),
        { bevelToken, geom1280 });
      /* Open window menu in German, verify containment & German labels, then live-switch DE -> FR -> EN while open (focus kept). */
      await p.click('[data-win="feed"] [data-win-action="menu"]');
      await p.waitForSelector('.win-menu:popover-open, .menu-panel:popover-open');
      const winMenuLive = await ev(() => {
        const panel = () => document.querySelector('.win-menu:popover-open, .menu-panel:popover-open');
        const p1 = panel(), r1 = p1 && p1.getBoundingClientRect();
        const deText = p1 ? p1.textContent.replace(/\s+/g, ' ').trim() : '';
        const containedDe = !!r1 && r1.left >= -1 && r1.top >= -1 && r1.right <= window.innerWidth + 1 && r1.bottom <= window.innerHeight + 1;
        const firstBtn = p1 && p1.querySelector('button:not([disabled])');
        if (firstBtn) firstBtn.focus();
        return { deText, containedDe };
      });
      await configure(french);
      await settled(p);
      const frState = await ev(() => {
        const panel = document.querySelector('.win-menu:popover-open, .menu-panel:popover-open');
        const head = document.querySelector('[data-win="feed"] > .win-head');
        return {
          openText: panel ? panel.textContent.replace(/\s+/g, ' ').trim() : '',
          focusInside: !!(panel && panel.contains(document.activeElement)),
          menuAria: head.querySelector('[data-win-action="menu"]').getAttribute('aria-label'),
          closeAria: head.querySelector('[data-win-action="close"]').getAttribute('aria-label')
        };
      });
      await configure(null);
      await settled(p);
      const enBack = await ev(() => {
        const panel = document.querySelector('.win-menu:popover-open, .menu-panel:popover-open');
        const head = document.querySelector('[data-win="feed"] > .win-head');
        return {
          openText: panel ? panel.textContent.replace(/\s+/g, ' ').trim() : '',
          menuAria: head.querySelector('[data-win-action="menu"]').getAttribute('aria-label'),
          minAria: head.querySelector('[data-win-action="minimize"]').getAttribute('aria-label'),
          maxAria: head.querySelector('[data-win-action="maximize"]').getAttribute('aria-label'),
          closeAria: head.querySelector('[data-win-action="close"]').getAttribute('aria-label')
        };
      });
      await ev(() => { document.querySelectorAll(':popover-open').forEach(x => { try { x.hidePopover(); } catch (e) {} }); });
      check('open window menu contains translated German items, refills in place on DE->FR->EN keeping focus, and restores exact English labels',
        winMenuLive.containedDe && winMenuLive.deText.includes('Fenster minimieren') && winMenuLive.deText.includes('Fenster schließen') &&
        frState.openText.includes('Réduire la fenêtre') && frState.openText.includes('Fermer la fenêtre') && frState.focusInside &&
        frState.menuAria === 'Menu de la fenêtre' && frState.closeAria === 'Fermer la fenêtre' &&
        enBack.openText.includes('Minimize') && enBack.openText.includes('Close') &&
        enBack.menuAria === 'Window menu' && enBack.minAria === 'Minimize' && enBack.maxAria === 'Maximize' && enBack.closeAria === 'Close',
        { winMenuLive, frState, enBack });
      /* Narrow 520px viewport: check folded status button ("Ausführliche Informationen") + taskbar containment under German. */
      await configure(german);
      await resize(p, { width: 520, height: 640 });
      await settled(p);
      const geom520 = await ev(() => {
        const solo = document.querySelector('[data-win-dock] [data-win-tab="solo"]') ||
          Array.from(document.querySelectorAll('[data-win-dock] a')).find(a => /Solo/.test(a.getAttribute('aria-label') || a.textContent || ''));
        const title = solo && solo.querySelector('.win-item-title');
        const folded = !!(solo && solo.hasAttribute('data-win-tab-glyph'));
        const aria = (solo && (solo.getAttribute('aria-label') || solo.getAttribute('title') || '')) || '';
        const statusBtn = document.querySelector('[data-win="feed"] .win-status-toggle');
        const winBtn = document.querySelector('.win-bar [data-menu-toggle]');
        return {
          docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          barOverflow: document.querySelector('.win-bar').scrollWidth > document.querySelector('.win-bar').clientWidth + 1,
          folded,
          aria,
          statusAria: statusBtn && statusBtn.getAttribute('aria-label'),
          winBtnAria: winBtn && winBtn.getAttribute('aria-label'),
          soloTitleOk: !!solo && (folded ? /Solo/.test(aria) : (!!title && title.scrollWidth <= title.clientWidth + 1))
        };
      });
      check('narrow 520px desktop taskbar and folded Window status button translate to German and stay contained',
        !geom520.docOverflow && !geom520.barOverflow && geom520.soloTitleOk &&
        geom520.statusAria === 'Ausführliche Informationen' &&
        (geom520.winBtnAria === null || geom520.winBtnAria === 'Geöffnete Fenster'), geom520);
      /* Open snap picker via real hover on maximize button (.win-snap-panel:popover-open); assert it opens, stays open, renames in place and restores "Snap to a zone". */
      await resize(p, { width: 1280, height: 720 });
      await settled(p);
      await p.hover('[data-win="feed"] [data-win-action="maximize"]');
      await p.waitForSelector('.win-snap-panel:popover-open');
      await configure({ win: { snap: 'Zone wählen', 'layout-halves': 'Hälften', 'zone-left': 'Linke Hälfte' } });
      const snapDe = await ev(() => {
        const sp = document.querySelector('.win-snap-panel:popover-open');
        return {
          open: !!sp,
          panel: sp && sp.getAttribute('aria-label'),
          groups: sp ? Array.from(sp.querySelectorAll('[role="group"][aria-label]')).map(g => g.getAttribute('aria-label')) : [],
          zones: sp ? Array.from(sp.querySelectorAll('button[aria-label]')).map(b => b.getAttribute('aria-label')) : []
        };
      });
      await configure(null);
      const snapEn = await ev(() => {
        const sp = document.querySelector('.win-snap-panel:popover-open');
        return {
          open: !!sp,
          panel: sp && sp.getAttribute('aria-label'),
          zones: sp ? Array.from(sp.querySelectorAll('button[aria-label]')).map(b => b.getAttribute('aria-label')) : []
        };
      });
      check('open snap picker opens on hover, stays open, renames panel/groups/zones in place and restores "Snap to a zone"',
        snapDe.open && snapDe.panel === 'Zone wählen' && snapDe.groups.includes('Hälften') && snapDe.zones.includes('Linke Hälfte') &&
        snapEn.open && snapEn.panel === 'Snap to a zone' && snapEn.zones.some(z => /Left/i.test(z)), { snapDe, snapEn });
      /* Actual Pinned (.win-pins-more) and Windows (.win-bar-windows) controls & open panels live refresh without skips. */
      await resize(p, { width: 240, height: 720 });
      await p.goto(ROOT + '/mockups/pinned-section.html');
      await p.waitForFunction(() => window.pudlWindows && document.querySelector('.win-bar'));
      await ev(() => { pudlWindows.open('editor'); pudlWindows.open('terminal'); });
      await p.waitForSelector('.win-pins-more:visible');
      await p.waitForSelector('.win-bar-windows:visible');
      await p.click('.win-pins-more:visible');
      await p.waitForSelector('.context-menu:popover-open');
      await configure({ win: { 'taskbar-pinned': 'Angeheftete Einträge', 'taskbar-windows': 'Geöffnete Fenster' } });
      await settled(p);
      const pinnedDe = await ev(() => ({
        btn: document.querySelector('.win-pins-more').getAttribute('aria-label'),
        panel: document.querySelector('.context-menu:popover-open') && document.querySelector('.context-menu:popover-open').getAttribute('aria-label')
      }));
      await configure(null);
      await settled(p);
      const pinnedEn = await ev(() => ({
        btn: document.querySelector('.win-pins-more').getAttribute('aria-label'),
        panel: document.querySelector('.context-menu:popover-open') && document.querySelector('.context-menu:popover-open').getAttribute('aria-label')
      }));
      await p.keyboard.press('Escape');
      await p.click('.win-bar-windows:visible');
      await p.waitForSelector('.context-menu:popover-open');
      await configure({ win: { 'taskbar-pinned': 'Angeheftete Einträge', 'taskbar-windows': 'Geöffnete Fenster' } });
      await settled(p);
      const winsDe = await ev(() => ({
        btn: document.querySelector('.win-bar-windows').getAttribute('aria-label'),
        panel: document.querySelector('.context-menu:popover-open') && document.querySelector('.context-menu:popover-open').getAttribute('aria-label')
      }));
      await configure(null);
      await settled(p);
      const winsEn = await ev(() => ({
        btn: document.querySelector('.win-bar-windows').getAttribute('aria-label'),
        panel: document.querySelector('.context-menu:popover-open') && document.querySelector('.context-menu:popover-open').getAttribute('aria-label')
      }));
      await p.keyboard.press('Escape');
      check('open Pinned and Windows taskbar controls and panels rename in place and restore English',
        pinnedDe.btn === 'Angeheftete Einträge' && pinnedDe.panel === 'Angeheftete Einträge' &&
        pinnedEn.btn === 'Pinned' && pinnedEn.panel === 'Pinned' &&
        winsDe.btn === 'Geöffnete Fenster' && winsDe.panel === 'Geöffnete Fenster' &&
        winsEn.btn === 'Windows' && winsEn.panel === 'Windows',
        { pinnedDe, pinnedEn, winsDe, winsEn });
      await configure(german);
      /* Narrow 360px, 320px, and 760px phone folding toolbar:
         measure active toolbar buttons and visible label spans horizontally and vertically within all clipping
         ancestors (including non-truncation inside each label span) in English and long German, require the full
         English More label at 360px when room allows, verify all folded groups and actions are usable, and check
         width recovery on widening. Existing phone-chrome-folding-toolbar.html kept intact. */
      const measureToolbarControls = (tbSel = '#chrome-toolbar') => ev(sel => {
        const bar = document.querySelector(sel);
        const top = bar && bar.closest('.topbar');
        const moreBtn = bar && bar.querySelector(':scope > .toolbar-more > .menu-btn');
        const moreWords = moreBtn && moreBtn.querySelector('.toolbar-words');
        const moreWordsStyle = moreWords && getComputedStyle(moreWords);
        const moreWordsVisible = !!(moreBtn && moreBtn.getClientRects().length > 0 && moreWords && moreWordsStyle && moreWordsStyle.display !== 'none' && moreWords.getBoundingClientRect().width > 2 && moreWords.getBoundingClientRect().height > 2);
        const visibleBtns = bar ? Array.from(bar.querySelectorAll('button')).filter(b => b.getClientRects().length > 0) : [];
        const clipBounds = [{ name: 'viewport', left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight }];
        for (let n = bar; n && n.nodeType === 1; n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (/(hidden|clip|auto|scroll)/.test(cs.overflowX + ' ' + cs.overflowY + ' ' + cs.overflow) || n.matches('.toolbar, .topbar-chrome, .topbar')) {
            const nr = n.getBoundingClientRect();
            clipBounds.push({ name: n.className || n.tagName, left: nr.left, right: nr.right, top: nr.top, bottom: nr.bottom });
          }
        }
        const allContained = visibleBtns.length > 0 && visibleBtns.every(btn => {
          const r = btn.getBoundingClientRect();
          const btnNotClipped = r.width > 0 && r.height > 0 &&
            btn.scrollWidth <= btn.clientWidth + 1 && btn.scrollHeight <= btn.clientHeight + 1 &&
            clipBounds.every(c => r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1);
          const words = btn.querySelector('.toolbar-words');
          const ws = words && getComputedStyle(words);
          const wordsShown = !!(words && ws && ws.display !== 'none' && words.getBoundingClientRect().width > 0);
          const wr = wordsShown ? words.getBoundingClientRect() : null;
          const wordsNotClipped = !wordsShown || (!!wr &&
            words.scrollWidth <= words.clientWidth + 1 && words.scrollHeight <= words.clientHeight + 1 &&
            clipBounds.every(c => wr.left >= c.left - 1 && wr.right <= c.right + 1 && wr.top >= c.top - 1 && wr.bottom <= c.bottom + 1));
          return btnNotClipped && wordsNotClipped;
        });
        const stages = bar ? Array.from(bar.querySelectorAll(':scope > .toolbar-group')).map(g => Number(g.getAttribute('data-toolbar-stage') || '1')) : [];
        return {
          vw: window.innerWidth,
          docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          barOverflow: top ? top.scrollWidth > top.clientWidth + 1 : false,
          hasMore: bar.hasAttribute('data-toolbar-more'),
          compact: bar.hasAttribute('data-toolbar-compact'),
          moreVisible: !!(moreBtn && moreBtn.getClientRects().length > 0),
          moreWordsVisible,
          moreText: moreWords ? moreWords.textContent.trim() : '',
          moreAria: moreBtn && moreBtn.getAttribute('aria-label'),
          moreTip: moreBtn && moreBtn.getAttribute('data-tooltip'),
          stages,
          visibleArias: visibleBtns.map(b => b.getAttribute('aria-label') || b.textContent.trim()),
          allContained,
          keepsHost: document.body.textContent.includes('Reading')
        };
      }, tbSel);
      await resize(p, { width: 360, height: 640 });
      await p.goto(ROOT + '/tests/fixtures/phone-chrome-folding-toolbar.html');
      await p.waitForSelector('#chrome-toolbar.toolbar-fold-ready');
      await settled(p);
      const en360 = await measureToolbarControls();
      await resize(p, { width: 320, height: 640 });
      await settled(p);
      const en320 = await measureToolbarControls();
      /* Switch to long German at 320px and 360px. */
      await configure(german);
      await settled(p);
      const de320 = await measureToolbarControls();
      await resize(p, { width: 360, height: 640 });
      await settled(p);
      const de360 = await measureToolbarControls();
      /* Verify every folded group and all four host actions are usable in German at 360px. */
      await ev(() => {
        window.__phoneClicks = [];
        document.querySelectorAll('#chrome-toolbar .toolbar-group > button').forEach(b => {
          b.addEventListener('click', () => window.__phoneClicks.push(b.textContent.trim()));
        });
      });
      const phoneDeUsage = { groupsChecked: 0, panelsContained: true, texts: [], clicked: [] };
      if (de360.moreVisible) {
        await p.click('#chrome-toolbar > .toolbar-more > .menu-btn');
        await p.waitForSelector('#chrome-toolbar > .toolbar-more > .menu-panel:popover-open');
        const info = await ev(() => {
          const panel = document.querySelector('#chrome-toolbar > .toolbar-more > .menu-panel:popover-open');
          const r = panel && panel.getBoundingClientRect();
          return {
            contained: !!r && r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1,
            text: panel ? panel.textContent.replace(/\s+/g, ' ').trim() : ''
          };
        });
        phoneDeUsage.groupsChecked = 1;
        phoneDeUsage.panelsContained = info.contained;
        phoneDeUsage.texts.push(info.text);
        await p.locator('#chrome-toolbar > .toolbar-more > .menu-panel:popover-open .menu-action', { hasText: 'New entry' }).click();
        await p.waitForFunction(() => !document.querySelector('#chrome-toolbar .menu-panel:popover-open'));
        await p.click('#chrome-toolbar > .toolbar-more > .menu-btn');
        await p.waitForSelector('#chrome-toolbar > .toolbar-more > .menu-panel:popover-open');
        await p.locator('#chrome-toolbar > .toolbar-more > .menu-panel:popover-open .menu-action', { hasText: 'Preview' }).click();
        await p.waitForFunction(() => !document.querySelector('#chrome-toolbar .menu-panel:popover-open'));
      } else {
        const foldBtns = p.locator('#chrome-toolbar .toolbar-fold > .menu-btn');
        const count = await foldBtns.count();
        phoneDeUsage.groupsChecked = count;
        for (let i = 0; i < count; i++) {
          await foldBtns.nth(i).click();
          await p.waitForSelector('#chrome-toolbar .menu-panel:popover-open');
          const info = await ev(() => {
            const panel = document.querySelector('#chrome-toolbar .menu-panel:popover-open');
            const r = panel && panel.getBoundingClientRect();
            return {
              contained: !!r && r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1,
              text: panel ? panel.textContent.replace(/\s+/g, ' ').trim() : ''
            };
          });
          phoneDeUsage.panelsContained = phoneDeUsage.panelsContained && info.contained;
          phoneDeUsage.texts.push(info.text);
          await p.locator('#chrome-toolbar .menu-panel:popover-open .menu-action').first().click();
          await p.waitForFunction(() => !document.querySelector('#chrome-toolbar .menu-panel:popover-open'));
        }
      }
      phoneDeUsage.clicked = await ev(() => window.__phoneClicks.slice());
      const allDeText = phoneDeUsage.texts.join(' ');
      /* Width recovery on widening to 760px: compact clears, compact tooltip removed, full controls restore. */
      await resize(p, { width: 760, height: 640 });
      await settled(p);
      const de760 = await measureToolbarControls();
      check('phone folding toolbar shows full English More label at 360px, stays contained horizontally and vertically at 360px/320px in English and German, keeps all folded groups and actions usable, and recovers on widening',
        !en360.docOverflow && en360.allContained && en360.moreVisible && !en360.compact && en360.moreWordsVisible && en360.moreText === 'More' && en360.moreAria === 'More' &&
        !en320.docOverflow && en320.allContained &&
        !de320.docOverflow && de320.allContained && (de320.moreVisible ? de320.moreAria === 'Weitere Aktionen' : (de320.visibleArias.includes('Ausführliche Aktionen') && de320.visibleArias.includes('Ansichtsoptionen'))) &&
        !de360.docOverflow && de360.allContained && (de360.moreVisible ? de360.moreAria === 'Weitere Aktionen' : (de360.visibleArias.includes('Ausführliche Aktionen') && de360.visibleArias.includes('Ansichtsoptionen'))) &&
        phoneDeUsage.panelsContained && (de360.moreVisible ? phoneDeUsage.groupsChecked === 1 : phoneDeUsage.groupsChecked === 2) &&
        ['New entry', 'Pin item', 'Preview', 'Outline'].every(lbl => allDeText.includes(lbl)) &&
        phoneDeUsage.clicked.includes('New entry') && phoneDeUsage.clicked.includes('Preview') &&
        !de760.compact && !de760.moreTip && de760.keepsHost,
        { en360, en320, de320, de360, phoneDeUsage, de760 });
      /* Dedicated narrow non-glyph toolbar inside a .topbar-chrome wrapper without a data-fold-order sibling:
         exercises compact More with full localized name/tooltip, click and keyboard access, live relabel while open,
         width recovery on widening, hide/unhide of the toolbar while the wrapper stays present, host inline flex-basis
         preservation, disconnect recovery, and single-group glyph fold behavior. */
      const nestedHtml = '<header class="site-header"><div class="topbar" id="t-nosib">' +
        '<nav class="site-menubar" data-menubar aria-label="Workspace"><ul data-menubar-source hidden><li data-menubar-id="site">Workspace<ul><li><a href="#h">Home</a></li></ul></li><li data-menubar-id="go">Go<ul><li><a href="#r">Read</a></li></ul></li></ul><a class="brand" href="#h">Workspace</a></nav>' +
        '<div style="flex:none" class="topbar-pill">Status Banner Text</div>' +
        '<div class="topbar-chrome" id="wrap-nosib"><div class="toolbar" id="tb-nosib" role="toolbar" aria-label="Tools" data-toolbar-fold>' +
        '<div class="toolbar-group" data-toolbar-group="Actions"><button class="btn btn-sm" type="button">New entry</button><button class="btn btn-sm" type="button">Pin item</button></div>' +
        '<div class="toolbar-group" data-toolbar-group="View"><button class="btn btn-sm" type="button">Preview</button><button class="btn btn-sm" type="button">Outline</button></div>' +
        '</div></div></div></header>' +
        '<header class="site-header"><div class="topbar" id="t-hostflex">' +
        '<nav class="site-menubar" data-menubar aria-label="App"><ul data-menubar-source hidden><li data-menubar-id="a">App<ul><li><a href="#a">A</a></li></ul></li></ul><a class="brand" href="#a">App</a></nav>' +
        '<div class="topbar-chrome" id="wrap-hostflex" style="flex-basis: 120px"><div class="toolbar" id="tb-hostflex" role="toolbar" aria-label="HostFlex" data-toolbar-fold>' +
        '<div class="toolbar-group" data-toolbar-group="G1"><button class="btn btn-sm" type="button">One</button></div>' +
        '<div class="toolbar-group" data-toolbar-group="G2"><button class="btn btn-sm" type="button">Two</button></div>' +
        '</div></div></div></header>' +
        '<div style="width:120px"><div class="toolbar" id="tb-single" role="toolbar" aria-label="Single" data-toolbar-fold>' +
        '<div class="toolbar-group" data-toolbar-group="Actions" data-toolbar-glyph="plus"><button class="btn btn-sm" type="button">One</button><button class="btn btn-sm" type="button">Two</button></div>' +
        '</div></div>';
      await resize(p, { width: 1000, height: 640 });
      await load(nestedHtml, ['menu', 'commands', 'toolbar', 'menubar']);
      await p.waitForSelector('#tb-nosib.toolbar-fold-ready');
      await configure(german);
      await settled(p);
      const wideBefore = await measureToolbarControls('#tb-nosib');
      await resize(p, { width: 290, height: 640 });
      await settled(p);
      const compactDe = await measureToolbarControls('#tb-nosib');
      /* Click access + live relabel while More is open (anchor & focus kept, headings & More aria-label update in place). */
      await p.click('#tb-nosib > .toolbar-more > .menu-btn');
      await p.waitForSelector('#tb-nosib > .toolbar-more > .menu-panel:popover-open');
      const liveMoreOpen = await ev(() => {
        const btn = document.querySelector('#tb-nosib > .toolbar-more > .menu-btn');
        const panel = document.querySelector('#tb-nosib > .toolbar-more > .menu-panel:popover-open');
        const r = panel && panel.getBoundingClientRect();
        const beforeText = panel ? panel.textContent.replace(/\s+/g, ' ').trim() : '';
        const firstRow = panel && panel.querySelector('.menu-action');
        if (firstRow) firstRow.focus();
        const anchorBefore = btn;
        const focusBefore = document.activeElement;
        pudlText.configure({ toolbar: { more: 'Plus d’actions', groups: { Actions: 'Actions FR', View: 'Affichage FR' } } });
        const stillOpen = panel.matches(':popover-open');
        const afterText = panel.textContent.replace(/\s+/g, ' ').trim();
        return {
          contained: !!r && r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1,
          beforeText,
          afterText,
          stillOpen,
          sameAnchor: document.querySelector('#tb-nosib > .toolbar-more > .menu-btn') === anchorBefore,
          sameFocus: document.activeElement === focusBefore,
          moreAriaAfter: btn.getAttribute('aria-label'),
          moreTipAfter: btn.getAttribute('data-tooltip'),
          keepsHostWords: beforeText.includes('New entry') && beforeText.includes('Preview') && afterText.includes('New entry')
        };
      });
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !document.querySelector('#tb-nosib > .toolbar-more > .menu-panel:popover-open'));
      /* Keyboard access on compact More button (Enter opens, Escape closes). */
      await configure(german);
      await settled(p);
      await p.focus('#tb-nosib > .toolbar-more > .menu-btn');
      await p.keyboard.press('Enter');
      await p.waitForSelector('#tb-nosib > .toolbar-more > .menu-panel:popover-open');
      const kbdOpened = await ev(() => !!document.querySelector('#tb-nosib > .toolbar-more > .menu-panel:popover-open'));
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !document.querySelector('#tb-nosib > .toolbar-more > .menu-panel:popover-open'));
      /* Widen back to 1000px: compact clears, compact tooltip is removed, and original stage-1 controls restore. */
      await resize(p, { width: 1000, height: 640 });
      await settled(p);
      const wideRecovery = await measureToolbarControls('#tb-nosib');
      await resize(p, { width: 290, height: 640 });
      await settled(p);
      const edgeNest = await ev(async () => {
        const top = document.getElementById('t-nosib');
        const wrap = document.getElementById('wrap-nosib');
        const tb = document.getElementById('tb-nosib');
        const more = tb.querySelector(':scope > .toolbar-more > .menu-btn');
        const mr = more.getBoundingClientRect(), tr = top.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
        const containedNoSib = mr.left >= tr.left - 1 && mr.right <= tr.right + 1 && mr.top >= tr.top - 1 && mr.bottom <= tr.bottom + 1 && mr.right <= wr.right + 1 && mr.bottom <= wr.bottom + 1;
        /* Hide only the toolbar while wrapper stays present -> wrapper flex released; unhide -> sharing resumes. */
        tb.hidden = true;
        await window.pudlSettled();
        const flexWhileHidden = wrap.style.flex;
        tb.hidden = false;
        await window.pudlSettled();
        const mrAfterUnhide = more.getBoundingClientRect();
        const trAfterUnhide = top.getBoundingClientRect();
        const containedAfterUnhide = mrAfterUnhide.right <= trAfterUnhide.right + 1 && mrAfterUnhide.bottom <= trAfterUnhide.bottom + 1 && mrAfterUnhide.width > 0;
        /* Host inline flex-basis preserved untouched. */
        const hostFlexBasis = document.getElementById('wrap-hostflex').style.flexBasis;
        /* Disconnect recovers wrapper flex and clears --toolbar-compact. */
        pudlToolbar.disconnect(wrap);
        await window.pudlSettled();
        const flexAfterDisconnect = wrap.style.flex;
        const compactPropAfter = tb.style.getPropertyValue('--toolbar-compact');
        const compactAttrAfter = tb.hasAttribute('data-toolbar-compact');
        /* Single-group glyph control keeps group fold button and no More. */
        const single = document.getElementById('tb-single');
        const singleHasMore = single.hasAttribute('data-toolbar-more');
        const singleFoldBtn = single.querySelector('.toolbar-fold > .menu-btn');
        const singleGlyph = !!(singleFoldBtn && singleFoldBtn.querySelector('.glyph'));
        return {
          containedNoSib, flexWhileHidden, containedAfterUnhide, hostFlexBasis,
          flexAfterDisconnect, compactPropAfter, compactAttrAfter,
          singleHasMore, singleGlyph, singleAria: singleFoldBtn && singleFoldBtn.getAttribute('aria-label')
        };
      });
      check('compact More stays contained horizontally and vertically without a data-fold-order sibling, opens by click and keyboard, relabels live while open, recovers original visible groups on widening, releases flex on hide/disconnect, preserves host flex-basis, and keeps single-group glyph behavior',
        !wideBefore.hasMore && !wideBefore.compact && wideBefore.stages.every(s => s === 1) &&
        compactDe.moreVisible && compactDe.compact && !compactDe.moreWordsVisible && compactDe.allContained &&
        compactDe.moreAria === 'Weitere Aktionen' && compactDe.moreTip === 'Weitere Aktionen' &&
        liveMoreOpen.contained && liveMoreOpen.stillOpen && liveMoreOpen.sameAnchor && liveMoreOpen.sameFocus &&
        liveMoreOpen.beforeText.includes('Ausführliche Aktionen') && liveMoreOpen.afterText.includes('Actions FR') &&
        liveMoreOpen.moreAriaAfter === 'Plus d’actions' && liveMoreOpen.keepsHostWords &&
        kbdOpened &&
        !wideRecovery.hasMore && !wideRecovery.moreVisible && !wideRecovery.compact && !wideRecovery.moreTip &&
        wideRecovery.allContained && JSON.stringify(wideRecovery.stages) === JSON.stringify(wideBefore.stages) &&
        JSON.stringify(wideRecovery.visibleArias) === JSON.stringify(wideBefore.visibleArias) &&
        edgeNest.containedNoSib && edgeNest.flexWhileHidden === '' && edgeNest.containedAfterUnhide &&
        edgeNest.hostFlexBasis === '120px' && edgeNest.flexAfterDisconnect === '' &&
        edgeNest.compactPropAfter === '' && !edgeNest.compactAttrAfter &&
        !edgeNest.singleHasMore && edgeNest.singleGlyph && edgeNest.singleAria === 'Ausführliche Aktionen',
        { wideBefore, compactDe, liveMoreOpen, kbdOpened, wideRecovery, edgeNest });
      /* Narrow 360px phone shared topbar preserves host labels ("Reading 13 unread", "Sign in") with no overflow. */
      await resize(p, { width: 360, height: 640 });
      await p.goto(ROOT + '/tests/fixtures/phone-shared-topbar.html');
      await p.waitForSelector('.topbar');
      await settled(p);
      await configure(german);
      await settled(p);
      const geom360 = await ev(() => ({
        docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        barOverflow: document.querySelector('.topbar').scrollWidth > document.querySelector('.topbar').clientWidth + 1,
        keepsHost: document.body.textContent.includes('Reading 13 unread') && document.body.textContent.includes('Sign in')
      }));
      check('narrow 360px phone shared topbar preserves host labels and stays within viewport under German', !geom360.docOverflow && !geom360.barOverflow && geom360.keepsHost, geom360);
      await resize(p, { width: 1000, height: 640 });
    });

    /* ---- Confirm served assets match distribution mode -------------- */
    const assetChecks = ['pudl.css', 'pudl-combo.js', 'pudl-menu.js', 'pudl-menubar.js', 'pudl-toolbar.js', 'pudl-windows.js'].map(name => ({
      name,
      expected: expectedAssetHash(name),
      actual: servedScripts[name] || null
    }));
    console.log('INFO assets mode=' + (process.env.PUDL_MIN === '1' ? 'min' : 'readable') + ' ' + assetChecks.map(a => a.name + '=' + (a.actual ? a.actual.slice(0, 8) : 'none')).join(' '));
    check('served pudl.css, pudl-combo, pudl-menu, pudl-menubar, pudl-toolbar and pudl-windows assets match expected distribution',
      assetChecks.every(a => a.actual && a.actual === a.expected), assetChecks);
  } finally {
    await b.close();
  }
  check('no script threw in the page', errors.length === 0, errors.slice(0, 3));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
