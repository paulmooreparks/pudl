/* PUDL splitters. Load with defer.

     <div class="split" style="--split-a: 240px">
       <div class="split-pane">…</div>
       <div class="split-handle" aria-label="Resize the folders"
            data-split-min="140" data-split-max="60%"></div>
       <div class="split-pane">…</div>
     </div>

   The handle between two panes resizes the first, by pointer and by
   keyboard. It sets the first pane's size as a custom property on the
   .split, --split-a unless the handle's data-split-prop names another,
   and the stylesheet does the layout. On a .split.stacked the panes are
   one above the other and the handle moves up and down.

   The handle is a focusable separator in the ARIA window-splitter pattern,
   with its values kept current. The arrow keys along its axis move it a
   step, and with Shift a larger step; Home and End go to its limits; Enter
   or a double-click returns the stylesheet's own size. Its limits are
   data-split-min, in pixels, 80 unless it says otherwise, and
   data-split-max, in pixels or as a percentage of the split, by default
   all but the minimum, so the second pane never vanishes. The limits hold
   however the size was set, and are checked again as the split narrows.

   PUDL keeps no state. When a change ends, pudl:split fires on the handle
   with detail.size in pixels, or null after a return to the stylesheet's
   size, and a project that wants the size remembered stores it and
   renders it next time. The words the handle speaks come from its
   data-split-valuetext, with {n} for the size, else from pudlText
   (split, valuetext), or are "{n} pixels". */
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
  var ResizeObserver = function (fn) { return pudlBusy ? pudlBusy.ResizeObserver(fn) : new window.ResizeObserver(fn); };
  var later = pudlBusy ? pudlBusy.timeout : function (fn, ms) { return window.setTimeout(fn, ms); };
  var unlater = pudlBusy ? pudlBusy.cancelTimeout : function (id) { window.clearTimeout(id); };

  var STEP = 16;          // px per arrow key
  var STEP_BIG = 64;      // px per arrow key with Shift
  var QUIET = 300;        // ms of keyboard quiet before the change is announced
  var MIN = 80;           // px, the smallest either pane may be by default
  var timers = new WeakMap();
  var uid = 0;
  var cancelDrag = null;

  function single(p) { return /^(first|second)$/.test(p.split.getAttribute('data-split-pane')); }

  function parts(handle) {
    var split = handle.parentElement;
    if (!split || !split.classList.contains('split')) return null;
    var first = handle.previousElementSibling;
    if (!first) return null;
    var stacked = split.classList.contains('stacked');
    return { handle: handle, split: split, first: first, stacked: stacked,
             prop: handle.getAttribute('data-split-prop') || '--split-a' };
  }

  function span(p) {
    var r = p.split.getBoundingClientRect();
    var css = getComputedStyle(p.split);
    var edges = p.stacked ? ['Top', 'Bottom'] : ['Left', 'Right'];
    var space = p.stacked ? r.height : r.width;
    edges.forEach(function (edge) { space -= parseFloat(css['border' + edge + 'Width']) + parseFloat(css['padding' + edge]); });
    return Math.max(0, space);
  }

  function limits(p) {
    var whole = span(p);
    var track = p.handle.getBoundingClientRect();
    var available = Math.max(0, whole - (p.stacked ? track.height : track.width));
    var min = parseFloat(p.handle.getAttribute('data-split-min'));
    if (!isFinite(min)) min = MIN;
    min = Math.max(0, Math.min(min, available / 2));
    var maxAttr = p.handle.getAttribute('data-split-max');
    var max = available - min;
    if (maxAttr) {
      var n = parseFloat(maxAttr);
      if (isFinite(n)) max = Math.min(max, /%\s*$/.test(maxAttr) ? whole * n / 100 : n);
    }
    return { min: min, max: Math.max(min, max) };
  }

  function size(p) {
    var r = p.first.getBoundingClientRect();
    return Math.round(p.stacked ? r.height : r.width);
  }

  /* In a right-to-left split the first pane is on the right, so the handle
     widens it by moving left, and the arrow keys follow what they point at. */
  function sign(p) { return !p.stacked && getComputedStyle(p.split).direction === 'rtl' ? -1 : 1; }

  function sync(p, l, now) {
    l = l || limits(p);
    now = now == null ? size(p) : now;
    var h = p.handle;
    if (!p.first.id) p.first.id = 'pudl-split-' + (++uid);
    h.setAttribute('role', 'separator');
    h.setAttribute('aria-orientation', p.stacked ? 'horizontal' : 'vertical');
    h.setAttribute('aria-controls', p.first.id);
    if (!h.hasAttribute('tabindex')) h.tabIndex = 0;
    h.setAttribute('aria-valuemin', String(Math.round(l.min)));
    h.setAttribute('aria-valuemax', String(Math.round(l.max)));
    h.setAttribute('aria-valuenow', String(now));
    h.setAttribute('aria-valuetext', valueText(h, now));
  }

  function valueText(h, now) {
    var own = h.getAttribute('data-split-valuetext');
    if (own) return own.split('{n}').join(String(now));
    return window.pudlText.resolve('split', 'valuetext', '{n} pixels', { n: now }, h);
  }

  /* New words rewrite what a handle says, without measuring or resizing. */
  document.addEventListener('pudl:text-change', function () {
    document.querySelectorAll('.split > .split-handle[aria-valuenow]').forEach(function (h) {
      h.setAttribute('aria-valuetext', valueText(h, h.getAttribute('aria-valuenow')));
    });
  });

  function set(p, px, l) {
    l = l || limits(p);
    px = Math.round(Math.min(l.max, Math.max(l.min, px)));
    p.split.style.setProperty(p.prop, px + 'px');
    sync(p, l, px);
    return px;
  }

  function announce(p, px) {
    p.handle.dispatchEvent(new CustomEvent('pudl:split', { bubbles: true, detail: { size: px } }));
  }

  function handleOf(e) {
    var h = e.target.closest && e.target.closest('.split > .split-handle');
    var p = h && parts(h);
    return p && !single(p) && span(p) > 0 ? p : null;
  }

  document.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    var p = handleOf(e);
    if (!p) return;
    e.preventDefault();
    /* Measured once, at the start; the size follows the pointer once a
       frame however many pointer events arrive. */
    var start = p.stacked ? e.clientY : e.clientX;
    var last = start;
    var startSize = size(p);
    var original = p.split.style.getPropertyValue(p.prop);
    var l = limits(p);
    var dir = sign(p);
    var moved = false, frame = 0, px = startSize;
    p.handle.setPointerCapture(e.pointerId);
    p.handle.classList.add('dragging');
    function step() { frame = 0; px = set(p, startSize + dir * (last - start), l); }
    function move(ev) {
      moved = true;
      last = p.stacked ? ev.clientY : ev.clientX;
      if (!frame) frame = requestAnimationFrame(step);
    }
    function end(ev) {
      cancelDrag = null;
      p.handle.removeEventListener('pointermove', move);
      p.handle.removeEventListener('pointerup', end);
      p.handle.removeEventListener('pointercancel', end);
      var cancelled = ev.type === 'pointercancel' || ev.type === 'presentation';
      if (frame) { cancelAnimationFrame(frame); if (!cancelled) step(); }
      p.handle.classList.remove('dragging');
      if (p.handle.hasPointerCapture(e.pointerId)) p.handle.releasePointerCapture(e.pointerId);
      if (cancelled) {
        if (original) p.split.style.setProperty(p.prop, original);
        else p.split.style.removeProperty(p.prop);
        if (!single(p)) sync(p);
      } else if (moved) announce(p, px);
    }
    p.handle.addEventListener('pointermove', move);
    p.handle.addEventListener('pointerup', end);
    p.handle.addEventListener('pointercancel', end);
    cancelDrag = function () { end({ type: 'presentation' }); };
  });

  function reset(p) {
    p.split.style.removeProperty(p.prop);
    sync(p);
    announce(p, null);
  }

  document.addEventListener('dblclick', function (e) {
    var p = handleOf(e);
    if (p) reset(p);
  });

  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var p = handleOf(e);
    if (!p || e.target !== p.handle) return;
    if (e.key === 'Enter') { e.preventDefault(); reset(p); return; }
    var l = limits(p);
    var now = size(p);
    var step = (e.shiftKey ? STEP_BIG : STEP) * sign(p);
    var less = p.stacked ? 'ArrowUp' : 'ArrowLeft', more = p.stacked ? 'ArrowDown' : 'ArrowRight';
    var px;
    if (e.key === less) px = now - step;
    else if (e.key === more) px = now + step;
    else if (e.key === 'Home') px = l.min;
    else if (e.key === 'End') px = l.max;
    else return;
    e.preventDefault();
    px = set(p, px, l);
    unlater(timers.get(p.handle));
    timers.set(p.handle, later(function () { announce(p, px); }, QUIET));
  });

  /* The limits follow the split's size, whatever changed it, a window being
     resized as much as the browser, and a set size beyond a new limit is
     brought back within it. */
  /* A split that changes size is brought back within its limits on its
     own, and a window that opens has its own splits set up, rather than
     every split in the page being measured again (0.69.3). */
  var watch = window.ResizeObserver ? new ResizeObserver(function (entries) {
    entries.forEach(function (en) { syncAll(en.target); });
  }) : null;
  function syncAll(root) {
    var scope = root && root.nodeType === 1 ? root : document;
    var handles = Array.prototype.slice.call(scope.querySelectorAll('.split > .split-handle'));
    if (scope !== document) Array.prototype.forEach.call(scope.children, function (c) { if (c.matches('.split-handle') && scope.matches('.split')) handles.push(c); });
    handles.forEach(function (h) {
      var p = parts(h);
      if (!p) return;
      if (watch) watch.observe(p.split);
      if (single(p) || !span(p)) {
        unlater(timers.get(h));
        if (h.classList.contains('dragging') && cancelDrag) cancelDrag();
        return;
      }
      var l = limits(p);
      var now = size(p);
      if (p.split.style.getPropertyValue(p.prop) && (now > l.max || now < l.min)) set(p, now, l);
      else sync(p, l, now);
    });
  }

  window.pudlSplit = { refresh: syncAll };
  new MutationObserver(syncAll).observe(document.documentElement, { subtree: true, attributes: true,
    attributeFilter: ['data-split-pane'] });
  window.addEventListener('resize', syncAll);
  document.addEventListener('pudl:regions-swap', syncAll);
  /* The windows that open before the next frame have their splits set up
     then, together, when the page is laid out anyway, rather than each
     measured while the page is still being built. */
  var opened = [], openTimer = 0;
  function syncOpened() {
    if (!openTimer) return;
    cancelAnimationFrame(openTimer.frame); unlater(openTimer.time); openTimer = 0;
    var list = opened; opened = [];
    list.forEach(function (w) { if (w.isConnected) syncAll(w); });
  }
  document.addEventListener('pudl:window-open', function (e) {
    opened.push(e.target);
    if (!openTimer) openTimer = { frame: requestAnimationFrame(syncOpened), time: later(syncOpened, 100) };
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncAll);
  else syncAll();
})();
