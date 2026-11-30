# Asynchronous window preparation

This investigation draft scopes the asynchronous extension requested in issue #74. It does not establish a supported asynchronous API. PUDL 0.114.0 accepts synchronous preparation only and rejects thenables, as specified in [window preparation](../WINDOW-PREPARATION.md).

## Scope and constraints

The extension will use the existing `pudlWindows.prepare(context)` callback. It must cover post-startup address and Back/Forward restoration, raise, dock, tab selection, switching, rail peek and exposure after another window closes. It must also prepare content again after host disposal. The earlier proposal in PR #73 remains paused and does not supply this design's policy.

Under the supported staged DOM and stable-geometry contract, preparation leaves committed arrangement, PUDL-owned geometry and adopted window nodes unchanged while it is pending or fails. The agreed ownership boundary permits native focus, selection and real viewport changes during the wait. PUDL must not introduce its own movement in response to pending or failed work or restore obsolete geometry afterward. The contract also accounts for scrolling, close vetoes, URL/history and completion signals, including another request arriving before the first finishes. Startup remains under the host's startup hold.

The successful behavior is defined by synchronous equivalence. A change after asynchronous preparation must look exactly like the same change made synchronously today. Preparation may add no movement of its own, with no intermediate state while pending, no reveal flicker and nothing on failure, cancellation or stale completion. Existing post-change settling that happens identically in the synchronous path is outside issue #74. One requested successful change is permitted after preparation; independent native input and environmental changes are not reversed. This clarification replaces the earlier literal prohibition of every post-commit presentation adjustment.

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

This transaction model is a recommendation under the agreed synchronous-equivalence rule. It adds preparation before the existing successful operation boundary without authorizing intermediate preparation effects or rollback of arbitrary host callback effects and physical viewport changes.

| Situation | Proposed outcome |
|---|---|
| Preparation succeeds for the current operation | PUDL enters the matched synchronous operation once, preserving its commit and notification behavior. CloseAll retains its existing per-family traversal below. Focus requires a still-current focus intent. |
| Preparation remains pending | PUDL retains committed content, nodes and operation-owned geometry, peek, focus, selection and scroll. It emits no success event or speculative history write and retains a busy token. |
| Preparation rejects or violates identity | PUDL fails the entire proposal, discards its staged DOM and retains the committed surface. The host owns cleanup of staged external resources. PUDL emits one diagnostic after its bookkeeping and any owned address repair. |
| An operation is explicitly cancelled | PUDL invalidates it before signalling abort, resolves cancellation and releases busy state. Late completion has no state, focus, history or error-feedback effect. |
| A conflicting later intent arrives | PUDL supersedes the earlier operation and computes the later proposal from current committed state. It never applies an obsolete candidate snapshot. |
| An exact duplicate intent arrives | PUDL may share work only when target/content generations, callback identity, arrangement, history and focus intent all agree. Same key alone is insufficient. |
| Closing would expose an unready survivor | PUDL retains the closing surface until the survivor is prepared. A veto cancels the close proposal; preparation failure emits no irreversible close notification. |
| Back/Forward preparation fails | The current operation repairs only PUDL-owned address fields with replaceState and preserves host fields/history data. A superseded operation performs no repair. |
| A viewport, policy or independent committed mutation intervenes | PUDL invalidates and recomputes the proposal. It preserves user/environment changes instead of restoring an obsolete snapshot. |
| The operation deadline expires | PUDL fails with a timeout cause, signals abort and permits a fresh explicit retry. It does not restart the deadline for a duplicate request or retry automatically. |

Close approval cannot survive arbitrary edits during the wait. A single close therefore runs its existing synchronous permission check after preparation, immediately before its commit, without a preparation-induced preliminary pass. It preserves existing per-member closing events and parent reasons, stopping on veto. A family or committed-state change during preparation invalidates the proposal, and no irreversible close notification or disposal occurs before approval. This may prepare content for a close that is later vetoed, but avoids a new permission protocol. CloseAll follows the unchanged traversal specified below, including its existing reason-specific repeated checks. Selecting another survivor after preparation fails would change the requested outcome and requires an explicit policy decision.

## Decisions still required

The existing callback mutates the actual element. Merely accepting a promise cannot make that safe for mounted content. The staged content boundary below therefore requires explicit consumer migration; existing non-staged callbacks retain their documented behavior.

Exposure cannot use `shown()` unchanged because that predicate excludes partially visible floating windows. Candidate exposure must account for partial occlusion and peek dismissal without mutating the globals used by current visibility helpers.

Native focus has already changed when focusin runs, and input defaults cannot be suspended across an await. The agreed ownership boundary therefore excludes independent native focus/selection and real viewport changes. Preparation cannot add movement; existing successful synchronous presentation behavior remains the comparison baseline.

The design must define terminal results for command APIs and delegated actions, listener reentrancy, close-family permissions and completion/settled behavior. The host must configure a finite total operation budget covering loading and preparation. PUDL supplies no default number.

The host owns accessible failure feedback and any pending/cancel affordance in a stable surface. A console diagnostic alone does not explain a failed click. PUDL supplies correlated outcomes and never inserts its own user-visible failure UI. Host-visible feedback requires the host's design approval before implementation. Cancellation and supersession should not be reported as failures.

The findings below establish the exposure and browser-input limits and compare staging/result shapes. Compatibility review and consumer agreement still precede asynchronous implementation.

## Exposure and input findings

Exposure collection needs copied arrangement, explicit stack and family order, dock selection, peek state, window metadata and content generations, plus captured environment measurements. The selected conservative collector uses these inputs to prove narrow cases or select a broad target set. It does not calculate hypothetical geometry. Existing helpers that read global stack, peek or room-rail state cannot safely evaluate a different candidate unchanged.

Potential exposure includes a positive body area gained by a partially occluded floating window, dock selection, rail opening or dismissal, and survivors uncovered by close, minimize or undock. A collapsed title or tab alone does not expose its body. New adoption still requires preparation even when its body is initially hidden.

An exact rectangle calculation would require a single value-producing layout planner shared with rendering. Custom transforms, transparency, external overlays and content-dependent geometry would still require conservative preparation. The proposed broad collector avoids that refactor while preserving the existing successful renderer as the synchronous baseline. It makes no exact screen-pixel visibility claim and must not grow into a second layout engine.

Documented browser behavior limits the input guarantee:

- [HTML focus processing](https://html.spec.whatwg.org/multipage/interaction.html#focus-processing-model) leaves click focusability dependent on the user agent and platform; preventScroll does not prevent focus changes.
- [UI Events](https://www.w3.org/TR/uievents/#event-type-focusin) makes focusin noncancelable. Owned cancelable keyboard commands can be intercepted before their default action, but that does not define a replacement for general keyboard navigation.
- [Pointer Events compatibility mapping](https://www.w3.org/TR/pointerevents3/#compatibility-mapping-with-mouse-events) does not make pointerdown cancellation a universal focus-retention mechanism and does not suppress click, auxclick or contextmenu.
- [DOM event dispatch](https://dom.spec.whatwg.org/#concept-event-dispatch) does not await a returned listener promise before continuing cancellation and activation processing.

The agreed boundary defers PUDL-owned arrangement, history, lifecycle and programmatic focus until preparation permits entry into the matched synchronous operation. CloseAll retains that operation's existing per-family commits. Native focus, selection and real viewport changes can proceed. The success path may focus only if the user has not made a newer focus choice. PUDL does not restore old native focus or browser geometry after the wait. The design makes no promise to freeze native defaults across an await.

## Staged-mode candidate for review

An explicit staged opt-in can preserve the released synchronous registration behavior. The same prepare callback receives the actual window as identity/metadata and an initially empty detached content fragment, plus an abort signal and operation/content generation. PUDL does not clone or populate existing content in that fragment. A host may return unchanged after an in-memory generation comparison without filling it or consulting the store. Synchronous completion or a promise completes replacement content. Empty replacement remains distinguishable from unchanged content.

The proposed workspace configuration is prepareOptions with mode staged, required timeoutMs from host policy and optional boolean developmentDiagnostics. Missing staged configuration preserves released behavior. Enabled staged configuration requires a callable prepare and a finite positive total timeoutMs before starting work. No deadline default or early command capability is implied. The public property names remain subject to contract review.

For mixed workspaces, the proposed shell attribute `data-win-prepare-mode="staged"` opts one element into staged content. Absence or explicit legacy selects released adoption-only behavior; unknown values fail validation. Workspace configuration enables staged operations but does not infer per-window mode from a content marker. A legacy marker is inert. An explicitly staged window without its valid marker fails rather than falling back to legacy. Mode is captured at adoption and remains fixed for the mounted element; rekey preserves it, while replacement/re-adoption selects the new element's mode.

The same callback receives context.mode as staged or legacy. Legacy adoption keeps the actual-element mutation rules and synchronous completion, with no staged fragment. Mounted legacy reveals invoke no preparation. Staged content uses read-only actual-window identity and its detached content fragment, with phase startup or operation. The collector resolves all potential exposure targets before partitioning by mode; new legacy adoptions still complete synchronous preparation before commit. No fresh-hydration guarantee is made for mounted legacy content.

The refusal of exposure-capable legacy commands is workspace-wide whenever staged operation configuration is enabled. Closing a legacy window can expose a staged chat, so the command's named target is insufficient to admit it safely. Mixed workspaces use execute for both content modes. Entirely non-staged workspaces retain released behavior. The initial transcript consumer accepts this migration, conditional on coordinated updates to bundled upstream callers and extension compatibility before switch-on.

Staged mode requires one explicitly marked content container, provisionally `data-win-prepare-content`, anywhere beneath the window's one direct `.win-body`. An intervening applet root is allowed. No nested window shell may intervene between that body and marker. PUDL retains the container, its ancestors and the body, replacing only marker children. Missing, duplicate, nested or misplaced markers fail validation. Replacement content cannot contain a window shell or substitute title, action or status structures. The shell, chrome, body scroll container and persistent controls outside the marker retain their identity. All targets must be validated before installation. The host may not mutate live content, layout, focus or navigation during preparation, and no arbitrary host apply callback runs inside installation.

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

The host owns staged and installed content-generation resources, invalidation and disposal. PUDL discards staged DOM and provides attempt cancellation and correlated lifecycle information; it does not take ownership of host resource sets through a disposer callback. The host must release abandoned or late-acquired resources and retain resources supporting old live content until replacement/removal commits. The exact notification and lifetime schema remains to be specified. PUDL cannot reclaim host resources or prevent arbitrary later live-DOM mutation.

A correlated operation-result entry point is recommended below. Compared with trailing completion options on every existing command, it avoids overload ambiguity and false synchronous-success meanings for boolean methods. Existing methods must not return a truthy promise where callers expect a boolean. Staged migration is explicit because the failure audit rules out transparent cancellation mapping into legacy open/replace statuses.

The synchronous close-veto check after preparation reads current editor state because arrangement generation does not reveal dirtiness. Preparation adds no preliminary permission pass. A single close retains its existing check; closeAll retains its existing ordered checks and reason-specific repetition. Veto listeners must not perform irreversible disposal. Commands reentered during permission evaluation or installation/apply/history need a defined queue/invalidation boundary, and lifecycle listeners must observe committed state. Arbitrary custom-element or host side effects remain outside rollback guarantees.

That boundary follows documented browser behavior. [HTML custom-element reactions](https://html.spec.whatwg.org/multipage/custom-elements.html#custom-element-reactions) can invoke author code as DOM operations finish, and callback exceptions are reported through their own invocation rules. A synchronous sequence installing several fragments is therefore not a transaction over arbitrary author code. The preparation-failure guarantee covers validation before installation and PUDL-owned state; it cannot promise that connected callbacks observe every target already installed or that their side effects can be undone. The consumer must agree to this restriction before multi-target installation is called atomic.

The host must supply a finite positive total operation budget covering fragment loading and preparation. Missing or invalid configuration fails before preparation. There is no default number. Duplicate joins retain the original deadline. When browser execution is suspended, the invariant is refusal to commit after the logical deadline when execution resumes, not an exact wall-clock feedback paint.

The host supplies its persistent accessible status surface outside candidate content and owns localized pending/failure/timeout text and retry/cancel controls. PUDL must not require a status element that it writes itself. The host integration must prove accessible feedback and apply its own design approval before building visible UI. Cancellation and supersession must not produce misleading failure messages.

## Recommended shape for consumer review

The following shape is recommended for review. These choices remain proposals until the compatibility checks and consumer decisions below are complete.

| Concern | Recommended contract | Cost or boundary |
|---|---|---|
| Exposure collection | One central collector prepares a conservative set of potentially exposed retained bodies. It may narrow a local floating raise or fixed-pane tab change only when committed measurements prove that no shared layout, parent, policy or peek dependency changes. | A general close can prepare all 37 survivors in a 38-window workspace; a general dock or restore operation can prepare all 38. These are bounds, not measured costs. |
| Layout implementation | Conservative exposure collection gates preparation before the existing successful renderer. | Async success must match the same synchronous operation frame by frame. Eliminating pre-existing renderer settling belongs to a separate issue. |
| Preparation registration | Explicit staged mode extends the same prepare callback. Legacy registration retains the released synchronous adoption-only behavior. | Consumers migrate their content builder before using asynchronous mounted preparation. |
| Staging | The actual window remains the identity object. An empty fragment supplies children for one unique descendant marker inside the retained body. Applet wrapper ancestors are retained. | Geometry-owned windows are supported. Content-sized replacement requires a later measurement contract. Mixed staged/legacy window selection and lifecycle migration still need specification. |
| Retained content | An explicit unchanged result preserves a valid mounted generation. An explicit invalidation operation marks host data or disposal changes without deleting the retained surface. | Every collected target is consulted; readiness cannot be cached permanently by key. A host must cheaply identify an unchanged generation for broad collection to be practical. |
| Command completion | One result-bearing command entry returns an operation identity and a terminal-result promise. Cancellation accepts an external signal. | Existing signatures remain unchanged, but staged mode restricts legacy exposure calls. Refusal/migration behavior and the exact argument table need consumer fixtures. |
| Resource cleanup | The host owns invalidation and disposal of staged and installed generations. PUDL supplies internal attempt signals and correlated lifecycle information. | Discarding a fragment cannot reclaim observers, object URLs or host work. The notification schema must support late acquisition and successful mounted replacement. |
| Deadline | Staged configuration requires a finite positive total operation budget covering load and preparation. | PUDL provides no default. Duplicate requests do not extend the original deadline. |
| Feedback | The host owns accessible feedback; correlated operation events supply pending and terminal outcomes. | Visible feedback requires host design approval. A failed delegated click must be demonstrated as announced without replacing content, changing window layout or stealing focus. |

The primary transcript consumer's code review confirms that valid generations can return unchanged through an in-memory comparison without I/O. The empty fragment requires no content construction for that outcome. A broad operation must not force hydration of unchanged targets. Final consumer fixture confirmation remains pending. If another staged consumer cannot meet that condition, a shared planner or a different agreed cost boundary is needed before its implementation.

Preparation that changes shell intrinsic size, chrome metrics, parent/room attributes or policy violates the minimum stable-geometry contract and must fail validation before installation. Widening covers uncertain exposure, not forbidden metadata changes. Supporting such changes later requires a separately agreed measurement contract. No post-preparation measurement boundary or assumed number of browser refits is selected here.

The failure-consumer audit rules out mapping cancellation or supersession into legacy open/replace statuses. Existing taskbar examples throw for failed or blocked results, while other adapters treat a fulfilled result promise as completion regardless of its status. Private error codes cannot correct unaware consumers. Applet request acceptance and its immediate instance updates likewise do not prove that a reveal completed. Existing non-staged methods keep their return values and fallback behavior.

Stage-enabled hosts and affected delegated, taskbar, action and applet adapters must use the result-bearing operation path for managed exposure. The recommended simple boundary refuses exposure-capable legacy calls in staged mode before invoking preparation, rather than discovering an asynchronous return after host work has started. Such refusal is a real unsupported-call failure and must never trigger fragment-navigation fallback. Metadata and ordering calls that cannot expose a body retain their existing behavior. This migration restriction requires consumer agreement; it is not transparent legacy compatibility.

The operation engine must provide completed, vetoed, cancelled, superseded and failed terminal outcomes exactly once per caller. Every delegated UI and address route uses the same engine. Reentrant commands during the protected install/apply/history phase wait until that phase finishes; lifecycle listeners then act on committed state. Initial cancellation invokes no preparation; cancellation after commit cannot undo completion. Cancelling one duplicate subscriber does not cancel other subscribers. Shared preparation can continue until its last subscriber leaves, but distinct placement, focus or history intents never merge.

Preparation receives an internal attempt signal, never a subscriber's signal directly. Installed resources have a separate lifetime. Caller abort after successful installation cannot dispose them, and host invalidation must retain resources supporting the current live surface until replacement/removal commits. Operation currency gates all late effects, including fragment fallback, address repair, diagnostics, host feedback outcomes, focus and installed-generation state changes. Resource ownership remains with the host.

Initialization is exempt from legacy-entry refusal. PUDL's initialization lifecycle selects startup phase and performs internal synchronous staged adoption; it does not call a refused public open method or infer phase from DOM readyState. Existing markup loading can remain asynchronous, but host preparation remains synchronous. A returned thenable is rejected and consumed without extending the host startup hold. Predeclared options survive API publication and do not imply that commands are callable early.

CloseAll retains its permitted-close meaning. Prepare the conservative set of possible retained staged targets first, then run today's synchronous closeAll traversal once, unchanged, with its per-family commits and reason-specific checks. Vetoed windows remain open, and one veto does not cancel permitted closes elsewhere. Synchronous equivalence governs the commit and permission behavior; preparation adds no preliminary permission pass or await between family attempts. This is the selected meaning of the operation, rather than an exception to a separate one-commit rule. An all-or-nothing close would need a separate explicitly named command and priority decision; none is proposed here.

At 54431da, closeAll at 6456 captures closable(state) once in initial open order. For each captured key still open, close at 4268 recomputes its effective direct children from the current state. A required member skips that family without permission events. Otherwise the root receives window-closing with reason script, followed by children in current open order with reason parent, stopping at the first veto. A permitted family is actually removed, with close notifications and focus effects, before the next root's permission listener runs. Parent resolution at 1997 depends on which ancestors remain open; it is not recursive ownership of an immutable family tree.

Two counterexamples prevent a claim of transparent compatibility. With independent roots A and B, B can permit only when A.isConnected is false. Today's loop removes A before asking B; a precommit permission pass cannot reproduce that observation. With initial order A, B, C, D and parent attributes B to A, C to B, D to C, the initial effective roots are A, C and D. After A and B close, D can veto as C's child with reason parent, then permit its later captured-root attempt with reason script. D therefore receives two reason-specific events today. A per-key veto cache or a universal one-prompt-per-node rule changes the permitted result. Reentrant permission and close listeners can also change later decisions through live state, DOM or metadata; a private working arrangement cannot simulate those observations.

The selected traversal preserves intermediate listener observations and existing reason-specific repetition. It does not introduce snapshot-only permissions, a per-key veto cache or an at-most-once permission guarantee. Reentrant commands still need the separately agreed operation-authority policy; arbitrary new host mutations cannot be declared prepared by this decision. Preparation target collection must include potential vetoed survivors, and preparation failure must prevent entry into the close operation. The installation/lifetime integration must preserve this traversal rather than silently batching its commits or delaying its existing notifications.

The proposed public command vocabulary covers open, replace, rekey, raise, minimize, minimizeAll, restoreAll, dock, snap, dockMode, dockArrange, dockRatio, grid, close and closeAll. Taskbar selection can toggle minimize or resolve a child, whereas shared dock selection chooses the exact tab and can open peek. Those remain distinct internal intents. There is no public select or peek command without a consumer requirement. Address traversal, region/policy changes and gesture previews also create internal proposals; they do not expose arbitrary arrangement snapshots or fabricated history as public commands.

## Proposed command arguments

The new entry is execute(command, args, { signal }). The table proposes strict object validation before any host callback. Keys use the existing key grammar. Unknown fields and invalid types fail validation rather than inheriting positional API coercions. A no-op completes without preparation only when arrangement, peek, content and all intended focus/history/lifecycle effects are absent. Equal serialized state alone cannot suppress a requested raise, same-key rekey or focus recovery.

| Command | Arguments | Resolution and guards |
|---|---|---|
| open | `{key, opener?: Element}` | An existing exact key raises that window. A missing key uses existing source resolution. Raw href, caller-supplied fallback URLs and beside rectangles are excluded; delegated beside links resolve internally. |
| replace | `{oldKey, key}` | Required old families block. Missing old or equal keys delegate to open. An existing destination closes the old family and raises the destination; loaded content keeps the old slot/placement. Released replace has no closing veto, and this proposal preserves that distinction. |
| rekey | `{oldKey, key, push?: boolean}` | The old key must be mounted/open. Required windows refuse actual renames, but equal-key activation is allowed. Occupied/pending destinations refuse. Equal keys raise/focus; actual rename preserves the element. Push defaults true. |
| raise | `{key}` | The exact mounted target is raised, its/root minimum is cleared, and its current focus intent is retained. It does not redirect through taskbar child selection. |
| minimize | `{key}` | Mounted top-level targets minimize. Child minimize is unchanged. Missing targets refuse. This command is distinct from the internal minimize toggle. |
| minimizeAll | `{}` | Mounted top-level roots minimize; children inherit hiding. No eligible showing roots is unchanged only when no other intended effect remains. |
| restoreAll | `{}` | Top-level minima clear and the existing final-top resolution/focus intent remains. Already-restored membership alone does not prove a no-op. |
| dock | `{key, edge, destination?: {group, position}}` | Edge is null or top/bottom/left/right. Null undocks using existing undock preference. Restricted targets refuse; dock-only targets permit left/right. A destination requires a supported shared split edge, existing group or empty main, measured space and tree limits. Position is tab/before/after. No fallback to another destination is invented. |
| snap | `{key, zone}` | Zone is null, floating, an existing named zone or a finite positive `{x,y,w,h}` rectangle normalized to the sixth grid. Restricted/dock-only targets refuse. |
| dockMode | `{edge, mode}` | Existing shared edges accept auto/open/rail. The proposal includes member minima and peek changes. |
| dockArrange | `{edge, action, groupId?}` | Merge/equalize/swap use existing tree rules. Swap requires an existing group and at least two groups. GroupId is rejected for other actions. No tree is unchanged. |
| dockRatio | `{edge, id, value}` | An existing split node accepts a finite numeric ratio, clamped to committed splitter limits or the existing fallback range. Strings/percentages are refused. |
| grid | `{axis, line, position}` | Axis is x/y; line is integer 1 through 5; position is a finite fraction or null to reset. Existing pin/clamp rules apply. Arbitrary grid snapshots are excluded. |
| close | `{key}` | The target and its children form the removal family. Required families refuse. One final per-member permission pass applies after preparation. Missing targets are unchanged. Source determines close reason. |
| closeAll | `{}` | Prepare potential survivors, then run the existing synchronous traversal once, unchanged, including per-family commits and reason-specific checks. Vetoed families remain; other permitted families close. Preparation adds no preliminary permission pass. Empty sets are unchanged. |

The table is a proposed new-entry contract, not a claim that today's positional APIs already enforce these types. Metadata operations need no execute name merely because they mutate data, but any change affecting reserved metrics, content identity or policy invalidates a pending proposal. Reload/update/body replacement cannot bypass the staged lifecycle. Replacement permission remains distinct from close permission; adding a replace veto would be a separate behavior change.

## Synchronous-equivalence acceptance boundary

The source audit found deferred toolbar/status compression, dock-tab overflow, selected-tab scrolling and observer-driven fitting in the released renderer. These also occur after synchronous operations. Issue #74 preserves that baseline rather than eliminating all deferred presentation work. A single final presentation plan shared with fitting/rendering is a separate design and priority decision, not a dependency of asynchronous preparation.

Matched fixtures must compare the same requested operation with the same initial arrangement, content payload, chrome, environment and focus intent. The synchronous path receives ready content immediately. The asynchronous path first holds preparation unresolved, then releases the same content. Capture frame-by-frame visual and state records, aligned to the requested change rather than absolute wall-clock delay. Compare the reveal and subsequent settling against the synchronous path without skipping additional async-only intermediate states. The plan must preserve complete recordings and explain any capture limitation rather than claim unseen frames were verified.

While held, assert unchanged PUDL-owned nodes, content, arrangement, geometry, scroll and selection at mutation boundaries and rendered frames. Preparation failure, cancellation and stale completion must add no reveal, fallback navigation, focus or corrective movement. A current eligible ordinary fragment-load failure retains its matched synchronous fallback behavior. On success, the first reveal contains prepared content and the subsequent visual sequence must match synchronous behavior. A later independent environmental change remains a separate input in both paths. Frame counts or presumed browser scheduling are test observations, never runtime readiness conditions.

Cover open, raise, dock, tab/switcher, rail opening/dismissal, close-exposed survivors, address/Back restoration and the gesture-entry routes that can reveal content. Existing previews may proceed only after their preparation gate succeeds. Waiting preparation cannot move retained windows. The agreed pointerdown/threshold policy below governs gesture cancellation; no replay of trusted native events is permitted.

The separate [final-presentation proposal in issue #77](https://github.com/paulmooreparks/pudl/issues/77) is parked until the downstream memory correction is delivered and proven workable in use. PUDL keeps its existing renderer. The prior audit and rough 104-208-hour estimate remain recorded for a later priority decision; no further renderer work is scheduled. Issue #77 is not an issue #74 dependency. The issue #74 reviewable-design target remains 2 December 2026 at 17:00 Asia/Singapore.

## Proposed result and content-lifetime schema

The result-bearing entry returns `{requestId, operationId, result}` and accepts caller cancellation through options.signal. RequestId identifies one subscriber; operationId identifies one exact shared intent. Result always fulfills once with `{requestId, operationId, command, status, commitId, error, reason}`. Status is completed, vetoed, cancelled, superseded or failed. Completed means the requested operation returned at its existing synchronous success boundary, not that every fitting frame, history retry or external resource has finished. A completed no-op reports the current committed revision without inventing a new commit. Error is null except for failed outcomes, which carry stage, code, cause and optional addressError. Reason is a nonfailure classification code where needed, including gesture cancellation, otherwise null. These are in-process records with opaque identities, not a JSON or persistence format.

Noncancelable bubbling operation-start and operation-end events on the stable layer carry the same request/operation identities and terminal result. Delivery occurs after the entry has returned its handle, with start before end even for immediate refusal or pre-abort. Internal UI/address requests follow the same outcome model. Host feedback aggregates duplicate request failures by operationId and never treats request acceptance as successful reveal. Lifecycle state is authoritative even before deferred public events run.

For each staged target, PUDL creates context.lifecycle before invoking prepare. It is read-only and contains attemptId, operationId, generation, previous, a current snapshot getter, settled and retired promises. AttemptId identifies one target preparation; generation is scoped to actual element identity. Previous is the existing installed lifetime or null. PUDL holds no disposer or host resource list, and there is no additional observer or approval callback.

| Record | Proposed fields and meaning |
|---|---|
| Attempt snapshot | State pending/installed/unchanged/abandoned/indeterminate; contentState candidate/live/retired/not-installed/indeterminate; valid; commitId; reason. Each read returns a coherent immutable current value. |
| Attempt settled outcome | Attempt/operation identities; disposition installed/unchanged/abandoned/indeterminate; installed lifetime or null; commitId; reason. It fulfills once with the known installation outcome or explicit uncertainty. |
| Installed lifetime | Generation; current snapshot with live/retired/indeterminate, valid and commitId; retired promise. Validity can become false while content and resources remain live. |
| Retirement outcome | Generation; status retired/not-installed/indeterminate; commitId; reason. Proven abandoned and unchanged candidates settle as not-installed. Indeterminate never authorizes disposal. |

If installed, the candidate's retired promise is the installed lifetime's retired promise. If unchanged, its settled outcome references previous; its unused candidate retires as not-installed, while the previous live lifetime remains intact. Unchanged is valid only for a still-valid previous generation and matching host data revision. It never requires constructing replacement content.

Every created candidate proven not installed because of final veto, validation or sibling-preparation failure, cancellation, supersession, deadline or a rejected startup thenable settles as abandoned with retirement not-installed. Unchanged uses unchanged/not-installed and references previous. Pre-abort or validation before candidate creation produces no lifecycle record, but the request result still settles. An installed generation's retired promise remains pending until replacement/removal; invalidation changes validity without ending that lifetime. A caught installation exception instead reports uncertainty only for generations whose actual live state cannot be classified, as specified below.

The host records lifecycle and attaches handlers before acquisition or reentrancy, then checks a fresh snapshot and the internal signal. Previously read snapshots are historical. PUDL latches all affected states before resolving promises or publishing lifecycle outcomes, so late acquisition can inspect current abandonment before a Promise reaction has run. Synchronous preparation seals its scope before returning readiness. Asynchronous preparation seals immediately before fulfilling or rejecting its readiness result, not when it initially returns a pending Promise; resources acquired after await and before completion remain valid candidate resources. Abandoned work is cleaned immediately regardless of local sealing, as is acquisition after the seal. Promises preserve already-settled outcomes for later handlers. No correctness condition depends on reaction ordering.

Startup uses the same object but still requires synchronous preparation. The host must not await lifecycle.settled, lifecycle.retired or operation.result from inside prepare, since readiness must return before those outcomes can settle. A startup thenable is abandoned and its later rejection consumed. The host startup hold remains separate.

Invalidation revokes readiness without retiring the old live lifetime. A failed replacement retires nothing that supports retained content. Successful replacement/removal latches the old generation retired only after commit, allowing the host to dispose it. One duplicate subscriber's abort cannot abandon shared work still needed by others; caller abort after installation has no lifetime authority. Mounted replacement emits no fake whole-window close/open pair.

Host cleanup errors do not rewrite a completed result or trigger fallback, address repair or restoration. The host catches and reports its own cleanup failures and continues its resource cleanup. A caught installation failure is reported separately from preparation failure and cannot claim unchanged visuals without evidence. Exact field/event names and the recovery policy still need final review.

## Proposed synchronous invalidation

The proposed call is invalidateContent({window, generation}), using the actual captured element and expected installed-generation token. There is no key-only lookup, selector or current-window default. It returns a synchronous receipt with status invalidated, stale or busy.

Invalidated means readiness and overlapping pending authority are revoked before the call returns. PUDL latches abandonment before abort notification or promise settlement. The installed lifetime remains live with valid false and retirement pending; no DOM, geometry, focus, address or cleanup changes. The host must first revoke its own local ready-data record so reentrant preparation cannot return a false unchanged result. Invalidating content never authorizes destruction of the retained visible surface.

Stale means the element/generation pair no longer identifies current installed content and has no effect. Busy means the call reentered protected installation/commit and cannot safely revoke authority before partial mutation. Busy is not queued success; the host must retain resources until a safe later boundary. Rekey preserves actual element and installed generation, so the same identity can invalidate content under its new key. Replacement/removal ends the old generation only after successful commit. Repeated invalidation of a still-live generation must revoke newly overlapping work each time, using a private authority revision rather than an idempotent per-key cache.

Acceptance must cover stale-key reuse, same-key replacement, rekey followed by invalidation, repeated invalidation during renewed preparation, reentrant abort and busy invalidation without premature disposal.

## Failure boundaries requiring final review

Pre-install argument, marker, identity, generation, configuration, veto and deadline failures retain the surface and settle affected candidates abandoned/not-installed. The guarantee does not turn an unexpected exception after live installation begins into a rollback transaction.

Current commit ordering applies state before writing history, catches history-write failure and schedules a retry. Issue #74 preserves that baseline. A history exception handled internally by the existing synchronous code does not change the completed result or become a preparation failure. An exception that escapes before the existing success boundary is not completed; its lifecycle information must report the installation facts actually known. URL construction does not prove a later history write succeeds, and no history-first ordering change is introduced here. Preparation failure, cancellation and stale completion never enter the operation or start its retry tail.

For a caught staged-install exception, the proposed result is failed with commitId null and error containing stage install, code installation-indeterminate and the original cause. The code means the pre-install retention guarantee does not apply and disposal is not authorized. PUDL must not invent success, navigate through fragment fallback, automatically retry the replacement or restore old geometry. Only affected attempt/lifetime outcomes that cannot be classified become indeterminate, with their promises settled without authorizing disposal. A candidate proven untouched remains abandoned/not-installed; a previous generation proven retained remains live with retirement pending. Known completed retirement is not rewritten by a later host cleanup error.

The failed attempt and overlapping pending proposals lose authority so late work cannot install into uncertain content. The host retains potentially live resources until deliberate reconciliation or teardown. Whether to quarantine affected dependencies, the entire layer or end the workspace remains unselected consumer policy. There is no automatic reload, generic resume/reconcile API or mandatory layer-recovery protocol in issue #74. Author callback errors reported outside PUDL's DOM call cannot all be intercepted; prohibited host side effects still require host diagnostics.

## Paired cross-engine capture plan

Each engine uses paired fixtures from one unchanged candidate revision. Both use the same callback and prepared payload, initial arrangement, markup, assets, viewport/DPR, direction, chrome, opener, focus/selection and scroll. The control returns readiness synchronously; the async variant holds a promise. Retain a released synchronous reference for attribution when both candidate variants could share a renderer regression.

| Phase | Required alignment and observation |
|---|---|
| Baseline | Verify actual docked/covered content, connected nodes, rectangles, selected/focused controls and scroll in both pages. State or CSS alone does not establish that precondition. |
| Held preparation | Keep the control at baseline until release. Assert no preparation-owned live replacement, restoring/hiding marker, reservation/selection/geometry/scroll/focus or owned-address change. Record host feedback separately without masking workspace changes. |
| Reveal and settling | Release async readiness and invoke the matching synchronous intent. Align at first operation-owned live mutation/commit and semantic events. Compare first prepared insertion/reveal, committed state and every distinct subsequent presentation against the control. |

Test-only insertion/replacement/visibility probes record readiness at the actual mutation boundary. MutationObserver logs alone are insufficient because delivery is batched. Sample presentation through animation frames, retain baseline/pending/first-reveal/committed/settled images and whole-interval raw video/trace, and inspect paired rendered evidence. Normalize only volatile identities/timestamps. Repeated identical sampled states may be deduplicated, but distinct intermediate states must never be skipped. Compare stable same-engine pixel checkpoints and transition sequences; do not invent cross-engine pixel equality.

Rejection/deadline/cancel compares with no operation, and superseded A followed by B compares with synchronous B alone. A separate matched-input case delivers the same resize or native focus change to both pages. Include close-exposed multiple survivors, dock/rail/tab/switcher, new open/replace, multi-target Back/Forward, duplicates and final close veto. Record phase alignment and explain every async-only transition; final equality alone cannot pass the comparison.

Retain fixture/source hashes, actual exits, timestamps, transition JSON and every original image/video/trace per engine. Finish capture on the documented result plus the existing settled facility, which must include preparation, with a bounded observational tail. Watchdogs and the tail bound evidence collection; neither establishes runtime readiness. If a synchronous fixture is nondeterministic or capture cannot be aligned, report that comparison inconclusive rather than widening tolerances.

Animation-frame samples and video do not prove that every compositor paint was captured. Boundary probes, sampled presentation and direct visual inspection support a bounded equivalence claim, not a universal no-flicker theorem. Headless evidence does not establish installed/native IME behavior. The acceptance record must state those limits.

## Coordinated migration and development diagnostics

Staged operation configuration must remain disabled until all bundled exposure callers migrate together. The migration includes the host's own handlers, bundled document-window/tab support, terminal integration, extension dispatch and PUDL's taskbar/applet/action/menubar adapters. Updating only the host's chat code is insufficient. A bundled upstream library requires a compatible upstream release and coordinated adoption. Direct extension callers need a documented operation-result contract; if required callers cannot migrate, staged configuration must remain disabled.

The proposed development-only option developmentDiagnostics defaults false and accepts a boolean. When explicitly enabled, every refused legacy exposure call reports a stable unsupported-staged-legacy-call code, its known public legacy entry name, request/operation identities and available internal route metadata. This diagnostic changes neither refusal nor return semantics and inserts no visible UI. It does not derive caller identity by parsing Error.stack, function source or undocumented browser behavior. External file/line attribution is not guaranteed. Test suites must expose missed callers through this diagnostic before staged adoption reaches a user session.

The coordinated adoption fixture must exercise document open/raise/close, terminal open/close, extension activation and the host's dock/raise/close routes through the new operation path. It must demonstrate explicit cancelled/superseded outcomes, no acceptance-as-completion assumption, and no legacy diagnostic in the exercised paths. A deliberately missed caller must produce the diagnostic and refuse before preparation or navigation. Production diagnostics remain host-owned; the development option is not a substitute for accessible feedback.

The PUDL-owned migration inventory below is based on readable source at 54431da. Read-only metadata, copy/share functions and pre-initialization page/tab fallback retain their existing behavior. Once staged operation configuration is active, a missing result-capable adapter refuses rather than treating a staged request as a no-window navigation.

| Adapter | Required migration | Existing acceptance to extend |
|---|---|---|
| Taskbar, stack, dock and switcher handlers | Submit distinct internal intents, preserving child resolution, toggle and peek semantics. Defer operation-owned popup/focus effects until the selected commit policy. | taskbar-stacks, taskbar-stack-edges, shared-docks, activation-room |
| Taskbar destination activation | Replace acceptance based on Promise.allSettled fulfillment with an operation-result-aware bridge. An always-fulfilled cancelled or failed result is not completed activation. Preserve non-staged waitUntil behavior. | taskbar-pin-commands, taskbar-providers, window-open-result |
| Applet request routing | Preserve existing instance/reuse/limit resolution, but correlate payload and candidate delivery with one operation. Acceptance cannot publish installed instance state or imply reveal completion. | applet-requests, window-prepare-readiness |
| Applet delivery | A staged target must prepare the requested state before first reveal. Raising and then invoking arbitrary live instance.setState is insufficient. Payload transport through the same prepare callback and the result-bearing request adapter require a concrete contract. | applet-requests reuse/limit/setState and staged first-reveal/failure/cancel cases |
| Window actions and context open | Await the applet/window operation outcome. Do not report opened on request acceptance or turn staged refusal into page fallback. | actions and window-prepare-readiness |
| Menubar and window menu closures | Submit result-bearing menu/window intents, including the closures created inside windows. Closing a popup does not prove completion. | menubar-standard, menubar-application, menubar, window-prepare-readiness |
| Capability checks | Distinguish predeclared configuration, released command readiness and staged result-adapter readiness. Do not infer any of them merely from object existence. | prepare-only startup/readiness fixtures |

## Proposed result-bearing applet requests

The additive managed-window adapter is provisionally pudlApplets.requestOperation(verb, request, options), where options contains optional from and signal. It returns the same requestId/operationId/result handle as execute and resolves handler/instance/reuse/limit rules through existing helpers. The command identity is applet-request. If no handler exists, return failed with stage resolve and code unhandled-request. This managed-only entry never silently navigates to a page. Existing boolean request remains unchanged outside staged workspaces and refuses managed exposure before preparing, raising or setting state when staged migration is required. Handler availability from can() is not readiness or completion.

The same prepare callback receives one optional context.request field. Ordinary exposure receives null. The addressed applet target receives a frozen record containing applet, verb and state, all strings, with state produced by the existing stateOf serialization at submission. Unrelated survivor targets receive null. There is no live instance, apply closure or second preparation hook in the record. Later caller mutation cannot alter the captured serialization; ordinary subsequent reveals retain the installed generation's desired input rather than resetting it because context.request is null.

Payload identity is the exact applet/verb/state tuple, chosen element/instance, content revision, callback identity and full placement/history/focus intent. Different serialized payloads cannot share preparation or count as unchanged merely because the key matches. Unchanged requires a valid installed generation, matching host revision and matching desired input. Semantic normalization of different strings would need a separately agreed rule. New instance/key reservations belong to the operation and are released on proven ordinary abandonment; no pending handed record can leak into another request. An installation-indeterminate reservation cannot be reused until host reconciliation establishes that it is safe.

For staged targets, requestOperation must not call live setState, publish handed state or replay payload from window-open before/after reveal. Prepare builds the requested content in the detached destination, and successful installation updates generation/input bookkeeping together. The migrated applet initializer binds its retained wrapper to that installed generation without rebuilding it. Awaiting raise and then calling setState is explicitly insufficient. Startup still uses loaded data and synchronous readiness. Actions consume this handle and report opened only after the relevant completed outcome; taskbar bridges inspect terminal status rather than Promise fulfillment.

The agreed boundary refuses result-bearing requests to unmigrated mutable legacy applets before raising, delivering or calling setState, with the same development diagnostic as other refused legacy exposure calls. No weaker post-commit mutable delivery contract is retained. Ordinary legacy windows remain usable through execute. Bundled applet request callers already belong to the coordinated switch-on set and must migrate together; boolean request never becomes a truthy promise.

The proposed migration is to call requestOperation, await handle.result, and handle completed, cancelled, vetoed, superseded and failed explicitly. The host's one prepare callback dispatches by context.mode, selects the current desired tuple/store revision, returns unchanged cheaply or builds only context.content. Exact adapter/property names remain subject to final contract review; mutable legacy refusal is settled.

## Agreed gesture-entry policy

Preparation begins at pointerdown, as early as documented events allow, so it can finish before the route's existing gesture-start boundary. Preparation itself performs no fronting, pointer capture or live preview. At that boundary, PUDL must already have received and validated readiness and latched the current attempt ready, with pointer/element/generation authority still current. A Promise's hidden fulfilled state is neither inspected nor assumed. An initially pending Promise does not require cancellation if PUDL observes readiness before processing the boundary event. No grace delay, frame count or timer-based readiness test is introduced.

| Route at 54431da | Existing start boundary | Effects deferred until ready |
|---|---|---|
| Title/frame move and resize, gesture at 4405/4507 | Existing Manhattan movement threshold, currently 4 CSS pixels | Front/focus at 6005, capture, dragging state and dock reservation changes at begin. |
| Dock-tab drag at 908/951 | Existing Manhattan movement threshold, currently 4 CSS pixels | Capture, drag marker, dragging state and drop preview. Existing touch-strip scrolling exclusion remains. |
| Zone/grid splitter at 2213/2247 | Existing Manhattan movement threshold, currently 4 CSS pixels | Preview nodes, capture/classes and the first queued geometry step. |
| Shared dock-pane splitter at 1062/1080 | First matching pointermove; there is no distance threshold | Focus, capture/classes and the first queued geometry step. No 4-pixel rule is added. |

At the real pointerdown, a passive candidate records pointer identity, origin, route, target element and state/environment versions. Matching real document-capture events track moves/up/cancel while preparation has not taken pointer capture. An original boundary move can enter the existing gesture with its actual coordinates and original origin once ready. Promise completion itself never starts motion or capture, and no delayed pointerdown handler or synthetic input is dispatched. Blur, page exit, Escape, conflicting input, removal and generation/environment changes invalidate the candidate. Matching move buttons must still show the active input; missing pointerup delivery cannot be treated as proof that the pointer stayed down.

If readiness is not yet latched when the gesture would begin, cancel that gesture attempt without a failure announcement and never start or replay it later, even if its Promise was internally resolved already or the pointer remains held. Pointerup, pointercancel or lost authority before authorization abandons any proven-uninstalled candidate and settles retirement not-installed. It does not retire the previous live generation or install staged content merely because preparation finishes. A press that never crosses the start boundary can still produce its own ordinary activation with current authority. A cancelled would-be drag that crossed the boundary has its associated managed release activation suppressed only within the documented identity bound below. Keyboard placement remains discrete gated commands, with stale uncommitted repeats superseded rather than queued without bound. Held-pointer continuation is excluded from this version.

The shared operation-end diagnostic event records threshold/start-blocked cancellation with status cancelled, error null and reason preparation-pending-at-gesture-start. It is emitted once per gesture request in normal operation, independently of developmentDiagnostics, without user-visible feedback. The host counts once per distinct gesture operationId, preserving the per-subscriber terminal contract. Pointer-ended and superseded cancellations have separate nonfailure reasons and must not inflate the preparation-blocking count. No payload text or raw pointer coordinates are needed for the count.

Acceptance must show readiness observed and validated between pointerdown and the existing start event taking the normal path, readiness not observed by that event producing the cancelled result and no live drag, and late readiness after release never replaying. A resolved-but-unprocessed Promise case must cancel rather than inspect or pump reactions. Record one operation-end per request and deduplicate gesture operationIds for rates. Counts from ordinary use determine whether held-pointer continuation is proposed next; that needs a separate priority decision. The aim that cancellations be rare is not a measured performance claim or permission to hide them.

The agreed release rule allows ordinary activation if movement never reached the gesture-start boundary. If a would-be drag reached that boundary and was cancelled for preparation, suppress its PUDL-managed release activation only where the documented Pointer Events association identifies the press. Ambiguous native input remains untouched and produces an ambiguity diagnostic. Unrelated native focus and selection remain untouched. A later intentional click is a fresh operation. This is a bounded association contract; it does not promise universal per-press matching.

[Pointer Events defines click pointer identity and targeting](https://www.w3.org/TR/pointerevents3/#the-click-auxclick-and-contextmenu-events), while its [pointerId contract permits identifier reuse](https://www.w3.org/TR/pointerevents3/#dom-pointerevent-pointerid). These fields identify a pointer, not a unique press. This design therefore cannot infer the originating PUDL press token for every delayed click after reuse on the same control. A click may target a down/up common ancestor or a capture target, so literal target equality is also insufficient. The current suppressClick flag at 4533-4548 and 6100 uses a timer and a next-click rule; it cannot supply the missing identity guarantee. No timeout, coordinate proximity, event.detail or synthetic input may be substituted as a correctness condition.

The bounded association records a token at real pointerdown with pointerId/type, button, actual managed route/control identity and operation identity. A crossed-boundary cancellation marks only that token; an observed matching pointerup is required before considering release activation. Below-boundary input, keyboard activation and another pointer do not arm suppression. A matched event is consumed once by PUDL's own dispatcher. The dispatcher cancels a link default only where PUDL already owns that default and the event is cancelable; it does not globally stop other listeners or cancel unrelated native input. Lost pointer capture alone does not prove that no click can follow. None of these checks creates a standard per-press identifier.

Ambiguous or identity-less native input is left untouched and logged as a diagnostic for host counting in ordinary use. This can leave a managed release activation unsuppressed when its origin cannot be established. No heuristic or timer fills that gap, and measurements cannot establish a missing external contract. Acceptance must cover identifier reuse, late old clicks, another pointer or keyboard activation, capture/ancestor targeting, no following click and removed/replaced controls. Suppression itself creates no second gesture result, and cancellation telemetry remains deduplicated by operationId. Ambiguity counts are separate from preparation-blocked gesture counts and do not authorize visible cancellation feedback.

## Remaining decisions and review gates

Consumer review accepts descendant markers, geometry-owned chat windows, cheap unchanged comparisons, coordinated workspace-wide migration, mutable legacy applet refusal, the pointerdown/start-boundary policy with production diagnostics and bounded managed-release suppression with ambiguity diagnostics. CloseAll retains its unchanged synchronous traversal after survivor preparation, including existing per-family commits and reason-specific checks. Final frontend confirmation remains pending. Exact field/event/invalidation names, closeAll installation/lifetime integration, listener reentrancy and response to installation uncertainty also require review. These decisions do not approve runtime implementation or staged switch-on.

The source review rules out legacy-result mapping and recommends the explicit content marker and coordinated refusal/migration boundary above. Proposed argument, result and lifetime schemas are now written down; their remaining decisions are explicit. This draft supports design review and does not constitute implementation clearance.

The acceptance plan uses one unchanged revision across Chromium, Firefox and WebKit. Tests observe the surface while promises are held, after failure/cancellation and after success. Each case asserts the relevant content/node identities, rectangles, selection, scroll, focus, history and terminal-result count.

| Case | Required observation |
|---|---|
| Legacy compatibility and staged migration | Existing non-staged bool/void/result behavior remains intact. Unsupported staged legacy calls invoke no preparation and never navigate. Migrated taskbar/applet/action routes distinguish completion from acceptance. |
| Startup configuration | Initial authored, default and address adoption accept synchronous staged content under the host hold. A startup thenable fails without enabling asynchronous initialization. |
| Explicit and implicit exposure | Partial floating uncover, multiple survivors, dock/tab changes, rail dismissal, gesture proposals and traversal reach the same collector before operation-owned mutation. |
| Pending, failure and successful installation | Pending/failure preserves retained children and operation-owned geometry. Success replaces only agreed children and retains shell/control identity. Frame-by-frame async reveal/settling matches the same synchronous change with no additional preparation effects. |
| Cancellation, timeout and supersession | Reverse completion, never-settling and abort-ignoring work settles callers once, releases busy state and causes no stale DOM, history, focus or failure feedback. |
| Duplicate cancellation | One caller can abort while another succeeds. Different placement, focus and history intents do not merge. |
| Generations and resources | Host invalidation, callback replacement, rekey/removal and late acquisition invalidate or clean up the appropriate attempt. Valid unchanged editor content retains identity. Caller abort after commit and invalidation cannot dispose retained installed resources. |
| Closing | A single-close veto retains its family. CloseAll matches the existing synchronous traversal after survivor preparation, including intermediate-removal observations, reason-specific repeated checks and per-family commits. Preparation adds no preliminary permission pass. Reentrant listeners must expose any changed behavior. Preparation failure causes no disposal. |
| Address and fallback | Only current eligible opener operations retain ordinary fragment-load href fallback. Late load failure after cancellation cannot navigate. Preparation failure and unsupported staged calls never navigate. Only the current failed traversal repairs owned fields; refusal is reported without layout application. |
| Feedback | One current failure/timeout is announced accessibly in a persistent surface. Stale completion and cancellation clear only their own pending state and preserve unrelated messages. |
| Native input and environment | Newer user focus wins over deferred programmatic focus. Resize/policy changes invalidate stale proposals without restoring old browser geometry or extending the operation deadline. |

Mounted child replacement needs an agreed installed-generation lifecycle for host-owned disposal. Whole-window open/close events are insufficient because the shell remains mounted. Correlated installation/disposal information must let the host release old resources only after a successful replacement. Failure must retain resources supporting previous live content, and late abandoned work remains the host's cleanup responsibility. No fake window-close/open pair may stand in for that lifecycle.

Actual transcript-store landing and an agreed extension contract remain prerequisites to asynchronous runtime work. The released synchronous behavior continues to govern until an implementation and its consumer fixtures pass their separate acceptance gates.
