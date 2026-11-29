'use strict';

const WORKFLOW = 'release-attest.yml';

async function attestDraft(options, { gh, verificationArgs, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  const { repo, releaseId, tag, commit, zip, manifest, zipHash, manifestHash } = options;
  if (!Number.isSafeInteger(releaseId) || releaseId < 1 || !/^v\d+\.\d+\.\d+$/.test(tag) ||
      !/^[a-f0-9]{40}$/.test(commit) || ![zipHash, manifestHash].every(hash => /^[a-f0-9]{64}$/.test(hash))) {
    throw new Error('Invalid draft attestation identity');
  }
  const title = 'Attest release ' + releaseId;
  const list = () => JSON.parse(gh('run', 'list', '-R', repo, '--workflow', WORKFLOW,
    '--event', 'workflow_dispatch', '--commit', commit, '--limit', '100',
    '--json', 'databaseId,displayTitle,headSha,event'));
  const before = list();
  if (!Array.isArray(before)) throw new Error('Invalid workflow run list');
  if (before.some(run => run.displayTitle === title)) throw new Error('This draft already has an attestation run; inspect it before retrying');
  const previousIds = new Set(before.map(run => run.databaseId));
  gh('workflow', 'run', WORKFLOW, '-R', repo, '--ref', 'main',
    '-f', 'release_id=' + releaseId, '-f', 'tag=' + tag, '-f', 'commit=' + commit,
    '-f', 'zip_sha256=' + zipHash, '-f', 'manifest_sha256=' + manifestHash);
  let found = null;
  for (let poll = 0; poll < 90; poll++) {
    const rows = list();
    if (!Array.isArray(rows)) throw new Error('Invalid workflow run list');
    const matches = rows.filter(run => !previousIds.has(run.databaseId) && run.displayTitle === title &&
      run.headSha === commit && run.event === 'workflow_dispatch');
    if (matches.length > 1) throw new Error('Ambiguous attestation dispatch');
    if (matches.length === 1) { found = matches[0]; break; }
    await wait(2000);
  }
  if (!found) throw new Error('Attestation dispatch was not found; leave the draft unpublished and inspect Actions');
  gh('run', 'watch', String(found.databaseId), '-R', repo, '--exit-status', '--interval', '5');
  const run = JSON.parse(gh('api', `repos/${repo}/actions/runs/${found.databaseId}`));
  if (run.status !== 'completed' || run.conclusion !== 'success' || run.head_sha !== commit ||
      run.event !== 'workflow_dispatch' || run.path !== '.github/workflows/' + WORKFLOW ||
      run.repository?.full_name !== repo || run.head_repository?.full_name !== repo) {
    throw new Error('Attestation workflow did not complete successfully at the expected source');
  }
  const verified = [zip, manifest].map(file => {
    const attestations = JSON.parse(gh(...verificationArgs(file, commit)));
    if (!Array.isArray(attestations) || !attestations.length) throw new Error('No verified attestation for ' + file);
    return { file, attestations };
  });
  return { run: run.html_url, releaseId, commit, verified };
}

module.exports = { attestDraft };
