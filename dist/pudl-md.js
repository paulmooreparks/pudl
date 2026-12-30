/* PUDL master-detail. Load with defer. Makes the .md-resize divider between
   a master-detail sidebar and its detail pane move, by pointer and by
   keyboard.

   Dragging the divider sets --md-sidebar-w on the .md-layout, and the
   stylesheet holds the width between --md-sidebar-min (180px unless a theme
   says otherwise) and half the layout. With the divider focused, Left and
   Right move it a step, Shift with them a larger step, and Home and End go
   to the limits. A double-click returns it to the default width. On a
   layout narrow enough to show one pane at a time the divider is hidden,
   and nothing here applies.

   The divider is a focusable separator in the ARIA window-splitter pattern:
   the script gives it a tab stop and keeps aria-valuenow, aria-valuemin and
   aria-valuemax current, with aria-controls naming the sidebar.

   PUDL keeps no state. When a change ends, pudl:md-resize fires on the
   layout with detail.width in pixels, or detail.reset true after a
   double-click, and a project that wants the width remembered stores it.
   To avoid a jump on load, a project applies a stored width before the
   page is first drawn, from the server or from a line of inline script
   inside the layout; the README shows one. */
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
  /* Queued frames and resize deliveries report to pudl-settle.js when the
     page loaded it first, so pudlSettled() knows when this script has
     finished (docs/SETTLED.md). Without it these are the browser's own. */
  var pudlBusy = window.pudlBusy;
  var requestAnimationFrame = pudlBusy ? pudlBusy.frame : function (fn) { return window.requestAnimationFrame(fn); };
  var cancelAnimationFrame = pudlBusy ? pudlBusy.cancelFrame : function (id) { window.cancelAnimationFrame(id); };
  var later = pudlBusy ? pudlBusy.timeout : function (fn, ms) { return window.setTimeout(fn, ms); };
  var unlater = pudlBusy ? pudlBusy.cancelTimeout : function (id) { window.clearTimeout(id); };

  var STEP = 16;          // px per arrow key
  var STEP_BIG = 64;      // px per arrow key with Shift
  var QUIET = 300;        // ms of keyboard quiet before the change is announced
  var timers = new WeakMap();
  var uid = 0;

  function parts(handle) {
    var layout = handle.closest('.md-layout');
    var body = handle.closest('.md-body');
    var side = body && body.querySelector(':scope > .md-sidebar');
    return layout && !layout.hasAttribute('data-md-persistent') && body && side ? { handle: handle, layout: layout, body: body, side: side } : null;
  }

  function limits(p) {
    var min = parseFloat(getComputedStyle(p.layout).getPropertyValue('--md-sidebar-min'));
    if (!isFinite(min)) min = 180;
    return { min: min, max: Math.max(min, p.body.clientWidth / 2) };
  }

  function width(p) { return Math.round(p.side.getBoundingClientRect().width); }

  /* With the sidebar on the right, in a right-to-left layout or at the end
     edge by data-md-side="end", the divider widens it by moving left, and
     the arrow keys follow what they point at. */
  function rtl(p) { return (getComputedStyle(p.body).direction === 'rtl') !== (p.layout.getAttribute('data-md-side') === 'end'); }

  /* Brings the divider's attributes up to date. l and now, the limits and
     the width, may be passed in by a caller that already knows them, since
     measuring them forces the page to be laid out. */
  function sync(p, l, now) {
    l = l || limits(p);
    now = now == null ? width(p) : now;
    var h = p.handle;
    if (!p.side.id) p.side.id = 'md-sidebar-' + (++uid);
    h.setAttribute('role', 'separator');
    h.setAttribute('aria-orientation', 'vertical');
    h.setAttribute('aria-controls', p.side.id);
    nameHandle(h, 'resize', 'Resize the list');
    if (!h.hasAttribute('tabindex')) h.tabIndex = 0;
    h.setAttribute('aria-valuemin', String(Math.round(l.min)));
    h.setAttribute('aria-valuemax', String(Math.round(l.max)));
    h.setAttribute('aria-valuenow', String(now));
    var own = h.getAttribute('data-md-valuetext');
    h.setAttribute('aria-valuetext', own ? own.split('{n}').join(String(now)) :
      window.pudlText.resolve('md', 'valuetext', '{n} pixels wide', { n: now }, h));
  }

  /* A name the script gave is written again when the words change; one the
     page gave is left alone. */
  function nameHandle(h, key, fallback) {
    var has = h.getAttribute('aria-label');
    if (has !== null && has !== h.__pudlName) return;
    h.__pudlName = window.pudlText.resolve('md', key, fallback, null, h);
    if (has !== h.__pudlName) h.setAttribute('aria-label', h.__pudlName);
  }

  /* The stylesheet holds the sidebar to the same limits, so the width set
     here is the width the sidebar takes, and nothing needs measuring. */
  function set(p, w, l) {
    l = l || limits(p);
    w = Math.round(Math.min(l.max, Math.max(l.min, w)));
    p.layout.style.setProperty('--md-sidebar-w', w + 'px');
    sync(p, l, w);
  }

  function announce(p, reset) {
    p.layout.dispatchEvent(new CustomEvent('pudl:md-resize', {
      bubbles: true,
      detail: reset ? { width: width(p), reset: true } : { width: width(p), reset: false }
    }));
  }

  function handleFrom(e) {
    var h = e.target.closest && e.target.closest('.md-resize');
    return h && parts(h);
  }

  document.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    var p = handleFrom(e);
    if (!p) return;
    e.preventDefault();
    /* Measured once, at the start. Pointer events can arrive several times
       a frame, so each one only notes where the pointer is, and the width
       follows once a frame. */
    var startX = e.clientX, lastX = startX;
    var startW = width(p);
    var original = p.layout.style.getPropertyValue('--md-sidebar-w');
    unlater(timers.get(p.handle));
    var l = limits(p);
    var sign = rtl(p) ? -1 : 1;
    var moved = false, frame = 0;
    p.handle.setPointerCapture(e.pointerId);
    p.handle.classList.add('dragging');

    function step() {
      frame = 0;
      set(p, startW + sign * (lastX - startX), l);
    }
    function move(ev) {
      moved = true;
      lastX = ev.clientX;
      if (!frame) frame = requestAnimationFrame(step);
    }
    function end(ev) {
      p.handle.removeEventListener('pointermove', move);
      p.handle.removeEventListener('pointerup', end);
      p.handle.removeEventListener('pointercancel', end);
      var cancelled = ev.type === 'pointercancel';
      if (frame) { cancelAnimationFrame(frame); if (!cancelled) step(); }
      p.handle.classList.remove('dragging');
      if (p.handle.hasPointerCapture(e.pointerId)) p.handle.releasePointerCapture(e.pointerId);
      if (cancelled) {
        if (original) p.layout.style.setProperty('--md-sidebar-w', original);
        else p.layout.style.removeProperty('--md-sidebar-w');
        sync(p);
      } else if (moved) announce(p, false);
    }
    p.handle.addEventListener('pointermove', move);
    p.handle.addEventListener('pointerup', end);
    p.handle.addEventListener('pointercancel', end);
  });

  document.addEventListener('dblclick', function (e) {
    var p = handleFrom(e);
    if (!p) return;
    p.layout.style.removeProperty('--md-sidebar-w');
    sync(p);
    announce(p, true);
  });

  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var p = handleFrom(e);
    if (!p || e.target !== p.handle) return;
    var l = limits(p);
    var w = width(p);
    var step = (e.shiftKey ? STEP_BIG : STEP) * (rtl(p) ? -1 : 1);
    if (e.key === 'ArrowLeft') w -= step;
    else if (e.key === 'ArrowRight') w += step;
    else if (e.key === 'Home') w = l.min;
    else if (e.key === 'End') w = l.max;
    else return;
    e.preventDefault();
    set(p, w, l);
    unlater(timers.get(p.handle));
    timers.set(p.handle, later(function () { announce(p, false); }, QUIET));
  });

  function syncAll() {
    document.querySelectorAll('.md-resize').forEach(function (h) {
      var p = parts(h);
      if (p) sync(p);
    });
  }

  /* The limits follow the layout's width, and a region swap may bring in a
     new sidebar, so the divider's values are refreshed when either happens. */
  window.addEventListener('resize', syncAll);
  document.addEventListener('pudl:regions-swap', syncAll);
  document.addEventListener('pudl:text-change', syncAll);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncAll);
  else syncAll();
})();
/* Persistent master-detail handles. The host owns pane navigation; requests
   never change presentation until the host renders the accepted state. */
(function () {
  'use strict';
  /* Queued frames and resize deliveries report to pudl-settle.js when the
     page loaded it first, so pudlSettled() knows when this script has
     finished (docs/SETTLED.md). Without it these are the browser's own. */
  var pudlBusy = window.pudlBusy;
  var ResizeObserver = function (fn) { return pudlBusy ? pudlBusy.ResizeObserver(fn) : new window.ResizeObserver(fn); };
  var later = pudlBusy ? pudlBusy.timeout : function (fn, ms) { return window.setTimeout(fn, ms); };
  var records = new Map(), uid = 0, requestId = 0;
  function number(el, name, fallback) {
    var raw = el.getAttribute(name), n = raw === null || raw.trim() === '' ? NaN : Number(raw);
    return isFinite(n) && n >= 0 ? n : fallback;
  }
  function contentWidth(el) {
    var c = getComputedStyle(el);
    return Math.max(0, el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight));
  }
  /* Whether the sidebar is on the right: the end edge of a left-to-right
     page, or the start edge of a right-to-left one. Dragging and the arrow
     keys mirror with it. */
  function mirrored(p) {
    return (getComputedStyle(p.body).direction === 'rtl') !== (p.layout.getAttribute('data-md-side') === 'end');
  }
  function config(p) {
    var whole = contentWidth(p.body), track = p.handle.getBoundingClientRect().width;
    var available = Math.max(0, whole - track);
    var min = Math.min(number(p.layout, 'data-md-min', 180), available / 2);
    var raw = p.layout.getAttribute('data-md-max') || '50%';
    var max = /^\d+(\.\d+)?%$/.test(raw) ? whole * parseFloat(raw) / 100 : Number(raw);
    if (!isFinite(max) || max < 0) max = whole / 2;
    return { min: min, max: Math.max(min, Math.min(max, available)),
      threshold: Math.min(min, number(p.layout, 'data-md-collapse-threshold', 40)) };
  }
  function requested(p) {
    var raw = getComputedStyle(p.layout).getPropertyValue('--md-requested-w').trim();
    // The registered property resolves lengths, including rem, to pixels.
    return Math.max(0, parseFloat(raw) || 0);
  }
  function state(p) {
    return { width: requested(p), effectiveWidth: Math.round(p.side.getBoundingClientRect().width),
      collapsed: p.layout.hasAttribute('data-md-collapsed'), narrow: p.narrow,
      pane: p.layout.getAttribute('data-md-pane') === 'detail' ? 'detail' : 'list' };
  }
  function emit(p, source, kind) {
    p.layout.dispatchEvent(new CustomEvent('pudl:md-change', { bubbles: true,
      detail: { source: source, kind: kind, state: state(p) } }));
  }
  function nameHandle(h, key, fallback) {
    var has = h.getAttribute('aria-label');
    if (has !== null && has !== h.__pudlName) return;
    h.__pudlName = window.pudlText.resolve('md', key, fallback, null, h);
    if (has !== h.__pudlName) h.setAttribute('aria-label', h.__pudlName);
  }
  function hide(p, el, hidden) {
    if (hidden && el.contains(document.activeElement)) p.handle.focus({ preventScroll: true });
    if (hidden && !p.inert.has(el)) { p.inert.set(el, el.inert); el.inert = true; }
    if (!hidden && p.inert.has(el)) { el.inert = p.inert.get(el); p.inert.delete(el); }
  }
  function sync(p) {
    var w = contentWidth(p.layout), bodyWidth = contentWidth(p.body), narrow = w <= 640;
    var direction = getComputedStyle(p.body).direction + ' ' + (p.layout.getAttribute('data-md-side') === 'end' ? 'end' : 'start');
    var pane = p.layout.getAttribute('data-md-pane') === 'detail' ? 'detail' : 'list';
    var changed = p.narrow !== undefined && narrow !== p.narrow;
    if ((p.span !== undefined && (p.span !== w || p.bodySpan !== bodyWidth || p.direction !== direction)) || changed) {
      if (p.cancel) p.cancel();
      p.request = ++requestId;
    }
    if (p.pane !== undefined && pane !== p.pane) p.request = ++requestId;
    p.span = w; p.bodySpan = bodyWidth; p.direction = direction; p.narrow = narrow; p.pane = pane;
    var c = config(p), collapsed = p.layout.hasAttribute('data-md-collapsed');
    if (p.peek && (narrow || !collapsed || !p.layout.hasAttribute('data-md-peek'))) { closePeek(p); return; }
    // Move focus before applying the derived classes that hide content.
    hide(p, p.side, narrow ? pane === 'detail' : collapsed && !p.peek);
    hide(p, p.detail, narrow && pane === 'list');
    p.layout.toggleAttribute('data-md-narrow', narrow);
    var effective = Math.min(c.max, Math.max(c.min, requested(p))) + 'px';
    if (p.layout.style.getPropertyValue('--md-effective-w') !== effective) p.layout.style.setProperty('--md-effective-w', effective);
    var h = p.handle;
    if (!p.side.id) p.side.id = 'pudl-sidebar-' + (++uid);
    h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', 'vertical');
    h.setAttribute('aria-controls', p.side.id);
    if (!h.hasAttribute('tabindex')) h.tabIndex = 0;
    nameHandle(h, 'sidebar', 'Sidebar');
    h.setAttribute('aria-valuemin', '0');
    h.setAttribute('aria-valuemax', String(narrow ? 100 : Math.round(c.max)));
    h.setAttribute('aria-valuenow', String(narrow ? (pane === 'list' ? 100 : 0) : collapsed ? 0 : Math.round(p.side.getBoundingClientRect().width)));
    var key = narrow ? (pane === 'list' ? 'list' : 'detail') : collapsed ? 'collapsed' : null;
    var fallback = { list: 'List shown', detail: 'Detail shown', collapsed: 'Sidebar collapsed' };
    var now = h.getAttribute('aria-valuenow'), own = h.getAttribute('data-md-valuetext');
    h.setAttribute('aria-valuetext', key ? h.getAttribute('data-md-' + key + '-text') || window.pudlText.resolve('md', key, fallback[key], null, h) :
      own ? own.replace('{n}', now) : window.pudlText.resolve('md', 'valuetext', '{n} pixels wide', { n: now }, h));
    var help = h.getAttribute(narrow ? 'data-md-narrow-help' : 'data-md-wide-help') ||
      window.pudlText.resolve('md', narrow ? 'narrow-help' : 'wide-help',
        narrow ? 'Drag or use arrow keys to switch panes. Enter toggles.' : 'Drag or use arrow keys to resize. Enter toggles. Double-click resets.', null, h);
    h.title = help; h.setAttribute('aria-description', help);
    p.layout.querySelectorAll('[data-md-action="toggle"]').forEach(function (b) {
      if (b.closest('[data-md-persistent]') !== p.layout) return;
      b.setAttribute('aria-controls', p.side.id);
      b.setAttribute('aria-expanded', String(narrow ? pane === 'list' : !collapsed));
    });
    if (changed) emit(p, 'presentation', 'presentation');
  }
  function record(layout) { refresh(); return records.get(layout); }
  function request(p, pane, source) {
    if (pane === p.pane) return;
    var id = p.request = ++requestId;
    p.layout.dispatchEvent(new CustomEvent('pudl:md-request', { bubbles: true,
      detail: { pane: pane, source: source, requestId: id } }));
  }
  function commit(p, source, kind) {
    sync(p); emit(p, source, kind);
    if (!p.narrow && !p.layout.hasAttribute('data-md-collapsed') && (kind === 'width' || kind === 'reset')) {
      p.layout.dispatchEvent(new CustomEvent('pudl:md-resize', { bubbles: true,
        detail: { width: Math.round(p.side.getBoundingClientRect().width), reset: kind === 'reset' } }));
    }
  }
  function width(p, value) {
    p.layout.style.setProperty('--md-sidebar-w', value + 'px');
    p.layout.removeAttribute('data-md-collapsed');
  }
  function command(p, action, source, step) {
    if (!p || !/^(toggle|expand|collapse|increase|decrease|reset|maximum)$/.test(action)) return false;
    if (p.cancel) p.cancel();
    if (p.peek) closePeek(p);
    sync(p);
    if (p.narrow) {
      var pane = /^(expand|increase|maximum)$/.test(action) ? 'list' : /^(collapse|decrease)$/.test(action) ? 'detail' : p.pane === 'list' ? 'detail' : 'list';
      request(p, pane, source); return true;
    }
    var s = state(p), c = config(p), kind = 'collapse';
    if (action === 'toggle') action = s.collapsed ? 'expand' : 'collapse';
    if (action === 'collapse') p.layout.setAttribute('data-md-collapsed', '');
    else if (action === 'expand') p.layout.removeAttribute('data-md-collapsed');
    else if (action === 'reset') { width(p, number(p.layout, 'data-md-default-width', 260)); kind = 'reset'; }
    else if (action === 'maximum') { width(p, c.max); kind = 'width'; }
    else {
      var target = s.collapsed ? (action === 'increase' ? Math.max(c.min, s.width) : 0) : s.effectiveWidth + (action === 'increase' ? 1 : -1) * (step || 16);
      if (target < c.threshold || target <= 0) p.layout.setAttribute('data-md-collapsed', '');
      else { width(p, Math.min(c.max, Math.max(c.min, target))); kind = 'width'; }
    }
    commit(p, source, kind); return true;
  }
  function fromHandle(e) {
    var h = e.target.closest && e.target.closest('.md-resize');
    var p = h && records.get(h.closest('[data-md-persistent]'));
    return p && p.handle === h ? p : null;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-md-action]');
    if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    var p = record(b.closest('[data-md-persistent]'));
    if (command(p, b.getAttribute('data-md-action'), 'button')) e.preventDefault();
  });
  document.addEventListener('keydown', function (e) {
    var p = fromHandle(e);
    if (!p || e.target !== p.handle || e.altKey || e.ctrlKey || e.metaKey) return;
    var rtl = mirrored(p);
    var action = e.key === 'Enter' ? 'toggle' : e.key === 'Home' ? 'collapse' : e.key === 'End' ? 'maximum' :
      e.key === 'ArrowLeft' ? (rtl ? 'increase' : 'decrease') : e.key === 'ArrowRight' ? (rtl ? 'decrease' : 'increase') : null;
    if (action) { e.preventDefault(); command(p, action, 'keyboard', e.shiftKey ? 64 : 16); }
  });
  document.addEventListener('dblclick', function (e) { var p = fromHandle(e); if (p) command(p, 'reset', 'pointer'); });
  document.addEventListener('pointerdown', function (e) {
    var p = fromHandle(e);
    if (!p || e.button !== 0 || p.cancel) return;
    /* A press on the handle of a peeked sidebar expands it where the peek
       stood: the sidebar joins the layout at the peek's width, and a drag
       carries on from there. Its requested width is not touched. */
    var peekW = p.peek ? Math.round(p.side.getBoundingClientRect().width) : 0;
    if (peekW) closePeek(p);
    sync(p); e.preventDefault(); p.handle.focus({ preventScroll: true });
    var start = state(p), original = p.layout.style.getPropertyValue('--md-sidebar-w');
    if (peekW) { p.layout.removeAttribute('data-md-collapsed'); sync(p); start.effectiveWidth = peekW; }
    var priority = p.layout.style.getPropertyPriority('--md-sidebar-w');
    var x = e.clientX, last = x, sign = mirrored(p) ? -1 : 1;
    var c = config(p), moved = false, ended = false;
    p.handle.setPointerCapture(e.pointerId); p.handle.classList.add('dragging');
    function restore() {
      if (original) p.layout.style.setProperty('--md-sidebar-w', original, priority);
      else p.layout.style.removeProperty('--md-sidebar-w');
      p.layout.toggleAttribute('data-md-collapsed', start.collapsed);
    }
    function preview() {
      var target = start.effectiveWidth + sign * (last - x);
      if (target < c.threshold || target <= 0) { restore(); p.layout.setAttribute('data-md-collapsed', ''); }
      else width(p, Math.min(c.max, Math.max(c.min, target)));
      sync(p);
    }
    function move(ev) {
      if (ev.pointerId !== e.pointerId) return;
      last = ev.clientX; moved = moved || last !== x;
      if (!start.narrow) preview();
    }
    function end(ev) {
      if (ended || (ev.pointerId !== undefined && ev.pointerId !== e.pointerId)) return;
      ended = true; p.cancel = null;
      p.handle.removeEventListener('pointermove', move);
      p.handle.removeEventListener('pointerup', end);
      p.handle.removeEventListener('pointercancel', end);
      p.handle.removeEventListener('lostpointercapture', end);
      p.handle.classList.remove('dragging');
      if (p.handle.hasPointerCapture(e.pointerId)) p.handle.releasePointerCapture(e.pointerId);
      if (ev.type !== 'pointerup') { restore(); queueMicrotask(refresh); return; }
      last = ev.clientX;
      if (start.narrow) {
        var delta = sign * (last - x), threshold = number(p.layout, 'data-md-gesture', 24);
        if (delta !== 0 && ((start.pane === 'detail' && delta >= threshold) || (start.pane === 'list' && delta <= -threshold)))
          request(p, start.pane === 'detail' ? 'list' : 'detail', 'pointer');
      } else if (moved || last !== x) {
        preview(); commit(p, 'pointer', p.layout.hasAttribute('data-md-collapsed') !== start.collapsed ? 'collapse' : 'width');
      } else if (peekW) {
        commit(p, 'pointer', 'collapse');
      }
    }
    p.cancel = function () { end({ type: 'cancel' }); };
    p.handle.addEventListener('pointermove', move);
    p.handle.addEventListener('pointerup', end);
    p.handle.addEventListener('pointercancel', end);
    p.handle.addEventListener('lostpointercapture', end);
  });
  /* === Peeking at a collapsed sidebar ==================================
     On a layout marked data-md-peek, a
     collapsed sidebar can be looked into without expanding it: resting a
     pointer on its handle for a moment, or focusing the handle from the
     keyboard, draws the sidebar over the detail pane at its own width,
     from its edge, with the handle at its side where an expanded sidebar
     would put it. Nothing behind it moves. It closes when the pointer has
     been off it for a moment, when focus leaves it, on Escape, and when a
     link in it is chosen, and stays while a menu of its own is open or a
     drag in it goes on. It never changes the collapsed state or the width:
     expanding from a peek, by the handle or a command, expands for good,
     where the peek stood. A peek is only for a wide layout and a pointer
     that can hover; touch and narrow layouts keep their own ways. */
  var PEEK_OPEN = 200, PEEK_CLOSE = 300;
  var hover = window.matchMedia ? window.matchMedia('(hover: hover)') : null;
  var byKeyboard = false;
  document.addEventListener('keydown', function () { byKeyboard = true; }, true);
  document.addEventListener('pointerdown', function () { byKeyboard = false; }, true);
  function canPeek(p) {
    return p.layout.hasAttribute('data-md-peek') && !p.narrow && p.layout.hasAttribute('data-md-collapsed') && !p.cancel;
  }
  function openPeek(p) {
    clearTimeout(p.peekTimer);
    if (p.peek || !canPeek(p)) return;
    p.peek = true;
    var w = parseFloat(p.layout.style.getPropertyValue('--md-effective-w')) || requested(p);
    p.layout.style.setProperty('--md-peek-shift', (mirrored(p) ? -w : w) + 'px');
    p.layout.setAttribute('data-md-peek-open', '');
    sync(p);
    p.layout.dispatchEvent(new CustomEvent('pudl:md-peek', { bubbles: true, detail: { open: true } }));
  }
  function closePeek(p, focusHandle) {
    clearTimeout(p.peekTimer);
    if (!p.peek) return;
    p.peek = false;
    p.layout.removeAttribute('data-md-peek-open');
    p.layout.style.removeProperty('--md-peek-shift');
    /* Focus inside the peek goes back to the handle as it closes, which
       must not open it again. */
    p.closing = true;
    sync(p);
    if (focusHandle) p.handle.focus({ preventScroll: true });
    p.closing = false;
    p.layout.dispatchEvent(new CustomEvent('pudl:md-peek', { bubbles: true, detail: { open: false } }));
  }
  function stays(p) {
    return p.side.matches(':hover') || p.handle.matches(':hover') || p.dragging ||
      !!p.side.querySelector(':popover-open') || (byKeyboard && (p.side.contains(document.activeElement) || p.handle === document.activeElement));
  }
  function closeSoon(p) {
    clearTimeout(p.peekTimer);
    p.peekTimer = setTimeout(function () { if (p.peek && !stays(p)) closePeek(p); }, PEEK_CLOSE);
  }
  function watchPeek(p) {
    p.handle.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse' || (hover && !hover.matches)) return;
      clearTimeout(p.peekTimer);
      if (p.peek || !canPeek(p)) return;
      p.peekTimer = setTimeout(function () { if (p.handle.matches(':hover')) openPeek(p); }, PEEK_OPEN);
    });
    p.side.addEventListener('pointerenter', function () { if (p.peek) clearTimeout(p.peekTimer); });
    [p.handle, p.side].forEach(function (el) {
      el.addEventListener('pointerleave', function (e) {
        if (e.pointerType !== 'mouse') return;
        if (!p.peek) { clearTimeout(p.peekTimer); return; }
        var to = e.relatedTarget;
        if (to && to.nodeType === 1 && (p.side.contains(to) || p.handle.contains(to))) return;
        closeSoon(p);
      });
    });
    /* A drag that starts in the peek, such as on its scroll bar, keeps it
       open until the button is let go. */
    p.side.addEventListener('pointerdown', function () {
      if (!p.peek) return;
      p.dragging = true;
      document.addEventListener('pointerup', function () { p.dragging = false; if (p.peek && !stays(p)) closeSoon(p); }, { once: true });
    });
    /* A menu of the sidebar's own keeps the peek while it is open. */
    p.side.addEventListener('toggle', function (e) {
      if (p.peek && e.newState === 'closed' && !stays(p)) closeSoon(p);
    }, true);
    /* Choosing a link in the peek closes it, since what the link opens is
       what the reader came for; the click is carried out first. */
    p.side.addEventListener('click', function (e) {
      if (!p.peek || !e.target.closest || !e.target.closest('a[href]')) return;
      later(function () { closePeek(p); }, 0);
    });
    p.handle.addEventListener('focus', function () { if (byKeyboard && !p.closing) openPeek(p); });
  }
  document.addEventListener('focusin', function (e) {
    records.forEach(function (p) {
      if (p.peek && !p.side.contains(e.target) && e.target !== p.handle && !(e.target.closest && e.target.closest('[popover]') && p.side.contains(e.target.closest('[popover]')))) closePeek(p);
    });
  });
  document.addEventListener('keydown', function (e) {
    records.forEach(function (p) {
      if (!p.peek || e.defaultPrevented) return;
      var inside = p.side.contains(document.activeElement) || document.activeElement === p.handle;
      if (!inside) return;
      if (e.key === 'Escape') { e.preventDefault(); closePeek(p, true); }
      /* Down on the handle goes into the peeked list. */
      else if (e.key === 'ArrowDown' && document.activeElement === p.handle) {
        var first = p.side.querySelector('a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]');
        if (first) { e.preventDefault(); first.focus(); }
      }
    });
  });
  var observer = new ResizeObserver(function () { refresh(); });
  function refresh() {
    records.forEach(function (p, el) {
      if (!el.isConnected || !el.hasAttribute('data-md-persistent') || !p.handle.isConnected || p.handle.closest('[data-md-persistent]') !== el || !p.side.isConnected || !p.detail.isConnected) {
        if (p.cancel) p.cancel();
        clearTimeout(p.peekTimer);
        el.removeAttribute('data-md-peek-open'); el.style.removeProperty('--md-peek-shift');
        p.inert.forEach(function (old, pane) { pane.inert = old; });
        observer.unobserve(el); observer.unobserve(p.body); records.delete(el);
        el.removeAttribute('data-md-narrow'); el.style.removeProperty('--md-effective-w');
      }
    });
    document.querySelectorAll('.md-layout[data-md-persistent]').forEach(function (el) {
      var p = records.get(el);
      if (!p) {
        var body = el.querySelector(':scope > .md-body');
        var h = body && body.querySelector(':scope > .md-resize');
        var side = body && body.querySelector(':scope > .md-sidebar'), detail = body && body.querySelector(':scope > .md-detail');
        if (!h || !side || !detail) return;
        p = { layout: el, body: body, handle: h, side: side, detail: detail, inert: new Map(), request: 0 };
        if (el.hasAttribute('data-md-default-width') && !el.style.getPropertyValue('--md-sidebar-w'))
          el.style.setProperty('--md-sidebar-w', number(el, 'data-md-default-width', 260) + 'px');
        records.set(el, p); observer.observe(el); observer.observe(body);
        watchPeek(p);
      }
      sync(p);
    });
  }
  /* The rows of a list, in a sidebar or standing on their own as a
     .row-list, are one stop in the Tab order, on the current row or the
     first, and take a tree's keys: Down and Up move among them, Home and
     End to the ends, and Enter follows the row, which a link does by
     itself. Moving focus goes nowhere. */
  function rowLists() {
    var out = [];
    document.querySelectorAll('.row-list, .md-sidebar').forEach(function (list) {
      var items = Array.from(list.querySelectorAll('.md-row > .md-item')).filter(function (a) { return !a.closest('.menu-panel'); });
      if (items.length) out.push({ list: list, items: items });
    });
    return out;
  }
  function stopRows() {
    rowLists().forEach(function (l) {
      var focused = l.items.indexOf(document.activeElement);
      var current = l.items.filter(function (a) {
        var c = a.getAttribute('aria-current') || (a.parentElement.getAttribute('aria-current'));
        return (c && c !== 'false') || a.parentElement.classList.contains('active');
      })[0];
      var stop = focused >= 0 ? l.items[focused] : current || l.items[0];
      l.items.forEach(function (a) { var value = a === stop ? 0 : -1; if (a.getAttribute('tabindex') !== String(value)) a.tabIndex = value; });
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var a = e.target.closest && e.target.closest('.md-row > .md-item');
    if (!a || a.closest('.menu-panel')) return;
    var list = a.closest('.row-list, .md-sidebar');
    if (!list) return;
    var items = rowLists().filter(function (l) { return l.list === list; })[0];
    if (!items) return;
    var i = items.items.indexOf(a), next;
    if (e.key === 'ArrowDown') next = items.items[Math.min(i + 1, items.items.length - 1)];
    else if (e.key === 'ArrowUp') next = items.items[Math.max(i - 1, 0)];
    else if (e.key === 'Home') next = items.items[0];
    else if (e.key === 'End') next = items.items[items.items.length - 1];
    else return;
    e.preventDefault();
    items.items.forEach(function (x) { var value = x === next ? 0 : -1; if (x.getAttribute('tabindex') !== String(value)) x.tabIndex = value; });
    next.focus();
  });
  document.addEventListener('focusout', function (e) {
    var a = e.target.closest && e.target.closest('.md-row > .md-item');
    if (a && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.row-list, .md-sidebar') === a.closest('.row-list, .md-sidebar'))) stopRows();
  });
  /* The page-wide observers act only on changes to what they look after
     (0.69.3): a row list's rows and their current marks, and a layout's
     own structure and attributes. Before, any change anywhere in the page,
     a class or a style included, sent them over every layout and list,
     and measuring a layout then made the browser lay out a page an
     application might still be building. Either runs once a task is done,
     however many changes the task made. */
  var LISTS = '.row-list, .md-sidebar';
  function touches(records, sel, structural) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i], t = r.target;
      if (t.nodeType !== 1) t = t.parentElement;
      if (!t) continue;
      /* A dir anywhere above a layout turns it round. */
      if (r.type === 'attributes' && r.attributeName === 'dir' && structural) return true;
      if (r.type === 'attributes') { if (t.matches(sel) || (structural ? t.parentElement && t.parentElement.matches(sel) : t.closest(sel))) return true; continue; }
      if (!structural && t.closest(sel)) return true;
      if (structural && (t.matches(sel) || (t.parentElement && t.parentElement.matches(sel)))) return true;
      var nodes = Array.prototype.concat.call([], Array.prototype.slice.call(r.addedNodes), Array.prototype.slice.call(r.removedNodes));
      for (var j = 0; j < nodes.length; j++) {
        var n = nodes[j];
        if (n.nodeType === 1 && (n.matches(sel) || (n.firstElementChild && n.querySelector(sel)))) return true;
      }
    }
    return false;
  }
  function batch(fn) {
    var queued = false;
    return function () { if (queued) return; queued = true; Promise.resolve().then(function () { queued = false; fn(); }); };
  }
  var soonRows = batch(stopRows);
  new MutationObserver(function (records) { if (touches(records, LISTS, false)) soonRows(); })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current', 'class'] });

  window.pudlMd = {
    refresh: refresh,
    state: function (el) { var p = record(el); return p ? state(p) : null; },
    command: function (el, action) { return command(record(el), action, 'api'); },
    setPane: function (el, pane, id) {
      var p = record(el);
      if (!p || !/^(list|detail)$/.test(pane) || (id !== undefined && id !== p.request)) return false;
      if (p.cancel) p.cancel();
      p.request = ++requestId; p.pane = pane; el.setAttribute('data-md-pane', pane);
      commit(p, 'host', 'pane'); return true;
    }
  };
  /* A layout's structure is the layout, its body and the body's panes, so
     a change counts when it is to a layout or a body, or a child of one. */
  var soonRefresh = batch(refresh);
  new MutationObserver(function (records) { if (touches(records, '.md-layout, .md-body', true)) soonRefresh(); })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-md-persistent', 'data-md-pane', 'data-md-collapsed', 'data-md-min', 'data-md-max', 'data-md-side', 'data-md-peek', 'dir', 'style'] });
  document.addEventListener('pudl:regions-swap', refresh);
  document.addEventListener('pudl:text-change', refresh);
  window.addEventListener('resize', refresh);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { refresh(); stopRows(); }); else { refresh(); stopRows(); }
})();
