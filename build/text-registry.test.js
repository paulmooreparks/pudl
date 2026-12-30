/* Every script that writes words carries its own copy of the shared text
   registry, so that no load order or extra script tag is needed. The copies
   must not drift, and a script must not gain or lose one unnoticed. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const DIST = path.join(__dirname, '..', 'dist');

/* Every script in dist/ is in one of these two lists, so a new script has to
   be placed before this passes. */
const WRITES_WORDS = [
  'actions', 'annotations', 'applets', 'code', 'combo', 'date', 'fields',
  'launcher', 'md', 'menu', 'menubar', 'native', 'reorder', 'split', 'start',
  'toast', 'toolbar', 'tree', 'windows'
];
const NO_WORDS = [
  'actions-core', 'commands', 'dialog', 'disclose', 'grid', 'listbox',
  'regions', 'rows', 'settle', 'skins', 'tabs', 'theme', 'tooltip', 'zoom'
];

const read = name => fs.readFileSync(path.join(DIST, 'pudl-' + name + '.js'), 'utf8').replace(/\r\n/g, '\n');

/* The block runs from its comment to the close of the function that defines
   window.pudlText, at whatever depth the script indents it. */
function registryBlock(code) {
  const found = /^([ \t]*)\/\* Shared text registry[\s\S]*?\n\1if \(!window\.pudlText\)[\s\S]*?\n\1\}\)\(\);$/m.exec(code);
  if (!found) return null;
  return found[0].split('\n').map(line => line.startsWith(found[1]) ? line.slice(found[1].length) : line).join('\n');
}

test('every shipped script is classified by whether it writes words', () => {
  const shipped = fs.readdirSync(DIST).filter(f => /^pudl-.*\.js$/.test(f)).map(f => f.slice(5, -3)).sort();
  assert.deepEqual([...WRITES_WORDS, ...NO_WORDS].sort(), shipped);
});

test('each script that writes words carries the registry and asks it', () => {
  const lacking = WRITES_WORDS.filter(name => !registryBlock(read(name)) || !/\b(pudlText|text)\.resolve\(/.test(read(name)));
  assert.deepEqual(lacking, []);
});

test('a script listed as writing no words has no registry code', () => {
  assert.deepEqual(NO_WORDS.filter(name => /pudlText/.test(read(name))), []);
});

test('every copy of the registry is the same', () => {
  const copies = new Map();
  for (const name of WRITES_WORDS) {
    const block = registryBlock(read(name));
    if (!block) continue;
    if (!copies.has(block)) copies.set(block, []);
    copies.get(block).push(name);
  }
  assert.equal(copies.size, 1, 'differing copies, grouped: ' + JSON.stringify([...copies.values()]));
});

/* In a page the first script to load defines the registry and the rest leave
   it alone, whichever that first script is. */
test('the copies define one registry in either load order', () => {
  const blocks = WRITES_WORDS.map(name => [name, registryBlock(read(name))]);
  for (const order of [blocks, [...blocks].reverse()]) {
    const window = {};
    const context = vm.createContext({ window, document: { dispatchEvent() {} }, CustomEvent: class {} });
    let first = null;
    for (const [name, block] of order) {
      vm.runInContext(block || '', context, { filename: name });
      first = first || window.pudlText;
      assert.equal(window.pudlText, first, name + ' replaced the registry');
    }
    window.pudlText.configure({ code: { copy: 'Kopieren' } });
    assert.equal(window.pudlText.resolve('code', 'copy', 'Copy code'), 'Kopieren');
    assert.equal(window.pudlText.resolve('code', 'download', 'Download code'), 'Download code');
  }
});
