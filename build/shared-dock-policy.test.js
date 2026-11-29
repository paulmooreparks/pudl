const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

/* Exercise the actual private driver with explicit render/dispatch stubs.
   Browser cases below separately establish public rendering behavior. */
function driverContractChecks() {
  const vm = require('vm'), path = require('path');
  const source = fs.readFileSync(path.join(__dirname, '../dist/pudl-windows.js'), 'utf8');
  const part = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); assert.ok(start >= 0 && end > start); return source.slice(start, end); };
  const code = part('  function enterPolicyRender(owner)', '  function renderDockGroupsBody()') +
    part('  function apply(st, owner)', '  function applyBody(st, owner)') +
    part('    function refreshPolicy()', "    window.addEventListener('resize'");
  function setup() {
    const c = { policyStamp: null, policyGeneration: 0, policyDriver: false, policyPending: false, policyDeferred: false,
      policyOwner: null, renderDepth: 0, renderFailed: false, resumePolicy: null, syncing: 0, state: { open: ['one'] },
      width: 1400, events: 0, reported: [], cancelGesture: null, document: { activeElement: null },
      CSS: { escape: x => x }, CustomEvent: function () {}, forgetLayerSize() {}, restricted() { return false; },
      sharedEdges() { return ['left']; }, roomFor() { return {}; } };
    c.narrowLayer = c.autoCollapsed = () => c.width < 1000;
    c.layer = { hasAttribute: () => false, querySelectorAll: () => [], dispatchEvent() {
      c.events++; if (c.listener) try { c.listener(); } catch (error) { c.reported.push(error.message); }
    } };
    c.renderDockGroupsBody = () => { if (c.groupError) throw new Error('group sentinel'); c.rendered = c.width; };
    c.applyBody = (state, owner) => { if (c.before) c.before(); c.renderDockGroups(owner); if (c.tail) c.tail(); if (c.applyError) throw new Error('apply sentinel'); };
    vm.createContext(c); vm.runInContext(code, c); return c;
  }
  let c = setup();
  c.cancelGesture = () => { assert.equal(c.policyDriver, true); c.cancelGesture = null; c.refreshPolicy(); };
  c.listener = () => { assert.equal(c.policyOwner, null); assert.equal(c.policyDriver, true); c.refreshPolicy(); };
  c.refreshPolicy(); assert.equal(c.events, 1); c.refreshPolicy(); assert.equal(c.events, 1);
  for (const mode of ['empty', 'restoring', 'unfinished']) {
    c = setup(); let tail = false, once = true;
    if (mode === 'empty') c.state.open = [];
    if (mode === 'restoring') c.syncing = 1;
    if (mode !== 'unfinished') { c.refreshPolicy(); assert.equal(c.policyDeferred, true); }
    c.syncing = 0; c.state.open = ['one'];
    c.before = () => { if (mode === 'unfinished' && once) { once = false; c.refreshPolicy(); assert.equal(c.events, 0); } };
    c.tail = () => { tail = true; };
    c.listener = () => { assert.equal(tail, true); if (c.events === 1) { c.width = 800; c.apply(c.state); c.width = 1400; } };
    c.apply(c.state); assert.equal(c.events, 2); assert.equal(c.rendered, 1400); assert.equal(c.renderDepth, 0);
    c.refreshPolicy(); assert.equal(c.events, 2);
  }
  c = setup(); c.applyError = true;
  assert.throws(() => c.refreshPolicy(), /apply sentinel/); assert.equal(c.events, 0); assert.equal(c.policyDriver, false); assert.equal(c.policyOwner, null); assert.equal(c.renderDepth, 0);
  c = setup(); let once = true;
  c.before = () => { if (!once) return; once = false; c.groupError = true; try { c.renderDockGroups(); } catch {} c.groupError = false; };
  c.refreshPolicy(); assert.equal(c.events, 0); assert.equal(c.policyStamp, null);
  c = setup(); c.listener = () => { if (c.events === 1) { c.apply(c.state); throw new Error('listener sentinel'); } };
  c.refreshPolicy(); assert.equal(c.events, 2); assert.deepEqual(c.reported, ['listener sentinel']);
  console.log('PASS policy driver finite reentrancy, outer-tail deferral, quiescence and error unwind');
}

test('policy driver reentrancy, deferral, quiescence and error unwind', driverContractChecks);
