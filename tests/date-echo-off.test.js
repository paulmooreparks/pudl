const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launch, ROOT, out, engine } = require('./lib');

(async () => {
  const browser = await launch();
  const evidence = [];
  try {
    const page = await browser.newPage({ viewport: { width: 920, height: 1040 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(ROOT + '/tests/fixtures/date-echo-off.html');
    await page.locator('#off-valid-text').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      window.echoReferences = new Map([...document.querySelectorAll('input[data-date]')].map(s => [s.id, s.nextElementSibling.nextElementSibling]));
      window.liveChanges = [];
      new MutationObserver(records => {
        for (const record of records) {
          const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
          const echo = target && target.closest('.date-echo');
          if (echo) window.liveChanges.push({
            id: echo.id, text: echo.textContent,
            added: [...record.addedNodes].map(node => node.textContent)
          });
        }
      }).observe(document.querySelector('form'), { subtree: true, childList: true, characterData: true });
    });
    const field = id => page.locator('#' + id + '-text');
    const snapshot = id => page.evaluate(id => {
      const source = document.getElementById(id), wrap = source.nextElementSibling, echo = wrap.nextElementSibling;
      const field = wrap.querySelector('input'), next = source.parentElement.querySelector('.next');
      const style = getComputedStyle(echo);
      return {
        id, value: source.value, text: field.value, message: field.validationMessage,
        invalid: field.getAttribute('aria-invalid'), sourceValid: source.validity.valid, proxyValid: field.validity.valid,
        description: field.getAttribute('aria-describedby'), echo: echo.textContent, echoId: echo.id,
        live: echo.getAttribute('aria-live'), hidden: echo.hidden, position: style.position,
        visibility: style.visibility, display: style.display, clip: style.clipPath,
        gap: next.getBoundingClientRect().top - wrap.getBoundingClientRect().bottom,
        retained: window.echoReferences.get(id) === echo
      };
    }, id);
    const cdp = engine === 'chromium' ? await page.context().newCDPSession(page) : null;
    if (cdp) await cdp.send('Accessibility.enable');
    async function accessibility(selector) {
      const root = await cdp.send('DOM.getDocument');
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.root.nodeId, selector });
      const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
      return nodes[0];
    }
    const axEvidence = [];
    async function describe(id, phase, expected, error) {
      if (!cdp) return;
      const row = await snapshot(id);
      const control = await accessibility('#' + id + '-text');
      const live = await accessibility('#' + row.echoId);
      axEvidence.push({ id, phase, control, live });
      assert.equal(control.description && control.description.value || '', expected);
      assert.equal(live.ignored, false, 'the same live region stays in the accessibility tree');
      assert.equal(live.properties.find(p => p.name === 'live').value.value, 'polite');
      if (error) assert.ok(control.description.value.includes(error));
    }
    async function record(id, phase) {
      const row = await snapshot(id);
      evidence.push({ phase, ...row });
      assert.equal(row.retained, true);
      assert.equal(row.live, 'polite');
      assert.equal(row.hidden, false, 'keep the live region mounted');
      assert.notEqual(row.display, 'none', 'keep the live region in the accessibility tree');
      assert.notEqual(row.visibility, 'hidden');
      return row;
    }
    function silent(row, description = null) {
      assert.equal(row.echo, '', 'suppressed readback must never populate the live region');
      assert.equal(row.description, description);
      assert.equal(row.position, 'absolute', 'suppressed readback must not reserve a row');
    }
    function speaking(row, pattern, authored = '') {
      assert.match(row.echo, pattern);
      assert.equal(row.description, (authored + ' ' + row.echoId).trim());
      assert.notEqual(row.position, 'absolute');
    }
    for (const suffix of ['valid', 'empty', 'time']) {
      const standard = await record('current-' + suffix, 'default');
      const compact = await record('off-' + suffix, 'initial off');
      assert.notEqual(standard.echo, '');
      assert.equal(standard.description, standard.echoId);
      silent(compact);
      assert.ok(standard.gap > compact.gap, 'the following field uses the freed space');
      assert.equal(compact.proxyValid, true);
    }
    const standardValid = await snapshot('current-valid');
    const compactValid = await snapshot('off-valid');
    const compactGap = compactValid.gap;
    await page.evaluate(() => document.querySelector('#off-valid').setAttribute('aria-describedby','help help2'));
    await page.waitForFunction(() => document.querySelector('#off-valid-text').getAttribute('aria-describedby') === 'help help2');
    silent(await record('off-valid', 'authored descriptions'), 'help help2');
    await describe('off-valid', 'valid', 'Use the appointment date. Use the local calendar.');
    await field('off-valid').fill('2026-02-31');
    let row = await record('off-valid', 'parse error');
    speaking(row, /Not a date yet/, 'help help2');
    assert.equal(row.invalid, 'true');
    assert.equal(row.gap, standardValid.gap);
    assert.equal(row.value, '2026-12-07');
    await describe('off-valid', 'invalid', 'Use the appointment date. Use the local calendar. ' + row.echo, 'Not a date yet');
    await page.evaluate(() => document.querySelector('#off-valid').setAttribute('aria-describedby','help2'));
    await page.waitForFunction(() => document.querySelector('#off-valid-text').getAttribute('aria-describedby').startsWith('help2 '));
    speaking(await record('off-valid', 'changed authored description'), /Not a date yet/, 'help2');
    await field('off-valid').fill('2026-12-08');
    row = await record('off-valid', 'parseable draft before reporting');
    silent(row, 'help2');
    assert.equal(row.proxyValid, false, 'unconfirmed draft still refuses submission');
    await page.locator('#outside').focus();
    row = await record('off-valid', 'corrected and committed');
    silent(row, 'help2');
    assert.equal(row.value, '2026-12-08');
    assert.equal(row.proxyValid, true);
    assert.equal(row.invalid, null);
    assert.equal(row.gap, compactGap);
    await describe('off-valid', 'corrected', 'Use the local calendar.');
    // Constraint, native reporting, and pending confirmation keep their existing triggers.
    await page.evaluate(() => document.querySelector('#off-valid').setAttribute('min','2026-12-01'));
    await field('off-valid').fill('2026-11-30');
    row = await record('off-valid', 'range error');
    speaking(row, /outside the dates allowed/, 'help2');
    assert.equal(row.proxyValid, false);
    await field('off-valid').fill('2026-12-09');
    await page.evaluate(() => document.querySelector('#off-valid-text').checkValidity());
    row = await record('off-valid', 'reported confirmation');
    speaking(row, /confirm the value/, 'help2');
    await page.locator('#outside').focus();
    silent(await record('off-valid', 'confirmed'), 'help2');
    await page.evaluate(() => { const s = document.querySelector('#off-valid'); s.setCustomValidity('Host refusal'); pudlDate.refresh(s); s.checkValidity(); });
    speaking(await record('off-valid', 'reported custom error'), /Host refusal/, 'help2');
    await page.evaluate(() => { const s = document.querySelector('#off-valid'); s.setCustomValidity(''); pudlDate.refresh(s); });
    silent(await record('off-valid', 'custom error removed'), 'help2');
    await page.evaluate(() => { const s = document.querySelector('#off-empty'); s.required = true; pudlDate.refresh(s); });
    row = await record('off-empty', 'pristine required');
    assert.equal(row.invalid, null);
    speaking(row, /e\.g\./);
    await page.evaluate(() => document.querySelector('#off-empty').checkValidity());
    row = await record('off-empty', 'reported required');
    speaking(row, /Choose a date/);
    assert.equal(row.invalid, 'true');
    await field('off-empty').fill('2026-12-10');
    await page.locator('#outside').focus();
    silent(await record('off-empty', 'required corrected'));
    await page.evaluate(() => document.querySelector('#off-time').setAttribute('step','900'));
    await field('off-time').fill('10:07');
    speaking(await record('off-time', 'step error'), /not one of the times allowed/);
    await field('off-time').fill('10:15');
    await page.locator('#outside').focus();
    silent(await record('off-time', 'step corrected'));
    await page.evaluate(() => document.querySelector('#off-time').removeAttribute('data-date-echo'));
    await page.waitForFunction(() => document.querySelector('#off-time').nextElementSibling.nextElementSibling.textContent !== '');
    speaking(await record('off-time', 'default restored'), /10:15/);
    await page.evaluate(() => document.querySelector('#off-time').setAttribute('data-date-echo','off'));
    await page.waitForFunction(() => document.querySelector('#off-time').nextElementSibling.nextElementSibling.textContent === '');
    silent(await record('off-time', 'off restored'));
    await page.evaluate(() => {
      document.querySelector('#off-empty').required = false;
      document.querySelector('form').reset();
    });
    await page.waitForFunction(() => document.querySelector('#off-valid-text').value === '2026-12-07');
    silent(await record('off-valid', 'form reset'), 'help2');
    silent(await record('off-empty', 'optional reset'));
    // A direct pair comparison uses the same invalid entry and correction in both modes.
    for (const id of ['current-invalid','off-invalid']) {
      await field(id).fill('2026-02-31');
      await page.locator('#outside').focus();
    }
    const defaultInvalid = await record('current-invalid','comparison invalid');
    const offInvalid = await record('off-invalid','comparison invalid');
    assert.equal(offInvalid.echo, defaultInvalid.echo);
    assert.equal(offInvalid.gap, defaultInvalid.gap);
    await page.evaluate(() => document.activeElement.blur());
    await page.screenshot({ path: out('date-echo-comparison.png'), fullPage: true });
    await field('off-invalid').fill('2026-12-07');
    await page.locator('#outside').focus();
    row = await record('off-invalid','comparison corrected');
    silent(row);
    assert.equal(row.gap, compactGap);
    await page.evaluate(() => document.activeElement.blur());
    await page.screenshot({ path: out('date-echo-corrected.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log('PASS opt-in readback, accessible invalid feedback, authored descriptions, correction and geometry');
    const changes = await page.evaluate(() => window.liveChanges);
    const compactInvalid = changes.filter(change => change.id === offInvalid.echoId);
    assert.ok(compactInvalid.some(change => change.added.some(text => text.includes('Not a date yet'))));
    assert.ok(compactInvalid.every(change => change.added.every(text => !text.includes('Monday, 7 December 2026'))),
      'valid readback must never be inserted into the opted-out live region');
    fs.writeFileSync(out('date-echo-live-changes.json'), JSON.stringify(changes, null, 2));
    if (cdp) fs.writeFileSync(out('date-echo-accessibility.json'), JSON.stringify(axEvidence, null, 2));
  } finally {
    fs.writeFileSync(out('date-echo-states.json'), JSON.stringify(evidence, null, 2));
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
