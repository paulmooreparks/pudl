const test = require('node:test');
const assert = require('node:assert/strict');
const { selectSkins } = require('../tests/skin-sweep');

test('skin sweeps default to full, sample each family and reject invalid modes', () => {
  const saved = process.env.PUDL_SKIN_SWEEP;
  try {
    delete process.env.PUDL_SKIN_SWEEP;
    const skins = ['standard', 'bevel', 'glass'];
    assert.deepEqual(selectSkins(skins), skins);
    assert.notEqual(selectSkins(skins), skins);
    process.env.PUDL_SKIN_SWEEP = 'full';
    assert.deepEqual(selectSkins(skins), skins);
    process.env.PUDL_SKIN_SWEEP = 'sample';
    assert.deepEqual(selectSkins(skins), ['standard']);
    assert.deepEqual(selectSkins(['ink', 'alloy', 'glass']), ['ink']);
    assert.deepEqual(selectSkins([]), []);
    assert.deepEqual(skins, ['standard', 'bevel', 'glass']);
    process.env.PUDL_SKIN_SWEEP = 'typo';
    assert.throws(() => selectSkins(skins), /must be full or sample/);
  } finally {
    if (saved === undefined) delete process.env.PUDL_SKIN_SWEEP;
    else process.env.PUDL_SKIN_SWEEP = saved;
  }
});
