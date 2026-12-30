/* PUDL code blocks. Load with defer.

   A code block marked for actions:

     <pre class="code" data-code-actions data-code-filename="exercise-0-0.cpp"><code class="language-cpp">…</code></pre>

   gains a strip above the code that names its language, from the code's
   language- class, and holds two raised buttons: Copy, which puts the
   code's text on the clipboard, and Download, which saves it as a file.
   Without this script the block is the plain pre.code it always was; the
   buttons do nothing without script, so the script adds them.

   Copy takes the code's text, never its highlighting. Where the clipboard
   is unavailable, outside a secure context or refused, the script selects
   the code and tells the reader how to copy it. The button's glyph turns
   to a check for two seconds, and a live region says what happened.

   Download names the file from data-code-filename, else "code" with an
   extension for the language, else code.txt.

   pudlCode.names and pudlCode.extensions map language classes to the
   names the strip shows and the extensions files take, and a project adds
   its own languages to them. pudlCode.words holds the words the script
   writes, for a page in another language; pudlText
   (code: copy, download, copied, copy-by-hand) gives any it has not changed. pudlCode.enhance(scope) takes in
   blocks added by other means, or one pre, marked or not, as a site whose
   Markdown writes a bare pre needs; enhancing a block twice changes
   nothing. pudl:code-copy, with detail.ok, and pudl:code-download, with
   detail.name, fire on the pre after each action. */
(function () {
  'use strict';

  /* Shared text registry (0.117.0): every script that has words of its own
     carries this same block, and the first to load defines window.pudlText
     for the rest. configure() takes a function (scope, key, vars, fallback,
     element) or a plain object, table[scope][key], whose values may nest. */
  if (!window.pudlText) (function () {
    var source = null;
    function str(v) { return typeof v === 'string' && v !== '' ? v : null; }
    function fromTable(scope, key) {
      var node = source && source[scope];
      var path = Object.prototype.toString.call(key) === '[object Array]' ? key : [key];
      for (var i = 0; i < path.length; i++) {
        if (!node || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, path[i])) return null;
        node = node[path[i]];
      }
      return str(node);
    }
    function fromAttributes(el, names) {
      if (!el || !el.closest) return null;
      /* The names are read attribute by attribute rather than put in a
         selector, since a key may hold any text, and an empty attribute
         does not hide a value set further up. */
      for (var i = 0; i < names.length; i++) {
        for (var node = el; node && node.getAttribute; node = node.parentElement) {
          var v = str(node.getAttribute(names[i]));
          if (v) return v;
        }
      }
      return null;
    }
    var api = window.pudlText = {
      configure: function (next) {
        source = typeof next === 'function' || (next && typeof next === 'object') ? next : null;
        api.refresh();
      },
      /* The words for scope and key, nearest first: a data-<scope>-text-<key>
         attribute (or one of the extra attribute names) on the element or an
         ancestor, then the configured words, then the fallback. key may be an
         array for a nested table entry, as ['groups', 'Edit']. */
      resolve: function (scope, key, fallback, vars, element, attributes) {
        var path = Object.prototype.toString.call(key) === '[object Array]' ? key : [key];
        var names = (attributes || []).concat(['data-' + scope + '-text-' + path.join('-')]);
        var out = fromAttributes(element, names);
        if (!out && typeof source === 'function') {
          try { out = str(source(scope, path.length > 1 ? path.join('.') : path[0], vars, fallback, element)); } catch (err) { out = null; }
        } else if (!out) out = fromTable(scope, key);
        if (out === null) out = fallback;
        if (vars && typeof out === 'string' && out.indexOf('{') >= 0) {
          out = out.replace(/\{([\w-]+)\}/g, function (m, name) { return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m; });
        }
        return out;
      },
      refresh: function () { document.dispatchEvent(new CustomEvent('pudl:text-change')); }
    };
  })();
  /* Queued timers report to pudl-settle.js when the page loaded it first,
     so pudlSettled() knows when this script has finished (docs/SETTLED.md).
     Without it these are the browser's own. */
  var pudlBusy = window.pudlBusy;
  var later = pudlBusy ? pudlBusy.timeout : function (fn, ms) { return window.setTimeout(fn, ms); };

  var DONE_MS = 2000;

  var EXTENSIONS = {
    c: 'c', cpp: 'cpp', csharp: 'cs', cs: 'cs', css: 'css', go: 'go', html: 'html', java: 'java',
    javascript: 'js', js: 'js', json: 'json', kotlin: 'kt', markdown: 'md', md: 'md', php: 'php',
    powershell: 'ps1', python: 'py', py: 'py', ruby: 'rb', rust: 'rs', sh: 'sh', bash: 'sh', shell: 'sh',
    sql: 'sql', swift: 'swift', typescript: 'ts', ts: 'ts', xml: 'xml', yaml: 'yml', yml: 'yml'
  };
  var NAMES = {
    c: 'C', cpp: 'C++', csharp: 'C#', cs: 'C#', css: 'CSS', go: 'Go', html: 'HTML', java: 'Java',
    javascript: 'JavaScript', js: 'JavaScript', json: 'JSON', kotlin: 'Kotlin', markdown: 'Markdown', md: 'Markdown',
    php: 'PHP', powershell: 'PowerShell', python: 'Python', py: 'Python', ruby: 'Ruby', rust: 'Rust',
    sh: 'Shell', bash: 'Bash', shell: 'Shell', sql: 'SQL', swift: 'Swift', typescript: 'TypeScript', ts: 'TypeScript',
    xml: 'XML', yaml: 'YAML', yml: 'YAML'
  };
  var DEFAULTS = {
    copy: 'Copy code',
    download: 'Download code',
    copied: 'Copied',
    copyByHand: 'Selected. Press Ctrl+C, or Command+C on a Mac, to copy.'
  };
  var WORDS = Object.assign({}, DEFAULTS);

  /* A pudlCode.words value the page has changed wins; otherwise pudlText
     is asked, under the code scope. */
  function word(name, key, el) {
    var set = window.pudlCode.words[name];
    if (set !== DEFAULTS[name]) return set;
    return window.pudlText.resolve('code', key, DEFAULTS[name], null, el);
  }
  function relabel(wrap) {
    ['copy', 'download'].forEach(function (kind) {
      var b = wrap.querySelector('.code-head [data-code-' + kind + ']');
      if (b) b.setAttribute('aria-label', word(kind, kind, b));
    });
  }

  function own(map, key) { return key && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null; }

  function codeOf(pre) { return pre.querySelector('code') || pre; }

  function langOf(pre) {
    var m = /(?:^|\s)language-([\w+#-]+)/.exec(codeOf(pre).className || '') || /(?:^|\s)language-([\w+#-]+)/.exec(pre.className || '');
    return m ? m[1].toLowerCase() : null;
  }

  function button(kind, glyph) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn';
    b.setAttribute('data-code-' + kind, '');
    var g = document.createElement('span');
    g.className = 'glyph';
    g.style.setProperty('--glyph', 'var(--glyph-' + glyph + ')');
    g.setAttribute('aria-hidden', 'true');
    b.appendChild(g);
    return b;
  }

  function enhanceOne(pre) {
    if (!pre.parentNode || (pre.parentElement && pre.parentElement.classList.contains('code-block'))) return;
    var lang = langOf(pre);
    /* A block may scroll sideways, so a reader who scrolls by keyboard
       needs to be able to focus it. */
    if (!pre.hasAttribute('tabindex')) pre.tabIndex = 0;
    var wrap = document.createElement('div');
    wrap.className = 'code-block';
    var head = document.createElement('div');
    head.className = 'code-head';
    var name = document.createElement('span');
    name.className = 'code-lang';
    name.textContent = lang ? (own(window.pudlCode.names, lang) || lang) : '';
    var actions = document.createElement('span');
    actions.className = 'code-actions';
    actions.appendChild(button('copy', 'copy'));
    actions.appendChild(button('download', 'download'));
    var status = document.createElement('span');
    status.className = 'visually-hidden';
    status.setAttribute('role', 'status');
    head.appendChild(name);
    head.appendChild(actions);
    head.appendChild(status);
    wrap.appendChild(head);
    pre.parentNode.insertBefore(wrap, pre);
    wrap.appendChild(pre);
    relabel(wrap);
  }

  function enhance(scope) {
    scope = scope || document;
    if (scope.matches && scope.matches('pre')) { enhanceOne(scope); return; }
    scope.querySelectorAll('pre[data-code-actions]').forEach(enhanceOne);
  }

  function say(wrap, text) {
    var s = wrap.querySelector('.code-head [role="status"]');
    s.textContent = '';
    later(function () { s.textContent = text; }, 50);
  }

  /* The check stays two seconds after the last copy, however many there
     were. */
  var timers = new WeakMap();
  function confirmOn(btn) {
    var glyph = btn.querySelector('.glyph');
    clearTimeout(timers.get(btn));
    btn.setAttribute('data-done', '');
    glyph.style.setProperty('--glyph', 'var(--glyph-check)');
    timers.set(btn, setTimeout(function () {
      btn.removeAttribute('data-done');
      glyph.style.setProperty('--glyph', 'var(--glyph-copy)');
    }, DONE_MS));
  }

  function selectCode(pre) {
    var r = document.createRange();
    r.selectNodeContents(codeOf(pre));
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function copy(wrap, btn, pre) {
    var fire = function (ok) { pre.dispatchEvent(new CustomEvent('pudl:code-copy', { bubbles: true, detail: { ok: ok } })); };
    var byHand = function () {
      selectCode(pre);
      say(wrap, word('copyByHand', 'copy-by-hand', wrap));
      fire(false);
    };
    if (!window.isSecureContext || !navigator.clipboard || !navigator.clipboard.writeText) { byHand(); return; }
    navigator.clipboard.writeText(codeOf(pre).textContent).then(function () {
      confirmOn(btn);
      say(wrap, word('copied', 'copied', wrap));
      fire(true);
    }, byHand);
  }

  function download(pre) {
    var lang = langOf(pre);
    var name = pre.getAttribute('data-code-filename') || ('code.' + (own(window.pudlCode.extensions, lang) || 'txt'));
    var url = URL.createObjectURL(new Blob([codeOf(pre).textContent], { type: 'text/plain;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    pre.dispatchEvent(new CustomEvent('pudl:code-download', { bubbles: true, detail: { name: name } }));
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('.code-head [data-code-copy], .code-head [data-code-download]');
    if (!btn) return;
    var wrap = btn.closest('.code-block');
    var pre = wrap && wrap.querySelector(':scope > pre');
    if (!pre) return;
    if (btn.hasAttribute('data-code-copy')) copy(wrap, btn, pre);
    else download(pre);
  });

  window.pudlCode = { enhance: enhance, names: NAMES, extensions: EXTENSIONS, words: WORDS };

  document.addEventListener('pudl:text-change', function () { document.querySelectorAll('.code-block').forEach(relabel); });

  function init() { enhance(document); }
  document.addEventListener('pudl:window-open', function (e) { enhance(e.target); });
  document.addEventListener('pudl:regions-swap', init);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
