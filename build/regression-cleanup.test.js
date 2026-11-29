const test = require('node:test');
const assert = require('node:assert/strict');
const { finishRegression } = require('../tests/regression-cleanup');

test('report and capture failures never skip browser teardown or replace the primary', async () => {
  for (const primary of [null, new Error('primary')]) {
    for (const failed of ['report', 'screenshot', 'trace', 'browser', 'all']) {
      const visited = [], logged = [], sentinel = new Error('secondary');
      const stages = ['report', 'screenshot', 'trace', 'browser'].map(name => [name, () => {
        visited.push(name);
        if (failed === name || failed === 'all') {
          if (name === 'report') throw sentinel;
          return Promise.reject(sentinel);
        }
      }]);
      const run = finishRegression(primary, stages, (...args) => logged.push(args));
      if (primary) assert.ok((await run).length);
      else await assert.rejects(run, error => error === sentinel);
      assert.deepEqual(visited, ['report', 'screenshot', 'trace', 'browser']);
      assert.equal(logged.length, failed === 'all' ? 4 : 1);
    }
  }
});

test('passing cleanup stays green and reporting errors cannot skip teardown', async () => {
  assert.deepEqual(await finishRegression(null, []), []);
  let closed = 0;
  const first = new Error('report'), second = new Error('capture');
  await assert.rejects(finishRegression(null, [['report', () => { throw first; }],
    ['capture', () => { throw second; }], ['browser', () => closed++]], () => { throw Error('logging'); }), error => error === first);
  assert.equal(closed, 1);
});

test('launch options preserve executable precedence and settled page/context initialization', async () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  for (const executable of [undefined, '/owned/browser']) {
    const launched = [], initialized = [];
    const browser = { newPage: async () => ({ addInitScript: async options => initialized.push(options.path) }),
      newContext: async () => ({ addInitScript: async options => initialized.push(options.path) }) };
    const env = { PUDL_ROOT: 'http://fixture.invalid', PUDL_BROWSER: 'chromium' };
    if (executable) env.PUDL_EXECUTABLE = executable;
    const context = { module: { exports: {} }, __dirname: path.resolve('tests'), process: { env },
      require: name => name === 'playwright' ? { chromium: { launch: async options => { launched.push(options); return browser; } } } : require(name) };
    vm.runInNewContext(fs.readFileSync(path.resolve('tests/lib.js'), 'utf8'), context);
    const ordinary = await context.module.exports.launch();
    assert.deepEqual(JSON.parse(JSON.stringify(launched[0])), executable ? { executablePath: executable } : {});
    await ordinary.newPage(); await ordinary.newContext();
    const options = { ignoreDefaultArgs: ['--hide-scrollbars'], executablePath: '/caller/browser' };
    await context.module.exports.launch(options);
    assert.equal(launched[1].executablePath, executable || '/caller/browser');
    assert.deepEqual(launched[1].ignoreDefaultArgs, ['--hide-scrollbars']);
    assert.ok(initialized.every(file => file.endsWith('pudl-settle.js')));
    assert.equal(initialized.length, 2);
    assert.equal(options.executablePath, '/caller/browser');
  }
});
