'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { admit, runRound } = require('../tests/stress-policy');
const input = { cause: 'Suspected navigation teardown reset', issue: '50', minutes: '60', jobs: '1' };

test('stress requires a cause and issue, two serial workers share a bounded outside-hours window', () => {
  const evening = new Date('2026-11-29T11:00:00Z');
  assert.equal(admit(input, evening).minutes, 60);
  assert.equal(admit(input, evening).cutoff, Date.parse('2026-11-30T01:00:00Z'));
  assert.equal(admit(input, new Date('2026-11-29T00:00:00Z')).jobs, 1);
  for (const time of ['2026-11-29T01:00:00Z', '2026-11-29T10:59:59Z', '2026-11-29T00:00:01Z']) {
    assert.throws(() => admit(input, new Date(time)), /working hours|excluded/);
  }
  for (const bad of [{ cause: '' }, { issue: '0' }, { issue: 'x' }, { minutes: 61 }, { minutes: 0 }, { minutes: 1.5 }, { jobs: 2 }]) {
    assert.throws(() => admit({ ...input, ...bad }, evening));
  }
});

test('the cutoff stops a container with a detached grandchild and preserves its partial output', { skip: !process.env.PUDL_STRESS_IMAGE }, async () => {
  const options = { image: process.env.PUDL_STRESS_IMAGE };
  const grandchild = 'console.log("detached evidence"); setInterval(() => {}, 1000)';
  const parent = 'require("node:child_process").spawn(process.execPath,["-e",' + JSON.stringify(grandchild) + '],{detached:true,stdio:"inherit"}); setInterval(() => {}, 1000)';
  const result = await runRound(['node', '-e', parent], options, Date.now() + 3000);
  assert.equal(result.interrupted, true);
  assert.equal(result.state.Running, false);
  assert.equal(result.state.Pid, 0);
  assert.match(result.stdout, /detached evidence/);
  const finished = await runRound(['node', '-e', 'console.log("done")'], options, Date.now() + 10000);
  assert.equal(finished.status, 0);
  assert.equal(finished.interrupted, false);
});
