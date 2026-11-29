'use strict';
const { selectSuites } = require('./suite-plan');

// These exercise the shipped minified components without appearance sweeps.
const MINIFIED_SMOKE = Object.freeze([
  'actions.test.js', 'applet-start.test.js', 'combo.test.js',
  'context-menu.test.js', 'date.test.js', 'docked.test.js',
  'edit-context-menu.test.js', 'fields.test.js', 'host-launcher.test.js',
  'launcher.test.js', 'listbox.test.js', 'menubar.test.js', 'menus.test.js',
  'popover.test.js', 'regions.test.js', 'shared-docks.test.js',
  'start.test.js', 'taskbar-pins.test.js', 'toolbar-fold.test.js', 'windows.test.js'
].sort());

function profileName(value = 'full') {
  if (!['pr', 'full'].includes(value)) throw new Error('PUDL_CI_PROFILE must be pr or full');
  return value;
}

function targetSelection(suites, profile, engine, minified) {
  profileName(profile);
  if (!['chromium', 'firefox', 'webkit'].includes(engine)) throw new Error('Unknown CI engine');
  if (profile === 'pr' && minified) {
    if (engine !== 'chromium') throw new Error('PR minified smoke runs only in Chromium');
    for (const name of MINIFIED_SMOKE) {
      if (!suites.includes(name)) throw new Error('Missing minified smoke suite: ' + name);
    }
    return { suites: [...MINIFIED_SMOKE], skinSweep: 'full' };
  }
  return { suites: [...suites], skinSweep: profile === 'pr' && engine !== 'chromium' ? 'sample' : 'full' };
}

function artifactPlan(suites, profile = 'full') {
  profileName(profile);
  return [['chromium', false], ['firefox', false], ['webkit', false], ['chromium', true]].flatMap(([engine, minified]) => {
    const selected = targetSelection(suites, profile, engine, minified);
    const total = profile === 'pr' && minified ? 1 : 2;
    return Array.from({ length: total }, (_, i) => {
      const index = i + 1;
      const shard = total === 1 ? null : `${index}/${total}`;
      const plan = selectSuites(selected.suites, [], shard);
      return { engine, minified, index, shard: plan.shard, suites: plan.suites,
        totalSuites: plan.totalSuites, skinSweep: selected.skinSweep,
        name: `output-${engine}-${minified ? 'minified' : 'source'}-${index}` };
    });
  });
}

function treeMarker(profile, tree) {
  profileName(profile);
  if (!/^[a-f0-9]{40}$/.test(tree)) throw new Error('Expected full Git tree');
  return `tested-tree-${profile === 'full' ? 'full-' : ''}${tree}`;
}

if (require.main === module) {
  const fs = require('node:fs');
  const { execFileSync } = require('node:child_process');
  const setAside = require('./set-aside');
  const [action, value] = process.argv.slice(2);
  const profile = profileName(value);
  const suites = fs.readdirSync(__dirname).filter(n => n.endsWith('.test.js')).sort();
  const aside = setAside.load(suites);
  if (action === 'matrix') {
    console.log(JSON.stringify({ include: artifactPlan(suites, profile).map(p => ({
      browser: p.engine, form: p.minified ? 'minified' : 'source', index: p.index,
      shard: p.shard ? `${p.shard.index}/${p.shard.total}` : '', skinSweep: p.skinSweep
    })) }));
  } else if (action === 'marker') {
    const git = arg => execFileSync('git', ['rev-parse', arg], { encoding: 'utf8' }).trim();
    console.log(JSON.stringify({ profile, tree: git('HEAD^{tree}'), revision: git('HEAD'), setAside: aside }, null, 2));
  } else throw new Error('Usage: node tests/ci-profile.js matrix|marker pr|full');
}

module.exports = { MINIFIED_SMOKE, profileName, targetSelection, artifactPlan, treeMarker };
