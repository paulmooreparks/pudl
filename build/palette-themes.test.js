'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ids, palette, catalogue } = require('./palette-themes');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the palette catalogue lists Standard and each companion palette', () => {
  const text = read('dist/pudl-palettes.json');
  assert.equal(text, catalogue());
  const { version, palettes } = JSON.parse(text);
  assert.equal(version, 1);
  assert.equal(new Set(palettes.map(p => p.id)).size, palettes.length, 'ids are unique');
  for (const { id, label } of palettes) assert(typeof label === 'string' && label.trim(), id + ' has a label');
  assert.deepEqual(palettes[0], { id: 'standard', label: 'Standard', stylesheet: null });
  assert.deepEqual(palettes.slice(1), ids.map(id => ({ id, label: JSON.parse(read('themes/' + id + '.json')).name, stylesheet: 'pudl-theme-' + id + '.css' })));
  for (const { stylesheet } of palettes.slice(1)) for (const folder of ['dist', 'dist/min']) assert(fs.existsSync(path.join(root, folder, stylesheet)), folder + '/' + stylesheet);
});

test('--check rejects a missing or stale palette catalogue', t => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'pudl-palettes-'));
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  for (const file of ['build/palette-themes.js', 'themes', 'vendor/pudl-spec/tokens', 'dist/pudl-palettes.json', ...ids.map(id => 'dist/pudl-theme-' + id + '.css')])
    fs.cpSync(path.join(root, file), path.join(copy, file), { recursive: true });
  const check = () => {
    const result = spawnSync(process.execPath, [path.join(copy, 'build/palette-themes.js'), '--check'], { encoding: 'utf8', windowsHide: true });
    assert.ifError(result.error);
    return result;
  };
  const fails = diagnostic => {
    const { status, stderr } = check();
    assert.equal(status, 1);
    assert.match(stderr, diagnostic);
  };
  const file = path.join(copy, 'dist/pudl-palettes.json');
  assert.equal(check().status, 0);
  fs.appendFileSync(file, ' ');
  fails(/pudl-palettes\.json is stale/);
  fs.rmSync(file);
  fails(/pudl-palettes\.json is stale/);
  const theme = path.join(copy, 'themes', ids[0] + '.json');
  fs.writeFileSync(theme, JSON.stringify({ ...JSON.parse(fs.readFileSync(theme, 'utf8')), name: ' ' }));
  fails(new RegExp('Palette ' + ids[0] + ' has no name'));
});
const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const lab = rgb => {
  const [r, g, b] = rgb.map(linear), l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b), m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b), s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
  return [.2104542553*l + .793617785*m - .0040720468*s, 1.9779984951*l - 2.428592205*m + .4505937099*s, .0259040371*l + .7827717662*m - .808675766*s];
};
const distance = (a, b) => { const x = lab(a), y = lab(b); return 100 * Math.hypot(...x.map((v, i) => v - y[i])); };
const hue = rgb => { const [, a, b] = lab(rgb); return (Math.atan2(b, a) * 180 / Math.PI + 360) % 360; };
const hueGap = (a, b) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d); };
const cvd = [
  [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]],
  [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.011820, .042940, .968881]]
];
const encoded = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
const simulate = (rgb, matrix) => { const values = rgb.map(linear); return matrix.map(row => encoded(Math.min(1, Math.max(0, row.reduce((sum, v, i) => sum + v * values[i], 0))))); };
for (const id of ids) for (const form of ['light', 'dark']) test(id + ' ' + form + ' preserves categorical separation', () => {
  const colours = Object.fromEntries(Object.entries(palette(id, form)).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v.slice(1).match(/../g).map(x => parseInt(x, 16) / 255)]));
  for (let i = 1; i <= 8; i++) {
    const slot = colours['category-' + i];
    assert(distance(slot, colours.accent) >= 8, 'category ' + i + ' separates from accent');
    for (const key of ['warn', 'danger', 'positive']) assert(distance(slot, colours[key]) >= 12 && hueGap(slot, colours[key]) >= 20, 'category ' + i + ' separates from ' + key);
    if (i < 8) {
      const next = colours['category-' + (i + 1)];
      assert(distance(slot, next) >= 15, 'category ' + i + ' separates from its neighbour');
      assert(Math.min(...cvd.map(matrix => distance(simulate(slot, matrix), simulate(next, matrix)))) >= 8, 'category ' + i + ' separates under simulated colour-vision deficiency');
    }
  }
});
