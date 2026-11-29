# Testing and releasing PUDL

A release is a tag. Projects copy a tagged release or load one from jsDelivr, which serves files straight from the tag and caches them for good. A tag must never move once it has been pushed, and a mistake in a release is fixed by the next release.

## Testing rules

Paul approved the hosted testing rules on 28 November 2026 and the test-volume cuts and patch-release authority on 29 November. They replace the earlier evidence and audit process.

1. **The hosted gate is the only full run.** Push a branch and open a pull request, as a draft if the work is unfinished. The PR profile runs all functional suites in readable Chromium, Firefox and WebKit. Chromium keeps the full skin sweeps; Firefox and WebKit use one representative skin per sweep family. Minified Chromium runs the fixed smoke selection rather than repeating all suites. The full profile restores every skin and the full minified selection nightly and before release. Locally, run `npm run test:static` and the suites that cover the change, for example `node tests/run.js firefox windows`. A local run of every suite in every engine is no longer a gate.
2. **WebKit is tested on the hosted Linux runner.** A WebKit result from Windows does not block anything.
3. **State a cause before any rerun.** Read the failed run's log and say what failed and why before starting it again. This applies to local and hosted runs. A rerun started without a stated cause is not allowed, and a pass after one explains nothing.
4. **A failure nobody can reproduce gets one hour.** Open an issue, then start the Stress workflow with the suite, engine, issue and stated cause or unresolved symptom. Stress uses two hosted runners outside 09:00 to 19:00 Singapore time, for one hour. A failing round is the reproducer. If no round fails, close the issue as not reproduced with a link to the run. Stress is an investigation, never an automatic retry of the gate.
5. **A red `main` stops merges.** Nothing else merges until `main` is green again. A rare failure confined to one browser is set aside and flagged with its issue rather than left turning `main` red. Add the failing suite and engine to `tests/set-aside.json` with owner `PUDL Team Lead`, an issue number and a date. All set-aside tests belong to the team lead. The gate reports each omission and fails once its date has passed, including before reusing an earlier passing tree.
6. **`main` reuses the pull request's result.** A push to `main` whose files match a tree that already passed is accepted without a second run. A branch that was behind `main` when it merged gets a fresh PR-profile gate.
7. **The record is the pull request, the hosted run and the release result file.** Do not write per-step preparation, audit or disposition documents, and do not add `docs/RELEASE-*.md` files. A change that alters how something looks gets one rendered review by one person, recorded as one comment on the pull request.

The workflow's `pr` and `full` profiles use `PUDL_CI_PROFILE`; direct runner calls default to `full`. Skin selection uses `PUDL_SKIN_SWEEP=full|sample`, with `full` as the default. Explicit suite filters still run the requested suites, including a suite set aside from the ordinary gate. Policy driver and capture self-checks run once in the static job, while policy-history browser tests wait on the settled condition and assert the restored dock state.

To obtain the before-release full result, dispatch the Tests workflow on the release branch with the `full` profile. Its passing tree marker is distinct from the PR marker. The publish command requires a successful full-profile Tests run for the release tree and rejects expired set-aside entries; a passing PR smoke profile alone cannot authorize a tag.

## Release steps

1. Choose the version. While PUDL is below 1.0, a change to what a project sees or must do raises the minor number, and a fix that changes nothing a project relies on raises the patch number.
2. On a branch, update the version in the header comment of `dist/pudl.css`, in the topbar link of `reference.html` and in the release section at the top of `README.md`.
3. If the release takes a new version of the specification, copy `tokens/`, `glyphs/` and `VERSION` from that tag of [pudl-spec](https://github.com/paulmooreparks/pudl-spec) into `vendor/pudl-spec/` and run `node build/tokens.js`. Never edit `vendor/pudl-spec/` or the token block of `dist/pudl.css` by hand. If the fonts or their generator changed, run `python build/fonts.py`.
4. Add the release to `CHANGELOG.md`, saying what changed and what a project must do about it. The release notes are taken from this section.
5. Run `node build/release.js prepare <version>`. It rebuilds the minified copies and writes the version and the SHA384 integrity values into the README's CDN examples.
6. Open `reference.html` in both themes and check every section.
7. Commit as `PUDL <version>: <what changed>`, push the branch and open a pull request for the Software Director's review and merge. Before release, dispatch the full Tests profile on that branch and require it to pass. The ordinary PR gate must also be green.
8. On `main` at the merged commit, run `node build/release.js publish <version>`. The PUDL Team Lead may run this command for a patch Paul has asked for. Every other release still needs Paul's authorization. This authority does not include installing a downstream program or choosing Restart to Update, which remains Paul's.

The publish command stops at the first check that fails. It confirms that the commit is `origin/main`, that the version, minified copies and README hashes agree, and that the ordinary hosted gate and the full profile passed. It then tags the commit, pushes the tag, builds the archive, checksum and manifest from the tag, uploads them to a draft release and compares the uploaded archive with the local one.

Before publication, the command dispatches the release attestation workflow once on `main`. The workflow requires the requested commit to match its own source and the peeled release tag. It downloads only the guarded draft's ZIP and distribution manifest by asset ID, checks both hashes, and uses `actions/attest-build-provenance` to attest those files. Both the workflow and the release command verify the attestations against this repository, the exact signer workflow, the source commit and `refs/heads/main`. GitHub CLI 2.102.0 or newer is required. A failed or ambiguous dispatch leaves the draft unpublished for inspection; the command does not silently retry it or fall back to checksum-only publication.

The attestation job alone has `contents: write`, alongside its signing permissions. GitHub's [release API documentation](https://docs.github.com/en/rest/releases/releases#list-releases) limits draft visibility to users with push access; the read-only job token failed its first draft GET with HTTP 403 during the unpublished 0.112.1 attempt. [Job-level permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idpermissions) keep this access out of the workflow's default read scope.

The permission repair includes a `check_only` dispatch confined to `fix/release-draft-attestation-permissions-20261129`. It validates the dispatch, checkout, workflow identity and preserved tag commit, then performs one explicit GET for the named draft and validates its ID, tag and API URL. Download, signing and verification steps are skipped. This check proves draft access with the attestation job's token; it does not prove signing. Normal publication still requires the exact `main` source and tag guards described above.

After verification, the command publishes the release and compares every script and stylesheet on jsDelivr with the tagged bytes. It writes `tests/output/release-<version>/result.json`, including the attestation result. Add `--dry-run` to run the preflight checks and build the archive without creating a tag, draft, attestation run or release.

Read and write release files as UTF-8, including on Windows.

Never delete or re-point a pushed tag. Anybody who already fetched the old bytes, jsDelivr included, keeps them.
