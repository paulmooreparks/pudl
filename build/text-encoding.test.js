/* The English words PUDL's files show must not be mis-encoded. A file read
   in the wrong encoding and saved again turns one ellipsis or key symbol into
   a run of accented letters, and nothing else in the gate reads the words.

   This checks for common encoding damage and does not prove text is right. A
   few intended pairs of characters look the same as mis-decoded UTF-8, and
   one of those in a shipped word would need this check changed. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const DIST = path.join(__dirname, '..', 'dist');

/* Windows-1252 bytes 0x80 to 0x9F. The five it leaves unassigned keep their
   own number, as browsers decode them. */
const HIGH = [0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178];
const BYTE = new Map(HIGH.map((code, i) => [code, 0x80 + i]));
for (let code = 0xa0; code <= 0xff; code++) BYTE.set(code, code);
const utf8 = new TextDecoder('utf-8', { fatal: true });

/* What is wrong with a piece of text: replacement characters, C1 controls,
   and any run of characters whose Windows-1252 bytes are themselves one
   UTF-8 character, which is how mis-decoded text looks. Ordinary accented
   words, punctuation and symbols never form such a run. */
function damage(text) {
  const found = [];
  const bytes = Array.from(text, c => BYTE.get(c.codePointAt(0)));
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const code = chars[i].codePointAt(0);
    if (code === 0xfffd || (code >= 0x80 && code <= 0x9f)) { found.push(chars[i]); continue; }
    const lead = bytes[i];
    const size = lead >= 0xc2 && lead <= 0xdf ? 2 : lead >= 0xe0 && lead <= 0xef ? 3 : lead >= 0xf0 && lead <= 0xf4 ? 4 : 0;
    const run = bytes.slice(i, i + size);
    if (!size || run.length < size || run.includes(undefined)) continue;
    try { utf8.decode(Uint8Array.from(run)); } catch (e) { continue; }
    found.push(chars.slice(i, i + size).join(''));
    i += size - 1;
  }
  return found;
}

/* A script, stylesheet or catalogue without its comments, with each escape
   written out, so that '\u00e2' in a string is checked as the letter it
   shows. */
function words(source, loader = 'js') {
  if (loader === 'json') source = JSON.stringify(JSON.parse(source), null, 1);
  const code = loader === 'json' ? source : esbuild.transformSync(source, { loader, charset: 'utf8', legalComments: 'none' }).code;
  return code.replace(/\\\\|\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})/g,
    (all, braced, four, two) => (braced || four || two) ? String.fromCodePoint(parseInt(braced || four || two, 16)) : all);
}

test('mis-encoded text is found, written plainly or as escapes', () => {
  const bad = [
    'var a = "Searching\u00e2\u20ac\u00a6";',
    'var a = "Searching\u00c3\u00a2\u00e2\u201a\u00ac\u00c2\u00a6";',
    'var a = "Searching\\u00e2\\u20ac\\u00a6";',
    'var a = "Searching\\xe2\\x80\\xa6";',
    'var a = "\u00e2\u0152\u0192";',
    'var a = "Caf\u00c3\u00a9";',
    'var a = `Lost \ufffd ${x}`;',
    'var a = "Lost \\ufffd";'
  ];
  for (const source of bad) assert.notDeepEqual(damage(words(source)), [], source);
});

test('intended punctuation, symbols and translations pass', () => {
  const good = [
    'var a = "Searching\u2026";',
    'var a = "Searching\\u2026";',
    'var a = "\u2303\u2325\u21e7\u2318 \u00b7 \u00b1 \u00bb \u2014 \u20b1";',
    'var a = "Caf\u00e9, na\u00efve, Stra\u00dfe, \u00c4rger, \u00c2ngulo, N\u00c3O, \u00bfQu\u00e9?";',
    'var a = "\u65e5\u672c\u8a9e \u0420\u0443\u0441\u0441\u043a\u0438\u0439 \ud83d\udd0d";',
    '/* a comment is not shown: \u00e2\u20ac\u00a6 */ var a = 1;'
  ];
  for (const source of good) assert.deepEqual(damage(words(source)), [], source);
});

test('stylesheet text and catalogue labels are checked too', () => {
  assert.notDeepEqual(damage(words('a::after { content: "\u00e2\u20ac\u00a6"; }', 'css')), []);
  assert.notDeepEqual(damage(words('a::after { content: "\\e2 \\20ac \\a6 "; }', 'css')), []);
  assert.notDeepEqual(damage(words('{"label":"\\u00e2\\u20ac\\u00a6"}', 'json')), []);
  assert.deepEqual(damage(words('/* \u00e2\u20ac\u00a6 */ a::after { content: "\u25b8 \u2026"; }', 'css')), []);
  assert.deepEqual(damage(words('{"label":"Caf\u00e9 \u2303"}', 'json')), []);
});

const SHIPPED = fs.readdirSync(DIST).filter(f => /^pudl[\w-]*\.(js|css|json)$/.test(f)).sort();

/* Without this, a renamed folder or a changed filter would leave nothing to
   scan and the check below would pass. */
test('the scan has the shipped scripts, stylesheets and catalogues to read', () => {
  const missing = ['pudl-combo.js', 'pudl-menu.js', 'pudl-menubar.js', 'pudl.css', 'pudl-windows.css'].filter(f => !SHIPPED.includes(f));
  assert.deepEqual(missing, []);
  assert.deepEqual(SHIPPED.filter(f => f.endsWith('.json')), ['pudl-components.json', 'pudl-palettes.json', 'pudl-skins.json']);
  for (const [extension, least] of [['js', 33], ['css', 10]]) {
    const count = SHIPPED.filter(f => f.endsWith('.' + extension)).length;
    assert.ok(count >= least, count + ' ' + extension + ' files, expected at least ' + least);
  }
});

test('the words the shipped files show are correctly encoded', () => {
  const found = [];
  for (const file of SHIPPED) {
    words(fs.readFileSync(path.join(DIST, file), 'utf8'), path.extname(file).slice(1)).split('\n').forEach(line => {
      if (damage(line).length) found.push(file + ': ' + line.trim());
    });
  }
  assert.deepEqual(found, []);
});
