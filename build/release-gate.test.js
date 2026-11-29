'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { findFullGate } = require('./release-gate');
const repo = 'example/library', tree = 'a'.repeat(40), revision = 'b'.repeat(40);
const marker = { id: 7, name: 'tested-tree-full-' + tree, expired: false, workflow_run: { id: 8 } };
const run = { status: 'completed', conclusion: 'success', path: '.github/workflows/test.yml', event: 'workflow_dispatch',
  repository: { full_name: repo }, head_repository: { full_name: repo }, head_sha: revision, html_url: 'https://github.com/example/library/actions/runs/8' };
function lookup(artifacts = [marker], changes = {}, actualTree = tree) {
  return endpoint => {
    if (endpoint.includes('/actions/artifacts?')) return { artifacts };
    if (endpoint.endsWith('/actions/runs/8')) return { ...run, ...changes };
    if (endpoint.endsWith('/git/commits/' + revision)) return { tree: { sha: actualTree } };
    throw new Error('Unexpected endpoint ' + endpoint);
  };
}
test('release accepts only a successful full-profile run for the same tree', () => {
  assert.deepEqual(findFullGate(repo, tree, lookup()), { url: run.html_url, revision, artifact: 7 });
  assert.ok(findFullGate(repo, tree, lookup([marker], { event: 'schedule' })));
  assert.equal(findFullGate(repo, tree, lookup([], {})), null);
});
test('release rejects PR-only, expired, foreign, failed and wrong-tree evidence', () => {
  for (const invalid of [{ ...marker, name: 'tested-tree-' + tree }, { ...marker, expired: true }, { ...marker, workflow_run: null }]) {
    assert.equal(findFullGate(repo, tree, lookup([invalid])), null);
  }
  for (const invalid of [{ event: 'pull_request' }, { status: 'in_progress' }, { conclusion: 'failure' },
    { path: '.github/workflows/other.yml' }, { repository: { full_name: 'other/library' } },
    { head_repository: { full_name: 'fork/library' } }, { head_sha: 'short' }]) {
    assert.equal(findFullGate(repo, tree, lookup([marker], invalid)), null);
  }
  assert.equal(findFullGate(repo, tree, lookup([marker], {}, 'c'.repeat(40))), null);
});
test('release searches subsequent artifact pages and fails closed on bad responses', () => {
  const calls = [];
  const api = lookup();
  const found = findFullGate(repo, tree, endpoint => {
    calls.push(endpoint);
    if (endpoint.endsWith('&page=1')) return { artifacts: Array.from({ length: 100 }, () => ({ ...marker, expired: true })) };
    return api(endpoint);
  });
  assert.equal(found.revision, revision);
  assert.ok(calls.some(endpoint => endpoint.endsWith('page=2')));
  assert.throws(() => findFullGate(repo, tree, () => ({})), /Invalid artifact/);
  assert.throws(() => findFullGate(repo, 'short', api), /full tree hash/);
  assert.throws(() => findFullGate(repo, tree, () => { throw new Error('API unavailable'); }), /API unavailable/);
});
