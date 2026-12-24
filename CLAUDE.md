# CLAUDE.md — AaxisCommonBundle

Guidance for working in this bundle. Read alongside `README.md` (user-facing).

## What this bundle is

The shared base for every Aaxis bundle. Cross-cutting infrastructure lives here exactly once;
`AaxisToolsBundle`, `AaxisDevToolsBundle`, `AaxisOntologyBundle`, … all depend on it and remain
independent of each other. **When something is needed by two or more Aaxis bundles, it belongs here**
— don't duplicate it.

## Identity / naming conventions

| Thing | Value |
|-------|-------|
| PHP namespace | `Aaxis\Bundle\CommonBundle` |
| Bundle class | `AaxisCommonBundle` (auto-registered via `Resources/config/oro/bundles.yml`) |
| Config alias | `aaxis_common` |
| Route prefix / names | `/aaxis/common` · `aaxis_common_*` |
| Twig namespace | `@AaxisCommon/...` |
| Asset namespace | `aaxiscommon` (`bundles/aaxiscommon/...`, JS ids `aaxiscommon/js/...`) |
| Translation root | `aaxis.common.*` |
| ACL capability | `aaxis_common` |

## What lives here (and how consumers use it)

- **`aaxis_tab` menu group** (`navigation.yml`) + its `aaxis-menu-icon` glyph
  (`Resources/public/css/scss/menu-icon.scss`). Each feature bundle attaches its own sub-group under
  `aaxis_tab` (e.g. `aaxis_tools_group`, `aaxis_devtools_group`).
- **"Aaxis" System Configuration tab** (`Resources/config/oro/system_configuration.yml`): the
  `aaxis` group only (top-level tab, priority 99 — below Oro's "System Configuration" tab at 255,
  above Commerce/CRM/Marketing at 0). Feature bundles attach their OWN second-level menu group
  directly under `aaxis` (`aaxis_tools` "Tools" 100, `aaxis_devtools` "DevTools" 95,
  `aaxis_ontology` "Ontology" 90 — no "Aaxis" prefix in the titles, the tab already says it) with
  their pages as third-level children; each page wraps its fields in a `<page>_section` fieldset
  because Oro hard-requires fields at nesting level 5 (tab > menu group > page > fieldset >
  fields). The old shared `aaxis_general` middle level is GONE. Config deep links use
  `activeGroup: 'aaxis'`, `activeSubGroup: '<page group>'` (the level-3 page, e.g.
  `aaxis_tools_queue_monitor`).
- **TypeScript build pipeline** (`Build/TypeScriptCompiler`, `Command/CompileTypeScriptCommand`,
  `EventListener/CompileTypeScriptOnAssetsBuildListener`). NOT auto-wired here — each consuming bundle
  instantiates them in its own `services.yml`, pointing at its own `tsconfig.json` and command name.
- **`tsconfig.base.json`** — the template each bundle's `tsconfig.json` extends (bundles ship their
  own copy, since each is a standalone Composer package with no fixed relative path to this one).
- **Grid widgets** (`Resources/js-src/app/widgets/{data-grid,dialog,record-form-modal}.ts`) + their
  `DataGrid` option `onRowClick(row, event)`: makes whole rows clickable (pointer cursor + hover,
  `aaxis-grid__row--clickable`; clicks on buttons/links/inputs/the actions cell keep their own
  behavior) — NOTE it DISABLES the cells' click-to-copy, the two gestures share one click. Used by
  the ontology Flows page to open the editor (no separate edit action there anymore).
  per-user layout store: `Entity/GridPreference`, `Manager/GridPreferenceManager`,
  `Controller/GridPreferenceController` (`aaxis_common_grid_preference_*`), table
  `aaxis_grid_preference`. Imported by consumers as `aaxiscommon/js/app/widgets/*`.
  - `onAction(actionKey, row, event?)` — the grid forwards the raw MouseEvent so NAVIGATING
    actions can honor **cmd/ctrl+click = open in a new tab** via the named export
    `navigateTo(url, event?)` (row actions are `<button>`s, so the browser can't offer its native
    gesture). Any handler that ends in `window.location.assign/href` should call `navigateTo`
    with the forwarded event instead.
  - `RecordFormModal` shows a **busy spinner inside the submit button** while `onSubmit` is in
    flight (`.aaxis-rfm__submit-spinner`, same treatment as the flow editor's save/debug buttons),
    so every consumer — Systems, Entities, … — gets the feedback without opting in.
  - WAITING (2026-12-23): `busy(message | null)` veils the form (`.aaxis-rfm__busy`: spinner +
    the message, default `aaxis.common.grid.loading`; `aria-busy` on the form) while it waits for
    the server — Submit is blocked (`isBusy()`), the actions row sits ABOVE the veil so Cancel /
    ✕ / Escape still close. `rebuild(fields, values?)` is the public `rebuildFields` (no-op once
    closed — so is every late `busy`/rebuild), so a form can OPEN AT ONCE and fill in when its
    data arrives instead of opening late with no feedback. `FieldChangeApi` carries both
    `busy(message|null)` and `showError(message)`; `showError('')` clears the box. The error box
    (`.aaxis-rfm__alert`) sits ABOVE THE BUTTONS since then — at the top of a long form a refused
    save looked silent. `DataGrid.setFetching(bool)` (client mode) dims the body like a remote
    fetch, and `aaxis-grid--fetching` now also runs a 3px bar along the grid's top.
  - `RecordFormModal` top-level fields stack one-per-line by default. To put several on one line,
    give them the same `row: '<id>'` and a `width: '<n>%'` (the number is the flex ratio, e.g.
    45/45/10). `collection` fields can't share a row. CSS: `.aaxis-rfm__row` in `grid.scss`.
  - `RecordFormModal` field types: text / `password` (show-hide eye toggle; value is NOT trimmed —
    the input carries `data-type="password"` so reads survive the toggle flipping its `type`; the
    toggle needs its `z-index: 2` — Oro's global `input:focus` rule sets `z-index: 1`, which DOES
    apply because the input is a flex item of `.aaxis-rfm__password`, and without the override the
    focused input paints over the icon exactly while the value is being edited) /
    textarea / number (`min`/`max` validated on submit + set as input attrs) / boolean / select /
    collection. Any non-collection field takes an optional `hint` (muted helper line under the
    control, `.aaxis-rfm__hint`) and `disabled: true` (grayed control — still collected on submit
    but skips required/min-max validation; prefer disabling over hiding conditional fields).
    Modal option `resizable: false` removes the dialog's resize handle. The show/hide labels are
    `aaxis.common.grid.show_value` / `hide_value` (jsmessages).
  - A `select` with `picker: {placeholder?, addNew?: {label, onAdd(api)}, refresh?: () => Promise<SelectOption[]>}`
    renders a TYPE-TO-FILTER picker instead of Select2 (the ontology flow editor's connector
    picker, made reusable — 2026-11-24): a filter box + dropdown list (`.aaxis-rfm__picker*`;
    the text showing the current pick is no filter, Enter takes the first match, options pick on
    POINTERDOWN because the box's blur would hide the list first) in front of a HIDDEN `<select
    data-field data-picker>` that holds the value — so reading, `required` validation (the error
    paints the filter box) and `onFieldChange` work exactly as for any select, and Select2 skips
    it. `addNew` closes the list with an "Add new …" entry; `refresh` adds a refresh button (the
    pick survives while it still exists, otherwise it clears WITH a change). `onAdd` gets a
    `SelectPickerApi` {refresh, values, pick} that resolves the picker rendered NOW, so it stays
    valid across `rebuildFields` (e.g. a new-tab round trip). Top-level fields only. Strings:
    `aaxis.common.grid.picker_refresh` / `picker_no_match`. First consumer: Ontology's Entities
    form (System).
  - A `boolean` renders on a `.aaxis-rfm__switch-line` as tall as the single-line controls
    (36px), so in a shared `row` the switch centres on the inputs' line; its `hint` reads to the
    RIGHT of the switch instead of under it. Switches inside collection cells are centred blocks
    (inline they rode the text baseline, ~3px above the row's centre).
  - A top-level `collection` with `fill: true` takes the form's remaining height and only its ROWS
    scroll (`.aaxis-rfm__body--fill` + `.aaxis-rfm__collection--fill`; the table sits in
    `[data-role="collection-scroll"]` — always, filling or not — with a sticky header). The fields
    above, the collection title and its add-row button stay in view; on a window too short even
    for that, the collection keeps 180px and the body scrolls as before. Ignored inside a
    `tabGroup`. Adding a row scrolls it into view.
  - A `collection` can be `readonly: true` (2026-12-23): rows are SHOWN, not edited — each cell
    is text (a select's option label, a switch a check mark / dash) over a HIDDEN CARRIER
    (`<input type=hidden data-field>`, a hidden checkbox for a switch) so `collectCollection`
    and submit read it like any control; no add-row button; rows can still be removed. And
    `reload: {label, load(rows)}` adds a refresh button (`data-role="reload-rows"`, in
    `.aaxis-rfm__collection-tools` beside add-row, alone when readonly): `load` gets the current
    rows and resolves the rows to show instead; the button is disabled + spinning meanwhile, a
    rejection leaves the rows. `FieldChangeApi.rebuildFields(fields, values?)` takes values that
    replace collected ones on the way (e.g. a collection's rows). A readonly collection carries
    `aaxis-rfm__collection--readonly` (its value cells tinted like disabled controls) and a
    collection's `hint` shows under its title. `load` may resolve `ReloadResult {rows, message}`:
    the message shows beside the button (`data-role="reload-status"`, aria-live); a rejection's
    message shows there in red. `rowClass(row)` adds classes per row — oro-common styles
    `aaxis-rfm__collection-row--new` light green (over the readonly tint). Per sub-field:
    `editable: true` keeps that column a real control in a readonly collection (e.g. an Enabled
    switch); `disabledWhen(row)` disables that row's control (still collected); a boolean's
    `dimsRow: true` mutes its row while off (`aaxis-rfm__collection-row--off`: grey text, the
    readonly text struck through; a delegated change handler on `[data-dims-row]` follows the
    switch). A disabled switch reads as disabled (half opacity, not-allowed cursor). ⚠️ A switch's real
    checkbox is absolute + invisible: it is typed (`input[type="checkbox"]`) to out-rank Oro's
    `[type=checkbox]:disabled {opacity: .5}`, and the cells' `td input {width: 100% !important}`
    skips checkboxes — it stretched the box over the dialog's width, invisibly covering the row's
    trash (and, disabled, showing as a bar). The label is `position: relative` (ontology's
    `.aaxis-flow-editor__switch` too — so a switch that its own class places ABSOLUTELY must
    out-rank it with two classes, like ontology's `.aaxis-dwl-input .aaxis-dwl-input__switch`;
    with one class the later rule won and the switch fell below its input): it must be the box's containing block, or a switch at the
    bottom of a scrolled list placed its box ~2000px down against the dialog, and the click's
    focus scrolled the overflow-hidden dialog there — the popup went blank. First consumer:
    Ontology's internal-entity attribute list (mirrors the Oro entity, refreshed from it).
  - A DISABLED Select2 combo looks disabled (`.select2-container-disabled .select2-choice`:
    `#e9ecef`, muted text, not-allowed cursor, faded arrow — in both the record form and
    `.aaxis-dialog`): Oro's own rule is scoped to `.select2.select2-container-disabled`, a class
    these containers do not carry, so a disabled Storage combo used to look editable. Select2's
    clear "x" (`.select2-search-choice-close`, a fixed `top: 6px` for Oro's 32px combo) is centred
    in the 36px ones.
  - The collection row's delete is a bare glyph (`.aaxis-rfm__row-remove`, no `btn` box), and like
    every icon button it drops Oro's mouse-click focus ring (`:focus:not(:focus-visible)`).
  - `GridAction` renders either an `icon` (Font-Awesome class) **or** a `badge` — a short text pill
    (`.aaxis-grid__action-badge`) for actions that read better as a word than a glyph, e.g. Ontology's
    `dwl`. Both fields are optional; set exactly one. ⚠️ `.aaxis-grid__badge` is a DIFFERENT, older
    class (the boolean column's on/off pill) — don't conflate them.
  - `GridAction.menu: GridAction[]` (2026-11-25) makes an action a DROPDOWN: its button (the
    action's `icon`, default `fa-ellipsis-v`; `data-menu`, NOT `data-action`; `aria-haspopup`/
    `aria-expanded`, `is-open` while shown) opens `.aaxis-grid__rowmenu` — FIXED-positioned
    outside the scroll container like the column menu, right-aligned under the button, flipped
    above near the viewport bottom — listing the children (icon or badge + label, `--danger`
    variant, per-row `disabled`/`disabledTitle`). A pick calls `onAction(<child key>, row, event)`;
    the menu's own key is never dispatched. It closes on a pick, an outside click, Escape (focus
    back to its button), the scroll container's scroll, window resize and every body re-render.
    Opened from the keyboard (click `detail === 0`) it focuses the first enabled item; Up/Down
    move between enabled items. Counts as ONE icon in `actionsColumnWidth()`. First consumer:
    Ontology's Entities grid (dwl / Clean-up / delete).
  - The filter popover and the column menu close on **Escape** as well as on an outside click
    (`onDocKeydown` → `onEscape`, torn down in `dispose()` alongside the click handler); Escape on
    the filter returns focus to its funnel button.
  - `DataGrid.setFilter(key, {operator, value} | null)` applies/clears a column filter
    programmatically — for deep links that arrive pre-filtered (Ontology's Entities → Data View
    action). It resets to page 1 and re-renders, exactly like the filter popover's Apply, and the
    filter stays visible and clearable in the UI.
  - `DataGridOptions.urlState: true` (opt-in, 2026-11-24 — every Ontology list page sets it) MIRRORS
    the sort and the filters into the page URL so a refresh, a bookmark or a shared link shows the
    same view: `sort=<key>` / `sort=-<key>` and `f.<key>=<operator>:<value>` (+ `f.<key>.mode=date`,
    `f.<key>.path=<json path>`), written with `history.replaceState` (no history entry; every other
    parameter and the hash are kept) on header sort, filter Apply/Clear and `setFilter()`, and read
    back in the CONSTRUCTOR so the first render is already sorted/filtered. Restore ignores unknown
    columns, non-sortable/filterable ones and operators the column type does not offer.
    `renderHead()` now repaints the sort caret and the active funnels itself (they were only set on
    clicks, so a restored state — or a head re-render — showed none); both indicator updates look
    in `$thead`, which exists before the table is attached.
  - `DataGridOptions.source(query) → Promise<{rows, total, page?}>` (2026-12-16) is the REMOTE
    mode, for lists too long to ship whole (first consumer: Ontology's Data View, 264k records):
    the grid asks for ONE page — on mount, on every sort / filter / page / page-size change
    (`refresh()`), when saved preferences change the page size, and on the public `reload()`
    (a Refresh button; resolves once shown) — and the server sorts, filters and counts. The
    `GridQuery` is `{page, pageSize, sort: {key, dir}|null, filters: [{key, operator, value,
    dateMode?, jsonPath?, range?}]}`; a datetime filter's `range` is the UTC interval
    `[start, end)` of the LOCAL minute (or day in date mode) the user typed — the client
    matcher's own semantics, so the server needs no time zone (null = unparseable, no row
    matches). Only the LATEST request's answer is shown (`requestSeq`); a rejection keeps the
    rows on screen (the consumer flashes); an answer with no rows but a total past the current
    page re-asks for the last page; `page` in the answer moves the pager. While a request runs
    the root has `aaxis-grid--fetching` (body dimmed) + `aria-busy`; the overlay still covers
    only the first load. `setRows()` / `rows` are not used in this mode, and `setFilter()`
    may be called BEFORE `mount()` (the first request carries it — the indicators wait for the
    head).
  - **Long grids scroll internally, never the page**: the table lives in `.aaxis-grid__scroll`
    (`fitScrollHeight()` caps it with a max-height measured top-edge → viewport bottom, refit on
    window resize and from `updatePager()` since the pager sits ABOVE the table and shifts it when
    appearing; max-height, not height, so short grids stay compact) with STICKY `thead th` (solid
    `#f1f4f8` copy of the header tint + a box-shadow hairline — without them scrolled rows show
    through and the bordered-table line scrolls away). The filter popover / column menu stay
    OUTSIDE the wrapper (it would clip them); their rect-based positioning is wrapper-insensitive.
  - ⚠️ **The actions column width is computed, not fixed.** The table is `table-layout: fixed` and
    every `td` ellipsizes, so a too-narrow actions cell doesn't wrap — it silently *hides* buttons
    (the symptom is a lone "DWL …" where three actions should be). `actionsColumnWidth()` sizes the
    header cell inline from the action set (~28px per icon, badge length + padding, floored at the
    historical 110px so icon-only grids are unchanged), and `td.aaxis-grid__col-actions` overrides
    the ellipsis with `overflow: visible` so any future underestimate spills visibly instead of
    disappearing. Adding an action with wide content? Check the estimate there.
  - `Dialog` options: `width`, `height`, `movable` (adds a drag handle on the header — the dialog is
    flex-centred until the first drag, then pinned to `position: fixed` left/top so pointer moves can
    place it directly; drags starting on ✕ are ignored), `bodyClass` (styling hook on the body, e.g.
    Ontology's `.aaxis-dwl` turns it into a flex column so the CSS resize handle grows the content
    instead of scrolling it), and `onClose`. ✕ / Escape / backdrop all close and clean up.
  - `RecordFormModal` extras: consecutive fields sharing a `tabGroup` render as a tab strip (one
    tab per field, labelled by `tabLabel`; inactive panels stay in the DOM so values still
    collect; a collection in a tab drops its own title). Modal option `testAction: {label, onTest}`
    adds a button on the LEFT of Cancel/Submit — `onTest(values)` gets the current values
    (unvalidated) and resolves a `TestOutcome` `{success, message?, steps?}` rendered as a
    checklist above the actions row (strings: `aaxis.common.grid.testing/test_success/test_error`).
  - Oro's admin theme gives inputs/selects/textareas a **fixed width**, so `grid.scss` re-asserts
    `width: 100%` with element-qualified selectors (`input.aaxis-rfm__control`, …). Any new control
    markup must keep the `aaxis-rfm__control` class or it will render ~230px wide and break
    multi-field rows. The theme also adds `margin-bottom: 8px` to every control; `grid.scss` zeroes
    it (fields own their spacing, and the stray margin made the password wrapper 8px taller than
    its input, which pushed the absolutely-centered show/hide toggle off-centre).
  - Selects are upgraded to **Select2**, which copies the original `<select>`'s classes onto the
    generated `.select2-container` — so `.form-control`'s padding/height land on the container, and
    Oro pins `.select2-container` at `height: 32px`. The combo's height therefore belongs on the
    CONTAINER (a taller `.select2-choice` just overflows the visible border), and `.select2-chosen`
    needs `height: auto` or its fixed 30px pins the label to the top of the combo. `grid.scss` does
    this for both `.aaxis-rfm` and `.aaxis-dialog`; keep the two blocks in step.
- **Connection-test registry** — `Connection/ConnectionTesterInterface`,
  `Connection/ConnectionTestRegistry` (tagged-locator, `index_by: tool`),
  `Controller/ConnectionTestController` (`aaxis_common_connection_test`), and
  `Resources/js-src/app/components/connection-test-component.ts`. Feature bundles supply per-tool
  testers tagged `aaxis_common.connection_tester` (`tool: <key>`). See any feature bundle's
  `CLAUDE.md` for the contributor side.
- **`Command/HistoryRetentionPurger`** — shared `purge(entityClass, days)` for the bundles' nightly
  history-cleanup cron commands.
- **`Resources/views/Tools/help.html.twig`** — shared tool-help Twig macro; partials import it as
  `@AaxisCommon/Tools/help.html.twig`.

## Gotchas / rules

- **Dependency direction is one-way**: CommonBundle must NOT reference any feature bundle's classes.
  Cross-bundle collaboration goes through interfaces + DI tags (the connection-test registry is the
  reference example). If you find yourself wanting to `use Aaxis\Bundle\(Dev)ToolsBundle\...` here,
  invert it with a tag/interface instead.
- The `aaxis_common` ACL gates `GridPreferenceController` and `ConnectionTestController`; it's granted
  to the admin role by `Migrations/Data/ORM/LoadAaxisCommonAdminPermissions`.
- Schema is a single consolidated installer (`Migrations/Schema/AaxisCommonBundleInstaller`) — this is
  pre-production, so edit the install rather than adding upgrade migrations.
- In TS classes extending Oro's `BaseComponent` (any bundle), never use class-field initializers:
  the base constructor calls `initialize()` before they run, and they then overwrite whatever
  `initialize()` assigned. Declare fields with `!:` and assign them in `initialize()`. Plain
  classes (the DataGrid/Dialog widgets here) are unaffected.
- **Cache-safe asset builds** (2026-11-25): before `oro:assets:build`, after compiling, the listener
  (1) mirrors the bundle's `Resources/public` into its installed copy `public/bundles/<bundle>`
  (`TypeScriptCompiler::syncInstalledAssets()`, delete on — a symlinked install is skipped). Webpack
  resolves `<bundle>/js/...` and the SCSS from public/bundles, which `oro:assets:install` COPIES by
  default, so a bare build used to bundle STALE JS/SCSS (the old manual `cp -a` workaround).
  (2) Writes a NEW `public/build/build_version.txt` ONCE per process (`bumpAssetsVersion()`, static
  flag — every Aaxis bundle's listener runs). Oro appends that version to every asset URL and
  webpack bakes it into `chunk/<name>.js?v=…` when it starts — hence BEFORE the build, never after
  (chunk URLs would keep the old version). Oro bumps it only on composer install/update, so builds
  without Composer kept the old URLs and long-cached browsers ran the previous JS against the new
  server. Residual race: pages served DURING a build already carry the new version — build in
  maintenance mode. `assetsDirName` (5th constructor arg) overrides the public/bundles folder name
  (default: label lowercased minus "Bundle").
- Only the `.ts` sources in `Resources/js-src` are committed. The emitted `.js`/`.d.ts` under
  `Resources/public/js` are **generated** at asset-build time and **git-ignored** — never commit or
  hand-edit them. `TypeScriptCompiler` now also rebuilds when this bundle is installed under
  `vendor/aaxisdigital/oro*`, and the asset build **fails loudly** (no silent skip) if `tsc` is
  missing or compilation fails — so the consuming app must have `typescript` installed
  (`node_modules/.bin/tsc`).

## Verify after changes

```bash
php bin/console cache:clear --no-interaction
php bin/console debug:router | grep aaxis_common
php bin/console debug:container --tag=aaxis_common.connection_tester   # all bundles' testers visible
```
`lint:container` currently fails on an unrelated pre-existing Oro alias issue
(`UserAuthorizationCheckerInterface`); use `cache:clear` as the compile check.

## Tests

- **PHP** — `Tests/Unit`, PHPUnit **9.6** (the version the Oro 7.0 platform pins; write `@dataProvider` docblocks, no `withConsecutive`).
  From an Oro application that has this bundle installed:
  `php vendor/phpunit/phpunit/phpunit -c vendor/aaxisdigital/oro-common/phpunit.xml.dist` (add `--coverage-text` with pcov/xdebug loaded).
  `Tests/bootstrap.php` finds the app's autoloader (override with `AAXIS_AUTOLOAD`) and pins this bundle's namespace to the working copy, so it never tests a stale `vendor/` copy.
  `Tests/Unit/DependencyInjection/ServiceWiringTest` loads the real `services.yml` and fails if a service names a missing class or passes the wrong number of constructor arguments — keep it green when refactoring constructors.
- **TypeScript** — `Tests/js/**/*.test.ts` (kept outside `Resources/js-src`, so `tsc` never emits them), Vitest + jsdom: `npm install && npm test` (`npm run test:coverage`).
  `vitest.config.ts` aliases Oro's AMD modules (`orotranslation/js/translator`, `routing`, `oroui/js/messenger`, `oroui/js/modal`, …) to the stand-ins in `Tests/js/stubs/`; jQuery is the real one. Extend a stub additively when a test needs more of it.
- **Sonar coverage scope**: everything counts except `Migrations/**`, `*Bundle.php`, `Resources/js-src/types/**` (they need a live DB/container or are pure declarations). Do not add `@codeCoverageIgnore`/`v8 ignore` to reach a number.
- Several Sonar findings are **triaged on purpose** (FALSE-POSITIVE/WONTFIX with a written rationale in the SonarQube UI): the `/* @theme: admin.oro; */` directive at the top of each SCSS file is Oro's theme marker, not commented-out code — do not remove it.
