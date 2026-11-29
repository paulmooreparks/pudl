'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { artifactPlan, targetSelection, treeMarker, profileName, MINIFIED_SMOKE } = require('../tests/ci-profile');
const suites = fs.readdirSync(path.join(__dirname, '../tests')).filter(n => n.endsWith('.test.js')).sort();

test('PR preserves all readable engine suites and limits minified work to twenty component smoke suites', () => {
  const plan = artifactPlan(suites, 'pr');
  assert.equal(plan.length, 7);
  for (const engine of ['chromium', 'firefox', 'webkit']) {
    const rows = plan.filter(p => p.engine === engine && !p.minified);
    assert.deepEqual(rows.flatMap(p => p.suites).sort(), suites);
    assert.ok(rows.every(p => p.skinSweep === (engine === 'chromium' ? 'full' : 'sample')));
  }
  const [smoke] = plan.filter(p => p.minified);
  assert.equal(smoke.shard, null);
  assert.equal(smoke.suites.length, 20);
  assert.equal(new Set(smoke.suites).size, 20);
  assert.ok(smoke.suites.every(n => !/skin|palette|appearance|material/.test(n)));
  assert.ok(smoke.suites.includes('windows.test.js'));
  assert.ok(smoke.suites.includes('start.test.js'));
  assert.throws(() => targetSelection(suites, 'pr', 'webkit', true));
  assert.throws(() => targetSelection(suites.filter(n => n !== MINIFIED_SMOKE[0]), 'pr', 'chromium', true), /Missing/);
});

test('full profiles retain four complete forms and cannot share a PR tree marker', () => {
  const plan = artifactPlan(suites, 'full');
  assert.equal(plan.length, 8);
  assert.equal(plan.reduce((n, p) => n + p.suites.length, 0), suites.length * 4);
  assert.ok(plan.every(p => p.skinSweep === 'full'));
  const tree = 'a'.repeat(40);
  assert.equal(treeMarker('full', tree), 'tested-tree-full-' + tree);
  assert.equal(treeMarker('pr', tree), 'tested-tree-' + tree);
  assert.throws(() => profileName('other'));
  assert.throws(() => treeMarker('full', 'short'));
});
