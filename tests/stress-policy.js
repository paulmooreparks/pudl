'use strict';

function admit({ cause, issue, minutes, jobs }, now = new Date()) {
  if (typeof cause !== 'string' || !cause.trim()) throw new Error('State the suspected cause before stress execution');
  if (!/^[1-9]\d*$/.test(String(issue || ''))) throw new Error('A tracking issue number is required');
  if (!Number.isInteger(Number(minutes)) || Number(minutes) < 1 || Number(minutes) > 60) throw new Error('Stress minutes must be 1 through 60');
  if (String(jobs) !== '1') throw new Error('Stress uses one child at a time per runner');
  const singapore = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const minute = singapore.getUTCHours() * 60 + singapore.getUTCMinutes() + singapore.getUTCSeconds() / 60;
  if (minute >= 9 * 60 && minute < 19 * 60) throw new Error('Stress is excluded from 09:00 to 19:00 Singapore');
  if (minute < 9 * 60 && minute + Number(minutes) > 9 * 60) throw new Error('The stress window would enter working hours');
  const boundary = new Date(singapore);
  if (minute >= 19 * 60) boundary.setUTCDate(boundary.getUTCDate() + 1);
  boundary.setUTCHours(9, 0, 0, 0);
  return { cause: cause.trim(), issue: Number(issue), minutes: Number(minutes), jobs: 1, cutoff: boundary.getTime() - 8 * 60 * 60 * 1000 };
}

// Each round owns a Docker container. Killing its init process ends the PID
// namespace, including descendants that create separate sessions/groups.
function runRound(args, { image, mount, env = {}, user }, cutoff) {
  if (!image) throw new Error('A pinned stress container image is required');
  const { spawn, execFileSync } = require('node:child_process');
  const docker = args => execFileSync('docker', args, { encoding: 'utf8', timeout: 30000 }).trim();
  const create = ['create', '--init', '--ipc=host'];
  if (mount) create.push('--mount', `type=bind,source=${mount},target=/work`, '--workdir', '/work');
  if (user) create.push('--user', user);
  for (const [key, value] of Object.entries(env)) create.push('--env', key + '=' + value);
  const id = docker([...create, image, ...args]);
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Invalid owned Docker container ID');
  if (Date.now() >= cutoff) {
    const state = JSON.parse(docker(['inspect', '--format', '{{json .State}}', id]));
    docker(['rm', id]);
    return Promise.resolve({ status: null, stdout: '', stderr: '', interrupted: true, container: id, state });
  }
  try { docker(['start', id]); }
  catch (error) { docker(['rm', '--force', id]); throw error; }
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['logs', '--follow', id], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', interrupted = false, cutoffError = null;
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    const timer = setTimeout(() => {
      interrupted = true;
      try { docker(['kill', '--signal', 'KILL', id]); }
      catch (error) { cutoffError = error; }
    }, Math.max(0, cutoff - Date.now()));
    child.on('error', error => {
      clearTimeout(timer);
      try { docker(['rm', '--force', id]); } finally { reject(error); }
    });
    child.on('close', logStatus => {
      clearTimeout(timer);
      try {
        const state = JSON.parse(docker(['inspect', '--format', '{{json .State}}', id]));
        if (state.Running || state.Pid !== 0) throw new Error('Owned stress container did not stop');
        // The evidence lives in the bind mount and in these retained receipts.
        docker(['rm', id]);
        if (cutoffError) throw cutoffError;
        if (logStatus !== 0) throw new Error('Could not retain owned container logs: ' + stderr);
        resolve({ status: state.ExitCode, stdout, stderr, interrupted, container: id, state });
      } catch (error) { reject(error); }
    });
  });
}

if (require.main === module) console.log(JSON.stringify(admit({ cause: process.env.CAUSE, issue: process.env.ISSUE, minutes: process.env.MINUTES, jobs: process.env.PUDL_JOBS })));
module.exports = { admit, runRound };
