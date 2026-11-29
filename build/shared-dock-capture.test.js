const test = require('node:test');
const { captureLifecycleChecks } = require('../tests/shared-docks.test');

test('shared-dock capture lifecycle, late failures and video identity', captureLifecycleChecks);
