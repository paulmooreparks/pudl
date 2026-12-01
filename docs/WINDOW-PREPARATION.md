# Window content preparation

## Initial window readiness

`pudl-windows.js` creates `window.pudlWindowsReady` when the script evaluates. This one-shot promise always fulfills with `{ status, error }`. It does not publish `pudlWindows` earlier or replace a host's predeclared API object. Consumers must load their readiness code after the window script has evaluated, or use that script element's load event. A script download or evaluation failure before the promise is created remains the host loader's responsibility.

```js
const result = await window.pudlWindowsReady;
if (result.status === 'ready') {
  const initialState = window.pudlWindows.state();
  // Use the restored arrangement.
}
```

| Status | Meaning |
|---|---|
| `ready` | The initial restoration completed its existing normalized arrangement commit, synchronous window-open notifications and restoration cleanup. `pudlWindows.state()` is callable. |
| `failed` | Initial restoration returned a preparation failure, or initialization/restoration threw unexpectedly. `error` is the original reported error; a preparation error retains its original callback error as `cause`. |
| `no-layer` | Initialization found no window layer. This outcome does not certify that the window API exists, and adding a layer later does not restart initialization. |
| `superseded` | Another restoration superseded the initial attempt. This outcome does not certify the replacement restoration. |

`error` is null for every outcome except `failed`. Early and late consumers receive the same promise and result. Later opens, commands and Back/Forward restorations never reset it. A host configuration object alone does not make `state()` callable: API publication still occurs during initialization, before restoration completes.

Readiness certifies the existing normalized restoration, including its degraded behavior. An ordinary fragment-load failure excludes that key from the arrangement, and a caught preparation failure for an authored initial element excludes that element; either can still produce `ready` after the remaining arrangement restores. A preparation failure returned by restoration itself produces `failed`. Readiness does not promise that every originally requested key arrived.

Readiness observes the initial attempt, not a permanently stable workspace. Synchronous lifecycle listeners may issue commands that change the current arrangement. It does not wait for asynchronous applet initialization, fonts, images, queued fitting frames or unrelated host work. If a consumer also needs PUDL's documented visual settling boundary, it can await `pudlSettled()` after a successful readiness outcome; that helper alone does not wait for initial network restoration. The promise adds no polling, timeout, frame heuristic or API snapshot.

PUDL 0.114.0 introduces the synchronous first step of issue #74. The later asynchronous phase extends this same host callback; it does not add a second preparation hook.

## Registration

The host supplies one callback property, `pudlWindows.prepare`, before loading `pudl-windows.js` when it needs to handle initial adoption or address restoration. PUDL preserves the supplied object when it publishes its normal window API. The other API methods become available at API publication, before initial restoration completes. A host may change or clear the callback property afterward; each adoption reads its current value. Null or undefined disables preparation. Another non-function value is a configuration error.

Before initialization, the predeclared object provides configuration rather than window commands. PUDL's menus and applet/action requests check the callable capabilities they use. Requests keep their existing page or tab fallback until window commands are available; they do not queue a request or wait for initialization.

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

The host's `buildFromMemory` constructs content synchronously from data it already owns. The callback receives `{ key, window, reason }`. The window is the actual element about to be adopted, so the host populates it directly rather than finding it through document lookup. Reason is `open` or `replace` for those adoption paths, `restore` for every sync/default/address/Back adoption, `revive` for the missing-element revival path, and `initial` for authored attached nodes. This callback supplies content; the existing placement hook retains placement ownership.

## Timing and coverage

PUDL calls the callback before registering the element in its window map, inserting it into the layer, enhancing its content or applying the new window's placement. A detached fragment therefore remains detached throughout preparation. PUDL continues only after the callback returns successfully. The host need not infer a paint boundary from frames, events or microtasks.

The callback covers every adoption path, including template and fetched markup, numbered template instances, API `open` and `replace`, direct `data-win-open` links and beside links, initial address/default restoration, Back/Forward with saved placement, and revival of an element missing from a live arrangement. URL placement does not suppress preparation. Hosts must support repeated preparation rather than keep a permanent ready-by-key cache. Restoration no longer re-adopts a target in response to a pre-commit window-open listener; its new notification order is defined below.

Authored `.win` elements already attached by HTML parsing also receive `initial` preparation before PUDL enhancement. PUDL cannot undo their earlier parser attachment or promise what the server-rendered page painted before the script ran. The host's startup hold remains responsible for that stronger startup guarantee.

Raising, selecting or docking an already-adopted element does not constitute adoption and does not call this first-step hook. Neither `rekey` nor in-place `reload`/`update` calls it. The host must not dispose content of still-mounted windows and expect this synchronous step to detect that disposal. Issue #74's later phase covers preparation before those existing-window reveal routes, using the same callback and an agreed asynchronous completion contract.

The hook owns only construction within the supplied window. It must keep the context key/window, the element's data-win key and its original parent/attachment unchanged. A detached fragment must remain detached; an authored initial element must remain under its original layer parent. The hook must not focus the element, navigate, call layout/activation APIs, or mutate another visible surface. PUDL validates these identity and attachment conditions before adopting. It cannot roll back arbitrary side effects performed by host code.

## Return values and exceptions

This step accepts only synchronous completion. The callback may return undefined or another non-thenable value, which is ignored. A thenable return is an unsupported asynchronous preparation error; PUDL does not adopt the window or treat that return as readiness. PUDL consumes any later rejection to avoid an unhandled rejection, but it cannot cancel arbitrary asynchronous host work. Hosts must not return a promise until an implemented later contract explicitly permits it.

PUDL invokes the callback directly inside its own exception boundary. A thrown error, invalid callback, changed key/element identity or unsupported thenable fails preparation before window registration or attachment. This guarantee would not follow merely from dispatching an event, whose listener exceptions are reported by the browser outside the caller's normal try/catch.

For `open` and `replace`, preparation failure resolves the existing result as `status: 'failed'`, retaining the prior window on replacement. It does not navigate to an opener URL as a fallback; ordinary fragment-load failures retain their existing fallback behavior. Restoration is all-or-nothing on preparation failure. PUDL must prepare all proposed new or re-adopted elements before changing the prior arrangement, hiding its existing windows with restoration markers, adopting a subset or applying new placement. If any preparation fails, it stops that attempt, emits its single diagnostic, discards staged candidates and completes restoration bookkeeping with a failed result. The prior content nodes, rectangles, dock widths, selection, focus and scroll remain unchanged. PUDL must not drop the failed key and apply the remaining proposed arrangement. Later successful retry must not inherit failed candidates or a stuck syncing flag.

Restoration stages new elements detached and completes all required preparation before adopting any of them. It commits the entire restored arrangement before emitting window-open for the newly adopted elements. No open or close lifecycle notification may run during preparation. A window-open listener therefore sees the full committed restored state, and any minimize/close/navigation command it issues is a subsequent action that persists. PUDL skips notification for a target already removed by an earlier notification listener. It does not re-adopt such a target or call prepare again to undo that listener's action. This restore notification order is a documented change in 0.114.0; direct open/replace retain their existing post-commit notification boundary.

On failed Back/Forward restoration, PUDL replaces only its owned window-address parameters with the retained arrangement's parameters, preserving unrelated host query/fragment fields and the current history.state data. It uses replaceState and adds no history entry or compensating traversal. The visual arrangement remains unchanged even if the browser refuses that address write; in that case the same failure diagnostic carries an additional addressError so the host can report the unresolved address without revealing the failed window. PUDL completes cleanup and the address-repair attempt before emitting the diagnostic. It must not apply layout merely to repair the address.

A revival failure follows its existing unavailable-window cleanup. A failing authored initial element is excluded without aborting initialization of unrelated windows; the parser-attached startup limit above still applies. PUDL cannot undo unrelated commands or DOM changes performed by host lifecycle listeners, but its restoration staging and commit must not cause partial application after preparation fails. In every case PUDL must not display the failed element or leave an unhandled promise rejection.

The result error identifies preparation as its stage and preserves the original error as its cause. PUDL reports exactly one bubbling `pudl:window-prepare-error` event on the layer with `{ key, window, reason, error }` for every preparation failure, including API calls that also return a failed result. Delivery never depends on whether a caller awaits that result. The event is diagnostic and cannot turn failure into success. Host error handling may report through an existing stable surface; PUDL does not insert an empty or loading target.

Retry is an ordinary new opening request. A failed detached element is not cached as prepared by key. No timeout, asynchronous wait, automatic retry or loading UI is added in this first step. Already successful host content stays under the host's normal disposal lifecycle.

## Upgrading restore listeners

Restoration now emits `pudl:windows-change` for the committed arrangement before `pudl:window-open` for its new elements. A restore open listener can read the full state, top window and placement. It must not expect an intermediate arrangement, a second open notification, or automatic re-adoption after another listener closes a target. Direct open and replace already notify after commit and keep that order.

The applet host boots restored applets from window-open, so this boot begins after the restored arrangement commits. Applet definitions may still resolve asynchronously under their existing contract. Hosts should check active-window focus and visibility-based `seen` or `idle` startup with visible, obscured and minimized windows, including Back/Forward between different top windows. An earlier open listener that closes a later target must not leave a late applet initialization or stale host bookkeeping.

Upgrade checks should also cover saved scroll, titles, pins, window grouping and close vetoes. Hosts with window-scoped address fields should confirm those fields survive a successful restore and a failed preparation's address repair. Content enhancement that measures a restored window now runs against its committed geometry; check measured diagrams and other size-dependent content there.

Hosts that predeclare the API object must check for the particular callable API method they need rather than treat the object's existence as proof that initialization finished. The preparation callback itself is available before the other methods.

## Extension boundary and verification

The same `prepare(context)` callback is the reserved extension point for asynchronous preparation. That later contract must add existing-element reveal coverage, pending geometry preservation, cancellation, supersession, failure feedback and Promise completion deliberately. This document does not promise that functionality today, and the paused proposal in PR #73 does not govern it.

The implementation must first retain a baseline demonstrating that existing placement/open events cannot prepare detached content on both direct links and saved-placement address/Back restoration. Corrected tests must assert populated content at the actual layer insertion boundary and before window-open notification, rather than infer it from a later screenshot.

Focused acceptance covers template and HTTP loading, API/link/beside/replacement, saved-placement restoration and Back/Forward, revival, authored initial markup, stable preconfiguration, callback reassignment/removal, thrown errors, invalid identity and thenable returns. A multi-target restoration must fail preparation after another proposed target would alter dock geometry, and must retain the entire prior state, node identities, rectangles, selection, scroll and focus without partial attachment or a success notification; a later retry must succeed. It must prove owned-address repair without a new entry, preservation of host fields/history data, and the explicit address-write failure diagnostic. A successful restore listener must observe the full committed state, and its later minimize/close must persist without re-adoption; disconnected targets receive no stale open notification. It must also verify existing-element and reload/update exclusions, duplicate opens, original fragment-failure fallback, normal placement/open events, focus and retained replacement content. Chromium, Firefox and WebKit must pass from one unchanged source tree. Independent consumer fixtures, rendered review and hosted release gates remain required.
