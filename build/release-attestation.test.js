'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { attestDraft } = require('./release-attestation');
const { verificationArgs } = require('./attest-release');
const options = { repo: 'example/library', releaseId: 42, tag: 'v0.112.1', commit: 'a'.repeat(40),
  zip: '/output/library.zip', manifest: '/output/manifest.json', zipHash: 'b'.repeat(64), manifestHash: 'c'.repeat(64) };
function harness({ old = false, ambiguous = false, failed = false, empty = false, watchFails = false } = {}) {
  const calls = []; let lists = 0;
  const row = { databaseId: 9, displayTitle: 'Attest release 42', headSha: options.commit, event: 'workflow_dispatch' };
  const gh = (...args) => {
    calls.push(args);
    if (args[0] === 'run' && args[1] === 'list') return JSON.stringify(++lists === 1 && !old ? [] : ambiguous ? [row, { ...row, databaseId: 10 }] : [row]);
    if (args[0] === 'workflow') return '';
    if (args[0] === 'run' && args[1] === 'watch') { if (watchFails) throw new Error('workflow failed'); return ''; }
    if (args[0] === 'api') return JSON.stringify({ status: 'completed', conclusion: failed ? 'failure' : 'success', head_sha: options.commit,
      event: 'workflow_dispatch', path: '.github/workflows/release-attest.yml', repository: { full_name: options.repo },
      head_repository: { full_name: options.repo }, html_url: 'https://github.com/example/library/actions/runs/9' });
    if (args[0] === 'attestation') return JSON.stringify(empty ? [] : [{ verified: true }]);
    throw new Error('Unexpected call ' + args.join(' '));
  };
  return { calls, gh, verificationArgs, wait: async () => {} };
}
test('draft dispatches once, waits for the unique run and verifies both assets', async () => {
  const h = harness(), result = await attestDraft(options, h);
  assert.equal(result.releaseId, 42);
  const dispatches = h.calls.filter(args => args[0] === 'workflow');
  assert.equal(dispatches.length, 1);
  assert.ok(dispatches[0].includes('main'));
  assert.ok(dispatches[0].includes('release_id=42'));
  assert.ok(dispatches[0].includes('zip_sha256=' + options.zipHash));
  assert.ok(dispatches[0].includes('manifest_sha256=' + options.manifestHash));
  assert.deepEqual(result.verified.map(item => item.file), [options.zip, options.manifest]);
  assert.ok(h.calls.filter(args => args[0] === 'attestation').every(args => args.at(-2) === '--format' && args.at(-1) === 'json'));
  assert.ok(h.calls.every(args => !args.includes('edit') && !args.includes('--draft=false')));
});
test('draft remains unpublished on old or ambiguous runs and verification failures', async () => {
  for (const [settings, message] of [[{ old: true }, /already has/], [{ ambiguous: true }, /Ambiguous/],
    [{ failed: true }, /did not complete/], [{ empty: true }, /No verified/], [{ watchFails: true }, /workflow failed/]]) {
    const h = harness(settings);
    await assert.rejects(attestDraft(options, h), message);
    assert.ok(h.calls.filter(args => args[0] === 'workflow').length <= 1);
  }
});
test('invalid release identities fail before dispatch', async () => {
  const h = harness();
  await assert.rejects(attestDraft({ ...options, releaseId: 0 }, h), /Invalid draft/);
  assert.equal(h.calls.length, 0);
});
