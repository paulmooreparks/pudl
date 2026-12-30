/* Native application chrome. The host supplies authoritative state and
   native actions; this module never invokes browser window APIs. */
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
  var attached = new WeakMap(), uid = 0;
  function attach(topbar, options) {
    if (!topbar || !topbar.matches('.topbar') || topbar.ownerDocument !== document) throw new TypeError('A topbar in this document is required.');
    if (attached.has(topbar)) throw new Error('This topbar already has native controls.');
    options = options || {};
    if (options.icon !== undefined && (typeof options.icon !== 'string' || !options.icon.trim())) throw new TypeError('An application icon must be a nonempty image URL.');
    var actions = Object.assign({}, options.actions), explicitWords = Object.assign({}, options.words);
    var DEFAULT_WORDS = { menu: 'Application window menu', minimize: 'Minimize application window', restore: 'Leave full screen', close: 'Close application window', application: 'Application' };
    /* Explicit options.words, then data-native-text-<key> on the topbar or an ancestor, then window.pudlText, then the default. */
    function word(key) {
      var given = explicitWords[key];
      if (typeof given === 'string' && given !== '') return given;
      return window.pudlText.resolve('native', key, DEFAULT_WORDS[key], null, topbar, ['data-native-text-' + key]);
    }
    /* The title the script supplies when the host gives none, followed
       through later changes of words. */
    var ownTitle = options.title || (options.state && options.state.title) ? null : word('application');
    var state = Object.assign({ fullscreen: false, active: true, title: options.title || ownTitle, canMinimize: true, canRestore: true, canClose: true }, options.state);
    function validate(snapshot) {
      ['fullscreen', 'active', 'canMinimize', 'canRestore', 'canClose'].forEach(function (key) {
        if (typeof snapshot[key] !== 'boolean') throw new TypeError(key + ' must be a boolean.');
      });
      if (typeof snapshot.title !== 'string' || !snapshot.title.trim()) throw new TypeError('An application title is required.');
      return snapshot;
    }
    validate(state);
    var disposed = false, busy = false, remembered = null;
    var menu = document.createElement('div'), trigger = document.createElement('button'), panel = document.createElement('div'), controls = document.createElement('div');
    menu.className = 'menu native-window-menu';
    controls.className = 'native-window-controls';
    controls.setAttribute('role', 'group'); controls.setAttribute('aria-label', word('menu'));
    [menu, controls].forEach(function (el) { el.setAttribute('data-native-chrome-slot', ''); el.hidden = true; });
    trigger.type = 'button'; trigger.className = 'icon-btn menu-btn';
    var icon = document.createElement(options.icon ? 'img' : 'span');
    if (options.icon) {
      icon.alt = ''; icon.className = 'native-window-icon';
      icon.addEventListener('error', function () {
        var fallback = document.createElement('span'); fallback.className = 'glyph'; fallback.style.setProperty('--glyph', 'var(--glyph-window)'); fallback.setAttribute('aria-hidden', 'true'); icon.replaceWith(fallback);
      });
      icon.src = options.icon;
    }
    else { icon.className = 'glyph'; icon.style.setProperty('--glyph', 'var(--glyph-window)'); }
    icon.setAttribute('aria-hidden', 'true');
    trigger.appendChild(icon);
    panel.className = 'menu-panel'; panel.id = 'pudl-native-menu-' + (++uid); panel.setAttribute('popover', 'auto');
    trigger.setAttribute('popovertarget', panel.id); trigger.setAttribute('aria-haspopup', 'menu'); trigger.setAttribute('aria-expanded', 'false');
    menu.append(trigger, panel);
    var buttons = {}, rows = {}, rowText = {};
    function available(action) {
      var capability = 'can' + action.charAt(0).toUpperCase() + action.slice(1);
      return !disposed && state.fullscreen && state[capability] && typeof actions[action] === 'function';
    }
    function allowed(action) { return !busy && available(action); }
    function closeMenu(restore, reason, fromControl) {
      var ownsFocus = menu.contains(document.activeElement) || controls.contains(document.activeElement);
      if (panel.matches(':popover-open')) panel.hidePopover();
      if (restore && (ownsFocus || fromControl) && remembered && remembered.isConnected && remembered.ownerDocument === document && !remembered.matches(':disabled') && !remembered.closest('[hidden],[inert]') && remembered.getClientRects().length && getComputedStyle(remembered).visibility === 'visible') {
        remembered.focus({ preventScroll: true });
        if (document.activeElement === remembered) topbar.dispatchEvent(new CustomEvent('pudl:native-return-focus', { bubbles: true, detail: { target: remembered, reason: reason } }));
      }
      remembered = null;
    }
    function draw() {
      var on = !disposed && !!state.fullscreen;
      topbar.classList.toggle('native-chrome', on);
      topbar.classList.toggle('native-inactive', on && state.active === false);
      menu.hidden = controls.hidden = !on;
      var menuWord = word('menu'), label = String(state.title) + ': ' + menuWord;
      if (controls.getAttribute('aria-label') !== menuWord) controls.setAttribute('aria-label', menuWord);
      if (trigger.getAttribute('aria-label') !== label) {
        trigger.setAttribute('aria-label', label); trigger.setAttribute('data-tooltip', label); trigger.title = label;
      }
      trigger.disabled = busy;
      controls.setAttribute('aria-busy', String(busy));
      ['minimize', 'restore', 'close'].forEach(function (action) {
        var text = word(action), button = buttons[action];
        if (button.getAttribute('aria-label') !== text) { button.setAttribute('aria-label', text); button.setAttribute('data-tooltip', text); button.title = text; }
        if (rowText[action].data !== text) rowText[action].data = text;
        button.disabled = !allowed(action);
        rows[action].disabled = !allowed(action);
      });
    }
    function run(action, fromControl) {
      if (!Object.prototype.hasOwnProperty.call(buttons, action) || !allowed(action)) return Promise.resolve(false);
      closeMenu(true, 'action', fromControl);
      busy = true; draw();
      var snapshot = Object.assign({}, state), invoked = false;
      return Promise.resolve().then(function () {
        if (!available(action)) return;
        invoked = true; return actions[action](snapshot);
      }).then(function () {
        return invoked;
      }, function (error) {
        if (!disposed) topbar.dispatchEvent(new CustomEvent('pudl:native-error', { bubbles: true, detail: { action: action, error: error } }));
        return false;
      }).finally(function () { busy = false; if (!disposed) draw(); });
    }
    ['minimize', 'restore', 'close'].forEach(function (action) {
      var button = document.createElement('button'); button.type = 'button'; button.className = 'icon-btn';
      button.setAttribute('data-native-action', action); button.setAttribute('aria-label', word(action)); button.setAttribute('data-tooltip', word(action)); button.title = word(action);
      var glyph = document.createElement('span'); glyph.className = 'glyph'; glyph.style.setProperty('--glyph', 'var(--glyph-' + action + ')'); glyph.setAttribute('aria-hidden', 'true');
      button.appendChild(glyph); button.addEventListener('click', function () { run(action, true); });
      var target = document.createElement('span'); target.className = 'native-window-target'; target.appendChild(button);
      buttons[action] = button; controls.appendChild(target);
    });
    ['restore', 'minimize', 'close'].forEach(function (action) {
      var row = document.createElement('button'); row.type = 'button'; row.className = 'menu-action';
      var glyph = document.createElement('span'); glyph.className = 'glyph'; glyph.style.setProperty('--glyph', 'var(--glyph-' + action + ')'); glyph.setAttribute('aria-hidden', 'true');
      rowText[action] = document.createTextNode(word(action)); row.append(glyph, rowText[action]);
      row.addEventListener('click', function () { run(action, true); }); rows[action] = row; panel.appendChild(row);
    });
    function remember(target) { if (target && !menu.contains(target) && !controls.contains(target)) remembered = target; }
    [menu, controls].forEach(function (slot) {
      slot.addEventListener('pointerdown', function () { remember(document.activeElement); });
      slot.addEventListener('focusin', function (e) { remember(e.relatedTarget); });
    });
    trigger.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.matches(':popover-open')) { e.preventDefault(); closeMenu(true, 'escape'); }
    });
    panel.addEventListener('toggle', function () { trigger.setAttribute('aria-expanded', String(panel.matches(':popover-open'))); });
    topbar.prepend(menu); topbar.appendChild(controls);
    function onTextChange() {
      if (disposed) return;
      if (ownTitle !== null && state.title === ownTitle) state.title = ownTitle = word('application');
      draw();
    }
    document.addEventListener('pudl:text-change', onTextChange);
    var controller = {
      update: function (next) {
        if (disposed) return false;
        var updated = validate(Object.assign({}, state, next));
        /* A title the host supplies is the host's, whatever its words. */
        if (next && Object.prototype.hasOwnProperty.call(next, 'title')) ownTitle = null;
        if (['title', 'fullscreen', 'active', 'canMinimize', 'canRestore', 'canClose'].some(function (key) { return state[key] !== updated[key]; })) closeMenu(true, 'state');
        state = updated; draw(); return true;
      },
      run: function (action) { return run(action, false); },
      focusMenu: function () {
        if (disposed || !state.fullscreen || busy || !trigger.getClientRects().length) return false;
        var a = document.activeElement;
        if (a && !menu.contains(a)) remembered = a;
        trigger.focus({ preventScroll: true }); return document.activeElement === trigger;
      },
      destroy: function () {
        if (disposed) return;
        closeMenu(true, 'destroy'); disposed = true; document.removeEventListener('pudl:text-change', onTextChange);
        menu.remove(); controls.remove(); topbar.classList.remove('native-chrome', 'native-inactive'); attached.delete(topbar);
      }
    };
    attached.set(topbar, controller); draw(); return controller;
  }
  window.pudlNative = { attach: attach };
})();
