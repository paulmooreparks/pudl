const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { inputs, validateContext, validateRelease, selectAssets, verificationArgs, assertGhVersion, downloadSubjects, checkDraftAccess } = require('./attest-release');
const repo = 'paulmooreparks/pudl', commit = 'a'.repeat(40), tag = 'v0.113.0';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const zip = Buffer.from('invented ZIP bytes');
const manifest = Buffer.from(JSON.stringify({ version: '0.113.0', tag, commit, files: [] }));
const env = { RELEASE_ID: '42', RELEASE_TAG: tag, RELEASE_COMMIT: commit, ZIP_SHA256: hash(zip), MANIFEST_SHA256: hash(manifest),
  GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REPOSITORY: repo, GITHUB_REF: 'refs/heads/main', GITHUB_SHA: commit,
  GITHUB_WORKFLOW_REF: repo + '/.github/workflows/release-attest.yml@refs/heads/main' };
const value = inputs(env);
const release = { id: 42, tag_name: tag, draft: true, url: 'https://api.github.com/repos/' + repo + '/releases/42' };

test('draft probe performs only the guarded release GET and rejects foreign context or draft identity', () => {
  const ref = 'refs/heads/fix/release-draft-attestation-permissions-20261129';
  const probe = { ...env, GITHUB_REF: ref, GITHUB_WORKFLOW_REF: repo + '/.github/workflows/release-attest.yml@' + ref };
  const calls = [];
  const result = checkDraftAccess(value, probe, commit, commit, endpoint => { calls.push(endpoint); return release; });
  assert.deepEqual(calls, ['repos/' + repo + '/releases/42']);
  assert.equal(result.checkOnly, true);
  for (const change of [{ GITHUB_EVENT_NAME: 'push' }, { GITHUB_REPOSITORY: 'fork/pudl' },
    { GITHUB_REF: 'refs/heads/main' }, { GITHUB_SHA: 'b'.repeat(40) }, { GITHUB_WORKFLOW_REF: 'other' }]) {
    assert.throws(() => checkDraftAccess(value, { ...probe, ...change }, commit, commit, () => { throw new Error('must not fetch'); }), /context/);
  }
  assert.throws(() => checkDraftAccess(value, probe, commit, 'b'.repeat(40), () => release), /context/);
  for (const change of [{ id: 43 }, { tag_name: 'v9.9.9' }, { draft: false }]) {
    assert.throws(() => checkDraftAccess(value, probe, commit, commit, () => ({ ...release, ...change })), /identity/);
  }
  assert.throws(() => checkDraftAccess(value, probe, commit, commit, () => { throw new Error('HTTP 403'); }), /403/);
});
const assets = [[7, 'pudl-0.113.0.zip', zip], [8, 'pudl-0.113.0-dist-manifest.json', manifest]].map(([id, name, bytes]) =>
  ({ id, name, state: 'uploaded', size: bytes.length, digest: 'sha256:' + hash(bytes), url: 'https://api.github.com/repos/' + repo + '/releases/assets/' + id }));

test('attestation requires main dispatch, checkout and peeled tag to equal the requested commit', () => {
  validateContext(value, env, commit, commit);
  for (const change of [{ GITHUB_EVENT_NAME: 'push' }, { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_REPOSITORY: 'fork/pudl' }, { GITHUB_REF: 'refs/tags/' + tag }, { GITHUB_SHA: 'b'.repeat(40) },
    { GITHUB_WORKFLOW_REF: repo + '/.github/workflows/other.yml@refs/heads/main' }]) {
    assert.throws(() => validateContext(value, { ...env, ...change }, commit, commit));
  }
  assert.throws(() => validateContext(value, env, 'b'.repeat(40), commit));
  assert.throws(() => validateContext(value, env, commit, 'b'.repeat(40)));
});

test('dispatch input validation rejects ambiguous IDs, executable tag text and malformed digests', () => {
  for (const change of [{ RELEASE_ID: '0' }, { RELEASE_ID: '042' }, { RELEASE_ID: '9007199254740992' },
    { RELEASE_TAG: 'v1.2.3; echo invalid' }, { RELEASE_COMMIT: 'main' }, { ZIP_SHA256: '' }, { MANIFEST_SHA256: 'a'.repeat(63) }]) {
    assert.throws(() => inputs({ ...env, ...change }));
  }
});

test('draft and asset selection rejects missing, duplicate, foreign and incomplete identities', () => {
  validateRelease(value, release);
  for (const change of [{ id: 43 }, { tag_name: 'v1.0.0' }, { draft: false }, { url: 'https://api.github.com/repos/fork/pudl/releases/42' }]) {
    assert.throws(() => validateRelease(value, { ...release, ...change }));
  }
  assert.equal(selectAssets(value, assets).length, 2);
  for (const bad of [[], [assets[0]], [...assets, assets[0]], [assets[0], { ...assets[1], id: 7 }],
    [assets[0], { ...assets[1], state: 'new' }], [assets[0], { ...assets[1], digest: 'sha256:' + 'b'.repeat(64) }],
    [assets[0], { ...assets[1], url: 'https://api.github.com/repos/fork/pudl/releases/assets/8' }]]) {
    assert.throws(() => selectAssets(value, bad));
  }
});

function fixture(change = {}) {
  const calls = [], written = [], reads = [];
  return { calls, written, reads,
    api(endpoint) {
      calls.push(endpoint);
      if (endpoint.endsWith('/releases/42')) return change.release || release;
      if (endpoint.includes('/assets?')) return change.assets || assets;
      const asset = assets.find(row => endpoint.endsWith('/assets/' + row.id));
      if (asset) return change.current ? change.current(asset) : asset;
      throw new Error('Unexpected endpoint ' + endpoint);
    },
    download(endpoint) { reads.push(endpoint); return change.bytes || (endpoint.endsWith('/7') ? zip : manifest); },
    write(name, bytes) { written.push({ name, hash: hash(bytes) }); }
  };
}

test('downloads use exact guarded IDs, validate both hashes and recheck identities before writing two subjects', () => {
  const io = fixture();
  const subjects = downloadSubjects(value, io);
  assert.deepEqual(io.reads, ['repos/' + repo + '/releases/assets/7', 'repos/' + repo + '/releases/assets/8']);
  assert.deepEqual(io.written, subjects.map(row => ({ name: row.name, hash: row.hash })));
  assert.equal(io.calls.filter(row => row.endsWith('/releases/42')).length, 2);
  assert.ok(io.calls.includes('repos/' + repo + '/releases/assets/8'));
});

test('wrong bytes, identity drift and draft publication fail before any subject is written', () => {
  for (const change of [{ bytes: Buffer.from('wrong') }, { release: { ...release, draft: false } },
    { current: asset => ({ ...asset, size: asset.size + 1 }) }, { assets: [...assets, assets[1]] }]) {
    const io = fixture(change);
    assert.throws(() => downloadSubjects(value, io));
    assert.deepEqual(io.written, []);
  }
  const wrongManifest = Buffer.from(JSON.stringify({ version: '0.113.0', tag, commit: 'b'.repeat(40) }));
  const io = fixture({ assets: [assets[0], { ...assets[1], size: wrongManifest.length, digest: 'sha256:' + hash(wrongManifest) }] });
  io.download = endpoint => endpoint.endsWith('/7') ? zip : wrongManifest;
  assert.throws(() => downloadSubjects({ ...value, manifestHash: hash(wrongManifest) }, io), /source mismatch/);
  assert.deepEqual(io.written, []);
});

test('verification binds signer workflow, repository, main source ref and source commit', () => {
  assert.deepEqual(verificationArgs('subject.zip', commit), ['attestation', 'verify', 'subject.zip', '--repo', repo,
    '--signer-workflow', repo + '/.github/workflows/release-attest.yml', '--source-digest', commit,
    '--source-ref', 'refs/heads/main', '--deny-self-hosted-runners', '--format', 'json']);
  assert.throws(() => verificationArgs('subject.zip', 'main'));
  for (const version of ['2.102.0', '2.104.0', '3.0.0']) assertGhVersion('gh version ' + version + ' (date)');
  for (const version of ['2.101.0', '1.999.0', 'unknown']) assert.throws(() => assertGhVersion('gh version ' + version));
});
