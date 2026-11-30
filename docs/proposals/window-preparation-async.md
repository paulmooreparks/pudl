# Asynchronous window preparation

This investigation draft scopes the asynchronous extension requested in issue #74. It does not establish a supported asynchronous API. PUDL 0.114.0 accepts synchronous preparation only and rejects thenables, as specified in [window preparation](../WINDOW-PREPARATION.md).

## Scope and constraints

The extension will use the existing `pudlWindows.prepare(context)` callback. It must cover post-startup address and Back/Forward restoration, raise, dock, tab selection, switching, rail peek and exposure after another window closes. It must also prepare content again after host disposal. The earlier proposal in PR #73 remains paused and does not supply this design's policy.

Under the supported staged DOM and stable-geometry contract, preparation leaves committed content and PUDL-owned geometry unchanged while it is pending or fails. Independent native input, environmental geometry changes and arbitrary host effects cannot be frozen by this hook. Acceptance of that boundary is a required consumer decision, because the original request for unchanged surface is broader. The contract also accounts for selection, scrolling, close vetoes, URL/history and completion signals, including another request arriving before the first finishes. Startup remains under the host's startup hold.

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

Close approval cannot survive arbitrary edits during the wait. The proposal runs an initial permission check before expensive work and a final synchronous veto check before commit. A family or committed-state change also invalidates the proposal. Selecting another survivor after preparation fails would change the requested outcome and requires an explicit policy decision.

## Decisions still required

The existing callback mutates the actual element. Merely accepting a promise cannot make that safe for mounted content. The staged content boundary below therefore requires explicit consumer migration; existing non-staged callbacks retain their documented behavior.

Exposure cannot use `shown()` unchanged because that predicate excludes partially visible floating windows. Candidate exposure must account for partial occlusion and peek dismissal without mutating the globals used by current visibility helpers.

Native focus has already changed when focusin runs, and input defaults cannot be suspended across an await. The contract needs an explicit documented input policy before promising retained focus. Browser resize also changes physical geometry independently of PUDL; the retained-geometry guarantee must identify what PUDL owns.

The design must define terminal results for command APIs and delegated actions, listener reentrancy, family/close-all atomicity, and completion/settled behavior. An asynchronous wait also needs a finite operation budget covering loading and preparation. No numeric default has been selected. Its value or required host configuration must be justified with the consumer's latency and failure-feedback needs.

Failure feedback must be accessible in a stable host surface. A console diagnostic alone does not explain a failed click. The design must identify the owner of pending/cancel affordances without revealing a loading target or stealing focus. Cancellation and supersession should not be reported as failures.

The findings below establish the exposure and browser-input limits and compare staging/result shapes. Compatibility review and consumer agreement still precede asynchronous implementation.

## Exposure and input findings

Exposure collection needs copied arrangement, explicit stack and family order, dock selection, peek state, window metadata and content generations, plus captured environment measurements. The selected conservative collector uses these inputs to prove narrow cases or select a broad target set. It does not calculate hypothetical geometry. Existing helpers that read global stack, peek or room-rail state cannot safely evaluate a different candidate unchanged.

Potential exposure includes a positive body area gained by a partially occluded floating window, dock selection, rail opening or dismissal, and survivors uncovered by close, minimize or undock. A collapsed title or tab alone does not expose its body. New adoption still requires preparation even when its body is initially hidden.

An exact rectangle calculation would require a single value-producing layout planner shared with rendering. Custom transforms, transparency, external overlays and content-dependent geometry would still require conservative preparation. The recommended collector below avoids that initial refactor by using a broad safe target set. It makes no exact screen-pixel visibility claim and must not grow into a second layout engine.

Documented browser behavior limits the input guarantee:

- [HTML focus processing](https://html.spec.whatwg.org/multipage/interaction.html#focus-processing-model) leaves click focusability dependent on the user agent and platform; preventScroll does not prevent focus changes.
- [UI Events](https://www.w3.org/TR/uievents/#event-type-focusin) makes focusin noncancelable. Owned cancelable keyboard commands can be intercepted before their default action, but that does not define a replacement for general keyboard navigation.
- [Pointer Events compatibility mapping](https://www.w3.org/TR/pointerevents3/#compatibility-mapping-with-mouse-events) does not make pointerdown cancellation a universal focus-retention mechanism and does not suppress click, auxclick or contextmenu.
- [DOM event dispatch](https://dom.spec.whatwg.org/#concept-event-dispatch) does not await a returned listener promise before continuing cancellation and activation processing.

The proposed boundary is to defer PUDL-owned arrangement, history, lifecycle and programmatic focus. A commit may focus only if the user has not made a newer focus choice. Native focus, selection, content activation and environmental viewport changes require consumer agreement on the limit. The design cannot promise that a browser freezes those effects while awaiting preparation. A strict requirement to retain them across every route would need an explicit interaction redesign, not a timing workaround.

## Staged-mode candidate for review

An explicit staged opt-in can preserve the released synchronous registration behavior. The same prepare callback would receive the actual window as identity/metadata and a detached content fragment to populate, plus an abort signal, operation/content generation and resource-registration facility. Synchronous completion or a promise would complete staged content. An explicit unchanged result would preserve valid mounted editor nodes, selection and listeners; empty content must remain distinguishable from unchanged content.

Staged mode requires one explicitly marked content container, provisionally `data-win-prepare-content`, directly inside the window's one direct `.win-body`. PUDL retains both elements and replaces only the marked container's children. Missing, duplicate, nested or misplaced markers fail validation. Replacement content cannot contain a window shell or substitute title, action or status structures. The shell, chrome, body scroll container and persistent controls outside the marker retain their identity. All targets must be validated before installation. The host may not mutate live content, layout, focus or navigation during preparation, and no arbitrary host apply callback runs inside installation.

For example, a transcript host can migrate to this structure. A successful replacement changes transcript child identity; pending or failed preparation leaves those children untouched.

```html
<section class="win" data-win="chat">
  <header class="win-head">Title and window actions</header>
  <div class="win-body">
    <div class="host-toolbar">Persistent controls</div>
    <div data-win-prepare-content>Committed transcript</div>
    <form class="host-composer">Persistent editor</form>
  </div>
</section>
```

The minimum staged replacement contract supports geometry-owned windows with stable shell, chrome, min/max, parent, room and policy metadata. Prepared content may wrap and scroll after installation, but cannot determine outer window or dock size or require connected measurements to become ready. Replacement and new adoption of `data-win-size="content"` windows are refused before mutation; unchanged valid content can remain. Collector widening does not solve intrinsic-size measurement. A later measurement contract would require a separate decision. Post-commit enhancement may read final geometry only when readiness does not depend on that enhancement and it cannot change reserved geometry.

Predeclared staged configuration adds a phase independent of reason, provisionally `startup` or `operation`. Both phases use the actual window identity and detached content fragment. Startup authored nodes retain reason initial and their parser attachment; startup address/default adoption retains reason restore and detached staging. Startup accepts synchronous results only and rejects thenables through the existing preparation-failure behavior. The host uses preloaded data under its startup hold. Async startup and toggling configuration after load are outside this proposal.

Content invalidation must identify element plus generation, never key alone. It must cancel pending work without destroying the surface still retained on screen. Rekey, removal, replacement and callback replacement also invalidate affected attempts. Host disposal must be declared before hidden content is destroyed; visible content cannot be destroyed while a prior-surface guarantee is required.

If registered cleanup is selected, resources registered to a pending attempt are released once when discarded. Successful installation transfers ownership to the installed generation. Replacement or removal releases old resources after the replacement commit. Registration after discard immediately releases that resource. Host-owned cleanup remains an alternative pending an agreed installation/disposal notification contract. PUDL cannot reclaim unregistered resources or prevent arbitrary later live-DOM mutation.

A correlated operation-result entry point is recommended below. Compared with trailing completion options on every existing command, it avoids overload ambiguity and false synchronous-success meanings for boolean methods. Existing methods must not return a truthy promise where callers expect a boolean. Staged migration is explicit because the failure audit rules out transparent cancellation mapping into legacy open/replace statuses.

Final synchronous close-veto checks may be needed after preparation because arrangement generation does not reveal an editor's dirty state. Repeated checks require consumer agreement; veto listeners must not perform irreversible disposal. Commands reentered during installation/apply/history need a defined queue boundary, and lifecycle listeners must observe committed state. Arbitrary custom-element or host side effects remain outside rollback guarantees.

That boundary follows documented browser behavior. [HTML custom-element reactions](https://html.spec.whatwg.org/multipage/custom-elements.html#custom-element-reactions) can invoke author code as DOM operations finish, and callback exceptions are reported through their own invocation rules. A synchronous sequence installing several fragments is therefore not a transaction over arbitrary author code. The preparation-failure guarantee covers validation before installation and PUDL-owned state; it cannot promise that connected callbacks observe every target already installed or that their side effects can be undone. The consumer must agree to this restriction before multi-target installation is called atomic.

One finite total operation budget must cover fragment loading and preparation. A 15000 ms default has been suggested for review, but has not been selected or justified against store latency. Alternatives include required finite host configuration. Duplicate joins must retain the original deadline. When browser execution is suspended, the invariant is refusal to commit after the logical deadline when execution resumes, not an exact wall-clock feedback paint.

Staged mode also needs a persistent accessible status surface outside candidate content. The design must agree whether PUDL or the host owns localized pending/failure/timeout text and retry/cancel controls. Missing feedback configuration must fail before work starts. Cancellation and supersession must not produce misleading failure messages.

## Recommended shape for consumer review

The following shape is recommended for review. These choices remain proposals until the compatibility checks and consumer decisions below are complete.

| Concern | Recommended contract | Cost or boundary |
|---|---|---|
| Exposure collection | One central collector prepares a conservative set of potentially exposed retained bodies. It may narrow a local floating raise or fixed-pane tab change only when committed measurements prove that no shared layout, parent, policy or peek dependency changes. | A general close can prepare all 37 survivors in a 38-window workspace; a general dock or restore operation can prepare all 38. These are bounds, not measured costs. |
| Layout implementation | The collector uses committed measurements and widens on uncertainty. Rendering continues to own layout. | The first implementation avoids a second geometry engine. A later shared value-producing planner can replace the collector internally without changing the callback. |
| Preparation registration | Explicit staged mode extends the same prepare callback. Legacy registration retains the released synchronous adoption-only behavior. | Consumers migrate their content builder before using asynchronous mounted preparation. |
| Staging | The actual window remains the identity object. A detached fragment supplies children for one explicit content marker inside the retained body. | Geometry-owned windows are supported. Content-sized replacement requires a later measurement contract. Consumers must agree to the markup and lifecycle migration. |
| Retained content | An explicit unchanged result preserves a valid mounted generation. An explicit invalidation operation marks host data or disposal changes without deleting the retained surface. | Every collected target is consulted; readiness cannot be cached permanently by key. A host must cheaply identify an unchanged generation for broad collection to be practical. |
| Command completion | One result-bearing command entry returns an operation identity and a terminal-result promise. Cancellation accepts an external signal. | Existing signatures remain unchanged, but staged mode restricts legacy exposure calls. Refusal/migration behavior and the exact argument table need consumer fixtures. |
| Resource cleanup | Abort signals and host cleanup obligations are essential. A registered cleanup facility is optional until consumer resource needs establish its value. | Discarding a DOM fragment cannot reclaim arbitrary observers, object URLs or host work. The design must make that limitation explicit. |
| Deadline | Staged configuration requires a finite positive total operation budget covering load and preparation. | No numeric default is selected. Duplicate requests do not extend the original deadline. |
| Feedback | The host's persistent accessible status system is the preferred feedback owner; correlated operation events supply pending and terminal outcomes. | A failed delegated click must be demonstrated as announced without replacing content, changing window layout or stealing focus. An event alone does not prove that integration. |

Conservative collection is acceptable only if the consumer can return unchanged cheaply for valid content. If a broad operation necessarily hydrates every retained window or causes material host side effects, the shared planner must be selected before implementation. A small target set cannot be obtained by ignoring uncertain survivors.

Preparation that changes shell intrinsic size, chrome metrics, parent/room attributes or policy violates the minimum stable-geometry contract and must fail validation before installation. Widening covers uncertain exposure, not forbidden metadata changes. Supporting such changes later requires a separately agreed measurement contract. No post-preparation measurement boundary or assumed number of browser refits is selected here.

The failure-consumer audit rules out mapping cancellation or supersession into legacy open/replace statuses. Existing taskbar examples throw for failed or blocked results, while other adapters treat a fulfilled result promise as completion regardless of its status. Private error codes cannot correct unaware consumers. Applet request acceptance and its immediate instance updates likewise do not prove that a reveal completed. Existing non-staged methods keep their return values and fallback behavior.

Stage-enabled hosts and affected delegated, taskbar, action and applet adapters must use the result-bearing operation path for managed exposure. The recommended simple boundary refuses exposure-capable legacy calls in staged mode before invoking preparation, rather than discovering an asynchronous return after host work has started. Such refusal is a real unsupported-call failure and must never trigger fragment-navigation fallback. Metadata and ordering calls that cannot expose a body retain their existing behavior. This migration restriction requires consumer agreement; it is not transparent legacy compatibility.

The operation engine must provide completed, vetoed, cancelled, superseded and failed terminal outcomes exactly once per caller. Every delegated UI and address route uses the same engine. Reentrant commands during the protected install/apply/history phase wait until that phase finishes; lifecycle listeners then act on committed state. Initial cancellation invokes no preparation; cancellation after commit cannot undo completion. Cancelling one duplicate subscriber does not cancel other subscribers. Shared preparation can continue until its last subscriber leaves, but distinct placement, focus or history intents never merge.

Preparation receives an internal attempt signal, never a subscriber's signal directly. Installed resources have a separate lifetime. Caller abort after successful installation cannot dispose them, and host invalidation must retain resources supporting the current live surface until replacement/removal commits. Operation currency gates all late effects, including fragment fallback, address repair, diagnostics, accessible feedback, focus and resource transfer.

Initialization is exempt from legacy-entry refusal. PUDL's initialization lifecycle selects startup phase and performs internal synchronous staged adoption; it does not call a refused public open method or infer phase from DOM readyState. Existing markup loading can remain asynchronous, but host preparation remains synchronous. A returned thenable is rejected and consumed without extending the host startup hold. Predeclared options survive API publication and do not imply that commands are callable early.

Legacy closeAll retains its individually permitted closure behavior outside staged mode. The new execute closeAll is proposed as an explicitly atomic operation over a captured eligible set of unique families, with initial and final permission passes. Required removal families are excluded. Overlapping families receive no duplicate checks or close notifications. A new window does not silently join the pending set. A final veto or failed survivor preparation discards the entire proposal without disposing closing content. This new meaning and repeated veto checks require consumer agreement.

The proposed public command vocabulary covers open, replace, rekey, raise, select, minimize, minimizeAll, restoreAll, dock, snap, dockMode, dockArrange, dockRatio, grid, peek, close and closeAll. Each command keeps the existing validated arguments and target-resolution rules. Address traversal, region/policy changes and gesture previews create internal proposals through the same engine; they do not expose arbitrary arrangement snapshots or fabricated history as public commands. The exact argument table remains part of contract review.

## Remaining decisions and review gates

The first consumer review must resolve the content-container and content-size contract, whether native input and environmental geometry limits are acceptable, and whether conservative preparation is affordable with the host's transcript store. It must also select the total deadline, feedback integration, generation invalidation and close-veto migration rules. None of those limits is approved by recording it here.

The source review rules out legacy-result mapping and recommends the explicit content marker and refusal/migration boundary above. The exact command argument table, operation-event schema and installed-generation lifecycle remain contract gaps for the next revision. This draft is suitable for review of the consumer tradeoffs; it is not an approved implementation contract.

The acceptance plan uses one unchanged revision across Chromium, Firefox and WebKit. Tests observe the surface while promises are held, after failure/cancellation and after success. Each case asserts the relevant content/node identities, rectangles, selection, scroll, focus, history and terminal-result count.

| Case | Required observation |
|---|---|
| Legacy compatibility and staged migration | Existing non-staged bool/void/result behavior remains intact. Unsupported staged legacy calls invoke no preparation and never navigate. Migrated taskbar/applet/action routes distinguish completion from acceptance. |
| Startup configuration | Initial authored, default and address adoption accept synchronous staged content under the host hold. A startup thenable fails without enabling asynchronous initialization. |
| Explicit and implicit exposure | Partial floating uncover, multiple survivors, dock/tab changes, rail dismissal, gesture proposals and traversal reach the same collector before operation-owned mutation. |
| Pending, failure and successful installation | Pending/failure preserves retained children and operation-owned geometry. Success replaces only agreed children, retains shell/control identity and emits lifecycle notifications after committed state. |
| Cancellation, timeout and supersession | Reverse completion, never-settling and abort-ignoring work settles callers once, releases busy state and causes no stale DOM, history, focus or failure feedback. |
| Duplicate cancellation | One caller can abort while another succeeds. Different placement, focus and history intents do not merge. |
| Generations and resources | Host invalidation, callback replacement, rekey/removal and late acquisition invalidate or clean up the appropriate attempt. Valid unchanged editor content retains identity. Caller abort after commit and invalidation cannot dispose retained installed resources. |
| Closing | Final edit veto, overlapping families and permission-listener reentrancy cause no partial disposal. Legacy closeAll and staged atomic closeAll each retain their documented meaning. |
| Address and fallback | Only current eligible opener operations retain ordinary fragment-load href fallback. Late load failure after cancellation cannot navigate. Preparation failure and unsupported staged calls never navigate. Only the current failed traversal repairs owned fields; refusal is reported without layout application. |
| Feedback | One current failure/timeout is announced accessibly in a persistent surface. Stale completion and cancellation clear only their own pending state and preserve unrelated messages. |
| Native input and environment | Newer user focus wins over deferred programmatic focus. Resize/policy changes invalidate stale proposals without restoring old browser geometry or extending the operation deadline. |

Mounted child replacement also needs an agreed installed-generation lifecycle. Whole-window open/close events are insufficient because the shell remains mounted. Consumer review must choose registered generation cleanup or correlated installation/disposal information that lets the host release old resources only after a successful replacement. Failure must retain resources supporting the previous live content. No fake window-close/open pair may stand in for that lifecycle.

Actual transcript-store landing and an agreed extension contract remain prerequisites to asynchronous runtime work. The released synchronous behavior continues to govern until an implementation and its consumer fixtures pass their separate acceptance gates.
