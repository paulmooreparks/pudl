/* Context menus (0.74.0): a right-click, Shift+F10 or the Menu key asks
   the page for rows by pudl:contextmenu and opens a menu of them at the
   point, where the browser's own menu opens if no one answers. */
const { launch, ROOT, engine, out } = require('./lib');
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + (detail || '')));
  if (!ok) failures++;
}

(async () => {
  const browser = await launch();
  const p = await browser.newPage({ viewport: { width: 900, height: 600 } });
  await p.goto(ROOT + '/tests/fixtures/context-menu.html');
  await p.waitForFunction(() => window.pudlMenu && window.pudlMenu.openAt);
  const open = () => p.evaluate(() => Array.from(document.querySelectorAll('.context-menu')).filter(m => m.matches(':popover-open')).length);
  const rows = () => p.evaluate(() => Array.from(document.querySelectorAll('.context-menu:popover-open')).pop() ? Array.from(Array.from(document.querySelectorAll('.context-menu:popover-open')).pop().querySelectorAll(':scope > .menu-action')).map(r => r.querySelector('.menubar-words').textContent) : []);
  const focused = () => p.evaluate(() => { const a = document.activeElement; return a.closest('.context-menu') ? a.querySelector('.menubar-words').textContent : a.id; });
  const ran = () => p.evaluate(() => { const r = window.ran.join(','); window.ran = []; return r; });

  /* The pointer. */
  const box = await p.locator('#editor').boundingBox();
  await p.mouse.click(box.x + 40, box.y + 30, { button: 'right' });
  check('a right-click where the page answers opens a menu of its rows', await open() === 1 && JSON.stringify(await rows()) === JSON.stringify(['Cut', 'Copy', 'Paste', 'Wrap lines', 'Insert', 'Delete']), JSON.stringify(await rows()));
  check('and keeps the browser\'s own menu shut', await p.evaluate(() => window.lastNative) === false);
  const at = await p.evaluate(() => { const r = document.querySelector('.context-menu:popover-open').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
  check('it opens at the pointer', Math.abs(at[0] - (box.x + 40)) <= 1 && Math.abs(at[1] - (box.y + 30)) <= 1, JSON.stringify([at, box.x + 40, box.y + 30]));
  check('focus moves to its first row', await focused() === 'Cut');
  const look = await p.evaluate(() => {
    const m = document.querySelector('.context-menu:popover-open');
    const copy = m.querySelectorAll(':scope > .menu-action')[1], paste = m.querySelectorAll(':scope > .menu-action')[2], wrap = m.querySelectorAll(':scope > .menu-action')[3], ins = m.querySelectorAll(':scope > .menu-action')[4];
    return { role: m.getAttribute('role'), key: copy.querySelector('.menubar-shortcut').textContent, aria: copy.getAttribute('aria-keyshortcuts'), disabled: paste.getAttribute('aria-disabled'), reason: paste.querySelector('.menubar-detail').textContent, check: wrap.getAttribute('role') + ':' + wrap.getAttribute('aria-checked'), sub: ins.getAttribute('aria-haspopup') };
  });
  check('rows are a menu\'s: keys shown in the platform\'s form, a disabled row with its reason, a ticked row, a submenu', look.role === 'menu' && /Ctrl\+C|⌘C/.test(look.key) && /C$/.test(look.aria) && look.disabled === 'true' && look.reason === 'The clipboard is empty.' && look.check === 'menuitemcheckbox:true' && look.sub === 'menu', JSON.stringify(look));
  const lefts = await p.evaluate(() => Array.from(document.querySelectorAll('.context-menu:popover-open > .menu-action .menubar-words')).map(w => Math.round(w.getBoundingClientRect().left)));
  check('with glyphs, ticks and a warning mixed, every row\'s words start in one line', new Set(lefts).size === 1, JSON.stringify(lefts));
  await p.click('.context-menu:popover-open .menu-action:nth-of-type(2)');
  check('pressing a row runs it once and closes the menu', await ran() === 'copy' && await open() === 0);
  await p.mouse.click(box.x + 40, box.y + 30, { button: 'right' });
  await p.click('.context-menu:popover-open .menu-action[aria-disabled="true"]', { force: true });
  check('a disabled row does nothing', await ran() === '' && await open() === 1);
  await p.mouse.click(600, 500);
  check('a press outside closes it', await open() === 0);

  /* Firefox can bypass contextmenu dispatch for native Shift+right-click.
     Hosts disable the browser's menu; PUDL handles every delivered event. */
  await p.evaluate(() => { window.lastNative = null; });
  await p.keyboard.down('Shift');
  await p.mouse.click(box.x + 40, box.y + 30, { button: 'right' });
  await p.keyboard.up('Shift');
  const shiftDispatch = await p.evaluate(() => window.lastNative);
  if (shiftDispatch === null && engine === 'firefox') console.log('CAPABILITY firefox native Shift+right-click did not dispatch contextmenu; host menu suppression needs installed validation');
  else check('a delivered Shift right-click opens the application menu', await open() === 1 && shiftDispatch === false);
  await p.keyboard.press('Escape');
  await p.evaluate(() => document.getElementById('editor').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, shiftKey: true, clientX: 80, clientY: 80 })));
  check('Shift does not bypass PUDL when contextmenu is delivered', await open() === 1 && await p.evaluate(() => window.lastNative) === false);
  await p.keyboard.press('Escape');

  /* Nothing answers. */
  const pbox = await p.locator('#plain').boundingBox();
  await p.mouse.click(pbox.x + 20, pbox.y + 20, { button: 'right' });
  check('where nothing answers, no menu opens and the browser\'s own is left alone', await open() === 0 && await p.evaluate(() => window.lastNative) === true);

  /* The keyboard. */
  await p.focus('#editor');
  await p.keyboard.press('Shift+F10');
  check('Shift+F10 opens the menu at the focused element', await open() === 1 && await focused() === 'Cut');
  await p.keyboard.press('ArrowUp');
  check('Up from the first row wraps to the last', await focused() === 'Delete');
  await p.keyboard.press('ArrowDown');
  check('Down from the last wraps to the first', await focused() === 'Cut');
  await p.keyboard.press('i');
  check('a letter goes to the next row starting with it', await focused() === 'Insert');
  await p.keyboard.press('ArrowRight');
  check('Right opens a submenu with focus on its first row', await open() === 2 && await focused() === 'Link');
  await p.keyboard.press('ArrowLeft');
  check('Left closes it and goes back to its row', await open() === 1 && await focused() === 'Insert');
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  check('Enter in a submenu runs its row and closes every level', await ran() === 'table' && await open() === 0);
  check('and focus goes back where it was', await focused() === 'editor');
  await p.keyboard.press('Shift+F10');
  await p.keyboard.press('Escape');
  check('Escape closes the menu and focus goes back', await open() === 0 && await focused() === 'editor');
  await p.keyboard.press('Shift+F10');
  await p.keyboard.press('w');
  await p.keyboard.press(' ');
  check('Space chooses too', await ran() === 'wrap' && await open() === 0);

  /* Marking what the menu is for (0.76.0). */
  const marked = () => p.evaluate(() => Array.from(document.querySelectorAll('[data-menu-for]')).map(el => el.textContent.trim()).join(','));
  check('a menu where the page marks nothing marks nothing', await marked() === '');
  const lbox = await p.locator('#row-a .label').boundingBox();
  await p.mouse.click(lbox.x + 5, lbox.y + 5, { button: 'right' });
  check('detail.mark marks the row the menu is for, not the label under the pointer', await marked() === 'Alpha' && await p.evaluate(() => document.querySelector('#row-a a').getAttribute('data-menu-for') === document.querySelector('.context-menu:popover-open').id));
  await p.mouse.move(lbox.x + 400, lbox.y + 300);
  const lit = await p.evaluate(() => [getComputedStyle(document.querySelector('#row-a a')).backgroundColor, getComputedStyle(document.querySelector('#row-b a')).backgroundColor]);
  check('the marked row stays lit after the pointer leaves it', lit[0] !== lit[1], JSON.stringify(lit));
  const bbox = await p.locator('#row-b .label').boundingBox();
  await p.mouse.click(bbox.x + 5, bbox.y + 5, { button: 'right' });
  check('opening another menu moves the mark, one element at a time', await marked() === 'Beta' && await open() === 1, await marked() + ' ' + await open() + ' ' + JSON.stringify(bbox));
  await p.keyboard.press('Escape');
  check('Escape takes the mark away', await marked() === '');
  await p.mouse.click(lbox.x + 5, lbox.y + 5, { button: 'right' });
  await p.click('.context-menu:popover-open .menu-action');
  check('choosing a row takes it away', await marked() === '' && await ran() === 'open Alpha');
  await p.mouse.click(lbox.x + 5, lbox.y + 5, { button: 'right' });
  await p.mouse.click(600, 500);
  check('a press outside takes it away', await marked() === '');
  await p.focus('#row-a a');
  await p.keyboard.press('Shift+F10');
  check('a menu opened from the keyboard marks it too', await marked() === 'Alpha');
  await p.keyboard.press('Tab');
  check('Tab takes it away', await marked() === '');
  await p.evaluate(() => pudlMenu.openAt(100, 100, [{ label: 'One', run() {} }], { for: document.querySelector('#row-b a') }));
  check('openAt marks its for', await marked() === 'Beta');
  await p.keyboard.press('Escape');
  check('and Escape takes that away', await marked() === '');

  /* From a script, at an edge. */
  await p.evaluate(() => pudlMenu.openAt(innerWidth - 4, innerHeight - 4, [{ label: 'One', run() {} }, { label: 'Two', run() {} }]));
  const inside = await p.evaluate(() => { const r = document.querySelector('.context-menu:popover-open').getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight && r.left >= 0 && r.top >= 0; });
  check('pudlMenu.openAt opens one from a script, kept inside the window at its corner', inside);
  await p.keyboard.press('Escape');

  /* In a modal dialog. */
  await p.click('#open-dialog');
  const dbox = await p.locator('#in-dialog').boundingBox();
  await p.mouse.click(dbox.x + 10, dbox.y + 5, { button: 'right' });
  const inDialog = await p.evaluate(() => { const m = document.querySelector('.context-menu:popover-open'); return !!m && !!m.closest('dialog'); });
  check('in a modal dialog the menu lives in the dialog', inDialog);
  await p.click('.context-menu:popover-open .menu-action');
  check('and its rows can be pressed', await ran() === 'inside');

  await p.evaluate(() => {
    document.getElementById('dlg').close();
    const owner = document.getElementById('plain'); owner.focus();
    const rows = pudlCommands.menuRows([
      { id: 'unavailable', label: 'Unavailable', disabled: true, reason: 'Start service', detail: 'Live data', run() {} },
      { id: 'nested', label: 'Nested', reasons: 'inline', items: [
        { id: 'inner', label: 'Inner unavailable', disabled: true, reason: 'Parent policy', detail: 'Hidden by inline reason', run() {} }
      ] }
    ], owner);
    pudlMenu.openAt(200, 200, rows, { owner, for: owner, reasons: 'tooltip' });
  });
  const reasonState = await p.evaluate(() => {
    const row = document.querySelector('.context-menu:popover-open [title="Start service"]');
    const id = row.getAttribute('aria-describedby'), description = document.getElementById(id);
    return { title: row.title, detail: row.querySelector('.menubar-detail').textContent,
      description: description.textContent, hidden: description.classList.contains('visually-hidden') };
  });
  check('context reason policy preserves a tooltip, hidden accessible description and independent detail',
    JSON.stringify(reasonState) === JSON.stringify({ title: 'Start service', detail: 'Live data', description: 'Start service', hidden: true }), JSON.stringify(reasonState));
  await p.screenshot({ path: out('context-reasons-tooltip.png') });
  await p.keyboard.press('ArrowRight');
  check('a submenu descriptor overrides the inherited context reason policy', await p.locator('.context-menu:popover-open').last().locator('.menubar-detail').textContent() === 'Parent policy');
  await p.keyboard.press('ArrowLeft');
  const updatedReason = await p.evaluate(() => {
    const owner = document.getElementById('plain');
    pudlMenu.updateContext([{ id: 'unavailable', label: 'Unavailable', disabled: true, reason: 'Updated service', detail: 'Updated detail' }], owner);
    const row = document.querySelector('.context-menu:popover-open .menu-action');
    const description = document.getElementById(row.getAttribute('aria-describedby'));
    return { title: row.title, detail: row.querySelector('.menubar-detail').textContent,
      description: description && description.textContent, hidden: description && description.classList.contains('visually-hidden') };
  });
  check('context refresh retains the policy and a live description target', JSON.stringify(updatedReason) === JSON.stringify({ title: 'Updated service', detail: 'Updated detail', description: 'Updated service', hidden: true }), JSON.stringify(updatedReason));
  await p.evaluate(() => pudlMenu.closeContext());

  /* Simulated platform branches (navigator.platform override, distinct from native OS hardware):
     verify all four Apple modifier symbols (⌃ ⌥ ⇧ ⌘) vs non-Apple text, unchanged aria-keyshortcuts,
     and unchanged click/command/key-binding behavior. */
  const platformCases = [
    {
      platform: 'Win32',
      rows: [
        { label: 'Ctrl Key', shortcut: 'Ctrl+K', shown: 'Ctrl+K', aria: 'Control+K' },
        { label: 'Alt Key', shortcut: 'Alt+K', shown: 'Alt+K', aria: 'Alt+K' },
        { label: 'Shift Key', shortcut: 'Shift+K', shown: 'Shift+K', aria: 'Shift+K' },
        { label: 'Mod Key', shortcut: 'Mod+K', shown: 'Ctrl+K', aria: 'Control+K' },
        { label: 'All Four', shortcut: 'Ctrl+Alt+Shift+Mod+P', shown: 'Ctrl+Alt+Shift+Ctrl+P', aria: 'Control+Alt+Shift+Control+P' },
        { label: 'Save As', shortcut: 'Mod+Shift+S', shown: 'Ctrl+Shift+S', aria: 'Control+Shift+S' }
      ],
      editorShown: ['Ctrl+X', 'Ctrl+C', 'Ctrl+V'],
      editorAria: ['Control+X', 'Control+C', 'Control+V'],
      cmdShown: 'Ctrl+Shift+F9',
      cmdAria: 'Control+Shift+F9',
      cmdChord: 'Control+Shift+F9'
    },
    {
      platform: 'MacIntel',
      rows: [
        { label: 'Ctrl Key', shortcut: 'Ctrl+K', shown: '\u2303K', aria: 'Control+K' },
        { label: 'Alt Key', shortcut: 'Alt+K', shown: '\u2325K', aria: 'Alt+K' },
        { label: 'Shift Key', shortcut: 'Shift+K', shown: '\u21E7K', aria: 'Shift+K' },
        { label: 'Mod Key', shortcut: 'Mod+K', shown: '\u2318K', aria: 'Meta+K' },
        { label: 'All Four', shortcut: 'Ctrl+Alt+Shift+Mod+P', shown: '\u2303\u2325\u21E7\u2318P', aria: 'Control+Alt+Shift+Meta+P' },
        { label: 'Save As', shortcut: 'Mod+Shift+S', shown: '\u21E7\u2318S', aria: 'Meta+Shift+S' }
      ],
      editorShown: ['\u2318X', '\u2318C', '\u2318V'],
      editorAria: ['Meta+X', 'Meta+C', 'Meta+V'],
      cmdShown: '\u21E7\u2318F9',
      cmdAria: 'Meta+Shift+F9',
      cmdChord: 'Meta+Shift+F9'
    }
  ];
  for (const spec of platformCases) {
    const q = await browser.newPage({ viewport: { width: 900, height: 600 } });
    await q.addInitScript(platform => Object.defineProperty(navigator, 'platform', { get: () => platform, configurable: true }), spec.platform);
    await q.goto(ROOT + '/tests/fixtures/context-menu.html');
    await q.waitForFunction(() => window.pudlMenu && window.pudlMenu.openAt && window.pudlCommands);
    const navPlatform = await q.evaluate(() => navigator.platform);
    await q.evaluate(rows => {
      window.__modRuns = [];
      const owner = document.getElementById('plain');
      owner.focus();
      pudlMenu.openAt(180, 180, rows.map(r => ({ label: r.label, shortcut: r.shortcut, run: () => window.__modRuns.push(r.label) })), { owner, for: owner });
    }, spec.rows.map(r => ({ label: r.label, shortcut: r.shortcut })));
    const rendered = await q.evaluate(() => Array.from(document.querySelectorAll('.context-menu:popover-open > .menu-action')).map(el => ({
      label: el.querySelector('.menubar-words') && el.querySelector('.menubar-words').textContent,
      shown: el.querySelector('.menubar-shortcut') && el.querySelector('.menubar-shortcut').textContent,
      aria: el.getAttribute('aria-keyshortcuts')
    })));
    await q.click('.context-menu:popover-open > .menu-action:nth-of-type(5)');
    const afterDirect = await q.evaluate(() => ({
      runs: window.__modRuns.slice(),
      openCount: Array.from(document.querySelectorAll('.context-menu')).filter(m => m.matches(':popover-open')).length
    }));
    const rowsOk = rendered.length === spec.rows.length && spec.rows.every((exp, i) =>
      rendered[i].label === exp.label && rendered[i].shown === exp.shown && rendered[i].aria === exp.aria);
    check('simulated ' + spec.platform + ': context menu renders all four modifiers and unchanged aria-keyshortcuts and runs row handler',
      navPlatform === spec.platform && rowsOk && JSON.stringify(afterDirect.runs) === JSON.stringify(['All Four']) && afterDirect.openCount === 0,
      JSON.stringify({ navPlatform, rendered, afterDirect }));
    /* Fixture right-click menu on #editor keeps platform shortcuts, aria-keyshortcuts and click execution. */
    const ebox = await q.locator('#editor').boundingBox();
    await q.mouse.click(ebox.x + 40, ebox.y + 30, { button: 'right' });
    const edRows = await q.evaluate(() => Array.from(document.querySelectorAll('.context-menu:popover-open > .menu-action')).slice(0, 3).map(el => ({
      shown: el.querySelector('.menubar-shortcut') && el.querySelector('.menubar-shortcut').textContent,
      aria: el.getAttribute('aria-keyshortcuts')
    })));
    await q.click('.context-menu:popover-open > .menu-action:nth-of-type(2)');
    const edRan = await q.evaluate(() => ({
      ran: window.ran.slice(),
      openCount: Array.from(document.querySelectorAll('.context-menu')).filter(m => m.matches(':popover-open')).length
    }));
    check('simulated ' + spec.platform + ': editor context menu shows expected Mod shortcuts, aria-keyshortcuts and runs Copy',
      JSON.stringify(edRows.map(r => r.shown)) === JSON.stringify(spec.editorShown) &&
      JSON.stringify(edRows.map(r => r.aria)) === JSON.stringify(spec.editorAria) &&
      JSON.stringify(edRan.ran) === JSON.stringify(['copy']) && edRan.openCount === 0,
      JSON.stringify({ edRows, edRan }));
    /* Registered command resolved through pudlCommands preserves shortcut rendering, aria-keyshortcuts, menu click and key binding. */
    await q.evaluate(() => {
      window.__cmdCount = 0;
      const owner = document.getElementById('plain');
      pudlCommands.register(owner, [{ id: 'ctx.platform.cmd', label: 'Platform Command', shortcut: 'Mod+Shift+F9', run: () => { window.__cmdCount++; } }]);
      owner.focus();
      pudlMenu.openAt(180, 180, ['ctx.platform.cmd'], { owner, for: owner });
    });
    const cmdRow = await q.evaluate(() => {
      const el = document.querySelector('.context-menu:popover-open > .menu-action');
      return el && {
        shown: el.querySelector('.menubar-shortcut') && el.querySelector('.menubar-shortcut').textContent,
        aria: el.getAttribute('aria-keyshortcuts')
      };
    });
    await q.click('.context-menu:popover-open > .menu-action');
    const countAfterClick = await q.evaluate(() => window.__cmdCount);
    await q.focus('#plain');
    await q.keyboard.press(spec.cmdChord);
    const countAfterKey = await q.evaluate(() => window.__cmdCount);
    check('simulated ' + spec.platform + ': command row preserves shortcut display, aria-keyshortcuts, click and key binding',
      !!cmdRow && cmdRow.shown === spec.cmdShown && cmdRow.aria === spec.cmdAria && countAfterClick === 1 && countAfterKey === 2,
      JSON.stringify({ cmdRow, countAfterClick, countAfterKey }));
    await q.close();
  }

  await browser.close();
  console.log(failures ? failures + ' check(s) failed' : 'all checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
