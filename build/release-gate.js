'use strict';

/* A PR smoke result cannot authorize a release. Full-profile markers are
   uploaded only after the complete Tests workflow accepts its outputs. */
function findFullGate(repo, tree, api) {
  if (!/^[a-f0-9]{40}$/.test(tree)) throw new Error('Expected a full tree hash');
  const name = 'tested-tree-full-' + tree;
  for (let page = 1; ; page++) {
    const result = api(`repos/${repo}/actions/artifacts?name=${name}&per_page=100&page=${page}`);
    if (!Array.isArray(result.artifacts)) throw new Error('Invalid artifact response');
    for (const artifact of result.artifacts) {
      if (artifact.name !== name || artifact.expired !== false || !artifact.workflow_run) continue;
      const run = api(`repos/${repo}/actions/runs/${artifact.workflow_run.id}`);
      if (run.status !== 'completed' || run.conclusion !== 'success' || run.path !== '.github/workflows/test.yml' ||
          !['schedule', 'workflow_dispatch'].includes(run.event) ||
          run.repository?.full_name !== repo || run.head_repository?.full_name !== repo ||
          !/^[a-f0-9]{40}$/.test(run.head_sha || '')) continue;
      const commit = api(`repos/${repo}/git/commits/${run.head_sha}`);
      if (commit.tree?.sha === tree) return { url: run.html_url, revision: run.head_sha, artifact: artifact.id };
    }
    if (result.artifacts.length < 100) return null;
  }
}

module.exports = { findFullGate };
