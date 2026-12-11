/* Runs every suite in tests/ against a static server over the repository,
   in each engine named on the command line:

     node tests/run.js                       # chromium
     node tests/run.js chromium firefox webkit
     node tests/run.js firefox regions       # one engine, suites matching "regions"

   PUDL_SHARD=1/2 selects the first of two disjoint suite partitions.
   CI uses separate runners for shards and keeps PUDL_JOBS=1 in each.

   A suite is a script that prints PASS and FAIL lines and exits non-zero
   on any failure. Screenshots and PDFs land in tests/output/.

   Each suite runs in a process and a browser of its own, so suites run
   several at a time, across every engine: PUDL_JOBS of them, by default
   half the machine's processors up to eight. A suite that runs longer
   than PUDL_SUITE_TIMEOUT seconds, 120 by default, is stopped and counted
   as failed, so one that hangs cannot hold up the run. */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { suiteResult } = require('./suite-result');
const { selectSuites } = require('./suite-plan');
const { profileName, targetSelection } = require('./ci-profile');
const setAside = require('./set-aside');

const ROOT_DIR = path.resolve(__dirname, '..');
/* The server takes a free port unless PUDL_PORT names one, so runs in
   several worktrees on one machine do not collide. */
let PORT = Number(process.env.PUDL_PORT || 0);
/* With PUDL_MIN=1 a request for a script or stylesheet in dist/ is served
   from its minified copy in dist/min/ (build/minify.js), so every suite
   runs against what a project loading the minified files gets. */
const MIN = process.env.PUDL_MIN === '1';
const PROFILE = profileName(process.env.PUDL_CI_PROFILE);
const ENGINES = ['chromium', 'firefox', 'webkit'];
const JOBS = Math.max(1, Number(process.env.PUDL_JOBS) || Math.min(8, Math.floor(os.cpus().length / 2) || 1));
const SUITE_TIMEOUT = 1000 * (Number(process.env.PUDL_SUITE_TIMEOUT) || 120);
/* Optional immutable run directory. Keep complete output and isolate each
   suite's screenshots so later diagnostic runs cannot overwrite evidence. */
const RUN_OUTPUT = process.env.PUDL_RUN_OUTPUT ? path.resolve(process.env.PUDL_RUN_OUTPUT) : null;
if (RUN_OUTPUT) {
  if (fs.existsSync(RUN_OUTPUT)) throw new Error('PUDL_RUN_OUTPUT must be a new directory');
  fs.mkdirSync(RUN_OUTPUT, { recursive: true });
}

const args = process.argv.slice(2);
const engines = args.filter(a => ENGINES.includes(a));
const filters = args.filter(a => !ENGINES.includes(a));
if (!engines.length) engines.push('chromium');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8'
};

function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const min = MIN && /^\/dist\/[\w-]+\.(js|css)$/.test(pathname);
    let file = path.join(ROOT_DIR, min ? pathname.replace('/dist/', '/dist/min/') : pathname);
    if (!file.startsWith(ROOT_DIR)) { res.writeHead(403); res.end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
      /* The copy is served at the readable file's address, so a stylesheet's
         addresses, written to reach up from dist/min/, are pointed at dist/. */
      if (min && file.endsWith('.css')) data = data.toString('utf8').replace(/url\((["']?)\.\.\//g, 'url($1/dist/');
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise(resolve => server.listen(PORT, '127.0.0.1', () => { PORT = server.address().port; resolve(server); }));
}

function runSuite(file, engine) {
  return new Promise(resolve => {
    const directory = RUN_OUTPUT && path.join(RUN_OUTPUT, engine, file.replace(/\.test\.js$/, ''));
    if (directory) fs.mkdirSync(directory, { recursive: true });
    const log = directory && path.join(directory, 'output.log');
    if (log) fs.writeFileSync(log, '', { flag: 'wx' });
    const env = Object.assign({}, process.env, { PUDL_BROWSER: engine, PUDL_ROOT: 'http://127.0.0.1:' + PORT });
    if (directory) env.PUDL_OUTPUT_DIR = path.join(directory, 'screenshots');
    const child = spawn(process.execPath, [path.join(__dirname, file)], {
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let outText = '', timedOut = false;
    function retain(d) { outText += d; if (log) fs.appendFileSync(log, d); }
    child.stdout.on('data', retain);
    child.stderr.on('data', retain);
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, SUITE_TIMEOUT);
    child.on('close', code => {
      clearTimeout(timer);
      if (timedOut) retain('\nFAIL the suite ran longer than ' + SUITE_TIMEOUT / 1000 + 's and was stopped');
      const result = suiteResult(code, outText, timedOut);
      if (directory) fs.writeFileSync(path.join(directory, 'result.json'), JSON.stringify({ engine, suite: file, code: result.code, exitCode: code, printedFailure: result.printedFailure, timedOut }, null, 2) + '\n');
      resolve({ code: result.code, outText });
    });
  });
}

(async () => {
  const available = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js')).sort();
  const selected = targetSelection(available, PROFILE, engines[0], MIN);
  if (process.env.PUDL_CI_PROFILE && (engines.length !== 1 || filters.length)) {
    throw new Error('A CI profile requires one engine and no suite filters');
  }
  const skinSweep = process.env.PUDL_SKIN_SWEEP || 'full';
  if (process.env.PUDL_CI_PROFILE && skinSweep !== selected.skinSweep) {
    throw new Error('Skin sweep does not match the CI profile and engine');
  }
  const plan = selectSuites(selected.suites, filters, process.env.PUDL_SHARD);
  // Diagnostic branch only: preserve the original full-profile shard prefix.
  const expected = ["actions.test.js","annotations-focus.test.js","applet-start.test.js","axe.test.js","child-windows.test.js","chrome-height-coarse.test.js","chrome-height-pin-materials.test.js","chrome-height-responsive-rtl.test.js","chrome-height-text.test.js","chrome-identity.test.js","combo-authored-relocation.test.js","combo-query-navigation.test.js","combo-remote-options.test.js","combo-validation.test.js","command-bar.test.js","command-row-host-bindings.test.js","compact-taskbar-popups.test.js","compact-taskbar.test.js","consistency.test.js","contract-hooks.test.js","date-authored-relocation.test.js","date-nearest-owner.test.js","date-picker-activation.test.js","date-picker-post-close.test.js","date-pristine-presentation.test.js","date.test.js","desktop-menu-maintenance.test.js","dialog-bands.test.js","disabled-buttons.test.js","dock-resize-delivery.test.js","dock-tab-menu.test.js"];
  if (PROFILE !== "full" || !MIN || engines.length !== 1 || engines[0] !== "chromium" || JOBS !== 1 ||
      skinSweep !== "full" || process.env.PUDL_SHARD !== "2/2" || SUITE_TIMEOUT !== 300000 || filters.length ||
      plan.suites.length !== 112 || JSON.stringify(plan.suites.slice(0, expected.length)) !== JSON.stringify(expected)) {
    throw new Error("Diagnostic does not match the recorded full minified shard prefix");
  }
  const suites = plan.suites.slice(0, expected.length);
  const server = await serve();
  const runStarted = Date.now();
  const queue = [];
  /* A full run leaves out the suites in tests/set-aside.json. */
  const aside = filters.length ? [] : setAside.load(available);
  const parked = [];
  engines.forEach(engine => suites.forEach(suite => {
    if (setAside.isSetAside(aside, suite, engine)) {
      const entry = aside.find(item => item.suite === suite && item.engine === engine);
      parked.push(entry);
      const notice = `SET ASIDE ${engine} ${suite}, owner ${entry.owner}, issue ${entry.issue}, until ${entry.until}`;
      console.log(notice);
      if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, notice + '\n');
    }
    else queue.push({ engine, suite });
  }));
  const results = [];

  /* Each worker takes the next suite until none are left, and reports it
     as it finishes. */
  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const started = Date.now();
      const { code, outText } = await runSuite(job.suite, job.engine);
      const lines = outText.split('\n').filter(l => l.trim() && !/^\s*\u001b\[2m/.test(l));
      const failed = lines.filter(l => /^FAIL /.test(l));
      const secs = (Date.now() - started) / 1000;
      console.log((code === 0 ? 'ok   ' : 'FAIL ') + job.engine.padEnd(9) + job.suite.padEnd(34) + secs.toFixed(1) + 's');
      /* The failed checks, or where the suite stopped if it threw. */
      if (code !== 0) (failed.length ? failed : lines.slice(-6)).slice(0, 10).forEach(l => console.log('       ' + l.slice(0, 220)));
      results.push({ engine: job.engine, suite: job.suite, code, secs });
    }
  }
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, worker));
  server.close();

  const bad = results.filter(r => r.code !== 0);
  if (RUN_OUTPUT) fs.writeFileSync(path.join(RUN_OUTPUT, 'results.json'), JSON.stringify({ profile: PROFILE, skinSweep, setAside: parked, jobs: JOBS, suiteTimeoutSeconds: SUITE_TIMEOUT / 1000, minified: MIN, revision: process.env.PUDL_RUN_REVISION || null, shard: plan.shard, totalSuites: plan.totalSuites, suites, results }, null, 2) + '\n');
  const slow = results.slice().sort((a, b) => b.secs - a.secs).slice(0, 5)
    .map(r => r.engine + ' ' + r.suite.replace('.test.js', '') + ' ' + r.secs.toFixed(1) + 's').join(', ');
  console.log('\nSlowest: ' + slow);
  console.log((results.length - bad.length) + ' of ' + results.length + ' suite runs passed in ' +
              ((Date.now() - runStarted) / 1000).toFixed(0) + 's, ' + JOBS + ' at a time');
  process.exit(bad.length ? 1 : 0);
})();
