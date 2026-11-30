# Asynchronous window preparation

This investigation draft scopes the asynchronous extension requested in issue #74. It does not establish a supported asynchronous API. PUDL 0.114.0 accepts synchronous preparation only and rejects thenables, as specified in [window preparation](../WINDOW-PREPARATION.md).

## Scope and constraints

The extension will use the existing `pudlWindows.prepare(context)` callback. It must cover post-startup address and Back/Forward restoration, raise, dock, tab selection, switching, rail peek and exposure after another window closes. It must also prepare content again after host disposal. The earlier proposal in PR #73 remains paused and does not supply this design's policy.

The currently visible content and geometry must remain unchanged while preparation is pending or fails. The contract must account for focus, selection, scrolling, close vetoes, URL/history and completion signals, including another request arriving before the first one finishes. Startup remains under the host's startup hold.

No asynchronous runtime build starts until the transcript store has actually landed and the extension contract is agreed. The planned store date is not evidence of landing. Design investigation can proceed independently of that implementation dependency.

## Established foundation

PUDL 0.114.0 prepares new elements before registration and adoption. Restoration stages all missing elements, prepares them, commits the full arrangement and then emits open notifications. Preparation failure retains the prior arrangement and repairs only PUDL-owned address fields. Missing-element revival has no prior surface to retain and closes an unavailable window on preparation failure.

The asynchronous design must preserve those guarantees while adding mounted-window reveal coverage. It must not assume that first adoption makes a key permanently prepared. The current synchronous callback's identity and attachment rules remain the starting point for evaluating an extension.

## Investigation questions

- Which source paths can reveal an existing element or change the visible arrangement before a preparation decision?
- What transaction boundary can defer those changes while allowing unrelated interactions to continue?
- How can host content construction avoid changing the prior surface or shared dock geometry while its promise remains pending?
- What cancellation and supersession rules prevent a stale completion from changing state, focus or the address?
- How should duplicate requests share preparation without merging distinct navigation intents?
- What bounded deadline and failure feedback can preserve the prior surface while explaining a click that could not complete?
- How should close vetoes and implicit exposure choose the next prepared surface if preparation fails?
- Which completion signals include pending host preparation, and how can a host distinguish cancellation, failure and successful reveal?

## Required evidence

The design review requires a source route inventory against the released foundation, an explicit outcome table for competing operations and failure, and an acceptance plan across Chromium, Firefox and WebKit. Pending-state fixtures must observe content, rectangles, node identity, focus, scroll and URL/history before completion, after cancellation or failure, and after a successful reveal. No correctness argument may depend on an undocumented paint interval or a host intercepting only selected routes.

## Source inventory at 54431da

The inventory below uses `dist/pudl-windows.js` from commit `54431da33bba8c481c81d8e3ef669c6cfbfa21d2`. These are implementation anchors for the design investigation, not new public entry points.

| Route | Current mutation boundary | Design consequence |
|---|---|---|
| Existing open, API raise and same-key rekey | `open` at 4083, API raise at 6406, same-key rekey at 4185 | These paths commit and focus immediately without new adoption. |
| Taskbar tabs, stack selection and restore-all | `tabbed` at 2614, handlers at 5905 and 5035, restore-all at 4262 | Target resolution can select a child or reveal several mounted windows. |
| Shared dock selection and arrangement | Selection at 1214, mode at 496, arrangement and drop paths at 380, 984, 986 and 1116 | Peek and minimum state can change before commit; an arrangement alone is an incomplete proposal. |
| Snap, undock, maximize and gesture completion | Menu dispatch at 3807, gesture completion at 4549, API dock/snap at 6413 and 6436 | Newly exposed survivors and gesture previews must be considered. |
| Switcher, pointer and native focus | Switcher at 2442, input handling at 5962, 6005 and 6037 | Picker dismissal and native defaults may precede a gate placed at commit. |
| Rail peek and dismissal | `focusWindow` at 4040, `applyPeek` at 535, dismissal at 540 and 6383 | These paths can expose content without arrangement or history changes. |
| Close, minimize and family exposure | Close at 4268, `closed` at 2592, next-top selection at 2309 | A survivor must be prepared before the closing surface is disposed. Close-all currently loops over individual closes. |
| Post-startup traversal and missing-element revival | `sync` at 4291, revival at 2691 | Restore prepares missing elements but skips mounted reveal targets. |
| Regions and responsive policy | Regions swap at 6397, policy updates at 6266 | Apply-only paths can reveal content without passing through a public command. |

`applyBody` at 2714 is already destructive. It changes geometry and visibility, dispatches close notifications, removes nodes, assigns state and emits first-seen events. `commit` at 3073 applies before writing history and announcing windows-change; `commitSoon` also applies immediately. An asynchronous wait inside either apply path would occur too late.

The settled helper tracks queued frames, timers and resize deliveries. A pending host promise requires a balanced `pudlBusy()` token; restoration's syncing counter alone does not make that promise part of settled completion.

## Candidate transaction model

The proposed transaction contains a copied arrangement plus peek, exposure, focus/menu outcome, close reasons and history intent. PUDL must determine the required preparation set before operation-owned mutations, prepare that set, revalidate the committed-state generation and target identities, then apply the proposal synchronously. A synchronous preparation result should keep the immediate path.

This model is a recommendation pending the staging and input decisions below. It does not promise rollback of arbitrary host callback effects or physical browser viewport changes.

| Situation | Proposed outcome |
|---|---|
| Preparation succeeds for the current operation | PUDL commits the complete proposal once and then emits lifecycle/completion notifications. Focus requires a still-current focus intent. |
| Preparation remains pending | PUDL retains committed content, nodes and operation-owned geometry, peek, focus, selection and scroll. It emits no success event or speculative history write and retains a busy token. |
| Preparation rejects or violates identity | PUDL fails the entire proposal, releases its staged resources and retains the committed surface. It emits one diagnostic after cleanup and any owned address repair. |
| An operation is explicitly cancelled | PUDL invalidates it before signalling abort, resolves cancellation and releases busy state. Late completion has no state, focus, history or error-feedback effect. |
| A conflicting later intent arrives | PUDL supersedes the earlier operation and computes the later proposal from current committed state. It never applies an obsolete candidate snapshot. |
| An exact duplicate intent arrives | PUDL may share work only when target/content generations, callback identity, arrangement, history and focus intent all agree. Same key alone is insufficient. |
| Closing would expose an unready survivor | PUDL retains the closing surface until the survivor is prepared. A veto cancels the close proposal; preparation failure emits no irreversible close notification. |
| Back/Forward preparation fails | The current operation repairs only PUDL-owned address fields with replaceState and preserves host fields/history data. A superseded operation performs no repair. |
| A viewport, policy or independent committed mutation intervenes | PUDL invalidates and recomputes the proposal. It preserves user/environment changes instead of restoring an obsolete snapshot. |
| The operation deadline expires | PUDL fails with a timeout cause, signals abort and permits a fresh explicit retry. It does not restart the deadline for a duplicate request or retry automatically. |

Close approval belongs to a state generation. A draft edit, family change or other committed mutation during the wait requires a new close intent and renewed veto checks. Selecting another survivor after preparation fails would change the requested outcome and requires an explicit policy decision.

## Decisions still required

The existing callback mutates the supplied actual element. Merely accepting a promise cannot make that safe for mounted content. The design must specify detached content staging, who installs it synchronously, which shell/content identities survive, how enhancement runs, and how cancelled or stale staged resources are disposed. Existing synchronous callbacks must retain their documented behavior.

Exposure cannot use `shown()` unchanged because that predicate excludes partially visible floating windows. Candidate exposure must account for partial occlusion and peek dismissal without mutating the globals used by current visibility helpers.

Native focus has already changed when focusin runs, and input defaults cannot be suspended across an await. The contract needs an explicit documented input policy before promising retained focus. Browser resize also changes physical geometry independently of PUDL; the retained-geometry guarantee must identify what PUDL owns.

The design must define terminal results for command APIs and delegated actions, listener reentrancy, family/close-all atomicity, and completion/settled behavior. An asynchronous wait also needs a finite operation budget covering loading and preparation. No numeric default has been selected. Its value or required host configuration must be justified with the consumer's latency and failure-feedback needs.

Failure feedback must be accessible in a stable host surface. A console diagnostic alone does not explain a failed click. The design must identify the owner of pending/cancel affordances without revealing a loading target or stealing focus. Cancellation and supersession should not be reported as failures.

The next source investigation will propose a pure exposure model and identify documented browser input boundaries. Independent contract review will propose a compatible staging and command-result shape, with explicit limits for abort-ignoring callbacks and reentrant listeners. These findings precede consumer review and any asynchronous implementation.
