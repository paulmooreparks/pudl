# Window content preparation

This candidate defines the synchronous first step of issue #74. It is not available in released 0.113.1. The later asynchronous phase extends this same host callback; it does not add a second preparation hook.

## Registration

The host supplies one callback property, `pudlWindows.prepare`, before loading `pudl-windows.js` when it needs to handle initial adoption or address restoration. PUDL preserves the supplied object when it publishes its normal window API. The other API methods are not available until window initialization completes. A host may change or clear the callback property afterward; each adoption reads its current value. Null or undefined disables preparation. Another non-function value is a configuration error.

```html
<script>
window.pudlWindows = {
  prepare: function (context) {
    var body = context.window.querySelector('.win-body');
    var content = buildFromMemory(context.key);
    body.replaceChildren(content);
  }
};
</script>
<script src="dist/pudl-windows.js" defer></script>
```

The host's `buildFromMemory` constructs content synchronously from data it already owns. The callback receives `{ key, window, reason }`. The window is the actual element about to be adopted, so the host populates it directly rather than finding it through document lookup. Reason is `open` or `replace` for those adoption paths, `restore` for every sync/default/address/Back adoption and re-adoption, `revive` for the missing-element revival path, and `initial` for authored attached nodes. This callback supplies content; the existing placement hook retains placement ownership.

## Timing and coverage

PUDL calls the callback before registering the element in its window map, inserting it into the layer, enhancing its content or applying the new window's placement. A detached fragment therefore remains detached throughout preparation. PUDL continues only after the callback returns successfully. The host need not infer a paint boundary from frames, events or microtasks.

The callback covers every adoption path, including template and fetched markup, numbered template instances, API `open` and `replace`, direct `data-win-open` links and beside links, initial address/default restoration, Back/Forward with saved placement, revival of an element missing from a live arrangement, and re-adoption during restoration. URL placement does not suppress preparation. A hook may run again for the same element if a close listener disposed its content before a restore re-adopts it; the host must make preparation idempotent or explicitly rebuild that content.

Authored `.win` elements already attached by HTML parsing also receive `initial` preparation before PUDL enhancement. PUDL cannot undo their earlier parser attachment or promise what the server-rendered page painted before the script ran. The host's startup hold remains responsible for that stronger startup guarantee.

Raising, selecting or docking an already-adopted element does not constitute adoption and does not call this first-step hook. Neither `rekey` nor in-place `reload`/`update` calls it. The host must not dispose content of still-mounted windows and expect this synchronous step to detect that disposal. Issue #74's later phase covers preparation before those existing-window reveal routes, using the same callback and an agreed asynchronous completion contract.

The hook owns only construction within the supplied window. It must keep the context key/window, the element's data-win key and its original parent/attachment unchanged. A detached fragment must remain detached; an authored initial element must remain under its original layer parent. The hook must not focus the element, navigate, call layout/activation APIs, or mutate another visible surface. PUDL validates these identity and attachment conditions before adopting. It cannot roll back arbitrary side effects performed by host code.

## Return values and exceptions

This step accepts only synchronous completion. The callback may return undefined or another non-thenable value, which is ignored. A thenable return is an unsupported asynchronous preparation error; PUDL does not adopt the window or treat that return as readiness. PUDL consumes any later rejection to avoid an unhandled rejection, but it cannot cancel arbitrary asynchronous host work. Hosts must not return a promise until an implemented later contract explicitly permits it.

PUDL invokes the callback directly inside its own exception boundary. A thrown error, invalid callback, changed key/element identity or unsupported thenable fails preparation before window registration or attachment. This guarantee would not follow merely from dispatching an event, whose listener exceptions are reported by the browser outside the caller's normal try/catch.

For `open` and `replace`, preparation failure resolves the existing result as `status: 'failed'`, retaining the prior window on replacement. It does not navigate to an opener URL as a fallback; ordinary fragment-load failures retain their existing fallback behavior. For restoration, the failed key is handled like an unavailable fragment: it is omitted from the restored arrangement, other requested keys may restore, and restoration bookkeeping completes. A revival failure follows its existing unavailable-window cleanup. A failing authored initial element is excluded without aborting initialization of unrelated windows. In every case PUDL must not display the failed element or leave an unhandled promise rejection.

The result error identifies preparation as its stage and preserves the original error as its cause. PUDL reports exactly one bubbling `pudl:window-prepare-error` event on the layer with `{ key, window, reason, error }` for every preparation failure, including API calls that also return a failed result. Delivery never depends on whether a caller awaits that result. The event is diagnostic and cannot turn failure into success. Host error handling may report through an existing stable surface; PUDL does not insert an empty or loading target.

Retry is an ordinary new opening request. A failed detached element is not cached as prepared by key. No timeout, asynchronous wait, automatic retry or loading UI is added in this first step. Already successful host content stays under the host's normal disposal lifecycle.

## Extension boundary and verification

The same `prepare(context)` callback is the reserved extension point for asynchronous preparation. That later contract must add existing-element reveal coverage, pending geometry preservation, cancellation, supersession, failure feedback and Promise completion deliberately. This document does not promise that functionality today, and the paused proposal in PR #73 does not govern it.

The implementation must first retain a baseline demonstrating that existing placement/open events cannot prepare detached content on both direct links and saved-placement address/Back restoration. Corrected tests must assert populated content at the actual layer insertion boundary and before window-open notification, rather than infer it from a later screenshot.

Focused acceptance covers template and HTTP loading, API/link/beside/replacement, saved-placement restoration and Back/Forward, revival/re-adoption, authored initial markup, stable preconfiguration, callback reassignment/removal, thrown errors, invalid identity and thenable returns. It must also verify existing-element and reload/update exclusions, duplicate opens, original fragment-failure fallback, normal placement/open events, focus and retained replacement content. Chromium, Firefox and WebKit must pass from one unchanged source tree. Independent consumer fixtures, rendered review and hosted release gates remain required.
