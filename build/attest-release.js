'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const REPO = 'paulmooreparks/pudl';
const WORKFLOW = REPO + '/.github/workflows/release-attest.yml';
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function inputs(env) {
  const value = { releaseId: env.RELEASE_ID, tag: env.RELEASE_TAG, commit: env.RELEASE_COMMIT,
    zipHash: env.ZIP_SHA256, manifestHash: env.MANIFEST_SHA256 };
  if (!/^[1-9]\d*$/.test(value.releaseId || '') || !Number.isSafeInteger(Number(value.releaseId))) throw new Error('Invalid release ID');
  if (!/^v\d+\.\d+\.\d+$/.test(value.tag || '')) throw new Error('Invalid release tag');
  if (!/^[a-f0-9]{40}$/.test(value.commit || '')) throw new Error('Invalid release commit');
  for (const hash of [value.zipHash, value.manifestHash]) if (!/^[a-f0-9]{64}$/.test(hash || '')) throw new Error('Invalid asset SHA256');
  return value;
}

function validateContext(value, env, head, tagCommit) {
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REPOSITORY !== REPO ||
      env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_SHA !== value.commit ||
      env.GITHUB_WORKFLOW_REF !== WORKFLOW + '@refs/heads/main' || head !== value.commit || tagCommit !== value.commit) {
    throw new Error('Attestation requires the exact main dispatch, checkout and peeled release tag commit');
  }
}

function validateRelease(value, release) {
  if (release.id !== Number(value.releaseId) || release.tag_name !== value.tag || release.draft !== true ||
      release.url !== 'https://api.github.com/repos/' + REPO + '/releases/' + value.releaseId) {
    throw new Error('Release ID, tag or draft identity mismatch');
  }
}

function checkDraftAccess(value, env, head, tagCommit, api) {
  const ref = 'refs/heads/fix/release-draft-attestation-permissions-20261129';
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REPOSITORY !== REPO ||
      env.GITHUB_REF !== ref || env.GITHUB_WORKFLOW_REF !== WORKFLOW + '@' + ref ||
      env.GITHUB_SHA !== head || tagCommit !== value.commit) throw new Error('Invalid draft-access probe context');
  const endpoint = 'repos/' + REPO + '/releases/' + value.releaseId;
  validateRelease(value, api(endpoint));
  return { endpoint, releaseId: value.releaseId, tag: value.tag, commit: value.commit, checkOnly: true };
}

function selectAssets(value, assets) {
  if (!Array.isArray(assets)) throw new Error('Invalid release assets');
  const prefix = 'pudl-' + value.tag.slice(1);
  const selected = [[prefix + '.zip', value.zipHash], [prefix + '-dist-manifest.json', value.manifestHash]].map(([name, hash]) => {
    const matches = assets.filter(asset => asset.name === name);
    if (matches.length !== 1) throw new Error('Missing or duplicate asset ' + name);
    const asset = matches[0];
    if (!Number.isSafeInteger(asset.id) || asset.id < 1 || asset.state !== 'uploaded' || !Number.isSafeInteger(asset.size) || asset.size < 1 ||
        asset.url !== 'https://api.github.com/repos/' + REPO + '/releases/assets/' + asset.id ||
        (asset.digest != null && asset.digest !== 'sha256:' + hash)) throw new Error('Invalid asset identity ' + name);
    return { id: asset.id, name, hash, size: asset.size };
  });
  if (selected[0].id === selected[1].id) throw new Error('Duplicate asset ID');
  return selected;
}

function verificationArgs(file, commit) {
  if (!/^[a-f0-9]{40}$/.test(commit || '')) throw new Error('Invalid source commit');
  return ['attestation', 'verify', file, '--repo', REPO, '--signer-workflow', WORKFLOW,
    '--source-digest', commit, '--source-ref', 'refs/heads/main', '--deny-self-hosted-runners', '--format', 'json'];
}

function assertGhVersion(text) {
  const match = /^gh version (\d+)\.(\d+)\.(\d+)\b/.exec(text);
  // GitHub CLI fixed exact signer-workflow matching in 2.102.0 (GHSA-wjmr-j3rp-mh2g).
  if (!match || Number(match[1]) < 2 || (Number(match[1]) === 2 && Number(match[2]) < 102)) throw new Error('gh 2.102.0 or newer is required');
}

function downloadSubjects(value, { api, download, write }) {
  const endpoint = 'repos/' + REPO + '/releases/' + value.releaseId;
  validateRelease(value, api(endpoint));
  const assets = [];
  for (let page = 1; ; page++) {
    const rows = api(endpoint + '/assets?per_page=100&page=' + page);
    if (!Array.isArray(rows) || page > 100) throw new Error('Invalid asset pagination');
    assets.push(...rows);
    if (rows.length < 100) break;
  }
  const subjects = selectAssets(value, assets);
  const files = subjects.map(subject => {
    const bytes = download('repos/' + REPO + '/releases/assets/' + subject.id);
    if (bytes.length !== subject.size || sha256(bytes) !== subject.hash) throw new Error('Downloaded asset bytes mismatch ' + subject.name);
    if (subject.name.endsWith('.json')) {
      const manifest = JSON.parse(bytes.toString('utf8'));
      if (manifest.commit !== value.commit || manifest.tag !== value.tag || manifest.version !== value.tag.slice(1)) throw new Error('Distribution manifest source mismatch');
    }
    return { subject, bytes };
  });
  // Recheck the guarded draft and selected identities before handing bytes to the signing action.
  validateRelease(value, api(endpoint));
  for (const subject of subjects) {
    const current = api('repos/' + REPO + '/releases/assets/' + subject.id);
    const checked = selectAssets(value, subjects.map(other => other.id === subject.id ? current :
      { ...other, state: 'uploaded', url: 'https://api.github.com/repos/' + REPO + '/releases/assets/' + other.id }));
    if (checked.some((row, index) => JSON.stringify(row) !== JSON.stringify(subjects[index]))) throw new Error('Asset changed during download');
  }
  for (const { subject, bytes } of files) write(subject.name, bytes);
  return subjects;
}

function main(command, env = process.env) {
  const value = inputs(env);
  const run = (file, args) => execFileSync(file, args, { windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
  const git = args => run('git', args).toString('utf8').trim();
  if (command === 'check-draft') {
    console.log(JSON.stringify(checkDraftAccess(value, env, git(['rev-parse', 'HEAD']),
      git(['rev-parse', value.tag + '^{commit}']),
      endpoint => JSON.parse(run('gh', ['api', '--method', 'GET', endpoint]).toString('utf8'))), null, 2));
    return;
  }
  validateContext(value, env, git(['rev-parse', 'HEAD']), git(['rev-parse', value.tag + '^{commit}']));
  assertGhVersion(run('gh', ['--version']).toString('utf8'));
  const directory = path.resolve('attestation-subjects');
  if (command === 'download') {
    const subjects = downloadSubjects(value, {
      api: endpoint => JSON.parse(run('gh', ['api', endpoint]).toString('utf8')),
      download: endpoint => run('gh', ['api', '-H', 'Accept: application/octet-stream', endpoint]),
      write: (name, bytes) => { fs.mkdirSync(directory, { recursive: true }); fs.writeFileSync(path.join(directory, name), bytes, { flag: 'wx' }); }
    });
    if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT,
      'zip=attestation-subjects/' + subjects[0].name + '\nmanifest=attestation-subjects/' + subjects[1].name + '\n');
    console.log(JSON.stringify({ releaseId: value.releaseId, tag: value.tag, commit: value.commit, subjects }, null, 2));
  } else if (command === 'verify') {
    const names = ['pudl-' + value.tag.slice(1) + '.zip', 'pudl-' + value.tag.slice(1) + '-dist-manifest.json'];
    for (const [index, name] of names.entries()) {
      const file = path.join(directory, name);
      if (sha256(fs.readFileSync(file)) !== [value.zipHash, value.manifestHash][index]) throw new Error('Subject changed before verification');
      console.log(run('gh', verificationArgs(file, value.commit)).toString('utf8'));
    }
  } else throw new Error('Usage: node build/attest-release.js download|verify');
}

module.exports = { inputs, validateContext, validateRelease, selectAssets, verificationArgs, assertGhVersion, downloadSubjects, checkDraftAccess };
if (require.main === module) {
  try { main(process.argv[2]); } catch (error) { console.error(error); process.exitCode = 1; }
}
