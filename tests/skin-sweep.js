'use strict';

function selectSkins(skins) {
  const mode = process.env.PUDL_SKIN_SWEEP || 'full';
  if (!['full', 'sample'].includes(mode)) throw new Error('PUDL_SKIN_SWEEP must be full or sample');
  return mode === 'sample' ? skins.slice(0, 1) : skins.slice();
}

module.exports = { selectSkins };
