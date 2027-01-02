# The PUDL contract

This document lists everything a project may rely on in PUDL. From 1.0 on, nothing listed here changes except in a new major version, and anything not listed is internal and may change in any release. The README explains how to use each part; this document says what is promised.

The [menu-bar conventions](MENU-BARS.md) describe command placement and ownership. The [0.40.0 migration guide](MENU-BAR-MIGRATION.md) explains the identifiers, contribution limits, and generated-menu changes supported by the API below.

The [shared editing menu contract](EDIT-MENUS.md) describes the candidate 0.109.0 text clipboard transport, explicit editor ownership and selection-safe generic editing. Acceptance is pending independent source and hosted review.

The [remote option contract](REMOTE-OPTIONS.md) documents the candidate 0.109.0 pudlCombo.beginOptions(select) and replaceOptions(select,ticket,options,{open:true}) lifecycle for asynchronous searchable selects.

Candidate 0.109.0 disabled-reason presentation accepts data-menubar-reasons="tooltip" on a bar, data-menu-reasons="tooltip" on a source list/row, and reasons:'tooltip' in applet menu/title/item descriptors or pudlMenu.openAt options. The alternative inline preserves the default visible reason. Descendants inherit the closest policy and may override it. Tooltip reasons retain title and a valid aria-describedby target; explicit detail remains visible. Context-menu refresh preserves that policy and description binding. Commands converted through pudlCommands.menuRows retain reasons.

Candidate 0.109.0 markup commands use data-shortcut-bind="false" to show a key without binding it. Applet descriptors use bind:false. Reservation checks still apply to bound shortcuts. Closed menu titles and submenu invokers clear aria-expanded, and wide nested flyouts retain unaffected ancestors while Left closes only the inner branch; narrow menus keep Back navigation.

The [responsive workspace contract and adoption guide](RESPONSIVE-WORKSPACES.md) defines narrow placement, compact chrome, menu overflow, splitter tracks, and mounted single-pane presentation introduced in 0.41.0.

The [shared dock contract](SHARED-DOCKS.md) defines the opt-in tabs, responsive icon rails and required windows introduced in 0.55.0, and the shared top and bottom docks, collapsed strips and tab order added in 0.57.0.

## Promises

- **Versions.** PUDL follows semantic versioning from 1.0. A patch release fixes behaviour without changing the contract. A minor release adds to the contract without changing or removing anything in it. A major release may change or remove what is listed here, and its changelog says what a project must do.
- **Deprecation.** When a name is replaced, the old name keeps working until the next major release, and the changelog and the README's "Names that changed" say so. The names already replaced are listed at the end of this document.
- **Releases.** A release is a tag, `v<version>`, and its files never change once pushed. A project copies the contents of `dist/` from a tag, or loads them from jsDelivr at the tag with integrity hashes.
- **Browsers.** PUDL supports browsers from 2024 on: Chromium 120, Firefox 128 and Safari 17.4 and later, the versions that support popovers, `:has()`, container queries, `color-mix()`, `:dir()` and the other features PUDL uses. Every release is tested in Chromium, Firefox and WebKit. `pudl-dialog.js` supplies the dialog command buttons, which are newer than that floor.
- **No state of its own.** PUDL keeps state only in the URL and, for the reader's theme and skin, in local storage under the keys `pudl-theme` and `pudl-skin`. Everything else a project wants remembered, it stores itself, from the events below.

## Files

Everything is in `dist/`. `pudl.css` and its `fonts/` are the language; everything else is optional, and each optional script works without the others except where noted.

| File | Needs | Provides |
|---|---|---|
| `pudl.css`, `fonts/` | | Tokens and every component's appearance |
| `pudl-theme.js` | loaded in `<head>` before `pudl.css` | The reader's theme, applied before the first paint |
| `pudl-windows.css`, `pudl-windows.js` | `pudl.css` | Floating windows |
| `pudl-start.js` | `pudl.css`, `pudl-split.js` | Searchable Start catalogs with category lists, mixed links and commands, keyboard navigation and host-owned state |
| `pudl-launcher.js` | `pudl.css`, `pudl-split.js`, `pudl-start.js` | Host launcher popup/sidebar presentation, pin intent, placement, size and focus; optional menu-bar integration (0.99.0) |
| `pudl-menu.js` | `pudl.css` | Menu placement, arrow keys, filtering, keys that summon menus; context menus, popover placement and focus, split buttons' menus (0.74.0) |
| `pudl-date.js` | `pudl.css` | Date and time fields with PUDL's calendar and time list (0.74.0) |
| `pudl-listbox.js` | `pudl.css` | List boxes (0.74.0), and rich list boxes (0.97.0) |
| `pudl-reorder.js` | `pudl.css` | Lists a reader puts in order (0.97.0) |
| `pudl-fields.js` | `pudl.css` | Meters' bands and marks, sliders' fill and output, number fields, password fields, and pictures that fail in figures and avatars (0.74.0) |
| `pudl-applets.js` | | The applet runtime; works with or without windows |
| `pudl-regions.js` | | Swapping regions on navigation |
| `pudl-md.js` | `pudl.css` | Resizing the master-detail sidebar |
| `pudl-dialog.js` | | Dialog command buttons for browsers that lack them |
| `pudl-toast.js` | `pudl.css` | Toasts and dismissing notices |
| `pudl-tabs.js` | `pudl.css` | Tabs within a page |
| `pudl-toolbar.js` | `pudl.css`, `pudl-menu.js` | Toolbars' keys, folding toolbars, command bars and ribbons (folding released in 0.78.0) |
| `pudl-combo.js` | `pudl.css` | Combo boxes and searchable selects |
| `pudl-tooltip.js` | `pudl.css` | Tooltips on glyph-only controls |
| `pudl-tree.js` | `pudl.css` | Trees |
| `pudl-annotations.js` | `pudl.css` | Scoped selection action bars and aligned margin notes (0.85.0) |
| `pudl-native.js` | `pudl.css`, `pudl-menu.js` | Native host-supplied full-screen topbar window controls (0.86.0) |
| `pudl-grid.js` | `pudl.css` | Tables whose rows are choices |
| `pudl-hljs.css` | `pudl.css` | highlight.js classes coloured from the syntax tokens |
| `pudl-code.js` | `pudl.css` | Copy and Download on code blocks |
| `pudl-split.js` | `pudl.css` | Splitters between two panes |
| `pudl-menubar.js` | `pudl.css`, `pudl-menu.js`; uses `pudl-windows.js` and `pudl-applets.js` when present | An application's menu bar in its topbar |
| `pudl-fonts-full.css` | `pudl.css` and `fonts/`, loaded after `pudl.css` and before a theme | Text in the whole of Inter, as the family "Inter Full": every weight, the optical-size axis and every OpenType feature |
| `pudl-fonts-system.css` | `pudl.css`, loaded after it and before a theme | Text in the platform's own interface face, with no font downloaded |
| `min/name.js`, `min/name.css` | what its source needs, with `min/` beside `fonts/` and `vendor/` | Each script and stylesheet minified, under its own name, with a source map; it behaves as its source does, and a script loads the scripts it loads from its own folder (0.73.0; from 0.70.0 to 0.72.0 the copies were `name.min.js` and `name.min.css` beside their sources) |
| `pudl-palettes.json` | | The [companion palettes](#companion-palettes) a host can offer |
| `pudl-components.json` | | The components, their templates, the grammar of their parts, variants and states, for tools; [described here](COMPONENTS.md). It agrees with the component table below. Until 1.0 its fields may change in a minor release. |

## Tokens

**A theme may set these**, on `:root` and on `[data-theme="dark"]`, within the rules in the README's "What a project may change":

- Page and text: `--bg`, `--surface`, `--surface-alt`, `--text`, `--text-muted`, `--border`
- Accent and status: `--accent`, `--accent-hover`, `--on-accent`, `--warn`, `--danger`, `--danger-hover`, `--positive`
- Lighting: `--light`, `--shade`, `--lit`, `--depth`
- Topbar: `--tb-bg`, `--tb-fg`, `--tb-link-hover`
- Syntax: `--syntax-keyword`, `--syntax-string`, `--syntax-number`, `--syntax-comment`, `--syntax-name`, `--syntax-tag`, `--syntax-attr`, `--syntax-heading`, `--syntax-link`, `--syntax-error`, each reaching 4.5:1 on `--surface`, `--surface-alt` and `--input-bg`
- Categories (0.91.0): `--category-1` to `--category-8`, in assignment order, for marks that tell things apart without a state, each reaching 3:1 on `--bg`, `--surface` and `--input-bg`; a theme that changes those surfaces or the lighting sets all eight; `CanvasText` in forced colours
- Fonts: `--font`, `--font-display`, `--mono`
- Adjustments with defaults derived from the above: `--dialog-bg`, `--section-current-bg`, `--win-active-bg`, `--win-active-fg`, `--win-active-border`, `--win-active-shadow`, `--win-head-docked`
- Layout: `--md-sidebar-w` and `--md-sidebar-min` on a `.md-layout`

**A project may read these** in its own styles but does not set them: the type scale `--text-2xs` to `--text-3xl`; the spacing grid `--space-1` to `--space-6`; `--radius`, `--radius-sm`, `--radius-xs`, `--radius-pill`; the surface treatments `--input-bg`, `--input-border`, `--raise-top`, `--raise-grad`, `--raise-grad-hover`, `--raise-active-bg`, `--raise-border`, `--raise-border-hover`, `--raise-shadow`, `--raise-active-shadow`, `--entry-shadow`, `--recess-bg`, `--recess-shadow`, `--shadow-card`, `--shadow-dialog`, `--backdrop`, `--focus-ring` and `--focus-ring-danger`; and the glyphs `--glyph-account`, `--glyph-app`, `--glyph-arrow-down`, `--glyph-arrow-up`, `--glyph-back`, `--glyph-board`, `--glyph-bold`, `--glyph-branch`, `--glyph-caret`, `--glyph-check`, `--glyph-chevron`, `--glyph-circle`, `--glyph-clip`, `--glyph-close`, `--glyph-close-all`, `--glyph-code`, `--glyph-colour`, `--glyph-comments`, `--glyph-commit`, `--glyph-compare`, `--glyph-copy`, `--glyph-diamond`, `--glyph-dock`, `--glyph-document`, `--glyph-download`, `--glyph-empty`, `--glyph-eye`, `--glyph-eye-off`, `--glyph-file`, `--glyph-flag`, `--glyph-folder`, `--glyph-fork`, `--glyph-forward`, `--glyph-gear`, `--glyph-grip`, `--glyph-history`, `--glyph-home`, `--glyph-image`, `--glyph-inbox`, `--glyph-info`, `--glyph-italic`, `--glyph-link`, `--glyph-list`, `--glyph-list-numbered`, `--glyph-maximize`, `--glyph-menu`, `--glyph-merge`, `--glyph-minimize`, `--glyph-minimize-all`, `--glyph-minus`, `--glyph-more`, `--glyph-move`, `--glyph-new-window`, `--glyph-open`, `--glyph-panel`, `--glyph-paragraph`, `--glyph-pause`, `--glyph-pencil`, `--glyph-pencil-off`, `--glyph-pin`, `--glyph-play`, `--glyph-plus`, `--glyph-quote`, `--glyph-reload`, `--glyph-restore`, `--glyph-restore-all`, `--glyph-ribbon`, `--glyph-ring`, `--glyph-script`, `--glyph-search`, `--glyph-shield`, `--glyph-slash`, `--glyph-sort`, `--glyph-sort-down`, `--glyph-sort-up`, `--glyph-square`, `--glyph-stash`, `--glyph-stop`, `--glyph-strike`, `--glyph-table`, `--glyph-tag`, `--glyph-terminal`, `--glyph-theme`, `--glyph-tick`, `--glyph-ticket`, `--glyph-triangle`, `--glyph-underline`, `--glyph-undock`, `--glyph-upload`, `--glyph-warning`, `--glyph-window` and `--glyph-working`, which are SVG masks to be filled with a colour. `--glyph-working` has shipped since 0.95.1, and `--glyph-play` and `--glyph-pause` since 0.96.0; they were left out of this list until 0.96.3. Drawing a project's own control from these tokens keeps it in the grammar.

Every other custom property is internal.

### Control relief

Every control that can be pressed has the same depth, in light and dark, in every skin and palette. A raised face has a bright upper bevel, shades towards its foot and casts a shadow. A pushed face is darker, shadowed from above, and has a fine reflection along its foot. A filled primary button keeps its accent fill when pressed or latched, so that its label stays readable, and shows the state by its inner shadow. The state is shown by depth and needs no added accent mark.

| Part | How it is drawn |
|---|---|
| Buttons, segments, toggles, menu and toolbar groups, window buttons | Raised, and pushed while pressed or chosen |
| Unchosen tabs | Upper bevel and shaded foot, with no cast shadow, since they stand on a line |
| Chosen connected tab | Flat and joined to its pane |
| Inputs, checkboxes and tracks | Sunken |
| Content | Flat |

A skin keeps its own finish. The soft skins lay the shared relief over their own faces and edges. Bevel and Ink have flat faces with a bevel, and their raised and pushed fills differ strongly. Bevel adds the shared relief to its hard edges. Ink draws hard edges that reverse when pushed, and casts a hard offset shadow only while raised. The relief follows `--light`, `--shade`, `--lit` and `--depth`: `--lit` sets the strength of raised faces, highlights and reflections, and `--depth` that of cast and inner shadows and pushed fills. A project gets the relief from `--raise-grad`, `--raise-shadow` and `--raise-active-shadow`.

## Components

Selection actions and margin notes have additional geometry and lifecycle rules in [ANNOTATIONS.md](ANNOTATIONS.md).

Each row is a component, the markup it expects and the attributes that carry its state. "Aria-current" means any `aria-current` value but `"false"`.

| Component | Markup | State |
|---|---|---|
| Native window controls | Generated app menu and three native action buttons in `.topbar`, attached through `pudlNative.attach` | Host-reported full screen, active state and action capabilities; see [NATIVE-WINDOWS.md](NATIVE-WINDOWS.md) |
| Selection actions | Content with `data-selection-actions="bar-id"`; sibling `.selection-actions` with that ID and `button[data-selection-action]` controls | `hidden` on the offer; `pudl:selection-action` carries action, cloned Range, text and button |
| Margin notes | `.noted` holding `.noted-body` and `.margin-note[data-note-for]` siblings; notes link to element IDs in the body | generated `data-notes-beside`, `.note-marker` and `.note-back`; application may supply Range anchors |
| Topbar | `header.topbar` holding `a.brand`, optionally `nav.topbar-tabs` of `a` (with `--section-current-bg` for what lies below), `.topbar-chrome` with `a.topbar-pill` (optionally a `.glyph` and a `.topbar-pill-label`, shown as the glyph alone on a phone), `button.theme-toggle`; a menu button may hold its words in `.menu-btn-label`, cut short on a phone | `aria-current` on the pill or tab for the current page |
| Status area | `nav.status-area`, last in `.topbar-chrome`, of `.status-item` links or buttons, each holding a `.glyph` or an `img`, or `.glyph.status-picture` with `--glyph-account` for an account with no picture, then optionally a `.badge` with its status class and words in a `span`; beside a menu bar it is drawn as the menu bar's groups | a `.badge` that is empty or `hidden` is not shown; the item's `aria-label` says what the badge means |
| Section tabs | `nav.app-section-bar` of `a.section-tab` | aria-current on the current tab: `"page"` for the section's page, `"true"` for a page inside it |
| Buttons | `.btn`, with `.btn-primary`, `.btn-danger`, `.btn-sm`, `.disclosure` (with `aria-expanded`, the chevron after its words); `.icon-btn`, with `.danger`; `.link` and `.link-muted` on a button or link | `disabled`; `aria-pressed="true"` latches a `.btn` |
| Form fields | `.form-group` holding `label.form-label`, `.form-input`, `span.form-select-wrap` holding `.form-select` (a `.form-select` alone keeps the browser's drawing), or `.form-textarea`, `.form-help`, `.form-error`; `.form-fieldset` with a `legend`; `.form-options`, with `.inline`; `label.check`; `input.form-file`; a combo box, `span.combo` holding an `input.form-input[list]` and its `datalist`, its options' `data-combo-keys`, with `data-combo-src` and `data-combo-complete`; a searchable select, `select.form-select[data-combo]` (0.72.0) | `required`, `aria-invalid="true"`, `aria-describedby`, `readonly`, `disabled` |
| Switch | `button.switch[role="switch"]` holding `.switch-track` holding `.switch-thumb`, then the label | `aria-checked` |
| Segmented control | `.seg`, with `.pill`, `.sm`, of `button` or `a`; with `data-seg-menu` and an `aria-label`, a pop-up `.seg-menu` beside it on a phone | `aria-pressed`, `aria-checked` or aria-current |
| Badges and chips | `.badge`, with `.warn`, `.danger`, `.positive`, `.accent`, or with `data-state` of `working`, `waiting`, `stuck` or `idle` (0.96.4), which gives it the execution state's static glyph and colour, the same ones the window system draws, with the words inside the host's; `.chip`; `.filter-chip` holding `.filter-chip-kind` and `.filter-chip-x` | a taskbar stack's rows draw their state with the same badge at the row's end, in a column whose width does not change with the state |
| Card | `.card` holding `.card-title`, `.card-subtitle`, `.card-desc`, or structured `.card-head`, `.card-body` and `.card-actions` (with `.push-end` on a foot control or `form`) | |
| Layout | `.vstack`, `.hstack` (with `.align-center`, `.align-end`, `.align-baseline`; `.push-end` on a component), `.auto-grid` (with `--grid-min`, default 224px; `.span-all` on a component), `.page-grid-wrap` holding `.page-grid` (with `--page-grid-max`, default `72rem`; `.page-grid-main`, `.page-grid-side`, `.span-all`); `.gap-0` to `.gap-6` on any of them | |
| Settings panel | `.settings-panel` holding `.card`s, each with its controls, a `.settings-actions` row of buttons and optionally a `p.settings-status[role="status"]`, which takes no room while empty | |
| Key/value table | `table.kv-table` of `th` and `td` rows | |
| Data table | `.data-table-wrap` holding `table.data-table`, with `.stack`; `th[aria-sort]` holding `a` or `button`; `.num`; `.data-table-check`; `tr.data-table-empty`; `td[data-label]` | `aria-sort`; `aria-selected="true"` in a grid, or a checked `.data-table-check` checkbox |
| Notices | `.notice`, with `.positive`, `.warn`, `.danger`, holding `.notice-content` with `.notice-title`, `.notice-body`, `.notice-actions`, and `button.notice-close` | `hidden` once dismissed |
| Diffs | `section.diff` with `data-diff-layout="inline"` or `"split"` (a `.diff-sides` of two `.diff-side[role=region]`), an optional `p.diff-summary`, `.diff-hunk` groups headed by `.diff-hunk-head` (`code` range, place, `.diff-hunk-actions`), `.diff-line[data-diff="same\|add\|del\|pad"]` holding `.diff-no` (two inline, one per side), `.diff-sign`, an optional `label.diff-choose` with a checkbox, and `code.diff-text` with `ins.diff-word` / `del.diff-word`; `.diff-fold` for folded lines | `role="insertion"` / `"deletion"` with a visually hidden "Added" / "Removed" in the sign; `aria-hidden` on `pad`; `data-diff-choose` on the diff makes lines 24px tall. Tokens `--diff-add`, `--diff-del`, `--diff-add-bg`, `--diff-del-bg` (0.93.0). No script: next/previous change, choosing with the keyboard and the actions are the application's, by `08-components/diffs.md` |
| Toasts | `.toast-region` holding `.toast`, with `.positive`, `.warn`, `.danger`, holding `p.toast-text`, optionally one `.btn.btn-sm.toast-action` (a button with `data-command`, or a link), and `button.toast-close`; a `.toast`, usually `hidden`, in a window's content or in regions swapped in moves into the region, shown and announced | `data-toast-ms`, `data-toast-sticky`; a toast with an action never leaves by itself, and pressing the action runs it and dismisses the toast (0.90.0) |
| Tabs within a page | `.tabs` holding `.tablist[role=tablist]` of `[role=tab][aria-controls]`, then `[role=tabpanel]` panels; in a dialog, and as the whole of a `.win-body`, they keep the size of their largest panel and reach the edges (0.71.0); `data-tabs-size="largest"` or `"each"` chooses | `aria-selected` |
| Empty and loading | `.empty-state` holding `.empty-state-title`, `.empty-state-body`, `.empty-state-actions`; `.loading[role=status]` holding `.spinner` | |
| Pagination | `nav.pagination` holding `.pagination-summary`, `a.page-link` (with `rel="prev"` or `rel="next"`), `.page-gap` | aria-current `"page"`; `aria-disabled="true"` |
| Dialog | `dialog.dialog` holding `.dialog-title`, `.dialog-body`, `.dialog-actions`; opened by a button with `command="show-modal"` and `commandfor`; head and actions pinned unless `data-dialog-pin="none"` (0.74.0) | `open` |
| Popover | `.popover[popover]`, with `.pointer`, opened by a button with `popovertarget`; optional `.popover-head` holding `.popover-title` and `.popover-close`, and `.popover-actions` (0.74.0) | `role="dialog"` with a name |
| Split button | `.split-btn` holding a `.btn` and a `.menu` whose `.menu-btn` holds only the caret (0.74.0) | an `aria-label` on the menu button |
| Toolbar | `.toolbar[role=toolbar]` of `.toolbar-group[role=group]`s; a control's words in `.toolbar-words` | an `aria-label` on the toolbar and each group |
| Folding toolbar | a `.toolbar` with `data-toolbar-fold`, its groups with `data-toolbar-group`, `data-toolbar-glyph`, `data-toolbar-priority`, `data-toolbar-end`, `data-toolbar-keep`; `data-toolbar-captions="none"` on the toolbar, `data-toolbar-glyph-only` on a control (0.78.0) | a name for every group |
| Command bar | a folding toolbar whose first group has `data-toolbar-menus` and holds a `.menubar-menu` of a `.menubar-glyph` and `.menu`s, each a `.menubar-title.menu-btn` and its `.menu-panel` (0.78.0) | |
| Ribbon | `.ribbon` holding a `.tablist` of `[role=tab][aria-controls]` and the folding `.toolbar`s they control; the script adds `.ribbon-bar`, `.ribbon-toggle` and `.ribbon-menus` (0.78.0) | an `id` to remember its folding, an `aria-label` on the tab list |
| Taskbar | `.win-bar` holding a `nav.win-dock[data-win-dock]`, the page's own buttons on either side, an optional `.status-area` as its tray, and `a.icon-btn` links with `data-win-back`, `data-win-restore` and `data-win-close-all`, empty for PUDL's glyphs or holding a `.glyph`, `svg` or `img` (0.79.0) | an `aria-label` on the dock and each icon link |
| Taskbar ordering | `data-win-taskbar-reorder` on the window layer enables pointer, keyboard and menu moves plus the generated Arrange taskbar button/popover; see [TASKBAR-ORDER.md](TASKBAR-ORDER.md) | existing dock labels; PUDL supplies move announcements |
| Persistent taskbar pins | Registered destinations, explicit `data-win-destination` root associations, shared pin actions and host-owned preferences; see [TASKBAR-PINS.md](TASKBAR-PINS.md) | dormant destinations retain their entry; running destinations use existing window marks and stacks |
| Taskbar stacks | `data-win-taskbar-stacks="always"` groups root windows; the host sets membership and the expanded group; see [TASKBAR-STACKS.md](TASKBAR-STACKS.md) | named stack buttons, nonmodal window lists and separate Close controls |
| Stepper | `ol.stepper`, with `.vertical`, of `li`, a done one `.done` holding an `a`, the current one `aria-current="step"` (0.74.0) | `aria-label` on the list |
| Progress bar | `progress.progress`, in a `.progress-row` with `.progress-label` and `.progress-value` (0.74.0) | `value`, `max`; none for busy |
| Meter | `meter.meter`, with `.marks`, in a `.meter-row` with `.meter-label` and `.meter-value` (0.74.0) | `min`, `max`, `low`, `high`, `optimum`, `value`; `data-band` set by the script |
| Slider | `input.form-range[type=range]`, in a `.range-row` with an `output[for]` (0.74.0) | `min`, `max`, `step`, `disabled` |
| Number field | `span.number-field` holding `input.form-input[type=number]` (0.74.0) | `min`, `max`, `step`, `required`, `disabled`, `readonly` |
| Password field | `span.password-field` holding `input.form-input[type=password]`, with `data-password-toggle="glyph"` (0.74.0) | `aria-pressed` on the key |
| Figure | `figure.figure` holding `img[width][height][alt]` and `figcaption`, with `.caption-over`, `.plain`, `.contain` (0.74.0) | `data-broken` set by the script |
| Avatar | `.avatar[role=img][aria-label]` with `.sm`, `.lg`, `.xl`, `.tint`, holding initials or `img[alt=""]`; `.avatar-wrap` with `.avatar-status[data-status]` (0.74.0) | `data-status` `online`, `away`, `busy`, `offline` |
| List box | `select.form-select[data-listbox]` with `multiple` or a `size` above 1 (0.74.0) | `required`, `disabled` |
| Rich list box | `div.listbox[data-listbox]`, `"multiple"` or `"single"`, holding `.listbox-row` elements with `data-value`, each holding a `.listbox-title`, optionally a `.listbox-detail` and a `.badge`; `.listbox-group` headings between them, each heading and its rows wrapped in a `div.listbox-section` group as the list is taken in unless already (0.97.0) | `aria-selected="true"` on a chosen row; `data-disabled` on a row or the list; `hidden` on a row or section takes it out of every key and keeps its choice, and a section whose rows are all hidden hides; `data-listbox-rows`, the rows tall it stands, 6 unless set; `data-listbox-for`, the id of a form field that takes the choice |
| Reorderable list | any element marked `data-reorder`, whose child elements are its items; `data-reorder-id` and `data-reorder-label` on an item, `data-reorder-fixed` on one that keeps its place, `data-reorder-grip` on an element of an item that holds its grip (0.97.0) | `data-reorder="on"` or `"off"`, the mode; `data-reorder-active`, `x` or `y`, set by the script while on, under which the host hides what it wants; `data-reorder-done`, the id of a control that ends the mode; `data-reorder-axis`, `x` or `y`, where the layout does not say; `data-reorder-text-grip`, `-moved`, `-keys`, `-list` and `-item`, its words. Each movable item gains a `button.reorder-grip`; a drop mark is `data-drop-target` on the item it will land before, or on the list |
| Token field | `span.combo[data-combo-tokens]` with `data-combo-separator` and `data-combo-max`, holding the combo box's input and datalist (0.74.0) | `required`, `disabled` |
| Date and time fields | `input[type=date][data-date]`, `input[type=time][data-date]`, with `data-date-style` and `data-time-list` (0.74.0), and optional `data-date-echo="off"` | `min`, `max`, `step`, `required`, `disabled`, `readonly` |
| Start | `.start-menu.menu-panel[data-start]`, optional `[popover]`, with a search form, item list, category list and native `.split` divider | `data-start-side="left"` or `"right"`; [complete markup and API contract](proposals/start-control.md) |
| Host launcher | A Start catalog enhanced with `pudlLauncher.enhance`, a first split pane and an invoker; optional `data-launcher-pin`, `data-launcher-close` and Size settings hooks | [Presentation, pinning and lifecycle contract](LAUNCHER.md) (0.99.0) |
| Menu | `.menu` holding `.menu-btn[popovertarget]` and `.menu-panel[popover]`, whose content is `.md-section-label`, `.md-row` with `.md-item`, `.menu-sep`, `button.menu-action` (with `.danger`), `label.check.menu-check` holding a checkbox, an `.md-filter` and a `.menu-empty`; for forms in a folding toolbar's menu, see [BUILDING-SCREENS.md](BUILDING-SCREENS.md#toolbars-and-commands) | `data-menu-key`, `data-menu-empty`; `data-filter-menu` on a panel with an id makes a filter menu: a box belonging to a form sends it on change, and after the region swap that causes the panel opens again with focus on that box |
| Master-detail | `.md-layout` holding `.md-toolbar` (with `.md-site-tools`), `.md-chips`, `.md-body` holding `.md-sidebar`, `.md-resize`, `.md-detail[tabindex="0"]`; toolbar parts `.md-filter`, `.md-filter-group`, `.md-filter-go`, `.md-toolbar-spacer`, `.md-toolbar-cmds`, `.md-toolbar-sep`, `.md-chips-clear`; or the list's own parts at the head of the sidebar, a `.md-sidebar-head` first in `.md-sidebar` holding the filter (`.md-filter-group`, alone or in a `form`), a `.md-sidebar-tools` row of filter menus and `.md-chips-clear`, and `.md-chips` (0.82.0); list parts `.md-section-label`, `.md-row` holding `a.md-item` with any number of `.md-meta` lines, which wrap, `.md-grip`; `a.md-back` in the detail | `data-md-pane="detail"` or `"list"`; aria-current on a row's link |
| Windows | `.win-host` holding `.win-layer[data-win-layer][data-win-src]`; `section.win[data-win]` holding `header.win-head` with `.win-title` and `.win-chrome` of `.win-btn[data-win-action]`, then `.win-body`; `nav.win-dock[data-win-dock]`; a list row `.md-row-child[data-win-child]` | `data-win-mode`, `hidden` for minimised, the four `--win-` position properties, `.active` on the window in front; for a zone `--zone-x`, `--zone-y`, `--zone-w` and `--zone-h`, with `--zone-rule-e` and `--zone-rule-s` for its hairlines; for a docked window `data-win-edge` and `--win-dock-size`, and on the layer `--dock-top`, `--dock-bottom`, `--dock-left` and `--dock-right` |
| Title-bar status | `.win-statuses` directly in `.win-head`, after the title/detail and before `.win-chrome`, holding text spans `.win-status`, optionally `.strong` | Inherited foreground, transparent fill and currentColor outline; compacts before statuses truncate the title, and in vertical headers; full text remains in the generated Window status popover and window command. See [WINDOW-STATUS.md](WINDOW-STATUS.md). Applications own text and announcements. |
| Applets | an element with `data-applet`, and optionally `data-applet-page`, `data-applet-fit`, `data-applet-param` | `data-applet-state`; `data-applet-fit` |
| Regions | any element with `data-region` | `aria-busy` while replaced |
| Grid | `table.data-table[role="grid"]` whose rows each hold a link, the first being the row's address | `aria-selected` on rows |
| Tree | `ul.tree` of `li` holding `a`, then optionally a nested `ul` of the same; a host may set `--tree-indent` (default `var(--space-4)`), the step each nested level moves in by, and `--tree-row-pad-start` (default `6px`), the space before a row's toggle or glyph, on the tree (0.96.8) | `aria-expanded` on a node's link when it has children; `aria-current` on the current node's |
| Path bar | `nav.path` (with `.mono`) holding `ol` of `li`, each an `a` or, last, the current place with `aria-current`; each place has its whole name in `title`, since the bar keeps to one line (0.97.7), the leading places shrinking to an ellipsis and the bar scrolling, started at its end, when they still do not fit; `.wrap` wraps as before | `aria-current` |
| Glyph | `.glyph` with `--glyph` set to a glyph token, and `--glyph-size` | |
| Document tabs | `.tablist.doc-tabs[role="tablist"]` of `[role="tab"]` links or buttons, each holding its name, an optional `.doc-tab-dirty` with words for assistive technology, and an optional `.doc-tab-close[aria-hidden="true"]` | `aria-selected` |
| Code | `pre.code` for a block to read, with `tabindex="0"` when it may scroll; `.code-surface` for an editor's surface; `pre[data-code-actions]`, with `data-code-filename`, which `pudl-code.js` wraps in `.code-block` with a `.code-head` holding `.code-lang` and `.code-actions` | |
| Visually hidden | `.visually-hidden`, words for assistive technology alone | |
| Splitter | `.split` (with `.stacked`) holding `.split-pane`, `.split-handle`, `.split-pane`; the first pane's size in `--split-a` on the split, or the property the handle's `data-split-prop` names; `data-split-min`, `data-split-max`, `data-split-valuetext` on the handle | |
| Drop target | `.drop-zone` holding an optional `.drop-hint`; any element as a target | `data-drop-over` on a zone, `data-drop-target` on an item, set by the host while something is dragged over it |
| Numbers and time | `.num`, `time`, `data` in prose take tabular figures | |

The `hidden` attribute always hides, on any component, except `hidden="until-found"`.

## Attributes that scripts read

| Attribute | On | Read by | Meaning |
|---|---|---|---|
| `data-theme`, `data-theme-pref` | `<html>` | the stylesheet, a settings control | The theme in force, and the reader's preference |
| `data-palette` | `<html>` | a companion theme stylesheet | The host's choice of [companion palette](#companion-palettes) |
| `data-win-layer`, `data-win-src` | the window layer | `pudl-windows.js` | The layer, and where window markup comes from (`{key}`, or `#` for a template); fetched markup must be `text/html` from the page's origin; a numbered key `name-2` to `name-9` with no template of its own takes `name`'s, numbered |
| `data-win-default` | the window layer | `pudl-windows.js` | The keys of the windows an address naming no windows opens |
| `data-win-required` | the window layer | `pudl-windows.js` | Keys separated by spaces or commas; always opened, protected against closing, replacement and re-keying, and ordered first in shared docks |
| `data-win-dock-tabs`, `data-win-dock-rail-width` | the window layer | `pudl-windows.js` | Opt into shared side docks, with automatic icon rails at or below the given width, default 960 CSS pixels |
| `data-win-dock-splits` | a shared-dock window layer | `pudl-windows.js`, `pudl-windows.css` | Opt into independent tabbed panes along each dock's long axis; top and bottom require `data-win-dock-tabs="all"`. See [SHARED-DOCKS.md](SHARED-DOCKS.md#split-panes). |
| `data-win-resize-mode` | a window layer or window | `pudl-windows.js` | `outline` previews pointer resizing without reflowing window content until release; `live` is the default. A window overrides the layer for its frame and outer dock edge; shared pane and grid dividers use the layer. Escape or pointer cancellation discards an outline, and release commits one history entry. Keyboard resizing remains immediate. |
| `data-dock-pane`, `data-win-dock-pane`, `.win-dock-splitter`, `.win-dock-drop` | a shared dock strip, a window, a divider, a placement preview | `pudl-windows.js`, `pudl-windows.css` | Derived pane identity and geometry, accessible internal resizing and drag preview; generated presentation hooks, also available for server rendering |
| `data-win-glyph`, `data-win-attention`, `data-win-running`, `data-win-progress` | a window | `pudl-windows.js` | Glyph token suffix, positive integer attention count, legacy boolean Working mark, and percentage from 0 to 100; reflected in side tabs, rails and taskbar |
| `data-win-count`, `data-win-count-label` | a window | `pudl-windows.js` | Positive safe integer neutral count and optional localized accessible suffix; reflected in window selectors and summed in stack buttons, independently of attention. See [WINDOW-STATUS.md](WINDOW-STATUS.md#neutral-counts). |
| `data-win-group-detail` | a window | `pudl-windows.js` | The text the window's stack row detail may repeat; inside a stack a row whose `data-win-detail` equals it draws no detail, and its name and tooltip keep it (0.97.0) |
| `data-win-icon` | a window | `pudl-windows.js`, `pudl-windows.css`, `pudl-menubar.js` | The address of a picture, such as an applet's own icon, drawn at 16px in the glyph's place on the taskbar button, dock tab and rail, a stack's rows, the switcher and the menu bar's Window list (0.96.3). The glyph, or the default mark, stands in until it loads and after it fails; a changed, added or removed address is followed live without taking focus. A taskbar stack keeps its group glyph. `pudlWindows.iconOf(key)` gives the address a host should draw, or `''` |
| `data-identity-kind` | an authored `.glyph` | `pudl.css` | Optional case-sensitive `conversation`, `document`, `files` or `tools` identity ink (0.112.0). Missing/unknown values remain neutral. The attribute does not inherit, classify actions or change geometry. State and forced-colour fallback follow the [identity contract](IDENTITY-GLYPHS.md). |
| `data-win-identity-kind` | a window root | `pudl-windows.js`, `pudl.css` | Optional identity kind copied automatically to existing generated window glyphs, including live changes and removal (0.112.0). Aggregates use represented members or their destination descriptor as specified in the [identity contract](IDENTITY-GLYPHS.md). Host-authored title marks remain host-owned. |
| `data-win-params` | the window layer | `pudl-windows.js`, `pudl-regions.js` | Prefixes, space- or comma-separated, of the page's window-scoped parameters: `<prefix>.<key>` belongs to window `<key>`, travels with the windows through region swaps and history, follows the window when it is re-keyed, and is dropped when it closes; `p` is PUDL's and is ignored |
| `data-win-pane="off"` | the window layer | `pudl-windows.js` | Leave the master-detail layout's `data-md-pane` to the server |
| `data-win`, `data-win-parent`, `data-win-mode` | a window | `pudl-windows.js` | Its key, its parent's key, its starting mode |
| `data-win-href` | a window | `pudl-windows.js`, `pudl-menubar.js` | The host's crafted share URL; without it, Copy the link uses the title bar's page link; an empty or invalid value disables sharing |
| `data-win-open`, `data-win-replace` | a link | `pudl-windows.js` | Open that key's window, in place of this one |
| `data-win-menu` | the window layer | `pudl-windows.js` | Give every window a window menu |
| `data-win-size` | a window | `pudl-windows.js`, `pudl-windows.css`, `pudl-applets.js` | `content` for a window sized by its content, or `user`, the default |
| `data-win-narrow`, `data-win-narrow-width` | a window, the layer | `pudl-windows.js` | `maximized` opts a window into restricted presentation at or below the layer width in CSS pixels, default 640; the URL placement is preserved; content-sized windows ignore the option |
| `data-win-chrome` | a window | `pudl-windows.js`, `pudl-windows.css` | `compact` retains the title and menu and hides secondary chrome; `--win-button-size` and `--win-glyph-size` set independent sizes |
| `data-toolbar-stage` | a folding toolbar's group | `pudl.css` | Set by `pudl-toolbar.js`: 1 to 5, how far the group has folded |
| `data-ribbon-folded` | a `.ribbon` | `pudl.css`, `pudl-toolbar.js` | Present while the ribbon is folded into menus; an author may set it for the first visit, before the reader has chosen |
| `data-ribbon-toggle-text` | a `.ribbon` | `pudl-toolbar.js` | The words of Show as ribbon |
| `data-split-pane` | a `.split` | `pudl-split.js`, `pudl.css` | `first` or `second` shows one mounted pane and preserves the split value; removal restores split presentation; `--split-target-size` and `--split-rule-size` set track and line sizes |
| `data-win-min`, `data-win-max` | a window | `pudl-windows.js` | Its smallest and largest width and height, `w,h` in pixels |
| `data-win-action` | a window button | `pudl-windows.js` | `menu`, `page`, `minimize`, `maximize`, `dock` or `close` |
| `data-menubar`, `data-menubar-source`, `data-menubar-if`, `data-menubar-key`, `data-menubar-text-*` | the menu bar, its hidden source list, a title, the bar, the bar | `pudl-menubar.js` | The menu bar; the host menu as nested lists; `windows` to show a title only on a page of windows; the jump key, `m` unless set, none if empty; the bar's own words (`menu`, `back`, `page`, `copy-link`, `print`, `close`, `actions`, `active-window`, `minimize-all`, `restore-all`, `close-all`, `open-windows`) |
| `data-menubar-id` | a source-list title | `pudl-menubar.js` | Stable site menu ID; standard IDs are `site`, `go`, `applets`, `view`, `window`, and `help`. The first title is always the identity; standard menus are ordered, and duplicate IDs are rejected. Empty slots appear when populated. |
| `data-menubar-launcher-label` | the menu bar | `pudl-menubar.js` | Localized folded launcher action label, default `Open launcher`, with the shared app glyph. Expanded identity retains the host name and logo. |
| `data-menubar-launcher` | the menu bar | `pudl-menubar.js` | The ID of a launcher panel replacing the host identity menu. In menu mode its title and hamburger open that panel; in active wide ribbon mode its title selects the product row and the hamburger remains an opener. The collapsed bar includes a launcher command. Other host and application menus retain their normal behavior. Available in 0.99.0; ribbon roles extend this in 0.110.0. |
| `data-menubar-launcher-actions`, `data-menubar-text-launcher` | a retained hidden direct-child list inside the menubar, the menubar | `pudl-menubar.js` | Optional normal menu-list rows appended after the generated Launcher ribbon command; localized caption for that command, default Launcher. The first direct-child action list is used, with a warning for extras. These rows add no global shortcut bindings. See [LAUNCHER.md](LAUNCHER.md#launcher-ribbon-row) (0.110.0). |
| `data-menubar-windows` | a title with ID `window` | `pudl-menubar.js` | Append generated active-window layout commands, bulk actions, and the open-window list, using the window module's capabilities. |
| `data-shortcut` | a link or button in a menu bar's list | `pudl-menubar.js` | Its command's shortcut, as `Mod+Shift+L` |
| `data-page-menu` | a hidden `nav` in an article | `pudl-menubar.js` | The article's front menu, as nested lists of links |
| `data-page-print` | the article's `nav[data-page-menu]` | `pudl-menubar.js` | Offer Print in the article's own menu, which a host does once its printed article is worth having |
| `data-menubar-pins` | a hidden list in the menu bar | `pudl-menubar.js` | The pins group, between the host menu and the front menu: its first item the Pins menu of the host's commands, each later item a pin, a link whose content is its icon and title. The bar redraws when the list changes. Adds `pins` and `items` to the bar's own words. |
| `data-applet-text-commands`, `-no-commands` | an applet mount outside a window | `pudl-applets.js` | The label of its Commands button, and the text of an empty menu |
| `data-win-dock`, `data-win-tab`, `data-win-back`, `data-win-restore` | the dock, a dock tab or row, a minimise-all or back link, a restore-all link | `pudl-windows.js` | The script keeps the last two's `href` current and marks them `aria-disabled` when they would change nothing |
| `data-win-close-all` | a link | `pudl-windows.js`, `pudl-windows.css` | Closes every window the reader may close, each as its own Close would; its `href` and `aria-disabled` are kept current (0.79.0, stable in 0.80.0) |
| `data-win-tab-menu` | the layer or the dock | `pudl-windows.js` | `off` turns off a dock tab's right-click window menu (0.79.0) |
| `data-win-bar-edge`, `data-win-bar-menu` | a `.win-bar` | `pudl-windows.css`, `pudl-windows.js` | `top` for a taskbar above the window area; `off` turns off the bar's own right-click menu (0.79.0, stable in 0.80.0) |
| `data-win-taskbar-reorder` | the window layer | `pudl-windows.js` | Boolean opt-in for taskbar editing; independent canonical `state().taskbarOrder` of root keys, serialized as `tb.order`; does not change activation, MRU or dock pane order |
| `data-win-bar-compact`, `data-win-tab-over`, `.win-bar-more` | a `.win-bar`, a dock button, a button after the dock | `pudl-windows.js`, `pudl-windows.css` | Set by the script as the bar runs short of room: the tray shows glyphs alone; the button has left the dock; the More button that lists those that left (0.81.2) |
| `data-win-bar-glyphs`, `.win-bar-label`, `data-win-bar-items` | a taskbar, authored button words, an optional direct child containing the managed dock and authored buttons | `pudl-windows.js`, `pudl-windows.css` | Working-source follow-up: automatic entry-label folding before overflow, content-sized glyph buttons and a common row height. The optional items wrapper permits a composed section; it must contain one managed dock. Names, tooltips, current state and More-menu access survive folding. These additions are available in 0.104.0. |
| `data-win-text-more-windows`, `data-win-text-more-windows-name` | the layer | `pudl-windows.js` | The More button's words, `{n} more`, and its name, `{n} more windows` (0.81.2) |
| `.win-dock-more`, `data-win-text-dock-more` | a shared dock strip's More button, the layer | `pudl-windows.js`, `pudl-windows.css` | A strip first measures without More, folds unselected glyph/picture labels, then folds the selected glyph/picture label if needed. Iconless names and visible counts/state remain. Remaining overflow enables the raised More button at the strip's end, before the pin button, named `More tabs` with the hidden-tab count from `data-win-text-dock-more`. Its menu lists hidden tabs in strip order with each window's picture or glyph, title and state mark. Selecting one scrolls it into view against the final geometry; an extremely narrow strip can retain partial horizontal clipping. A tab's own menu button shows only while the whole tab is inside the strip |
| `data-menubar-composition="application"` | the menu bar | `pudl-menubar.js` | Opts into one application group. The active content's identity commands precede the host identity commands; File, Edit and domain titles join the same group. Shared destinations, command ownership and shortcut scope are retained. The collapsed menu and ribbon follow the same composition. See [menu conventions](MENU-BARS.md#single-application-bar) (0.107.1). |
| `data-menubar-ribbon`, `data-menubar-ribbon-slot`, `data-menubar-ribbon-captions`, `data-menubar-ribbon-words`, `data-menubar-ribbon-fold-order` | the menu bar, an element to hold Show as ribbon, the bar, the bar, the bar | `pudl-menubar.js`, `pudl.css` | The bar may unfold into a ribbon, with Show as ribbon at the topbar's end or in the slot; the row's captions, `none` by default; keep the toggle's words; the toggle's place in the topbar's fold order. Adds `ribbon` to the bar's own words (0.79.0, stable in 0.80.0) |
| `data-menu-glyph` | a title's `li` in the menu source | `pudl-menubar.js` | A glyph's name, shown before the title's words; such a title folds to its glyph first (0.79.0, stable in 0.80.0) |
| `data-fold-order` | a child of the topbar | `pudl-menubar.js` | Its place in the topbar's fold order, a number, lower giving way first, or `none`; Show as ribbon is 100, folding toolbars 200 and the menu bar 300 unless set (0.79.0, stable in 0.80.0) |
| `data-applet-resident` | an applet mount | `pudl-applets.js`, `pudl-menubar.js` | The applet is resident: its menus stand in the menu bar after the site's, whatever is in front, and its shortcuts work anywhere (0.79.0, preview) |
| `data-toolbar-captioned` | a folding toolbar's group | `pudl.css` | Shows the group's caption when the toolbar has `data-toolbar-captions="none"` (0.79.0, stable in 0.80.0) |
| `data-toolbar-ribbon` | a toolbar | `pudl.css` | `hide` hides it while the menu bar shows as a ribbon, for a toolbar that repeats the ribbon's commands (0.80.0) |
| `data-menubar-ribbon-on` | the root element | `pudl-menubar.js` | Set while the menu bar shows as a ribbon, for a page to style by (0.80.0) |
| `.menubar-ribbon-tabs`, `.ribbon-tabs`, `data-ribbon-tabs-text` | the generated ribbon chooser buttons, a standalone `.ribbon` | `pudl-menubar.js`, `pudl-toolbar.js`, `pudl-menu.js` | The chooser appears when menu-bar tab titles fold to glyphs or standalone tabs overflow; it stays hidden when all titles fit. A labeled menu lists tabs by full title, marks the selected tab and selects it on activation. Down Arrow opens it; Escape returns focus. Widening closes an obsolete chooser and returns its focus to the selected tab. Menu bars localize with `data-menubar-text-ribbon-tabs`; standalone ribbons use `data-ribbon-tabs-text`. Tabs retain full-title hover and focus tips. |
| `--win-bar-clear` | the root element | `pudl-windows.js`, `pudl.css` | The room a taskbar along the window's foot takes, which toasts stand above; `0px` with none (0.80.0) |
| `--menubar-title-max` | any ancestor of the menu bar | `pudl.css` | How long a front title runs before its ellipsis, `12em` unless set (0.80.0) |
| `data-win-text-maximize`, `-restore`, `-minimized`, `-head`, `-dock`, `-undock`, `-dock-menu`, `-dock-top`, `-dock-bottom`, `-dock-left`, `-dock-right`, `-collapse`, `-expand`, `-menu`, `-page`, `-minimize`, `-reset`, `-reset-position`, `-close`, `-snap`, `-snap-menu`, `-layout-<name>`, `-zone-<name>` | the window layer | `pudl-windows.js` | The page's own words, with `{title}` |
| `data-win-text-copy-link`, `data-win-text-copy-link-manual` | the window layer | `pudl-windows.js` | The share command label and manual-copy prompt |
| `data-win-edge` | a docked window | the stylesheet, `pudl-windows.js` | The edge it shows on, `top`, `bottom`, `left` or `right`, which the server renders and the script keeps |
| `data-menu-key`, `data-menu-empty` | a menu panel | `pudl-menu.js` | Its summoning key, its "nothing matches" text |
| `data-menu-anchor` | a menu panel with no button | `pudl-menu.js` | The id of the element a script opens it from, which it is placed against. An anchor, or a panel's own button, that a folding toolbar has folded away is stood in for by the control that shows it: its group's fold button, else the toolbar's More button (0.96.9) |
| `data-menu-detail` | a row's link or button in a menu bar's source list | `pudl-menubar.js` | A second line under the row's words, in muted small text, wrapping to as many lines as it needs; an applet's item says the same with `detail` (0.64.0, in this table since 0.96.9) |
| `data-menu-placement` | a menu panel | `pudl-menu.js` | `beside` places a submenu beside its anchor, using the same visible viewport bounds and overflow cues |
| `data-status-compact-priority="first"` | a taskbar's `.status-area` | `pudl-windows.js` | Compact status labels before natural-width taskbar tabs shrink or stack; individual status actions remain available, and the attribute does not enable aggregation |
| `data-status-fold`, `data-status-keep`, `data-status-reserve`, `data-status-pending`, `data-status-tone` | a taskbar's `.status-area`, a status item, a status item's badge, a status item's badge, a status item | `pudl-windows.js`, `pudl-windows.css` | `data-status-fold="all"` folds every foldable item at once into one Status item when the taskbar cannot hold them, bare or `"items"` as many as it must from the first; a kept item never folds, and an item the host hides with `hidden` is out of the fold altogether, neither folded, listed, named nor toned, until it is shown (0.97.3); a badge's reserve, such as `99+`, is the text it is measured as, shown or not, so a count never folds or unfolds anything. The Status item, `.status-fold`, takes the most urgent tone of the folded badges in its glyph, ranked together with any folded item's own `data-status-tone`, an execution state or `danger`, `warn`, `accent` or `positive`, which an item gives when its tone is not on its badge (0.97.2), sums their numbers in its badge, and lists them in its menu. Its total shows when it is known: blank while any folded badge carries `data-status-pending`, its count not known yet, or when none reads a number, and `0` when every counting badge reads 0 (0.97.1); it follows the folded badges as they change, and with any folded reserve its badge holds that reserve's width on screen, blank or not, so the Status item never changes width as its total changes (0.97.4); a folded item's popover is placed against it. `data-win-text-status` on the layer gives its word (0.97.0) |
| `data-menu-size` | a menu panel or popover the menu script places | `pudl-menu.js` | `own` keeps the width the panel's own stylesheet or script gives it; otherwise the panel takes a menu's width limits as it is placed (0.96.5) |
| `data-menu-for` | the element a context menu acts on | the stylesheet | Set by `pudl-menu.js` to the open menu's id where the page marks the element, and removed when the menu closes; the element keeps its pointed-at look (0.76.0) |
| `data-row-actions` | a button, the last thing in a row of a list, a tree or a table | `pudl-menu.js`, `pudl.css` | The row's actions button: opens the row's context menu against itself, stays visible at rest and is an ordinary Tab stop; authored names are preserved; empty or whitespace-only naming attributes and unresolved labelled-by references do not suppress the `Actions` fallback on otherwise unnamed empty buttons; empty, it shows the `more` glyph (0.81.0) |
| `data-row-hot`, `data-row-focus` | a row holding a `data-row-actions` button | `pudl.css` | Set by `pudl-menu.js` on the row under a mouse or pen, and on the row with focus in it (0.81.0) |
| `data-md-pane` | `.md-layout` | the stylesheet, `pudl-windows.js` | Which pane a narrow layout shows |
| `data-md-side` | `.md-layout` | the stylesheet, `pudl-md.js` | `end` puts the sidebar at the end edge of the writing direction, mirrored; `start`, the default, at the start |
| `data-md-peek` | a persistent `.md-layout` | `pudl-md.js`, the stylesheet | Let the reader peek at the collapsed sidebar by resting the pointer on, or keyboard-focusing, its handle; PUDL marks an open peek with `data-md-peek-open` and `--md-peek-shift`, which are its own |
| `data-md-valuetext` | `.md-resize` | `pudl-md.js` | The divider's spoken width, with `{n}` |
| `data-region` | any element | `pudl-regions.js` | A region's name |
| `data-region-link` | a link, or an element holding links | `pudl-regions.js` | Links outside every region that swap regions as if inside one |
| `data-applet`, `data-applet-page` | an applet mount | `pudl-applets.js` | The applet's name, and a page on this origin overriding the registry's; only `pudlApplets.define()` names the script and stylesheet |
| `data-applet-fit` | an applet mount | `pudl-applets.js`, the applet's stylesheet | `fill` or `flow`; the runtime sets it when absent |
| `data-applet-param` | an applet mount outside a window | `pudl-applets.js`, `pudl-regions.js` | The page query parameter that keeps the applet's state |
| `data-applet-preset` | a link | `pudl-applets.js` | The applet whose running instance the link's state is handed to |
| `data-toast-ms`, `data-toast-sticky`, `data-toast-close-label` | a toast, the region | `pudl-toast.js` | How long, whether to stay, the dismiss label |
| `data-tooltip` | any element | `pudl-tooltip.js` | A tooltip's text |
| `data-label` | a data table cell | the stylesheet | The label shown when rows stack |

## Events

Each is a `CustomEvent`. The ones marked "bubbles" can be heard on the document.

| Event | Fired on | Detail | When |
|---|---|---|---|
| `pudl:theme-change` | the document | `preference`, `theme` | After the theme changes, in this tab or another |
| `pudl:window-place` | the window layer | `key`, `parent`, `opener`, and `placement` for a listener to set | Before a window opens with no placement in the URL |
| `pudl:window-open` | the window, bubbles | | When a window's content is in the page; restoration notifies only after the full arrangement commits, and listener commands remain subsequent actions (0.114.0). |
| `pudl:window-prepare-error` | the window layer, bubbles | `key`, `window`, `reason`, `error` | Once for every failed host preparation, including API calls that also return a failed result; diagnostic only. See [WINDOW-PREPARATION.md](WINDOW-PREPARATION.md). |
| `pudl:taskbar-activate` | the window layer, bubbles, cancelable | `id`, `opener`, `action`, `waitUntil(promise)` | Destination command request; action is `open` or `new`. Register asynchronous command work synchronously with `waitUntil`. Native navigation destinations retain synchronous browser behavior. See [TASKBAR-PINS.md](TASKBAR-PINS.md). |
| `pudl:taskbar-activation-end` | the window layer, bubbles | `id`, `action`, `status`, `error` | Registered asynchronous work settled; status is `completed` or `failed`. PUDL clears pending state before dispatch. |
| `pudl:taskbar-change` | the window layer, bubbles | `pins`, `order`, `reason` | User changed pin membership or taskbar preference order. The host stores preferences; configuration updates do not emit this event. |
| `pudl:window-closing` | the window, and each child closing with it, bubbles, cancelable | `key`, `reason`: `button`, `key`, `script` or `parent` | Before a reader's or a script's close; cancelling it keeps the window |
| `pudl:window-close` | the window, bubbles | `key`, `reason`: `button`, `key`, `script`, `parent`, `replace` or `address` | Just before a window leaves the page, by any route |
| `pudl:window-rekey` | the window, bubbles | `oldKey`, `key` | After `pudlWindows.rekey()` has given the window its new key |
| `pudl:window-visibility` | the retained window, bubbles | `key`, `visible`, `revision` | Initial complete exposure baseline and subsequent boolean/identity changes. Content exposure is conservative, uses proven opaque coverage, and is independent of `shown()`/window-seen. Closing uses window-close instead. See [WINDOW-VISIBILITY.md](WINDOW-VISIBILITY.md). |
| `pudl:pins-menu` | the menu bar's pins list, bubbles | none | As the Pins menu, or the collapsed bar's menu, opens, before the list is read, so the host can set its pinning commands for what is in front |
| `pudl:window-menu` | the window, bubbles | `key`, and `add(label, run, { checked, disabled })` | As the window menu opens, for content to add its commands |
| `pudl:window-link-copy` | the window, bubbles | `key`, `href`, `ok` | After a share URL copy attempt; `ok` is true only for a successful automatic clipboard write; no event when no URL is usable |
| `pudl:windows-change` | the window layer, bubbles | the whole state, including `open`, `top`, `min`, `place`, `taskbarOrder` | After every change to the windows, including a transient shared-dock peek opening through focus or closing through Escape or an outside press; peek-only changes do not write history |
| `pudl:windows-policy` | the window layer, bubbles | none | After responsive presentation changes; the URL state is unchanged |
| `pudl:regions-swap` | the document | `url`, `regions` | After regions are swapped |
| `pudl:tree-toggle` | a tree node's link, bubbles | `open` | After a node opens or closes |
| `pudl:reorder` | a reorderable list, bubbles, cancelable | `order`, `item` | Before each move, with the items' `data-reorder-id`, or for an item with none its former place from 0, in the new order; cancelled, the elements stay where they were (0.97.0) |
| `pudl:reorder-mode` | a reorderable list, bubbles | `on` | As the mode starts and ends (0.97.0) |
| `pudl:listbox-change` | a rich list box, bubbles | `values` | After the reader changes the choice (0.97.0) |
| `pudl:status-fold` | a taskbar's `.status-area`, bubbles | `folded`, `count` | When the set of folded items changes (0.97.0) |
| `pudl:menubar-open`, `pudl:menubar-close` | the menu bar, bubbles | | As a menu of the bar opens, and once none is open (0.96.9) |
| `pudl:menu-choose` | a source `ul[data-menu-radio]`, bubbles, cancelable | `value`, `button` | Enhanced menu/ribbon activation of a source radio button with an explicit value. Cancel to suppress the legacy source click. The host updates checked state; see [MENU-CHOICES.md](MENU-CHOICES.md). |
| `pudl:menubar-launcher` | the menu bar, bubbles, cancelable | `target`, `invoker`, `toggle`, `focus` | A launcher request from the hamburger, keyboard, collapsed menu or ribbon Launcher command. The default toggles or opens the named popover. A host supporting a persistent pane prevents the default and handles its own presentation and focus. Direct pointer activation of the title uses native popover invocation in menu mode; the active wide ribbon keeps it a tab. The invoker identifies the actual opener. Available in 0.99.0, extended for the ribbon in 0.110.0. |
| `pudl:split` | a splitter's handle, bubbles | `size` in pixels, or null after a reset | When a change to the split ends |
| `pudl:toolbar-fit` | a folding toolbar, bubbles | | When it has folded to its row (0.69.1) |
| `pudl:ribbon-fold` | a `.ribbon`, bubbles | `folded` | When the ribbon folds into menus or shows again (0.78.0) |
| `pudl:code-copy`, `pudl:code-download` | the code block's `pre`, bubbles | `ok` for a copy, `name` for a download | After each action |
| `pudl:tab-close` | a document tab, bubbles | | When its close button is pressed, or Delete on it; the host closes it or not |
| `pudl:contextmenu` | what was under the pointer or has focus, bubbles, cancelable | `add(rows)`, `handlesEdit()`, `mark(element)`, `anchor(element)`, `count()`, `x`, `y`, `keyboard`, `target` | On a delivered right-click, Shift+F10 or Menu key; rows open an application menu. `mark` identifies its subject; `anchor` selects an element edge; `count` reports supplied rows. In 0.109.0 `handlesEdit` claims editor transactions before generic rows are appended after dispatch. Canceling preserves supplied rows and suppresses default generic contribution. |
| `pudl:combo-query` | enhanced source select, bubbles | `query`, `ticket` | In 0.109.0, trusted typing in its generated proxy starts an application-owned remote request. Consume the ticket through replaceOptions; a stale response cannot mutate or reopen. |
| `pudl:edit-error` | editing target, or document if disconnected, bubbles, cancelable | `target`, `operation`, `error` | In 0.109.0, reports an unsupported, failed or stale generic edit. Cancel to supply host error presentation; otherwise use pudlToast when loaded or console reporting. |
| `pudl:menubar-ribbon` | the menu bar, bubbles | `ribbon` | When the bar unfolds into a ribbon or folds back (0.79.0, stable in 0.80.0) |
| `pudl:token-check` | a token field's input, bubbles | `value`, `refuse(message)`, `replace(value)` | Before each value is added, typed, pasted, chosen or given by a script; `refuse` turns it away with a message, `replace` adds another in its place, and repeats are found after it (0.80.0) |
| `pudl:token-refused` | a token field's input, bubbles | `refused` (a list of `{ value, message }`), `source` (`reader` or `script`) | After values were refused (0.80.0) |
| `pudl:row-select` | a grid's row, bubbles | | After the selection moves to the row |
| `pudl:row-open` | a grid's row, bubbles | | When a row with no link is opened, by Enter or a double-click |
| `pudl:md-resize` | the `.md-layout`, bubbles | `width`, `reset` | When a sidebar resize ends |
| `pudl:md-peek` | the `.md-layout`, bubbles | `open` | As a peek at a collapsed sidebar opens and closes |
| `pudl:applet-state` | the applet's mount, bubbles | `name`, `instance`, `host`, `fit`, `param`, and `state` for a listener to set; a request's state wins over it | Just before `init`; what `state` holds then is `opts.state` |
| `pudl:applet-change` | the applet's mount, bubbles | `state`, a string or null | When the applet calls `opts.changed()` |
| `pudl:text-change` | the document | none | When `pudlText.configure()` or `pudlText.refresh()` runs. Scripts that have already written words into the page draw them again from the current answers (0.117.0) |

## Script functions

| Function | From | Does |
|---|---|---|
| `pudlSetTheme(p)`, `pudlThemePreference()`, `pudlToggleTheme()` | `pudl-theme.js` | Set, read and toggle the reader's theme |
| `pudlWindows.open(key)`, `.replace(oldKey, key)`, `.raise(key)`, `.minimize(key)`, `.minimizeAll()`, `.restoreAll()`, `.dock(key, edge or null)`, `.snap(key, zone or null)`, `.retitle(key, title, detail)`, `.close(key)`, `.state()` | `pudl-windows.js` | What the matching link or button does, URL and history included. `retitle`'s `detail` sets or, given `''`, clears the window's `data-win-detail`, and leaving it out keeps the detail as it is; set the detail through `retitle`, since PUDL does not watch the attribute |
| `pudlWindows.closeAll()` | `pudl-windows.js` | Close every window the reader may close, each as a script's close would, so one that refuses stays (0.79.0, stable in 0.80.0) |
| `pudlWindows.prepare` | Host callback property read by `pudl-windows.js` | Synchronously populate the supplied `{ key, window, reason }` before every adoption, including saved-placement restore and direct links. Predeclare before the window script for initial restoration. Throws and thenable returns fail preparation. Existing-mounted reveal and in-place update are excluded from this first step. See [WINDOW-PREPARATION.md](WINDOW-PREPARATION.md). |
| `pudlWindows.visibility(key)` | `pudl-windows.js` | Fresh complete managed-content exposure snapshot query returning `{ ready, visible, revision }`. Unknown before completed restoration or during protected application. True includes conservative paint uncertainty; revision changes only for availability, boolean or key/element membership. See [WINDOW-VISIBILITY.md](WINDOW-VISIBILITY.md). |
| `pudlWindows.shareURL(key)` | `pudl-windows.js` | The window's absolute HTTP(S) share URL, or null; omitted key means the visible front window; resolves against the document base and preserves the host's query and fragment |
| `pudlWindows.effectivePlacement(key)` | `pudl-windows.js` | Detached derived placement after responsive policy, or null for an unknown key; `state()` retains canonical URL placement |
| `pudlWindows.top()`, `.isOpen(key)` | `pudl-windows.js` | The key of the window in front of the arrangement, the same as `state().top`, and whether a window is open, the same as `state().open.includes(key)`, without copying the whole arrangement (0.108.0) |
| `pudlWindows.dockMode(edge, mode)` | `pudl-windows.js` | Set a shared side dock's mode: edge is `left` or `right`, mode is `auto`, `open` or `rail`; updates the URL and emits `pudl:windows-change` |
| `pudlWindows.dock(key, edge, { group, position })` | `pudl-windows.js` | Place a window in a split-enabled dock, adding a `tab` or splitting `before` or `after` a group. The unsplit group is `main`. Invalid destinations change nothing. Existing two-argument calls retain their behavior. |
| `pudlWindows.dockArrange(edge, action, groupId)` | `pudl-windows.js` | `merge`, `equalize`, or `swap` with the next pane; swap requires a group ID. Preserves mounted window content and records history. |
| `pudlWindows.dockRatio(edge, splitId, ratio)` | `pudl-windows.js` | Resize a split to a fraction within its permitted bounds |
| `pudlWindows.dockPresentation(edge)` | `pudl-windows.js` | Effective dock presentation, `single`, `split`, `collapsed`, or null for an unshared edge; canonical state remains in `state().docks` |
| `pudlWindows.copyLink(key)` | `pudl-windows.js` | Copies the share URL without changing workspace state; returns a promise of automatic-copy success; offers a manual-copy prompt on clipboard failure and returns false |
| `pudlWindows.rekey(oldKey, key, push)` | `pudl-windows.js` | Give an open window a new key and keep its element, placement, place in the stack, focus and running content, with its window-scoped parameters; a new history entry unless `push` is `false`; returns `false`, changing nothing, onto a key that is open or loading, and to its own key brings the window forward. Use it where the window stays and only its key changes, such as a reader turning to another story; use `replace()` where another window takes its place |
| `pudlWindows.configureTaskbar(options)` | `pudl-windows.js` | Register destination descriptions and optional host-owned pin/order preferences; returns whether configuration changed; see [TASKBAR-PINS.md](TASKBAR-PINS.md) |
| `pudlWindows.open(key, opener)`, `pudlWindows.replace(oldKey, key)` completion | `pudl-windows.js` | Returns a shared in-flight promise for the destination key, resolving to `{ key, status, window, error }`. Status is `opened`, `existing`, `failed` or, for required-family replacement refusal, `blocked`. Loading failures resolve as data; application readiness remains host-owned. See [TASKBAR-PINS.md](TASKBAR-PINS.md). |
| `pudlWindows.pinTaskbar(id, pinned)` | `pudl-windows.js` | Pin, unpin or toggle a registered eligible destination without closing its windows; returns whether membership changed |
| `pudlWindows.taskbarState()` | `pudl-windows.js` | Detached persistent `pins` and combined `order` arrays for host preference storage; 0.103.0 adds saved `references` |
| `pudlWindows.refreshTaskbarDestinations(options)` | `pudl-windows.js` | Added in 0.103.0: invalidate matching provider/ID resolutions, discard stale presentation and await their new results; see [TASKBAR-PINS.md](TASKBAR-PINS.md) |
| `pudlWindows.reorderTaskbarEntry(id, destination, dock)` | `pudl-windows.js` | Move a displayed pin, root or stack before/after another entry; requires taskbar editing; returns whether order changed |
| `pudlWindows.reorderTaskbar(key, destination)` | `pudl-windows.js` | Move a root before/after another root or to canonical `edge: 'start'/'end'`; exactly one destination field; returns whether order changed; requires the opt-in; one history entry per change |
| `pudlWindows.arrangeTaskbar(dock)` | `pudl-windows.js`, `pudl-menu.js` | Open a draft arrangement for a connected taskbar dock, defaulting to the first; returns whether opened; Apply commits once and dismissal discards |
| `pudlApplets.define(name, { src, css, page, ver, handles, instances })` | `pudl-applets.js` | Name an applet's files once, for mounts that carry only the name, and the requests it serves: `handles: { verb: { param, kinds, extra, reuse } }`, with up to `instances` windows of it, at most 9 |
| `pudlApplets.request(verb, { path, kind, … }, from)`, `.can(verb, kind)` | `pudl-applets.js` | Ask for a request without naming an applet; `request` returns false when nothing serves it |
| `pudlApplets.menuSourceIn(scope, outside)` | `pudl-applets.js` | The first running applet in `scope` offering `menus()` or `commands()`, for a menu bar |
| `pudlApplets.commandsIn(scope)` | `pudl-applets.js` | The commands of the applets running inside `scope`, as the window menu shows them |
| `pudlApplets.register(name, { init })`, `.boot(scope)`, `.destroy(scope)` | `pudl-applets.js` | The applet contract: `init(root, opts)` returns `{ destroy }` and optionally `state()`, `setState(s)`, `commands()`, which returns `[{ label, run, checked, disabled }]`, and `menus()`, which returns `{ titles, into }` for a menu bar, a title `{ label, items, id, mnemonic, glyph }`, with `opts.host`, `opts.fit`, `opts.instance`, `opts.ownsUrl`, `opts.pageUrl`, `opts.state`, `opts.changed(s)` |
| `pudlToast(message, { kind, ms, sticky, action })` | `pudl-toast.js` | Raise a toast; returns its element. `action` is `{ run, label, scope }`: `run` is a pudl-commands id, whose label and state the button takes, or a function, which needs `label`; `scope` is an element to look the command up from. The step must also be offered somewhere that lasts |
| `pudlTabs.enhance()` | `pudl-tabs.js` | Enhance tabs added to the page by other means |
| `pudlToolbar.enhance(root)`, `pudlToolbar.fit(bar)`, `pudlToolbar.disconnect(root)` | `pudl-toolbar.js` | Enhance or re-enhance toolbars, command bars and ribbons; fold a toolbar now; release their resources at or below a root |
| `pudlCombo.enhance(root)`, `pudlCombo.refresh(select)` | `pudl-combo.js` | Take in combo boxes and searchable selects added later; show a searchable select's value after a script has set it |
| `pudlCombo.tokens(input)` | `pudl-combo.js` | A token field's values, given its input: `.values()`, `.set(list)`, `.add(value)` and `.remove(value)`, each change checked as the reader's is, firing no change event; `add` and `remove` answer whether they changed anything, `set` whether nothing was refused; null for any other element (0.80.0) |
| `pudlText.configure(wordsOrFunction)`, `pudlText.resolve(scope, key, fallback, vars, element, attributes)`, `pudlText.refresh()` | every script that writes words into the page | Set the words the page wants, ask for the words of one scope and key, and tell the scripts to draw their words again. See [The text registry](#the-text-registry-01170) (0.117.0) |
| `pudlTree.enhance(tree)` | `pudl-tree.js` | Take in nodes added to a tree by other means. A tree marked `data-tree-toggles="buttons"` (0.96.9) gives each toggle a role of button, out of the Tab order, named "Expand" or "Collapse" and the node's name, from `data-tree-label` on the node's link or else its words; `data-tree-text-expand` and `data-tree-text-collapse` on the tree give the words. Without the attribute the toggles stay decorative |
| `pudlGrid.enhance(table)` | `pudl-grid.js` | Take in rows added to a grid by other means |
| `pudlWindows.menuCommands(key)` | `pudl-windows.js` | Fresh standard command descriptors for a window, or the visible front window when omitted; missing windows return `[]`. Each has `id`, `label`, and `run` or nested `items`, with optional `checked`, `disabled`, or `danger`. Callbacks bind to the original element and recheck capabilities; applet commands and extension hooks are excluded. IDs and generated-menu rules are listed in the migration guide. |
| `pudlMenubar.siteMenus()`, `.siteMenuId(element)`, `.siteMenuDestinationId(id)`, `.siteMenuDestination(id)`, `.toggleSiteMenu(id, opener)`, `.siteMenuCommands(id)` | `pudl-menubar.js` | Site-menu taskbar tear-offs and references. Applet menu titles are excluded. [Scope and lifecycle](MENU-BARS.md#site-menu-taskbar-tear-offs). Available in 0.104.0. |
| `pudlMenubar.refresh()` | `pudl-menubar.js` | Rebuild the menu bar after a change the script did not see |
| `pudlLauncher.enhance(root, options)`, `.state(root)`, `.present(root, mode, options)`, `.open(root, options)`, `.close(root)`, `.toggle(root, options)`, `.pin(root, boolean)`, `.resize(root, size)`, `.resetSize(root)`, `.activated(root)`, `.destroy(root)` | `pudl-launcher.js` | The host launcher's popup/sidebar presentation, contextual unpinning, geometry and lifecycle. The host owns catalog actions, URLs and preferences. [Complete contract](LAUNCHER.md) (0.99.0) |
| `pudlMenubar.launcherButton(options)` | `pudl-menubar.js` | The retained host identity button when `data-menubar-launcher` is set, otherwise `null`. With `{ visible: true }`, returns the collapsed bar's control when the identity button is hidden. Available in 0.99.0. |
| `pudlMenubar.isOpen()` | `pudl-menubar.js` | Whether a menu of the bar is open now; the bar fires bubbling `pudl:menubar-open` as a menu opens and `pudl:menubar-close` once none is open (0.96.9) |
| `pudlNative.attach(topbar, options)` | `pudl-native.js` | Return a native window controller with `update(snapshot)`, `run(action)`, `focusMenu()` and `destroy()`; [NATIVE-WINDOWS.md](NATIVE-WINDOWS.md) defines callbacks, state, focus/error events and native integration boundaries. |
| `pudlMenubar.focus({ returnTo })` | `pudl-menubar.js` | Focus the first available title, returning a boolean; defaults to the previous active element. A supplied return target must be a usable element in this document outside the menu. Repeated entry retains the original excursion. Actual restoration emits bubbling `pudl:menubar-return-focus` on the bar with `detail.target` and `detail.reason` (`escape` or `command`), before a command runs. Hosts own restoration within frames. |
| `pudlAnnotations.enhance(root)`, `.refresh()`, `.destroy(root)`, `.setRange(container, note, range)` | `pudl-annotations.js` | Optional scoped selection actions and aligned margin notes; see [ANNOTATIONS.md](ANNOTATIONS.md) for markup, event payloads and lifecycle. |
| `pudlMenubar.ribbon(on)` | `pudl-menubar.js` | Unfold the bar into a ribbon or fold it back, remembering the choice; with no argument, whether it is unfolded (0.79.0, stable in 0.80.0) |
| `pudlApplets.residentSources()` | `pudl-applets.js` | The running resident applets that offer menus, in document order (0.79.0, preview) |
| `pudlMenu.place(panel)` | `pudl-menu.js` | Place an open panel at once and show it, for a script that moves focus into it in the same moment |
| `pudlMenu.refresh()` | `pudl-menu.js` | Build the pop-up button for segmented controls with `data-seg-menu` added by other means |
| `pudlMenu.openAt(x, y, rows, { owner, label, for, toggle })`, `pudlMenu.closeContext()` | `pudl-menu.js` | Open a context menu at a point from a script, and close it (0.74.0); `for` is the element it acts on (0.76.0). A row's `icon`, elements drawn in the glyph's place, and `mark`, elements drawn after its words, are cloned into the row (0.97.7) |
| `pudlFields.enhance(root)`, `pudlFields.refresh(el)` | `pudl-fields.js` | Take in fields added later; show a value a script has set (0.74.0) |
| `pudlListbox.enhance(root)`, `pudlListbox.refresh(select)` | `pudl-listbox.js` | Take in list boxes added later; show a choice a script has set (0.74.0); `refresh` also takes a rich list box's rows in again |
| `pudlListbox.value(list)` | `pudl-listbox.js` | A rich list box's choice: an array for a multiple list, a value or `null` for a single one (0.97.0) |
| `pudlListbox.activate(list, rowOrValue)` | `pudl-listbox.js` | Put the keyboard on a row of a list box, given the row or its value, as for a row the page has just added; the choice is left alone, the row is shown within the list only, and the list keeps it when it next takes focus. Returns whether the row was found (0.97.1) |
| `pudlReorder.on(list)`, `.off(list)`, `.order(list)` | `pudl-reorder.js` | Start and end a list's reorder mode, as setting `data-reorder` does; its order, as `pudl:reorder` gives it (0.97.0) |
| `pudlDate.enhance(root)`, `pudlDate.refresh(input)` | `pudl-date.js` | Take in date and time fields added later; show a value a script has set (0.74.0) |
| `pudlSplit.refresh()` | `pudl-split.js` | Bring the handles' values and limits up to date after a change the script did not see |
| `pudlCode.enhance(scope or pre)`, `.names`, `.extensions`, `.words` | `pudl-code.js` | Take in code blocks added by other means; the maps and words a project extends |
| `pudlRegions.refresh()` | `pudl-regions.js` | Carry the live windows into region links a script has rendered |
| `pudlRegions.reload()` | `pudl-regions.js` | Fetch the current address again, past any cache, and swap its regions in place with no new history entry; resolves `true` once swapped, or `false` if a navigation started meanwhile superseded it; rejects, leaving the regions as they were and never navigating, if the request fails or the page has other regions |

### Taskbar grouping and owned popovers

`pudlWindows.group(key)` returns a fresh array of logical root members in canonical taskbar order. `pudlWindows.group(key, dock)` returns the roots represented by a connected managed `[data-win-dock]`. An invalid supplied dock, including explicit `undefined`, returns `[]`. The query never changes state.

The layer accepts `data-win-taskbar-stacks="always"` and `data-win-group-open`. Root windows provide `data-win-group`, `data-win-group-label`, `data-win-group-glyph` and optional `data-win-section`. The [stack contract](TASKBAR-STACKS.md) defines counts, filtering, focus, commands and order.

A `.popover` with `data-popover-focus="manual"` manages focus itself. The generic menu script still places it, but skips its opening and closing focus policy. Its owner must provide keyboard opening and focus recovery.

`pudlMenu.updateContext(rows, mark)` refreshes the open context menu only when `mark` is the element passed as `for` to `openAt`, or marked by the context-menu event. It returns false for a different owner. Stable optional row `id` values preserve focused controls and open submenus as labels change. Without an id, a row matches by label. An empty array closes the owned menu. Removing the focused row chooses the next surviving row, then the previous one.

## Addresses

**Windows.** The parameters `open` (keys, comma-separated, in opening order), `top` (one key, which may name a minimised window after minimise-all, when no window is active), `min` (keys) and `p.<key>=<mode>:<x>,<y>,<w>,<h>` describe the windows, alongside the page's own parameters. A key is letters, digits, `-` and `_`. The mode is `floating`, `maximized`, `left`, `right`, `zone`, `dock-top`, `dock-bottom`, `dock-left` or `dock-right`. A docked placement adds a fifth number, its strip's size as a fraction of the layer, and a zone adds four, its rectangle's `x`, `y`, `w` and `h` as fractions of the inner area, which a reader moves to the nearest sixths and reads as `left`, `right` or `maximized` when it is a half or the whole; the four numbers are fractions of the inner area the docks leave, from 0 to 1, with at most three decimal places, and are the floating geometry to restore to. A server renders the windows these name, and ignores what it cannot parse. An address with no `open` parameter opens the layer's default windows, if it names any; an address with `open`, empty or not, opens exactly what it names.

**Regions.** A soft navigation fetches the same address a bookmark would. It is made by a link inside a region or marked with `data-region-link`, a collapsed segmented control's `.seg-choice` standing for such a link, or a GET form inside a region. It swaps when the answering page is `text/html` from the page's own origin, with no redirect to another, and has a region of every name the current page has and the same window layer source; otherwise the browser navigates. A region that is sometimes empty must still be rendered.

**Taskbar order.** The reserved `tb.order` parameter contains comma-separated root-window keys in canonical taskbar order. It accompanies `open` and is omitted for default open-root order. Parsing discards duplicate and unknown keys and appends missing roots. Regions preserve this window state, and Back/Forward restore it independently of activation and shared-dock order. See [TASKBAR-ORDER.md](TASKBAR-ORDER.md).

**Window stack.** `pudlWindows.state().zOrder` is a detached bottom-to-top array of all logical open keys. The reserved `z.order` parameter preserves it independently of taskbar order. Restoration stages surfaces until geometry and stack are applied. Normalization, family constraints, dock bands and old-address compatibility are defined in [WINDOW-STACK.md](WINDOW-STACK.md).

**Applets.** A mount outside a window with `data-applet-param="name"` has its applet's state under `name` in the page's query, replaced rather than pushed as it changes. Regions carry that parameter from address to address like the windows' parameters, and a change in it alone fetches nothing. The applet owns the address itself only on its own page: `ownsUrl` is true when the mount is outside a window, has no `data-applet-param`, and its page, from `data-applet-page` or the registry, is this page's path, ignoring an index file, an `.html` extension and a trailing slash.

A link with `data-applet-preset` whose click an instance takes is handled as the link: its state goes to `setState()`, and a mount that keeps its state in the address gets it there as a new history entry.

**Everything else.** Sorting, filtering, paging, the record in view and the panel chosen in a set of tabs are addresses: query parameters for the first four, the fragment for the last. What is momentary, such as an open menu or a tooltip, is not.

## Internal

These are how PUDL works today and may change in any release: the classes scripts add for their own use (`.placing`, `.sheet`, `.dragging`, `.tabs-ready`, `.leaving`, `.minimized`, `.win-rh`, `.win-ghost`, `.win-moving`, `.win-inner`, `.win-collapsed`, `.tooltip`, `.tree-ready`, `.tree-toggle`, `.tree-spacer`), `data-toast-armed`, `data-edge`, the custom properties not listed above (among them `--ctl-h`, `--notice-color`, `--badge-color`, `--glyph` and `--glyph-size`), the popover used for tooltips, the order of rules in the stylesheets, and anything a script does that no event, function or attribute above describes.

## Names already replaced

These work until 2.0: `--pr` (now `--positive`), `.badge.pr` (`.badge.positive`), `.fc-kind` (`.filter-chip-kind`), `.active` on section tabs, segments and list rows (the ARIA attributes above), and `.dialog-backdrop` shown by a project's script (`dialog.dialog`).

One name was removed outright before 1.0, for security rather than replaced: `data-applet-src` and `data-applet-css` on an applet mount, removed in 0.23.0, whose files `pudlApplets.define()` now names.

## Menu ownership and routing

Applet `menus()` title descriptors accept `id`. The first title is the identity; `file` and `edit` identify standard working menus and order them before domain menus. Reserved site IDs cannot be used by applet working menus. Duplicate working-menu IDs are diagnosed and omitted. Explicit menu definitions remain responsible for semantic command placement.

`into` keys resolve by stable site ID first and exact displayed label second. Only `go`, `view`, and `help` accept applet contributions, under their owner's heading. Missing or disallowed destinations are diagnosed and omitted. English standard labels are recognized when an ID is absent. Contributed commands retain applet shortcut scope, including inside submenus. An invalidated active source closes its open menu; stale commands cannot execute against a removed or substituted source.

Legacy `commands()` results appear under Actions beside a generated identity menu. Generated article menus have no File menu since 0.49.0; their identity menu uses Copy link to this content and Close window, and holds Print, after Copy link, only when the page menu carries `data-page-print`. Existing translation overrides continue to apply. See the [migration guide](MENU-BAR-MIGRATION.md) for all changed defaults and stable window command IDs.

The [persistent sidebar contract](PERSISTENT-SIDEBAR.md) defines `data-md-persistent`, sizing and translation attributes, `data-md-action` commands, `pudlMd`, and the `pudl:md-request` and `pudl:md-change` events introduced in 0.43.0. Its derived attributes and CSS properties belong to PUDL.

Full-mode taskbars use `data-win-taskbar-stacks="full"`; their thresholds, interaction deferral and non-bar behavior are defined in [Taskbar stacks](TASKBAR-STACKS.md#full-mode).

## Skins

The [skin contract](SKINS.md) defines validated definitions, generated treatments, selection and availability, host-owned persistence, palette precedence and release admission. Standard remains the default appearance when no available alternative is selected. Skin selection preserves mounted content, window state and navigation history.

## Companion palettes

The host chooses a palette by setting `data-palette` on the root element to an ID from `pudl-palettes.json` and loading the corresponding stylesheet. Examples include `bevel`, `gel` and `glaze`. Setting `data-palette="standard"` or omitting the attribute keeps the inherited palette and requires no companion stylesheet. The choice is independent of the skin and of `data-theme`.

The catalogue is a JSON object at `dist/pudl-palettes.json`. Its integer `version` identifies the file format and starts at 1. The `palettes` array contains objects with a unique string `id`, a nonempty string `label` and a `stylesheet`. Standard comes first and has a `null` stylesheet. Every other `stylesheet` is a string containing a filename that works in both `dist/` and `dist/min/` of the same release.

The file location, field types and Standard's behavior are stable. An ID always identifies the same palette. Only a major PUDL release can remove an ID, and a removed ID cannot be reassigned. Releases may add palettes or change labels and stylesheet filenames. Hosts should save the ID and read the label and filename from the release they load. If the saved ID is absent from that catalogue, the host uses Standard.

PUDL may add fields without changing `version`. Hosts ignore fields they do not recognize. An incompatible format change increases `version`. See [companion themes](THEMES.md).

## Menu and execution-state corrections in 0.95.1

`data-win-state`, `data-win-state-label`, `data-win-state-detail`, `data-win-state-title` and `data-win-status-rows` follow [WINDOW-STATUS.md](WINDOW-STATUS.md). Since 0.96.0, all execution marks use static Play, Pause, warning and solid square glyphs. `data-win-state-title="none"` suppresses the generated title chip and its folded execution row while retaining host chips and taskbar, dock and stack marks. The legacy running attribute uses the same renderer. Compact slots remain reserved except for the explicitly suppressed title presentation. `data-win-lifecycle` (0.96.5) gives a window with no execution state a word, such as Closed, that a stack row and the folded Window status draw as a plain badge with no glyph where they draw the state; it is nothing to the compact marks and to a stack's count of states, an execution state takes its place, and the row's name and tooltip include it.

`pudlWindows.retitle()` updates the menu bar and emits bubbling `pudl:window-title` with `detail.key`. Menu opening and shortcut lookup read the current front applet's commands. Before invoking a contributed command from an existing menu or ribbon, PUDL resolves its source and menu path again and rejects removed, ambiguous or disabled commands. Explicit command IDs provide stable identity; otherwise the label and containing menu path identify the command.

`pudlCommands.changed()` invalidates command tables and causes the menu bar to refresh its open menu or ribbon through `pudl:commands-change`. Applets whose state lives outside command tables may call the documented `pudlMenubar.refresh()` to update an already-open surface. Pure JavaScript state changes require such notification for immediate redraw; subsequent opening and invocation always re-read availability. Ordinary command-state changes do not require a refresh workaround before opening a menu.

## Start catalogs

The [Start contract](proposals/start-control.md) defines the declarative hooks and `pudlStart` API. `pudl:start-change` bubbles from the root with `{query, category, count, reason}`. Hosts own routing, preferences and command dismissal policy. `enhance`, `refresh`, `state`, `setState`, `open`, `close` and `destroy` take the root element; multiple roots are independent.

The working compact-navigation candidate adds `pudlStart.focus(root, mode)` and optional `{ focus: 'browse' }` arguments to Start and launcher opening. Source-backed native context rows and owned menu toggles are described in [Menu bars](MENU-BARS.md#native-navigation-popup-rows). These additions ship in 0.105.0.

## Date and time commit notifications

With pudl-date.js, a changed committed value is written to the named original input and emits one bubbling input event followed synchronously by one bubbling change event on that original. Accepted Enter/blur entry, picker choice and clearing use this commit path. Unchanged values and rejected drafts emit neither source event. Typing in the unnamed proxy is not a committed source notification. A host may listen to the original change event to act on a committed value; the component does not submit or navigate automatically. Host value assignment and pudlDate.refresh do not emit those events. The original remains the submitted ISO value.

Picker commitments recheck current semantic date/time constraints, effective source locks and available coherent ownership. Stale or ineligible picker activation changes no source value and dispatches no input/change. Open time-list refresh reconciles rows by time value, preserving the query's DOM focus and logical active option separately from selected source value; a retained ineligible active option is ARIA-disabled until navigation leaves it. This correction adds no public focus API.

## Record-page parts (0.116.0)

Paul approved the design of plain `.card` structured bands (`.card-head`, `.card-body`, `.card-actions`), the configurable item list (`.item-list-wrap`, `ul.item-list`, `li.item-list-row`, `.item-list-main`, `.item-list-detail`, `.item-list-actions`, `form.item-list-add`) and the asymmetric record-page grid (`.page-grid-wrap`, `.page-grid`, `.page-grid-main`, `.page-grid-side`, `.span-all`, `--page-grid-max`) on 8 December 2026 (recorded in PR #86 comment 7518963751). These additions ship in 0.116.0.

## The text registry (0.117.0)

PUDL scripts share `window.pudlText` for the labels, instructions and messages they supply. The first script that needs the registry defines it. A host can keep its existing script order and attributes. No additional script or language file is required.

A host that wants translated controls supplies its own translations. For example, after the first participating script loads, a page can change the names of the window buttons and the toolbar's More button together.

```js
window.pudlText.configure({
  win: { minimize: 'Minimieren', close: 'Schließen' },
  toolbar: { more: 'Weitere Befehle', groups: { Edit: 'Bearbeiten' } }
});
```

Each call replaces the previous configuration. A page can switch back to its original attributes and English defaults with `pudlText.configure(null)`. The host still supplies its own content, including command names and document titles. Changing the registry does not select a language for the browser or translate authored content.

For each scope and key, the script uses the first nonempty string it finds in this order.

1. The script checks any extra attribute names in the order supplied, then `data-<scope>-text-<key>`. For each name it starts on the element and walks up through its ancestors, including `<html>`. An empty attribute does not mask a value higher up.
2. The registry consults the table or function supplied to `pudlText.configure()`.
3. The script uses its English default.

The fallback may itself be empty, as it is for window mnemonic keys. The registry replaces placeholders such as `{title}`, `{name}` and `{n}` with the values supplied by the caller. It leaves unknown placeholders intact. Translations can move placeholders within the sentence.

### The functions

| Function | Does |
|---|---|
| `pudlText.configure(table)` | Sets the words from a plain object read as `table[scope][key]`. A value can be an object, which a script reads with a key given as an array, as `['groups', 'Edit']`. Dispatches `pudl:text-change`. |
| `pudlText.configure(fn)` | Sets a function called as `fn(scope, key, vars, fallback, element)`. It returns the words, or `null` or an empty string to leave the answer to the default. A nested key arrives joined with dots, as `groups.Edit`. A function that throws is treated as having no answer. Dispatches `pudl:text-change`. |
| `pudlText.configure(null)` | Clears the configured words. Dispatches `pudl:text-change`. |
| `pudlText.resolve(scope, key, fallback, vars, element, attributes)` | Returns a string for the given scope and key, or the supplied fallback. The optional `vars` object supplies placeholder values. If an element is supplied, the optional `attributes` array names additional attributes to try before the standard one. |
| `pudlText.refresh()` | Dispatches `pudl:text-change` without changing the words. A page that keeps its words in a function calls it after they change. |

Both `configure()` and `refresh()` dispatch `pudl:text-change` on the document. Open controls update their generated labels and closed controls use the current words when reopened. After changing an attribute or the data behind a translation function, call `pudlText.refresh()`. Removing or destroying a control stops updates to it. Changing languages does not replay past announcements.

The registry covers text presented to people. Machine-readable action descriptors, error identifiers and diagnostic exceptions retain their original values. A host that supplies its own error messages also supplies their translations.

### What each scope reads

The first level of the table names the scope. For example, `data-launcher-text-open` and `{ launcher: { open: '...' } }` supply the same label. Table 1 lists the lookup element for each scope and the legacy names that controls still accept.

The standard attribute name is `data-<scope>-text-<key>`. For a nested key, the registry joins the parts with hyphens for the attribute name and dots for the callback. A table can use a group name such as `Save & Close` as a single property name.

**Table 1** *Scopes of the Text Registry*

| Scope | Attributes read | Looked up from | Keys and defaults |
|---|---|---|---|
| `launcher` | `data-launcher-text-<key>` | the launcher root | `open` (Open launcher), `pin` (Pin launcher), `size` (Set launcher size), `reset-size` (Reset size), `reset-saved-size` (Reset saved desktop size), `reset-pane-width` (Reset pane width), `reset-pane-height` (Reset pane height), `compact-note` (The launcher uses the available workspace. Reset restores saved desktop sizes.) |
| `start` | `data-start-text-applications` | the Start root | `applications` (Applications), the name given to a Start catalog that has no `aria-label` or `aria-labelledby` |
| `menubar` | `data-menubar-text-<key>`, `data-menubar-launcher-label` | the menu bar | `actions`, `active-window`, `back`, `close`, `close-all`, `copy-link`, `items`, `launcher`, `menu`, `minimize-all`, `open-launcher`, `open-windows`, `page`, `pins`, `print`, `restore-all`, `ribbon`, `ribbon-off`, `ribbon-tabs`, `window`. Window titles use `win.title-sep` from the window layer. |
| `toolbar` | `data-toolbar-more-text`, `data-toolbar-text-more`, `data-toolbar-menus-text`, `data-toolbar-text-menus`, `data-toolbar-group-text`, `data-toolbar-text-back-from` | the toolbar, the Menus group, the group or submenu panel | `more` (More), `menus` (Menus), `groups[name]` or `group:<name>` for a group's title, `back-from` (Back from {name}) |
| `ribbon` | `data-ribbon-toggle-text`, `data-ribbon-text-toggle`, `data-ribbon-toggle-off-text`, `data-ribbon-text-toggle-off`, `data-ribbon-tabs-text`, `data-ribbon-text-tabs` | the `.ribbon` | `toggle` (Show as ribbon), `toggle-off`, `tabs` (Ribbon tabs) |
| `win` | `data-win-text-<key>` | the window layer | The keys in Table 2 |
| `native` | `data-native-text-<key>` | the topbar | `application` (Application), `menu` (Application window menu), `minimize` (Minimize application window), `restore` (Leave full screen), `close` (Close application window) |
| `date` | `data-date-text-<key>` | the input | `open`, `year`, `previous`, `next`, `earlier`, `later`, `today`, `clear`, `unknown`, `outside`, `example`, `example-iso`, `confirm`, `required`, `step` |
| `number`, `password`, `fields` | `data-number-text-<key>`, `data-password-text-<key>`, `data-fields-text-<key>` | the input | Numbers use `increase` and `decrease`. Passwords use `show-label`, `show`, `hide` and `caps`. |
| `combo` | `data-combo-text-<key>` | the combo host | `open`, `remove`, `searching`, `more`, `edit`, `added`, `removed`, `again`, `max` |
| `reorder` | `data-reorder-text-<key>` | the list | `grip` (Move {name}), `moved`, `item`, `list`, `keys` |
| `tree` | `data-tree-text-expand`, `data-tree-text-collapse` | the tree | `expand` (Expand), `collapse` (Collapse) |
| `applet` | `data-applet-text-<key>` | the applet root, question dialog or toast region | `loading`, `commands`, `no-commands`, `ask-choose`, `ask-by`, `ask-by-for`, `ask-decline`, `ask-answer` and the failure messages below. The question identifies the caller with `{action}` and, when present, `{kind}`. |
| `notes` | `data-note-label`, `data-notes-back-text`, `data-notes-text-<key>` | the note or notes container | `note` (Note {n}), `back` (Show passage) |
| `menu` | `data-menu-empty`, `data-menu-text-<key>` | the menu panel, row action button or editing target | `empty` (Nothing matches.), `actions`, `edit-cut`, `edit-copy`, `edit-paste`, `edit-select-all`, `edit-no-positions` and the failure messages below |
| `md` | `data-md-text-<key>` and the existing handle attributes | the list and detail divider | `resize`, `sidebar`, `valuetext` ({n} pixels wide), `list`, `detail`, `collapsed`, `narrow-help`, `wide-help` |
| `split` | `data-split-valuetext`, `data-split-text-valuetext` | the splitter handle | `valuetext` ({n} pixels) |
| `code` | `data-code-text-<key>` | the code control | `copy`, `download`, `copied`, `copy-by-hand` |
| `toast` | `data-toast-close-label`, `data-toast-text-dismiss` | the toast region | `dismiss` (Dismiss) |
| `commands` | `data-commands-text-<key>` | the toast region | `unavailable`, `cannot-run`, `nothing-to-run` use `{name}`. The `missing` message uses `{id}`. |

An authored divider name and the existing `data-md-valuetext`, `data-md-list-text`, `data-md-detail-text`, `data-md-collapsed-text`, `data-md-narrow-help` and `data-md-wide-help` values on the handle retain precedence. A host override in `pudlCode.words` that differs from the built-in value also takes precedence. The `copyByHand` property corresponds to `code.copy-by-hand`.

Editing failure messages use the `menu` keys `error-clipboard-read`, `error-clipboard-write`, `error-clipboard-text`, `error-edit-changed`, `error-edit-undo`, `error-edit-owner`, `error-edit-target` and `error-edit-selection`. The notification uses the translated message. A handler for `pudl:edit-error` still receives the original error.

When an applet action in a toast fails, PUDL looks up the reason and the surrounding sentence separately in the `applet` scope. The notification preserves any reason supplied by the host or browser. The original rejection and the invocation record keep their diagnostic text. Changing the language does not rewrite a notification that has already appeared.

| Applet message keys | Placeholders |
|---|---|
| `error-failed`, `error-cancelled` | `{action}`, `{detail}` |
| `error-failed-plain`, `error-cancelled-plain` | `{action}` |
| `error-timeout` | `{seconds}` |
| `error-not-allowed`, `error-not-granted` | `{action}`, `{capabilities}` |
| `error-not-open` | `{source}`, `{action}` |
| `error-no-page` | `{applet}` |
| `error-load` | `{src}` |
| `error-validator` | `{reason}` |
| `error-answer-late`, `error-unanswered`, `error-stopped`, `error-no-opener`, `error-no-tab`, `error-no-page-here` | None |

The number and password controls first check their own scope. If no value is available, they check the `fields` scope with the prefixed key, then the plain key. For example, the increase button checks `number.increase`, `fields.number-increase` and `fields.increase` in that order. Each lookup checks attributes before configured words.

The `ribbon-off` words belong to a ribbon that is showing. The menu bar's Show as ribbon toggle is pressed while the ribbon shows, and in that state it uses `menubar['ribbon-off']`, or `data-menubar-text-ribbon-off` on the bar or an ancestor. When no `ribbon-off` words are configured, the toggle keeps the `ribbon` words, so a page that never localized them sees no change. A standalone `.ribbon` follows the same rule with `data-ribbon-toggle-off-text` and `ribbon['toggle-off']`, and falls back to its toggle words, and then to the menu bar's words.

A toolbar group uses its own `data-toolbar-group-text` first, then `toolbar.groups[name]` or `toolbar['group:' + name]`, then the original name from `data-toolbar-group` or the group's own `aria-label`. The Menus group checks `data-toolbar-menus-text`, then `data-toolbar-text-menus`, then `toolbar.menus`, and defaults to Menus. A group label that PUDL supplied follows the title. A label that the page supplied stays intact.

When a folding toolbar runs out of room for the More button's text, the button can show a glyph in place of the text. It keeps the full translated name for assistive technology and uses that name as a tooltip unless the host supplied one. The button and the group headings in its open menu update in place when the language changes. The toolbar waits until the menu closes to change which groups are folded.

In a shared top bar, a folding toolbar can be the only child of `.topbar-chrome`. The menu bar then uses the wrapper's `data-fold-order` first, the toolbar's order second and 200 by default. A host that sets inline flex sizing on the wrapper keeps control of its width.

The window words that `data-win-text-<key>` and `win[key]` supply are listed by group in Table 2.

**Table 2** *Window Text Keys*

| Group | Keys |
|---|---|
| Title bar and window menu | `menu`, `head`, `head-restricted`, `minimize`, `maximize`, `restore`, `restore-floating`, `collapse`, `expand`, `dock`, `undock`, `dock-menu`, `reset`, `reset-position`, `close`, `page`, `copy-link`, `copy-link-manual`, `snap`, `snap-menu`, `snap-mnemonic`, `dock-mnemonic`, `layout-<name>`, `zone-<name>` |
| Dock | `dock-top`, `dock-bottom`, `dock-left`, `dock-right`, `dock-more`, `dock-divider`, `dock-pin`, `dock-pin-button`, `dock-equalize-panes`, `dock-swap-panes`, `dock-merge-panes`, `dock-edge-<edge>`, `dock-above`, `dock-below`, `dock-left-of`, `dock-right-of`, `dock-as-tab`, `dock-add-tab`, `dock-split-above`, `dock-split-below`, `dock-split-left`, `dock-split-right`, `dock-full-height`, `dock-full-width`, `dock-merge`, `dock-no-room`, `splitter`, `splitter-and`, `splitter-value` |
| Taskbar | `taskbar-windows`, `taskbar-pinned`, `taskbar-new`, `taskbar-open`, `taskbar-pin`, `taskbar-unpin`, `taskbar-order`, `taskbar-arrange`, `taskbar-apply`, `taskbar-cancel`, `taskbar-items`, `taskbar-earlier`, `taskbar-later`, `taskbar-first`, `taskbar-last`, `taskbar-unavailable`, `taskbar-opening`, `taskbar-resolving`, `taskbar-destination`, `taskbar-status-<status>`, `minimize-all`, `restore-all`, `close-all`, `window-open`, `window-minimized`, `minimized` |
| Taskbar pins and ordering | `taskbar-pinned-running`, `taskbar-pinned-idle`, `taskbar-pinned-menu`, `taskbar-pin-button`, `taskbar-moved`, `taskbar-preview-moved`, `taskbar-before`, `taskbar-after` |
| Stacks | `stack-name`, `stack-attention`, `stack-minimize`, `stack-restore`, `stack-close`, `stack-list`, `stack-close-window`, `stack-window-commands` |
| State and status | `status`, `status-dismiss`, `state-<state>`, `state-count-<state>`, `attention`, `switcher`, `switch-last`, `switch-back`, `title-sep` |

Stack messages can include `{label}`, `{n}`, `{title}` and `{attention}`. Taskbar moves use `{title}`, `{position}` and `{count}`. Dock labels use `{edge}`, `{before}` and `{after}`. The rows for `data-win-text-*` above list defaults for many of these keys.

On a window's Close button, PUDL translates the standard `aria-label="Close"` and keeps it up to date as the language changes. A custom name stays as written. The title and tooltip follow the label only when they matched its previous value.

A minimized window's taskbar entry shows a hollow ring. On an individual entry where a glyph or picture takes the ring's place in the row, the ring stands in the leading padding and adds no width. Pinned entries and stacks keep their own marks.

The taskbar accepts either a complete label or a single word for `win.minimized`. For example, both `{title} (minimiert)` and `minimiert` give `Notizen (minimiert)` for a window titled Notizen. The compact taskbar's minimized indicator uses `window-minimized` if supplied. Otherwise it uses the minimized wording without the title wrapper, or Minimized by default.

Native window controls choose their words in a fixed order for each of `application`, `menu`, `minimize`, `restore` and `close`. The `application` key supplies the fallback title when the host has no title. An explicit `options.words[key]` given to `pudlNative.attach` wins. After it comes `data-native-text-<key>` on the topbar or an ancestor, then `pudlText` for the `native` scope, then the English default. The control draws all of its labels, tooltips and menu rows again on `pudl:text-change` and stops listening when it is destroyed.

### Input method composition

Launcher and Start keys that act on a keystroke ignore a key that belongs to an input method editor. A `keydown` is ignored when `event.isComposing` is true or its `keyCode` is 229. The Start search field also cancels an Enter that arrives during composition, so that choosing a candidate in the editor does not submit the search form.
