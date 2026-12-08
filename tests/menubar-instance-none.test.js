const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch, ROOT, out, settled } = require('./lib');

(async () => {
  const browser = await launch();
  const records = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 700 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Use the ordinary menu fixture, with two resident instances of Counter
    // and a Pins group. Only the fixture supplies the new return value.
    await page.route('**/tests/fixtures/menubar.html', async route => {
      const response = await route.fetch();
      const html = (await response.text())
        .replace('<a class="brand" href="#home" id="fallback">', '<ul data-menubar-pins hidden><li>Pins<ul><li><a href="#reference">Reference</a></li></ul></li></ul><a class="brand" href="#home" id="fallback">')
        .replace('</body>', '<div data-applet="counter" data-applet-resident aria-label="Background counter" data-menu-mode="none"></div><div data-applet="counter" data-applet-resident aria-label="Status counter"></div></body>');
      await route.fulfill({ response, body: html });
    });
    await page.route('**/tests/fixtures/menubar.js', async route => {
      const response = await route.fetch();
      const js = (await response.text()).replace('commands: function () { return [{ label:', `menus: function () {
        var mode = root.getAttribute('data-menu-mode');
        if (mode === 'none') return { none: true };
        if (mode === 'string') return { none: 'true', titles: [] };
        if (mode === 'false') return { none: false, titles: [] };
        if (mode === 'empty') return { titles: [] };
        if (mode === 'mixed') return { none: true, titles: [
          { label: 'Counter', items: [{ label: 'Unexpected', run: function () { __log.push('unexpected'); } }] }
        ], into: { View: [{ label: 'Unexpected contribution', run: function () { __log.push('unexpected'); } }] } };
        return null;
      },
      commands: function () { if (root.getAttribute('data-menu-mode') === 'none' || root.getAttribute('data-menu-mode') === 'mixed') __log.push('suppressed commands read'); return [{ label:`);
      await route.fulfill({ response, body: js });
    });
    await page.goto(ROOT + '/tests/fixtures/menubar.html');
    await page.waitForFunction(() => document.querySelectorAll('[data-applet-state="running"]').length === 4);
    const group = name => page.locator('.menubar-row > .menubar-menu[aria-label="' + name + '"]');
    const counter = page.locator('[data-win="counter"] [data-applet]');
    const resident = page.locator('[data-applet-resident][aria-label="Background counter"]');
    const status = page.locator('[data-applet-resident][aria-label="Status counter"]');
    const panel = page.locator('#menubar-panel');
    async function bar(phase) {
      const groups = await page.locator('.menubar-row > .menubar-menu').evaluateAll(nodes => nodes.filter(g => g.offsetParent).map(g => ({
        name: g.getAttribute('aria-label'),
        titles: [...g.querySelectorAll('.menubar-title')].map(t => t.textContent.trim())
      })));
      records.push({ phase, groups });
      return groups;
    }
    async function raise(key) {
      await page.evaluate(key => pudlWindows.raise(key), key);
      await settled(page);
      assert.equal(await page.evaluate(() => pudlWindows.state().top), key);
    }
    async function mode(locator, name) {
      await locator.evaluate((root, name) => {
        if (name === null) root.removeAttribute('data-menu-mode');
        else root.setAttribute('data-menu-mode', name);
        pudlMenubar.refresh();
      }, name);
      await settled(page);
    }
    async function names(phase, expected) {
      const groups = await bar(phase);
      assert.deepEqual(groups.map(g => g.name), expected);
      return groups;
    }
    const ordinary = ['Example', 'Status counter', 'Pins'];
    await raise('counter');
    await mode(counter, 'none');
    await names('both opted out', ordinary);
    assert.equal(await page.evaluate(() => __log.includes('suppressed commands read')), false,
      'a no-menu instance must not even request its fallback commands');
    await page.locator('.topbar').screenshot({ path: out('instance-none-corrected.png') });

    // Other sources are usable and remain the same when both opted-out
    // instances are running.
    await group('Status counter').getByRole('menuitem', { name: 'Actions', exact: true }).click();
    await panel.getByRole('menuitem', { name: 'Add one', exact: true }).click();
    assert.equal(await status.textContent(), '1');
    assert.equal(await resident.textContent(), '0');
    assert.equal(await counter.textContent(), '0');
    await group('Example').getByRole('menuitem', { name: 'View', exact: true }).click();
    await panel.getByRole('menuitemcheckbox', { name: 'Wide layout', exact: true }).click();
    assert.equal(await page.locator('#wide').getAttribute('aria-pressed'), 'true');
    await group('Pins').locator(':scope > .menubar-title').click();
    assert.equal(await panel.getByRole('menuitem', { name: 'Reference', exact: true }).count(), 1);
    await page.keyboard.press('Escape');

    // Unserved titles and into contributions must not win over none:true.
    await mode(counter, 'mixed');
    await names('explicit none wins over titles and into', ordinary);
    await group('Example').getByRole('menuitem', { name: 'View', exact: true }).click();
    assert.equal(await panel.getByText('Unexpected contribution', { exact: true }).count(), 0);
    await page.keyboard.press('Escape');
    for (const value of [null, 'empty', 'false', 'string']) {
      await mode(counter, value);
      const groups = await names('legacy ' + value, ordinary.concat('Counter'));
      assert.deepEqual(groups.at(-1).titles, ['Counter', 'Actions']);
    }
    await group('Counter').getByRole('menuitem', { name: 'Actions', exact: true }).click();
    await panel.getByRole('menuitem', { name: 'Add one', exact: true }).click();
    assert.equal(await counter.textContent(), '1');
    // A command from the old open panel cannot be invoked after opt-out.
    await group('Counter').getByRole('menuitem', { name: 'Actions', exact: true }).click();
    await counter.evaluate(root => root.setAttribute('data-menu-mode', 'none'));
    await panel.getByRole('menuitem', { name: 'Add one', exact: true }).click();
    assert.equal(await counter.textContent(), '1');
    await page.evaluate(() => pudlMenubar.refresh());
    await settled(page);
    await names('stale command refused', ordinary);

    // Per-instance choice is independent of which instance is front.
    await raise('notes');
    await names('ordinary notes in front', ordinary.concat('Notes'));
    await group('Example').getByRole('menuitem', { name: 'View', exact: true }).click();
    assert.equal(await panel.getByRole('menuitemcheckbox', { name: 'Wrap lines', exact: true }).count(), 1);
    await page.keyboard.press('Escape');
    await raise('counter');
    await names('counter in front again', ordinary);
    await group('Example').getByRole('menuitem', { name: 'View', exact: true }).click();
    assert.equal(await panel.getByText('Wrap lines', { exact: true }).count(), 0);
    await page.keyboard.press('Escape');
    await mode(resident, 'empty');
    await names('resident restored independently', ['Example', 'Background counter', 'Status counter', 'Pins']);
    await mode(resident, 'none');
    await names('resident suppression restored', ordinary);
    // The front article's own menu is still discovered.
    await page.evaluate(() => pudlWindows.open('article'));
    await settled(page);
    await names('article front', ordinary.concat('Coincidences'));
    await raise('counter');
    await names('article left', ordinary);
    assert.deepEqual(errors, []);
    console.log('PASS boolean opt-out, legacy fallback, resident isolation, source switching and stale command rejection');
  } finally {
    fs.writeFileSync(out('instance-none-states.json'), JSON.stringify(records, null, 2));
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
