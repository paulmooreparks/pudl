# Prepare window content before first show

This proposal adds a host preparation gate to PUDL windows. It is a contract for review, not a capability in released 0.113.1. Implementation and adoption must follow review of this contract. The addition requires a minor release under the current version rules.

## Existing boundary

Released 0.113.1 has no preparation gate covering every route that first shows an existing window. `start: 'seen'` starts an applet after the window becomes seen. An applet's `ready` promise clears its busy state when it settles, including rejection, and the deferred-start lifecycle permits a loading line. `pudlApplets.start(key)` can start hidden content explicitly, but does not intercept other window activation routes and cannot establish application success by itself.

The [opening completion contract](window-opening-completion.md) finishes after adoption, state commit and normal focus handling. It excludes independent applet initialization. The [restoration staging marker](../WINDOW-STACK.md) keeps restoration geometry and stack application together; it is read-only and supplies no asynchronous host hold. Hosts must not substitute either boundary for a preparation gate.

## Host registration

A host opts a window layer into this contract with `data-win-prepare` before the window script initializes. It installs its listener before initialization, including before startup restoration. Without this opt-in, all existing timing and return values remain unchanged. Inside an opted-in layer, windows without registered preparation work continue synchronously after event dispatch.

Before an unprepared window would first become visible, PUDL dispatches the cancelable, bubbling `pudl:window-prepare` event on that window element. The event supplies the following detail.

| Field | Contract |
|---|---|
| `key` | The target's current logical window key. |
| `reason` | The initiating route: `open`, `raise`, `dock`, `tab`, `switch`, `restore`, `address` or `layout`. |
| `requestId` | An opaque transaction identifier shared by every target of one proposed arrangement. |
| `signal` | An AbortSignal for this preparation attempt. |
| `timeout` | The transaction's configured preparation budget in milliseconds. |
| `waitUntil(promise)` | Registers host preparation work during synchronous dispatch. |

Listeners call `waitUntil` before returning. Calling it after dispatch throws `InvalidStateError`; an asynchronous listener must register its promise before its first await. Multiple listeners may register work, and every registered promise must fulfill. Promise fulfillment means that the target's content is usable and no asynchronous initialization required for its first presentation remains. A rejection or synchronous veto blocks the transaction. Exceptions in host preparation must be turned into promise rejection; an uncaught event-listener exception is not a veto.

PUDL does not infer readiness from `aria-busy`, applet private state or the settlement of an applet's existing `ready` promise. The host owns successful data loading and content construction. It may use documented applet APIs inside its preparation, but must reject when its own initialization fails.

```js
document.addEventListener('pudl:window-prepare', function (event) {
  if (!isLazyWindow(event.target)) return;
  var signal = event.detail.signal;
  event.detail.waitUntil(Promise.resolve().then(function () {
    return prepareContent(event.target, signal);
  }));
});
```

The example's `prepareContent` and `isLazyWindow` belong to the host. Preparation may populate the staged target's content, but may not activate or focus it, mutate the prior visible surface, or call a window activation API as its completion step. The host must check the signal and its own attempt identity before applying an asynchronous result. Cancellation cannot undo arbitrary host side effects.

## Arrangement transaction

PUDL computes the proposed arrangement without applying it. Every window that the arrangement would newly expose and that has not completed its first successful gated show participates. Exposure includes a partly visible floating surface; it is stricter than the existing seen predicate, which does not count a partly covered window. Preparation events run before any selection, placement or geometry change for that arrangement. PUDL waits for all targets as one transaction; it must not reveal a prepared subset while another target is pending.

While pending, the last committed surface remains in place. Its content nodes, bounding rectangles, dock widths, split ratios, scroll positions, selection, stack, active menu source and focus remain unchanged by the proposed transition. No empty target, loading line, new dock reservation or transient target focus may appear. PUDL stages the target so its construction cannot change the prior arrangement's geometry. This guarantee applies to PUDL's pending transition; an external viewport resize, stylesheet change or host mutation remains an independent change.

On fulfillment, PUDL first checks that the request is still current, that its budget has not expired, and that the same target elements remain connected with the same identities. It then recomputes against the current committed arrangement and available viewport. A changed target set requires a new transaction. Otherwise it applies the complete arrangement and its usual URL, selection and focus effects together. It emits the existing seen/change events only after application. No guessed frame interval or promise-versus-paint timing is part of the guarantee.

A window becomes prepared only after that first successful gated show commits. A completed first show is remembered by element identity for that window lifetime. Merely resolving an abandoned attempt does not mark the window prepared. Closing, replacing or recreating its element requires preparation again. This contract does not add automatic content invalidation after a successful first show.

## Routes covered

The gate belongs to the central visibility transition, rather than to a host wrapper around `raise()`. It covers the following routes whenever they would expose an unprepared target.

- It covers API and authored-link opening, raising, unminimizing, docking and undocking, snapping, replacement, and taskbar activation of an existing window.
- It covers pointer and keyboard dock-tab selection, switching a docked tab, window cycling, menu commands and transient dock peeks.
- It covers startup restoration and Back/Forward address restoration, including already-adopted windows as well as newly loaded fragments.
- It covers layout-policy changes, restore-all, and exposure caused by minimizing or closing a covering window. If closing the current surface would expose an unprepared replacement, that proposed close remains unapplied until its transaction succeeds.

A close directed at a pending hidden target cancels its preparation and may close that target without revealing it. Opening/adopting hidden markup may still emit `pudl:window-open`; that event remains a content-adoption notification and cannot imply that a gated window is visible or prepared.

## Startup and address restoration

An opted-in host must provide a usable server-rendered baseline outside unprepared window surfaces. The baseline is the prior surface at startup, when there is no previously committed window arrangement. It must exist before the window script runs. PUDL's opt-in stylesheet and initialization must stage unprepared restored windows before they can first paint; setting a hiding attribute in a later callback is insufficient. The baseline remains usable and keeps its geometry during preparation. PUDL does not insert a loading or empty window in its place.

The first restore prepares only windows that its arrangement would expose. Hidden, fully covered and minimized restored windows remain adopted but uninitialized until a later show needs them. Partly visible windows participate immediately. All visible restored targets form one transaction. Before the initial restore commits, reports describe the baseline with no restored surfaces shown; required windows are included in the proposed restore but are not exempt from preparation. The baseline is an explicit bootstrap phase, not a claim that required windows have closed.

Startup failure or timeout leaves the baseline visible and emits failure. It does not reveal a partial restored arrangement, retry automatically, or dispose saved window continuity. `pudlWindows.retryPrepare(requestId)` retries the most recent failed, timed-out or blocked transition for the layer, returning true when accepted and false when that intent is no longer available. The retry receives a new request identifier, signals and budget, and revalidates target identities. PUDL retains only that last failed intent, and discards it on any newer navigation or successful arrangement change. This method therefore cannot resurrect a superseded or cancelled target. The new completion event supplies its result.

For API/link requests, PUDL leaves the current URL unchanged until commit. Startup and browser history traversal can already have supplied the requested URL before PUDL runs. On failure, PUDL replaces that entry's window parameters with those of the retained committed surface, preserving unrelated query and fragment data, and retains the rejected restore intent for an explicit retry. At startup the fallback address represents the host baseline without the failed restored window arrangement. Successful restoration keeps existing address/history semantics. This policy must be verified against Back/Forward tests before implementation is accepted.

## Timeout and failure

The proposed default budget is 10000 milliseconds for the whole transaction, beginning before its first preparation event. `data-win-prepare-timeout` on the layer accepts an integer from 1 through 60000; invalid or missing values use the default. Duplicate requests do not extend the deadline. The budget bounds asynchronous preparation, rather than synchronous host JavaScript, which PUDL cannot interrupt.

PUDL checks elapsed time on every completion and before committing, as well as scheduling a timeout. Browser timers are not guaranteed to run on schedule, as the [HTML timer contract](https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html#timers) states. A suspended or blocked event loop can delay error delivery; an overdue completion may never reveal the target when execution resumes. The deadline must not depend on animation frames or a visible browser window.

Rejection, veto or timeout discards the proposed transition and retains the prior surface and geometry. PUDL aborts sibling preparations, consumes all their later fulfillments/rejections and clears pending bookkeeping before reporting the result. There is no automatic retry or failure reveal. A host may report the error through an existing stable notice or live region outside the target; moving or replacing the prior surface is a separate host action.

## Cancellation and supersession

Each layer has at most one pending arrangement transaction. A duplicate request for the identical transition and target element identities joins it, without redispatch or deadline extension. A different navigation or layout-changing command supersedes the pending request and is computed from the last committed arrangement, never from a partly applied proposal. Thus selecting B and then C cannot let B appear after C succeeds.

Closing a pending target, removing its element, replacing/rekeying its identity, disposing the layer or navigating to another address cancels the affected transaction. A reentrant command issued during preparation event dispatch obeys the same rule and invalidates the older transaction before it can commit. A resize invalidates the proposed geometry and requires recomputation; it cannot commit stale dock widths or placement. Changes to unrelated status text do not by themselves cancel a request.

Cancellation aborts each attempt's signal and makes every later completion inert for PUDL state, geometry, focus, URL and lifecycle events. The [DOM abort contract](https://dom.spec.whatwg.org/#aborting-ongoing-activities) is cooperative: a host operation that ignores its signal may still run, so the host must prevent stale writes through attempt identity checks. It must not keep or reuse a rejected or aborted initialization promise as a successful retry. An already fulfilled data cache may be reused only through a fresh preparation that validates current identity.

## Completion and compatibility

PUDL emits bubbling `pudl:window-prepare-end` on the layer once per terminal transaction, with `requestId`, `keys`, `status`, `route`, `reason` and `error`. The route is the initiating route from the prepare event. Status is `shown`, `failed`, `timeout`, `cancelled`, `superseded` or `blocked`. Cancellation reason distinguishes `close`, `removed`, `identity`, `destroy` and `address`; reason and error are null on success. Successful completion follows the committed show; all other results precede any newer request's terminal result. Host exceptions must not suppress bookkeeping cleanup.

Existing APIs that return nothing keep that return contract. Hosts observe the new completion event rather than assuming those APIs become promises. Existing `open()`/`replace()` promises stay pending through preparation and preserve their result shape and status vocabulary. Preparation failures, timeouts and cancellation resolve as `failed`; synchronous veto resolves as `blocked`, with `error.code` distinguishing `prepare-failed`, `prepare-timeout`, `prepare-cancelled`, `prepare-superseded` and `prepare-blocked`. They must not report `opened` or `existing` before a gated transition has completed.

Pending preparation counts as work when the optional settled module is loaded first. Completion, cancellation and timeout release that work before completion notification. `pudlSettled()` still also requires its normal quiet frame and resize-delivery boundary; hosts must not await that global signal from inside their preparation promise because the promise itself keeps it pending. A promise that needs background data should await that data directly.

The existing `start: 'seen'` and `ready` contracts remain unchanged outside this opt-in. A host using the gate must start required lazy content explicitly during preparation, with a success-aware readiness promise, rather than waiting for the later seen event. PUDL may not reveal the legacy loading line while a gated target is pending.

## Acceptance and delivery

Implementation must start with a retained unchanged-runtime fixture proving that delayed preparation cannot currently hold every first-show route. The fixture uses invented content and controlled success, rejection and never-settling reads. It records the prior surface's nodes, rectangles, dock widths, focus, selection, scroll, URL and state before requesting the target, then inspects them while its read is held. A passing final screenshot alone cannot prove the pending interval.

The corrected fixture must cover every route listed above across Chromium, Firefox and WebKit, including startup restore with multiple visible targets, covered/minimized targets that stay lazy, two dock panes, synchronous success, duplicate requests, reverse-order completions, veto, rejection, timeout, close, rekey/removal, reentrant navigation and disposal. Late completions must produce no PUDL state or DOM effect, and the fixture's host adapter must suppress stale writes of its own. Tests must also prove that a newer command can proceed while an older host promise never settles, that deadlines are released without a frame callback, and that failure/retry preserves saved continuity. Readable and minified paths must agree.

The implementation review must enumerate all visibility-changing call sites and show how they reach the gate without first calling layout application. It must preserve current behavior with no opt-in, existing close vetoes, URL/history and open-result contracts, selected-dock geometry, node/focus continuity, and the documented settled signal. No private PUDL fields or patched vendor files become host dependencies.

After contract review, publish the implemented seam in `docs/CONTRACT.md`, the applet/window documentation and a small host example. Runtime changes, stylesheet staging and independent rendered evidence belong in a separate implementation PR. Release and downstream adoption retain their normal authorization gates. The ordinary dock-resize follow-up #72 and dynamic stylesheet invalidation #70 remain separate work.
