# Managed window content visibility

PUDL reports rectangular exposure of a window's content viewport through `pudlWindows.visibility(key)`. The returned record contains `{ ready, visible, revision }`. This API leaves `shown()` and `pudl:window-seen` unchanged.

## Exposure definition

A target must be open, not minimised, and selected for presentation. Its direct `.win-body` client viewport excludes borders and scrollbars. PUDL clips that rectangle to the window shell, workspace, viewport and supported overflow clipping ancestors. Any potentially exposed positive area remaining after subtracting proven opaque regions of higher painted PUDL windows makes the target visible. Title or frame exposure alone does not qualify. Edge contact has zero area; a positive fractional content sliver qualifies.

Targets and occluders have separate eligibility. A minimised legacy dock's painted title strip can cover another window even though its own content is not visible. Nonselected dock tabs and closed rails have no presented content; selected expanded dock panes and rail peeks can qualify. Children have their own identity and geometry. PUDL uses the rendered shell stacking order, including docks above floating windows, and supports its built-in pointer translation.

PUDL clips occluders to their own supported clipping ancestors before subtraction. Supported ancestors have rectangular overflow clipping on either axis. The visual viewport supplies the viewport rectangle when `VisualViewport` is available; its offsets and dimensions use layout-viewport CSS coordinates. Otherwise PUDL uses the layout viewport.

Clipping also requires an admitted containing-block relation. In the ordinary positioned model, an absolute descendant is clipped only when its containing block belongs to the clipping ancestor's subtree or is that ancestor. A static overflow ancestor between that box and its containing block cannot establish a target clip. Fixed positioning and uncertain containment omit target clips and prevent opaque proof through that ancestor. These limits follow [CSS overflow and positioned descendants](https://www.w3.org/TR/CSS22/visufx.html#overflow-clipping).

An ancestor's `visibility: hidden` or `collapse` does not prove that its descendants are hidden, since descendants can restore `visibility: visible`. PUDL retains potential exposure for that uncertainty without scanning transcript descendants. A proven `display: none` subtree and managed closed, minimised or hidden presentation remain false. This follows [CSS visibility inheritance](https://www.w3.org/TR/CSS22/visufx.html#visibility).

Unsupported coordinate conversions use rendered outer bounds for targets, including the layer, rather than combining transformed positions with untransformed client dimensions. An extended or unparsed `overflow-clip-margin` cannot shrink a target's potential exposure. Such a clipping ancestor also prevents opaque coverage proof, so ignoring its uncertain clip cannot enlarge a claimed opaque region.

This contract excludes native application occlusion, document attention, menus and nonwindow overlays. A visible result does not establish that a person is looking at the window or that applet content has loaded. `visible: true` includes conservative uncertainty and can retain a fully covered window when the paint model cannot prove coverage. Unsupported shapes or translucent paint never justify a false result through guessed coverage.

PUDL proves opaque regions using computed fully opaque supported RGB background colors, `background-clip: border-box`, and supported corner radii in pixels or percentages. Two inscribed rectangular bands omit the corner arcs. Unreduced radii underclaim coverage when CSS reduces overlapping corners. The same primitive applies to the direct content body, bounded by its shell. Every ancestor must have full opacity and supported normal composition. Masks, clip paths, unsupported transforms, filters, backdrop filters, blending and unparsed paint or radius values omit the affected occluder. A rounded overflow clipping ancestor also omits the occluder rather than reclaiming its transparent corners. Unsupported target geometry retains a conservative outer bound and cannot establish hidden content by subtraction.

Ordinary round corners admit both `round` and its documented computed equivalent `superellipse(1)` from [CSS corner shapes](https://drafts.csswg.org/css-borders-4/#corner-shape). Other or unparsed corner shapes remain outside the opaque-region proof.

These rules follow [CSS Backgrounds and Borders](https://www.w3.org/TR/css-backgrounds-3/), [CSS Color transparency](https://www.w3.org/TR/css-color-4/#transparency) and [CSSOM View](https://www.w3.org/TR/cssom-view/). They do not inspect pixels, sample points or infer opacity from a skin name.

## Snapshot readiness and revision

Before a completed restored sync establishes the initial exposure snapshot, queries return `{ ready: false, visible: false, revision: 0 }`. Existing degraded restoration success establishes a baseline; failed or superseded attempts do not. A later completed restoration can establish the first baseline. `pudlWindowsReady` retains its existing contract.

Once initialized, a coherent snapshot remains available while a subsequent restoration loads. During protected partial application, queries return `ready: false` and `visible: false` with the last snapshot revision. Lifecycle listeners must check `ready` rather than interpret this temporary unknown value as hidden content.

Outside protected application, a query recomputes and publishes the complete current exposure map before returning. Repeated measurements of the same availability, booleans and key-to-element membership keep the same revision. A changed map receives a monotonically increasing document-local revision. This revision identifies an exposure snapshot, not a layout, frame, command or content generation. Unknown and closed keys return false at the current initialized snapshot revision.

## Notifications

Each actual window dispatches the bubbling `pudl:window-visibility` event with `{ key, visible, revision }`. The initial completed snapshot establishes a baseline for every registered key, including false. Later delivery reports boolean changes and fresh rekey or replacement identities. Querying does not consume a pending notification and does not dispatch events.

PUDL publishes the complete snapshot before dispatch. A callback that changes geometry or identity invalidates the remaining tail; PUDL reconciles before further delivery. An old snapshot cannot subsequently announce true for a removed or rekeyed window. Visibility events describe retained windows only. Closing/removing a window emits no terminal visibility event and preserves the existing `pudl:window-close` notification and removal order. The next complete snapshot removes its membership and advances revision; a subsequent query returns ready and false for its old key. A replacement has a fresh element baseline. Hosts use visibility events to build or release content in retained windows and use `pudl:window-close` for terminal disposal.

Notifications are coalesced. Intermediate changes between delivery passes can be omitted, including a true-to-false-to-true sequence. Consumers should query after subscribing to obtain the current snapshot.

```js
document.addEventListener('pudl:window-visibility', event => {
  const current = pudlWindows.visibility(event.detail.key);
  if (current.ready && current.visible) resumeTranscript(event.detail.key);
});
const current = pudlWindows.visibility('chat');
if (current.ready && current.visible) resumeTranscript('chat');
```

## Scheduling and cost

Managed geometry and identity changes, built-in move/resize, fitting, viewport changes, relevant clipping-ancestor scroll and geometry observations schedule coalesced work. PUDL does not poll, debounce with timers or continuously request animation frames. Once geometry settles, no visibility work runs until an input changes or a consumer queries.

Delivery rechecks the complete map after a callback because a callback can grow a content-sized window before resize observation runs. Initial delivery cost therefore includes a complete measurement per delivered baseline. The focused workload records that finite cost separately from idle and mark-update measurements.

Within one synchronous measurement pass, each geometry node shares its computed style values and rectangles. Those cached values expire on every pass exit, including exceptions, before another query or notification callback. The complete post-callback recheck remains in place. The fixed 38-window regression requires at least 75% fewer delivery geometry reads than the retained uncached count of 12,160; elapsed times are instrumented observations rather than user-visible timing guarantees.

Inner content scrolling, streamed transcript child mutations and marks, counts or status changes do not independently request a complete geometry pass. Geometry-bearing nodes and ancestors are observed without treating every descendant mutation as geometry invalidation. A query reads current DOM geometry; neither readiness nor notification claims that arbitrary browser layout has permanently settled.

Resize observation reports size changes. It does not report arbitrary position-only movement caused by unrelated host layout or stylesheet changes. Such movement has automatic notification coverage only when it also changes an observed ancestor attribute, geometry size, relevant scroll position or viewport input. PUDL has no general host refresh method in this contract. Hosts requiring notifications for otherwise unobservable position changes need an additional agreed input capability; PUDL does not infer those changes through polling or transcript mutation observation.
