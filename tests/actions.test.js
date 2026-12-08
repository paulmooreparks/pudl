/* Applet actions (0.68.0, specification 0.28.0 chapter 9): the note
   sample's manifest and its request verb in the catalog, schemas checked
   at both ends, a module's pure action, the open editor's live actions,
   the grant and the confirm hook, a question for the reader, an
   idempotent second call, a command that names its action, and the
   deprecated pudlActions name. */
const { launch, ROOT, settled } = require('./lib');
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + (detail || '')));
  if (!ok) failures++;
}

(async () => {
  const browser = await launch();
  const p = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [], warnings = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'warning') warnings.push(m.text()); });
  await p.goto(ROOT + '/samples/commands.html');
  await p.waitForSelector('.applet-toolbars .toolbar [data-command="bold"] .glyph');

  const r = await p.evaluate(async () => {
    const out = {};
    const cat = await pudlApplets.catalog();
    out.refs = cat.flatMap(m => m.actions.map(a => a.ref));
    out.problems = await pudlApplets.problems();
    out.request = cat.find(m => m.id === 'notes').actions[0];
    out.stats = await pudlApplets.run('sample.notes/stats@1', { text: '# One\ntwo three' });
    try { await pudlApplets.run('sample.notes/stats@1', { text: 7 }); } catch (e) { out.badInput = e.message; }
    try { await pudlApplets.run('sample.notes/stats@1', { text: 'a', extra: 1 }); } catch (e) { out.extraInput = e.message; }
    out.read = await pudlApplets.run('sample.notes/read@1', {});
    out.resolved = await pudlApplets.run('sample.notes/resolve-comment@1', { line: 2 });
    out.again = await pudlApplets.run('sample.notes/resolve-comment@1', { line: 2 });
    try { await pudlApplets.run('there.is/none@1', {}); } catch (e) { out.missing = e.message; }
    /* With no confirm hook, an agent without a grant is refused. */
    const hook = pudlApplets.confirm;
    pudlApplets.confirm = undefined;
    try { await pudlApplets.run('sample.notes/save@1', {}, { owner: { kind: 'agent' } }); } catch (e) { out.refused = e.message; }
    out.granted = await pudlApplets.run('sample.notes/save@1', {}, { grant: ['notification.post'] });
    pudlApplets.confirm = hook;
    /* The same identity twice is one call. */
    const a = await pudlApplets.invoke('sample.notes/stats@1', { text: 'x y' }, { id: 'same-call' });
    const b = await pudlApplets.invoke('sample.notes/stats@1', { text: 'x y' }, { id: 'same-call' });
    out.idempotent = a.id === b.id && pudlApplets.invocations().filter(v => v.id === 'same-call').length === 1;
    try { await pudlApplets.invoke('sample.notes/stats@1', { text: 'z' }, { id: 'same-call' }); } catch (e) { out.otherCall = e.message; }
    out.oldName = (await pudlActions.run('sample.notes/stats@1', { text: 'a b c' })).words;
    return out;
  });
  check('the catalog holds the manifest\'s actions and the request verb', ['sample.notes/stats@1', 'sample.notes/read@1', 'sample.notes/save@1', 'sample.notes/resolve-comment@1', 'sample.notes/ask-title@1', 'notes/open-note@1'].every(x => r.refs.includes(x)) && !r.problems.length, JSON.stringify(r.refs));
  check('the request verb is an action that needs window.open and runs once', r.request.ref === 'notes/open-note@1' && r.request.capabilities.join() === 'window.open' && r.request.replay === 'once', JSON.stringify(r.request));
  check('a module\'s pure action answers', JSON.stringify(r.stats) === '{"words":3,"lines":2,"headings":1}', JSON.stringify(r.stats));
  check('input of the wrong type is refused, saying where', /invalid input to sample\.notes\/stats@1 at text/.test(r.badInput || ''), r.badInput);
  check('input the schema does not allow is refused', /invalid input/.test(r.extraInput || ''), r.extraInput);
  check('the open editor answers a live action', typeof r.read.text === 'string' && r.read.comments.length === 2, JSON.stringify(r.read).slice(0, 120));
  check('a live action changes the open note, once', r.resolved.resolved === true && r.again.resolved === false, JSON.stringify([r.resolved, r.again]));
  check('a missing action is named', r.missing === 'there is no action there.is/none@1', r.missing);
  check('an agent with no grant is refused a capability, saying which', /needs notification\.post, which this caller was not granted/.test(r.refused || ''), r.refused);
  check('a caller granted the capability may run it', r.granted && typeof r.granted.saved === 'boolean', JSON.stringify(r.granted));
  check('a second call with the same identity is the first', r.idempotent && /was a different call/.test(r.otherCall || ''), r.otherCall);
  check('the deprecated name still works, and says so once', r.oldName === 3 && warnings.filter(w => /pudlActions is deprecated/.test(w)).length === 1, JSON.stringify(warnings));

  /* The confirm hook asks the reader, and Don't Allow refuses. */
  await p.click('textarea');
  await p.keyboard.type(' more');
  const denied = p.evaluate(() => pudlApplets.run('sample.notes/save@1', {}, { owner: { kind: 'agent', id: 'a test' } }).then(() => 'ran', e => e.message));
  await p.waitForSelector('#confirm-dialog[open]');
  const asked = await p.textContent('#confirm-body');
  await p.click('#confirm-dialog button[value="no"]');
  check('the confirm hook asks the reader, naming who and what', /a test wants to run Save the Open Note/.test(asked) && /notification\.post/.test(asked), asked);
  check('not allowing it refuses the call', /which was not allowed/.test(await denied));

  /* A human action asks in a PUDL dialog. */
  const named = p.evaluate(() => pudlApplets.run('sample.notes/ask-title@1', { suggestion: 'Groceries' }, { grant: ['attention.request'] }));
  await p.waitForSelector('dialog.applet-ask[open]');
  await p.fill('dialog.applet-ask textarea', 'Groceries');
  await p.click('dialog.applet-ask button[type="submit"]');
  const answer = await named;
  check('a human action asks the reader and gives the answer', answer.response && answer.response.title === 'Groceries', JSON.stringify(answer));

  /* A command naming an action: Word Count runs it and says the result. */
  await p.evaluate(() => pudlCommands.run('word-count', undefined, document.querySelector('[data-applet="notes"]')));
  await settled(p);
  const status = await p.textContent('.notes-status');
  check('a command that calls its action shows the result', /\d+ words, \d+ lines, \d+ headings?\./.test(status), status);
  const listed = await p.evaluate(() => pudlCommands.list(document.querySelector('[data-applet="notes"]')).find(c => c.id === 'save').action);
  check('a command lists the action it presents', listed === 'sample.notes/save@1', listed);

  /* A mixed manifest: a valid action whose handles verb the applet does not
     declare is unavailable and reported in problems(), while ordinary sibling
     actions and declared handling actions remain discoverable and invocable. */
  const testManifests = {
    '/mixed.json': {
      id: 'sample.mixed',
      version: '1.0.0',
      apiVersion: 1,
      title: 'Mixed Sample',
      description: 'Mixed valid and undeclared-handles actions.',
      module: 'mixed-actions.js',
      actions: [
        {
          ref: 'sample.mixed/open-undeclared@1',
          title: 'Open Undeclared',
          description: 'Uses a handles verb the applet does not declare.',
          inputSchema: { type: 'object', additionalProperties: false, properties: { path: { type: 'string' } } },
          outputSchema: { type: 'object', required: ['opened'], properties: { opened: { type: 'boolean' }, view: { type: 'string' } } },
          capabilities: ['window.open'],
          replay: 'once',
          handles: 'open-undeclared'
        },
        {
          ref: 'sample.mixed/ping@1',
          title: 'Ping',
          description: 'Echo a word back.',
          inputSchema: { type: 'object', additionalProperties: false, required: ['word'], properties: { word: { type: 'string' } } },
          outputSchema: { type: 'object', additionalProperties: false, required: ['echoed'], properties: { echoed: { type: 'string' } } },
          capabilities: [],
          replay: 'pure'
        },
        {
          ref: 'sample.mixed/open-declared@1',
          title: 'Open Declared',
          description: 'Uses a handles verb the applet declares.',
          inputSchema: { type: 'object', additionalProperties: false, properties: { path: { type: 'string' } } },
          outputSchema: { type: 'object', required: ['opened'], properties: { opened: { type: 'boolean' }, view: { type: 'string' } } },
          capabilities: ['window.open'],
          replay: 'once',
          handles: 'open-declared'
        }
      ]
    },
    '/bad-struct.json': {
      id: 'sample.bad-struct',
      version: '1.0.0',
      apiVersion: 1,
      title: 'Bad Structure',
      actions: [
        {
          ref: 'sample.bad-struct/no-cap@1',
          title: 'Missing Capability',
          description: 'Undeclared handles verb without window.open capability.',
          inputSchema: { type: 'object', properties: {} },
          outputSchema: { type: 'object', properties: {} },
          capabilities: [],
          replay: 'once',
          handles: 'undeclared'
        },
        {
          ref: 'sample.bad-struct/ok@1',
          title: 'Sibling',
          description: 'Valid sibling behind a structurally invalid action.',
          inputSchema: { type: 'object', properties: {} },
          outputSchema: { type: 'object', properties: {} },
          capabilities: [],
          replay: 'pure',
          live: true
        }
      ]
    },
    '/dup-ref.json': {
      id: 'sample.dup-ref',
      version: '1.0.0',
      apiVersion: 1,
      title: 'Duplicate Ref',
      actions: [
        {
          ref: 'sample.dup-ref/same@1',
          title: 'First Undeclared',
          description: 'Undeclared handles action with a duplicated ref.',
          inputSchema: { type: 'object', properties: {} },
          outputSchema: { type: 'object', properties: {} },
          capabilities: ['window.open'],
          replay: 'once',
          handles: 'undeclared'
        },
        {
          ref: 'sample.dup-ref/same@1',
          title: 'Second Duplicate',
          description: 'Duplicate ref in the same manifest.',
          inputSchema: { type: 'object', properties: {} },
          outputSchema: { type: 'object', properties: {} },
          capabilities: [],
          replay: 'pure',
          live: true
        }
      ]
    },
    '/dup-id.json': {
      id: 'sample.mixed',
      version: '1.0.0',
      apiVersion: 1,
      title: 'Duplicate Provider',
      actions: [
        {
          ref: 'sample.mixed/other@1',
          title: 'Other',
          description: 'Another action on a duplicate provider id.',
          inputSchema: { type: 'object', properties: {} },
          outputSchema: { type: 'object', properties: {} },
          capabilities: [],
          replay: 'pure',
          live: true
        }
      ]
    }
  };
  await p.route('**/__test_actions__/*.json', route => {
    const file = new URL(route.request().url()).pathname.replace(/^\/__test_actions__/, '');
    const body = testManifests[file];
    return body ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
      : route.fulfill({ status: 404, body: 'not found' });
  });

  const mixed = await p.evaluate(async () => {
    const out = {};
    pudlApplets.define('mixed', {
      page: '/samples/commands.html',
      actions: '/__test_actions__/mixed.json',
      handles: { 'open-declared': { param: 'item' }, 'synth-only': { param: 'item' } }
    });
    pudlApplets.provide('sample.mixed', {
      'ping@1': function (input) { return { output: { echoed: input.word } }; }
    });
    const cat = await pudlApplets.catalog();
    const manifest = cat.find(m => m.id === 'sample.mixed');
    const reqManifest = cat.find(m => m.id === 'mixed.requests' || m.id === 'mixed');
    out.refs = manifest ? manifest.actions.map(a => a.ref) : [];
    out.reqRefs = reqManifest ? reqManifest.actions.map(a => a.ref) : [];
    out.problems = await pudlApplets.problems();
    try { out.descUndeclared = await pudlApplets.describe('sample.mixed/open-undeclared@1'); } catch (e) { out.descUndeclaredErr = e.message; }
    try { out.invUndeclared = await pudlApplets.invoke('sample.mixed/open-undeclared@1', { path: 'a' }, { grant: 'all' }); } catch (e) { out.invUndeclaredErr = e.message; }
    try { out.runUndeclared = await pudlApplets.run('sample.mixed/open-undeclared@1', { path: 'a' }, { grant: 'all' }); } catch (e) { out.runUndeclaredErr = e.message; }

    try { out.descPing = await pudlApplets.describe('sample.mixed/ping@1'); } catch (e) { out.descPingErr = e.message; }
    try { out.invPing = await pudlApplets.invoke('sample.mixed/ping@1', { word: 'hello' }); } catch (e) { out.invPingErr = e.message; }
    try { out.runPing = await pudlApplets.run('sample.mixed/ping@1', { word: 'world' }); } catch (e) { out.runPingErr = e.message; }

    try { out.descDeclared = await pudlApplets.describe('sample.mixed/open-declared@1'); } catch (e) { out.descDeclaredErr = e.message; }
    const origOpen = window.open;
    const openedUrls = [];
    window.open = function (u) { openedUrls.push(u); return {}; };
    try {
      out.runDeclared = await pudlApplets.run('sample.mixed/open-declared@1', { path: 'doc-1' }, { grant: 'all' });
    } catch (e) {
      out.runDeclaredErr = e.message;
    } finally {
      window.open = origOpen;
    }
    out.openedUrls = openedUrls;
    return out;
  });

  check('mixed manifest excludes undeclared handles action from catalog and adds declared and ordinary siblings',
        mixed.refs.length === 2 && mixed.refs.includes('sample.mixed/ping@1') && mixed.refs.includes('sample.mixed/open-declared@1') &&
        !mixed.refs.includes('sample.mixed/open-undeclared@1'), JSON.stringify(mixed.refs));
  check('mixed manifest identifies undeclared handles action in problems()',
        mixed.problems.length === 1 && mixed.problems[0] === 'sample.mixed: sample.mixed/open-undeclared@1 handles open-undeclared, which the applet does not declare',
        JSON.stringify(mixed.problems));
  check('undeclared handles action is rejected by describe(), invoke() and run()',
        /there is no action sample\.mixed\/open-undeclared@1/.test(mixed.descUndeclaredErr || '') &&
        /there is no action sample\.mixed\/open-undeclared@1/.test(mixed.invUndeclaredErr || '') &&
        /there is no action sample\.mixed\/open-undeclared@1/.test(mixed.runUndeclaredErr || ''),
        JSON.stringify([mixed.descUndeclaredErr, mixed.invUndeclaredErr, mixed.runUndeclaredErr]));
  check('ordinary sibling in mixed manifest remains discoverable and invocable via invoke() and run()',
        mixed.descPing && mixed.descPing.ref === 'sample.mixed/ping@1' &&
        mixed.invPing && mixed.invPing.status === 'done' && mixed.invPing.output && mixed.invPing.output.echoed === 'hello' &&
        mixed.runPing && mixed.runPing.echoed === 'world',
        JSON.stringify([mixed.descPingErr, mixed.invPing || mixed.invPingErr, mixed.runPing || mixed.runPingErr]));
  check('declared handles sibling covers its verb and stays discoverable and invocable',
        mixed.descDeclared && mixed.descDeclared.ref === 'sample.mixed/open-declared@1' &&
        mixed.reqRefs.join(',') === 'mixed/synth-only@1' &&
        mixed.runDeclared && mixed.runDeclared.opened === true && mixed.runDeclared.view === 'tab' &&
        mixed.openedUrls.length === 1 && /item=doc-1$/.test(mixed.openedUrls[0]),
        JSON.stringify([mixed.descDeclaredErr, mixed.reqRefs, mixed.runDeclared || mixed.runDeclaredErr, mixed.openedUrls]));

  const preserved = await p.evaluate(async () => {
    const out = {};
    pudlApplets.publish('/__test_actions__/bad-struct.json');
    out.catBadStruct = (await pudlApplets.catalog()).flatMap(m => m.actions.map(a => a.ref));
    out.probBadStruct = await pudlApplets.problems();

    pudlApplets.publish('/__test_actions__/dup-ref.json');
    out.catDupRef = (await pudlApplets.catalog()).flatMap(m => m.actions.map(a => a.ref));
    out.probDupRef = await pudlApplets.problems();

    pudlApplets.publish('/__test_actions__/dup-id.json');
    out.catDupId = (await pudlApplets.catalog()).flatMap(m => m.actions.map(a => a.ref));
    out.probDupId = await pudlApplets.problems();
    return out;
  });

  check('structural validation still refuses manifest even on an action with undeclared handles',
        !preserved.catBadStruct.includes('sample.bad-struct/ok@1') &&
        !preserved.catBadStruct.includes('sample.bad-struct/no-cap@1') &&
        preserved.probBadStruct.length === 2 &&
        preserved.probBadStruct.includes('sample.bad-struct: sample.bad-struct/no-cap@1 opens a window without window.open'),
        JSON.stringify(preserved.probBadStruct));
  check('duplicate action ref check still refuses manifest across undeclared handles actions',
        !preserved.catDupRef.includes('sample.dup-ref/same@1') &&
        preserved.probDupRef.length === 3 &&
        preserved.probDupRef.includes('sample.dup-ref: invalid or duplicate action sample.dup-ref/same@1'),
        JSON.stringify(preserved.probDupRef));
  check('duplicate provider id check still refuses manifest',
        !preserved.catDupId.includes('sample.mixed/other@1') &&
        preserved.probDupId.length === 4 &&
        preserved.probDupId.includes('sample.mixed: invalid or duplicate provider id'),
        JSON.stringify(preserved.probDupId));

  check('no page errors', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(failures ? failures + ' check(s) failed' : 'all checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
