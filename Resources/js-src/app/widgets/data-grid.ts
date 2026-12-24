import $ from 'jquery';
import __ from 'orotranslation/js/translator';

export type GridColumnType = 'text' | 'boolean' | 'number' | 'datetime' | 'json';

/**
 * Navigates to a page the way a LINK would: cmd/ctrl+click opens a new tab, a plain click
 * replaces the current page. For grid row actions and toolbar buttons that lead somewhere —
 * they render as <button>, so without this the browser cannot offer its native new-tab gesture.
 */
export function navigateTo(url: string, event?: MouseEvent | null): void {
    if (event && (event.metaKey || event.ctrlKey)) {
        window.open(url, '_blank', 'noopener');
        return;
    }
    window.location.assign(url);
}

export interface GridColumn {
    /** Property name on the row object. */
    key: string;
    /** Header label (already translated). */
    label: string;
    /** Default rendering / filter control. Defaults to 'text'. */
    type?: GridColumnType;
    /** Whether the column header can sort. Defaults to true. */
    sortable?: boolean;
    /** Whether the column has a filter control. Defaults to true. */
    filterable?: boolean;
    /** Whether the column can be hidden via the column-settings menu. Defaults to true. */
    hideable?: boolean;
    /** Whether the column starts hidden. Defaults to false. */
    hidden?: boolean;
    /** Optional fixed width (CSS value). */
    width?: string;
    /** Custom cell renderer; returns a string or a DOM/jQuery node. */
    render?: (row: any) => any;
    /**
     * Value copied when the cell is clicked. Needed for columns whose render() returns a node
     * (e.g. a truncated value with a preview button); for plain/string cells the shown text is
     * copied automatically.
     */
    copyValue?: (row: any) => string;
}

export interface GridAction {
    key: string;
    label: string;
    /** Font-Awesome class (e.g. 'fa-pencil'). Ignored when {@see badge} is set. */
    icon?: string;
    /**
     * Renders a short text pill instead of an icon (e.g. 'dwl') — for actions that open a named
     * sub-tool and read better as a word than as a glyph. Takes precedence over {@see icon}.
     */
    badge?: string;
    variant?: 'default' | 'danger';
    /**
     * Per-row predicate: when it returns true the action button is rendered disabled (greyed,
     * non-clickable) for that row. Use {@see disabledTitle} to explain why.
     */
    disabled?: (row: any) => boolean;
    /** Tooltip shown on the action button when {@see disabled} returns true for the row. */
    disabledTitle?: string;
    /**
     * Makes this action a MENU: its button (the {@see icon}, by default a vertical ellipsis) opens a
     * dropdown listing these actions — icon or badge + label each, their variant and per-row
     * {@see disabled} honoured — and picking one calls `onAction` with THAT action's key (the menu's
     * own key is never dispatched). Keeps a row's visible icons few when it has many actions.
     */
    menu?: GridAction[];
}

export interface DataGridOptions {
    columns: GridColumn[];
    rows?: any[];
    idKey?: string;
    actions?: GridAction[];
    emptyText?: string;
    pageSize?: number;
    pageSizeOptions?: number[];
    /** Identifier used to persist per-user layout (order/visibility/page size). */
    gridKey?: string;
    /** URL for GET/PUT of the per-user preferences (already includes the grid key). */
    preferencesUrl?: string;
    onAction?: (actionKey: string, row: any, event?: MouseEvent) => void;
    /**
     * Makes every row clickable (pointer cursor): clicks anywhere outside interactive elements
     * fire this instead. NOTE: enabling it DISABLES the cells' click-to-copy behavior — the two
     * gestures cannot coexist on the same click.
     */
    onRowClick?: (row: any, event: MouseEvent) => void;
    /**
     * Mirrors the sort and the column filters into the page URL (history.replaceState, other query
     * parameters kept) and restores them from it on construction — so a refresh, a bookmark or a
     * shared link shows the same view. Parameters: `sort=<key>` / `sort=-<key>` (descending) and
     * `f.<key>=<operator>:<value>`, plus `f.<key>.mode=date` (a date-only datetime filter) and
     * `f.<key>.path=<json path>`. Unknown columns, non-sortable/filterable ones and operators the
     * column type does not offer are ignored.
     */
    urlState?: boolean;
    /**
     * REMOTE mode: the grid asks for ONE page at a time and the server sorts, filters and counts
     * (for lists too long to ship whole). Called on mount, on every sort / filter / page / page
     * size change and on {@see DataGrid.reload}; only the latest answer is shown. `rows` and
     * {@see DataGrid.setRows} are not used then. A rejection keeps the rows already shown (the
     * consumer reports the error).
     */
    source?: (query: GridQuery) => Promise<GridPage>;
}

/** One filter of a {@see GridQuery}, as the filter popover set it. */
export interface GridQueryFilter {
    key: string;
    operator: string;
    value: string;
    /** datetime columns: 'date' compares calendar days, otherwise minutes. */
    dateMode?: 'date' | 'datetime';
    /** json columns: the dot path inside the value. */
    jsonPath?: string;
    /**
     * datetime columns (every operator but not_empty): the filter's minute — or day, in date
     * mode — as the half-open UTC interval [start, end), ISO 8601. Worked out in the BROWSER's
     * time zone, where the user typed it: equals = inside, after = at or past `end`, before =
     * before `start`. Null when the value does not parse (no row matches, as on the client).
     */
    range?: {start: string; end: string} | null;
}

/** What a remote {@see DataGridOptions.source} is asked for. */
export interface GridQuery {
    /** 1-based. */
    page: number;
    pageSize: number;
    /** Null = the server's default order. */
    sort: {key: string; dir: 'asc' | 'desc'} | null;
    filters: GridQueryFilter[];
}

/** A remote {@see DataGridOptions.source}'s answer. */
export interface GridPage {
    /** The rows of the page, in order. */
    rows: any[];
    /** How many rows match the filters, over all pages. */
    total: number;
    /** The page actually served, when the server moved the one asked (e.g. past the end). */
    page?: number;
}

/** URL parameter of the sort ({@see DataGridOptions.urlState}). */
const URL_SORT = 'sort';
/** URL parameter prefix of a column filter ({@see DataGridOptions.urlState}). */
const URL_FILTER = 'f.';

interface ColumnFilter {
    operator: string;
    value: any;
    dateMode?: 'date' | 'datetime';
    jsonPath?: string;
}

/**
 * Reusable, self-contained data grid with per-column header sorting and per-column filtering.
 *
 * Each filterable column header shows a funnel icon (greyed when no filter is set, dark when
 * active). Clicking it opens a popover with a type-aware operator and value control. Sorting and
 * filtering happen client-side — or on the server, page by page, with {@see DataGridOptions.source}.
 */
export default class DataGrid {
    private readonly columns: GridColumn[];
    private readonly actions: GridAction[];
    /** The open row-action menu (GridAction.menu): its action key and row id, null when closed. */
    private rowMenuFor: {key: string; id: string} | null = null;
    private $rowMenu: any = null;
    private readonly idKey: string;
    private readonly emptyText: string;
    private readonly onAction?: (actionKey: string, row: any, event?: MouseEvent) => void;
    private readonly onRowClick?: (row: any, event: MouseEvent) => void;

    private rows: any[] = [];
    private loaded = false;
    private sortKey: string | null = null;
    private sortDir: 'asc' | 'desc' = 'asc';
    private filters: Record<string, ColumnFilter> = {};
    private hiddenColumns: Record<string, boolean> = {};
    private columnOrder: string[] = [];
    private dragKey: string | null = null;
    private readonly gridKey?: string;
    private readonly preferencesUrl?: string;
    private readonly urlState: boolean;
    /** Remote mode ({@see DataGridOptions.source}): `rows` is then the page on screen. */
    private readonly source?: (query: GridQuery) => Promise<GridPage>;
    /** Remote mode: the rows matching the filters, over all pages. */
    private remoteTotal = 0;
    /** Remote mode: numbers the page requests, so a late answer never replaces a newer one. */
    private requestSeq = 0;

    private readonly pageSizeOptions: number[];
    private pageSize: number;
    private currentPage = 1;

    private $root: any = null;
    private $scroll: any = null;
    private $thead: any = null;
    private $tbody: any = null;
    private $popover: any = null;
    private $pager: any = null;
    private $colMenu: any = null;
    private $overlay: any = null;
    private popoverCol: GridColumn | null = null;
    private readonly onDocClick: (e: any) => void;
    private readonly onDocKeydown: (e: any) => void;
    private readonly onWinResize = () => {
        this.closeRowMenu();
        this.fitScrollHeight();
    };

    constructor(options: DataGridOptions) {
        this.columns = options.columns;
        this.actions = options.actions || [];
        this.idKey = options.idKey || 'id';
        this.emptyText = options.emptyText || __('aaxis.common.grid.empty');
        this.onAction = options.onAction;
        this.onRowClick = options.onRowClick;
        this.rows = options.rows || [];
        this.pageSizeOptions = options.pageSizeOptions || [10, 25, 50, 100];
        this.pageSize = options.pageSize || 25;
        this.gridKey = options.gridKey;
        this.preferencesUrl = options.preferencesUrl;
        this.urlState = options.urlState === true;
        this.source = options.source;
        this.columnOrder = this.columns.map(col => col.key);
        this.columns.forEach(col => {
            if (col.hidden) {
                this.hiddenColumns[col.key] = true;
            }
        });
        this.onDocClick = (e: any) => this.maybeCloseFilter(e);
        this.onDocKeydown = (e: any) => this.onEscape(e);
        if (this.urlState) {
            this.restoreUrlState();
        }
    }

    /** Reads the sort and the filters the URL carries ({@see DataGridOptions.urlState}). */
    private restoreUrlState(): void {
        const params = new URLSearchParams(window.location.search);
        const sort = params.get(URL_SORT) || '';
        const desc = sort.startsWith('-');
        const sortKey = desc ? sort.slice(1) : sort;
        if (this.columns.some(col => col.key === sortKey && col.sortable !== false)) {
            this.sortKey = sortKey;
            this.sortDir = desc ? 'desc' : 'asc';
        }
        this.columns.filter(col => col.filterable !== false).forEach(col => {
            const raw = params.get(URL_FILTER + col.key);
            if (raw === null) {
                return;
            }
            // The operator never holds a ':', the value may.
            const at = raw.indexOf(':');
            const operator = at < 0 ? raw : raw.slice(0, at);
            if (!this.operatorsFor(col.type).includes(operator)) {
                return;
            }
            const path = params.get(`${URL_FILTER}${col.key}.path`);
            this.filters[col.key] = {
                operator,
                value: at < 0 ? '' : raw.slice(at + 1),
                dateMode: params.get(`${URL_FILTER}${col.key}.mode`) === 'date' ? 'date' : undefined,
                jsonPath: col.type === 'json' && path ? path : undefined
            };
        });
    }

    /**
     * Writes the current sort and filters into the URL (replacing whatever the grid wrote before,
     * keeping every other parameter) — without a navigation or a history entry.
     */
    private syncUrlState(): void {
        if (!this.urlState) {
            return;
        }
        const url = new URL(window.location.href);
        const params = url.searchParams;
        Array.from(params.keys())
            .filter(key => key === URL_SORT || key.startsWith(URL_FILTER))
            .forEach(key => params.delete(key));
        if (this.sortKey !== null) {
            params.set(URL_SORT, (this.sortDir === 'desc' ? '-' : '') + this.sortKey);
        }
        Object.keys(this.filters).forEach(key => {
            const filter = this.filters[key];
            params.set(URL_FILTER + key, `${filter.operator}:${filter.value ?? ''}`);
            if (filter.dateMode === 'date') {
                params.set(`${URL_FILTER}${key}.mode`, 'date');
            }
            if (filter.jsonPath) {
                params.set(`${URL_FILTER}${key}.path`, filter.jsonPath);
            }
        });
        const query = params.toString();
        window.history.replaceState(window.history.state, '', url.pathname + (query ? '?' + query : '') + url.hash);
    }

    /** Columns in the user-defined display order. */
    private orderedColumns(): GridColumn[] {
        const byKey: Record<string, GridColumn> = {};
        this.columns.forEach(col => {
            byKey[col.key] = col;
        });
        const ordered: GridColumn[] = [];
        this.columnOrder.forEach(key => {
            if (byKey[key]) {
                ordered.push(byKey[key]);
            }
        });
        // Append any columns missing from the saved order.
        this.columns.forEach(col => {
            if (!this.columnOrder.includes(col.key)) {
                ordered.push(col);
            }
        });
        return ordered;
    }

    /**
     * Columns actually rendered into the table, in display order. Hidden columns are omitted from
     * the DOM entirely rather than rendered and `display:none`-d: under `table-layout: fixed` a
     * hidden cell still claims an equal column share, which then collapses to zero width and leaves
     * dead space on the right. Skipping them lets the visible columns fill the full table width.
     */
    private visibleColumns(): GridColumn[] {
        return this.orderedColumns().filter(col => this.hiddenColumns[col.key] !== true);
    }

    /** Renders the grid into the given container (replaces its content). */
    mount($container: any): this {
        this.$root = $('<div/>', {'class': 'aaxis-grid'});

        const $table = $('<table/>', {'class': 'aaxis-grid__table grid table-hover table-bordered table'});
        this.$thead = $('<thead/>');
        this.$tbody = $('<tbody/>');
        $table.append(this.$thead, this.$tbody);
        this.renderHead();

        this.$popover = $('<div/>', {'class': 'aaxis-grid__popover', hidden: 'hidden'});
        this.$colMenu = $('<div/>', {'class': 'aaxis-grid__colmenu', hidden: 'hidden'});
        this.$overlay = $('<div/>', {'class': 'aaxis-grid__overlay'}).append(
            $('<span/>', {'class': 'aaxis-grid__overlay-spinner fa fa-spinner fa-spin', 'aria-hidden': 'true'}),
            $('<span/>', {'class': 'aaxis-grid__overlay-text', text: __('aaxis.common.grid.loading')})
        );
        this.$pager = this.buildPager();
        // The table lives in its OWN scroll container (viewport-fitted by fitScrollHeight, header
        // sticky) so a long grid scrolls internally instead of scrolling the whole page. The
        // popover/colmenu stay OUTSIDE it — the wrapper would clip them.
        this.$scroll = $('<div/>', {'class': 'aaxis-grid__scroll'}).append($table);
        // The row-action menu (GridAction.menu) is FIXED-positioned outside the scroll container,
        // like the column menu — the container would clip it.
        this.$rowMenu = $('<div/>', {'class': 'aaxis-grid__rowmenu', role: 'menu', hidden: 'hidden'});
        this.$root.append(this.$pager, this.$scroll, this.$popover, this.$colMenu, this.$rowMenu, this.$overlay);
        $container.empty().append(this.$root);

        this.$root.on('click', 'th[data-sort-key]', (e: any) => this.onHeaderClick(e));
        this.$root.on('click', '[data-role="filter-btn"]', (e: any) => this.onFilterButton(e));
        this.$root.on('click', '[data-action]', (e: any) => this.onActionClick(e));
        this.$root.on('click', '[data-menu]', (e: any) => this.onRowMenuButton(e));
        this.$rowMenu.on('click', '[data-menu-action]', (e: any) => this.onRowMenuPick(e));
        this.$rowMenu.on('keydown', (e: any) => this.onRowMenuKeydown(e));
        // Fixed positioning does not follow the rows: scrolling them closes the menu.
        this.$scroll.on('scroll', () => this.closeRowMenu());
        this.$root.on('click', 'td.aaxis-grid__cell--copyable', (e: any) => this.onCellCopy(e));
        this.$colMenu.on('change', '[data-col-toggle]', (e: any) => this.onColumnToggle(e));
        this.$colMenu.on('dragstart', '[data-col-key]', (e: any) => this.onColDragStart(e));
        this.$colMenu.on('dragover', '[data-col-key]', (e: any) => this.onColDragOver(e));
        this.$colMenu.on('drop', '[data-col-key]', (e: any) => e.preventDefault());
        this.$colMenu.on('dragend', '[data-col-key]', () => this.onColDragEnd());
        this.$pager.on('change', '[data-role="page-size"]', (e: any) => this.onPageSizeChange(e));
        this.$pager.on('click', '[data-role="prev"]', () => this.goToPage(this.currentPage - 1));
        this.$pager.on('click', '[data-role="next"]', () => this.goToPage(this.currentPage + 1));
        this.$pager.on('keydown', '[data-role="page-number"]', (e: any) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.goToPageInput($(e.currentTarget).text());
                $(e.currentTarget).trigger('blur');
            }
        });
        this.$pager.on('focusout', '[data-role="page-number"]', (e: any) => this.goToPageInput($(e.currentTarget).text()));
        $(document).on('click.aaxisGrid', this.onDocClick);
        $(document).on('keydown.aaxisGrid', this.onDocKeydown);
        $(window).on('resize.aaxisGrid', this.onWinResize);

        this.renderBody();
        this.updateOverlay();
        this.loadPreferences();
        if (this.source) {
            void this.fetchPage();
        }
        return this;
    }

    /**
     * Caps the table's scroll container to the room between its top edge and the viewport bottom,
     * so the grid scrolls internally rather than growing the page. max-height (not height) keeps
     * short grids content-sized. Re-run on window resize and after each body render (the pager
     * appearing above shifts the container down).
     */
    private fitScrollHeight(): void {
        const el = this.$scroll?.get(0);
        if (!el?.isConnected) {
            return;
        }
        const available = Math.floor(window.innerHeight - el.getBoundingClientRect().top - 24);
        this.$scroll.css('max-height', Math.max(220, available) + 'px');
    }

    /**
     * Shows a loading overlay over the grid until the first {@see setRows} call, so a slow server
     * response leaves a clear "Loading…" state rather than a blank table (or a misleading empty one).
     */
    private updateOverlay(): void {
        if (!this.$overlay || !this.$root) {
            return;
        }
        this.$root.toggleClass('aaxis-grid--loading', !this.loaded);
        if (this.loaded) {
            this.$overlay.attr('hidden', 'hidden');
        } else {
            this.$overlay.removeAttr('hidden');
        }
    }

    private renderHead(): void {
        this.$thead.empty().append(this.buildHeadRow());
        // A re-rendered head (column toggles/reorder) — and a restored URL state — keep their marks.
        this.updateSortIndicators();
        this.updateFilterIndicators();
    }

    private buildPager(): any {
        const $pager = $('<div/>', {'class': 'aaxis-grid__pager', hidden: 'hidden'});

        const $nav = $('<div/>', {'class': 'aaxis-grid__pager-nav'});

        // Editable page number: a contenteditable span (not an <input>) so it inherits the exact
        // text metrics of the surrounding labels and carries no native widget chrome to fight.
        const $info = $('<span/>', {'class': 'aaxis-grid__pager-info'});
        const $pageLabel = $('<span/>', {'class': 'aaxis-grid__pager-label', text: __('aaxis.common.grid.page_label')});
        const $page = $('<span/>', {
            'class': 'aaxis-grid__pager-page', 'data-role': 'page-number',
            contenteditable: 'true', role: 'textbox', spellcheck: 'false',
            title: __('aaxis.common.grid.go_to_page'), 'aria-label': __('aaxis.common.grid.go_to_page')
        });
        const $infoRest = $('<span/>', {'data-role': 'page-info-rest'});
        $info.append($pageLabel, $page, $infoRest);

        $nav.append(
            $('<button/>', {
                type: 'button', 'class': 'aaxis-grid__pager-btn', 'data-role': 'prev',
                title: __('aaxis.common.grid.prev'), 'aria-label': __('aaxis.common.grid.prev')
            }).append($('<span/>', {'class': 'fa fa-chevron-left', 'aria-hidden': 'true'})),
            $info,
            $('<button/>', {
                type: 'button', 'class': 'aaxis-grid__pager-btn', 'data-role': 'next',
                title: __('aaxis.common.grid.next'), 'aria-label': __('aaxis.common.grid.next')
            }).append($('<span/>', {'class': 'fa fa-chevron-right', 'aria-hidden': 'true'}))
        );

        const $size = $('<label/>', {'class': 'aaxis-grid__pagesize'});
        const $select = $('<select/>', {'class': 'aaxis-grid__pagesize-select', 'data-role': 'page-size'});
        this.pageSizeOptions.forEach(n => $select.append($('<option/>', {value: n, text: String(n)})));
        $select.val(String(this.pageSize));
        $size.append($('<span/>', {text: __('aaxis.common.grid.per_page')}), $select);

        $pager.append($nav, $size);
        return $pager;
    }

    /** Jumps to the given page number (clamped to the valid range). */
    private goToPageInput(value: any): void {
        const n = Number.parseInt(String(value), 10);
        if (Number.isNaN(n)) {
            // Invalid input: restore the displayed page.
            this.renderBody();
            return;
        }
        this.goToPage(n);
    }

    private onPageSizeChange(event: any): void {
        this.pageSize = Number($(event.currentTarget).val()) || 25;
        this.currentPage = 1;
        this.refresh();
        this.savePreferences();
    }

    /** Navigates to a 1-based page number, clamped to the available range. */
    private goToPage(page: number): void {
        const total = this.source ? this.remoteTotal : this.filteredSortedRows().length;
        const totalPages = Math.max(1, Math.ceil(total / this.pageSize));
        const target = Math.min(Math.max(1, page), totalPages);
        if (this.source && target === this.currentPage) {
            // Nothing to fetch — just put the page number back (a typed one may differ).
            this.renderBody();
            return;
        }
        this.currentPage = target;
        this.refresh();
    }

    /** After a sort / filter / page change: re-render the rows, or ask the server for them. */
    private refresh(): void {
        if (this.source) {
            void this.fetchPage();
        } else {
            this.renderBody();
        }
    }

    /**
     * Client mode: tells the grid its rows are being read again (e.g. after a save) — the body
     * dims and a bar runs along the top until `false`, as while a remote page is on its way.
     */
    setFetching(fetching: boolean): void {
        if (!this.$root) {
            return;
        }
        this.$root.toggleClass('aaxis-grid--fetching', fetching);
        if (fetching) {
            this.$root.attr('aria-busy', 'true');
        } else {
            this.$root.removeAttr('aria-busy');
        }
    }

    /**
     * Remote mode: asks the server for the current page again (a Refresh button). Resolves once
     * that answer is shown — or dropped for a newer request. Client mode: nothing to do.
     */
    reload(): Promise<void> {
        return this.fetchPage();
    }

    /** Remote mode: requests the current page and shows it, unless a newer request went out meanwhile. */
    private fetchPage(): Promise<void> {
        if (!this.source || !this.$root) {
            return Promise.resolve();
        }
        const seq = ++this.requestSeq;
        const current = (): boolean => seq === this.requestSeq && this.$root !== null;
        this.$root.addClass('aaxis-grid--fetching').attr('aria-busy', 'true');
        let again = false;

        return this.source(this.currentQuery()).then(result => {
            if (!current()) {
                return;
            }
            this.rows = Array.isArray(result?.rows) ? result.rows : [];
            this.remoteTotal = Math.max(0, Number(result?.total) || 0);
            if (typeof result?.page === 'number' && result.page >= 1) {
                this.currentPage = Math.floor(result.page);
            }
            const lastPage = Math.max(1, Math.ceil(this.remoteTotal / this.pageSize));
            // Asked past the end (rows were removed meanwhile): show the last page instead.
            again = this.rows.length === 0 && this.remoteTotal > 0 && this.currentPage > lastPage;
            if (again) {
                this.currentPage = lastPage;
            }
        }, () => {
            // The consumer reports the failure; the grid keeps what it showed.
        }).then(() => {
            if (!current()) {
                return undefined;
            }
            if (again) {
                return this.fetchPage();
            }
            this.loaded = true;
            this.$root.removeClass('aaxis-grid--fetching').removeAttr('aria-busy');
            this.renderBody();
            this.updateOverlay();

            return undefined;
        });
    }

    /** Remote mode: the request for the page on screen ({@see GridQuery}). */
    private currentQuery(): GridQuery {
        const filters: GridQueryFilter[] = [];
        Object.keys(this.filters).forEach(key => {
            const col = this.columns.find(c => c.key === key);
            if (!col) {
                return;
            }
            const f = this.filters[key];
            const filter: GridQueryFilter = {key, operator: f.operator, value: String(f.value ?? '')};
            if (f.dateMode) {
                filter.dateMode = f.dateMode;
            }
            if (f.jsonPath) {
                filter.jsonPath = f.jsonPath;
            }
            if (col.type === 'datetime' && f.operator !== 'not_empty') {
                filter.range = this.timeRange(f.value, f.dateMode);
            }
            filters.push(filter);
        });

        return {
            page: this.currentPage,
            pageSize: this.pageSize,
            sort: this.sortKey ? {key: this.sortKey, dir: this.sortDir} : null,
            filters
        };
    }

    /**
     * The local minute (or day, in date mode) a datetime filter value names, as a UTC interval —
     * exactly the values {@see matchDateTime} would count as "equal".
     */
    private timeRange(value: any, mode?: 'date' | 'datetime'): {start: string; end: string} | null {
        const time = this.toTime(value, mode);
        if (time === null) {
            return null;
        }
        const start = new Date(time);
        const end = mode === 'date'
            // The next local midnight (a DST day is not 24h long).
            ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
            : new Date(time + 60_000);

        return {start: start.toISOString(), end: end.toISOString()};
    }

    /** Client mode: the full row set, filtered/sorted/paged here. Remote mode does not use it. */
    setRows(rows: any[]): void {
        this.rows = rows || [];
        this.loaded = true;
        this.renderBody();
        this.updateOverlay();
    }

    // --- Header --------------------------------------------------------------

    private buildHeadRow(): any {
        const $tr = $('<tr/>');
        this.visibleColumns().forEach(col => {
            const sortable = col.sortable !== false;
            const $th = $('<th/>', {'data-col-key': col.key});
            if (col.width) {
                $th.css('width', col.width);
            }
            if (col.type === 'number' || col.type === 'boolean') {
                $th.addClass('aaxis-grid__col--center');
            }
            const $inner = $('<span/>', {'class': 'aaxis-grid__th-inner'});
            $inner.append($('<span/>', {'class': 'aaxis-grid__th-label', text: col.label}));

            if (sortable) {
                $th.attr('data-sort-key', col.key).addClass('aaxis-grid__th--sortable');
                $inner.append($('<span/>', {'class': 'aaxis-grid__sort-ind', 'data-role': 'sort-ind'}));
            }
            if (col.filterable !== false) {
                $inner.append($('<button/>', {
                    type: 'button',
                    'class': 'aaxis-grid__filter-btn',
                    'data-role': 'filter-btn',
                    'data-col': col.key,
                    title: __('aaxis.common.grid.filter_toggle'),
                    'aria-label': __('aaxis.common.grid.filter_toggle')
                }).append($('<span/>', {'class': 'fa fa-filter', 'aria-hidden': 'true'})));
            }
            $th.append($inner);
            $tr.append($th);
        });
        if (this.actions.length) {
            // The table is `table-layout: fixed`, so this width is authoritative for the whole
            // column — derive it from the actual action set instead of a constant, or a wider action
            // (e.g. a text badge) gets clipped away by the cell's overflow.
            $tr.append($('<th/>', {
                'class': 'aaxis-grid__col-actions', text: __('aaxis.common.grid.actions')
            }).css('width', this.actionsColumnWidth() + 'px'));
        }
        return $tr;
    }

    /**
     * Width needed to show every action button on one line: ~28px per icon, and for a text badge its
     * rendered length plus padding. Floored at 110px so icon-only grids keep their previous look.
     */
    private actionsColumnWidth(): number {
        const CELL_PADDING = 24;
        const ICON = 28;
        const width = this.actions.reduce(
            (sum, action) => sum + (action.badge ? action.badge.length * 8 + 26 : ICON),
            CELL_PADDING
        );

        return Math.max(width, 110);
    }

    private onHeaderClick(event: any): void {
        // Ignore clicks that originate on the filter funnel.
        if ($(event.target).closest('[data-role="filter-btn"]').length) {
            return;
        }
        const key = String($(event.currentTarget).attr('data-sort-key'));
        if (this.sortKey === key) {
            this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
            this.sortKey = key;
            this.sortDir = 'asc';
        }
        this.updateSortIndicators();
        this.currentPage = 1;
        this.refresh();
        this.syncUrlState();
    }

    private updateSortIndicators(): void {
        if (!this.$thead) {
            return; // not mounted yet (a filter or sort set before mount)
        }
        this.$thead.find('th[data-sort-key]').each((_i: number, el: any) => {
            const $th = $(el);
            const isActive = $th.attr('data-sort-key') === this.sortKey;
            $th.toggleClass('aaxis-grid__th--active', isActive);
            let caret = '';
            if (isActive) {
                caret = this.sortDir === 'asc' ? 'fa-caret-up' : 'fa-caret-down';
            }
            $th.find('[data-role="sort-ind"]').attr('class', 'aaxis-grid__sort-ind fa ' + caret);
        });
    }

    private updateFilterIndicators(): void {
        if (!this.$thead) {
            return;
        }
        this.$thead.find('[data-role="filter-btn"]').each((_i: number, el: any) => {
            const $btn = $(el);
            const key = String($btn.attr('data-col'));
            $btn.toggleClass('aaxis-grid__filter-btn--active', !!this.filters[key]);
        });
    }

    // --- Filter popover ------------------------------------------------------

    private operatorsFor(type: GridColumnType | undefined): string[] {
        switch (type) {
            case 'number':
                return ['equals', 'gt', 'lt', 'not_empty'];
            case 'datetime':
                return ['equals', 'after', 'before', 'not_empty'];
            case 'boolean':
                return ['equals', 'not_empty'];
            default:
                return ['contains', 'not_contains', 'starts_with', 'ends_with', 'equals', 'not_empty'];
        }
    }

    private onFilterButton(event: any): void {
        event.preventDefault();
        event.stopPropagation();
        const key = String($(event.currentTarget).attr('data-col'));
        const col = this.columns.find(c => c.key === key) || null;
        if (!col) {
            return;
        }
        if (this.popoverCol?.key === key && !this.$popover.attr('hidden')) {
            this.closeFilter();
            return;
        }
        this.openFilter(col, $(event.currentTarget));
    }

    private openFilter(col: GridColumn, $btn: any): void {
        this.popoverCol = col;
        const current: ColumnFilter = this.filters[col.key]
            || {operator: this.operatorsFor(col.type)[0], value: '', dateMode: 'datetime'};
        this.renderPopover(col, current);

        // Position under the funnel button, relative to the grid root, clamped to stay on-screen.
        const btnRect = $btn.get(0).getBoundingClientRect();
        const rootRect = this.$root.get(0).getBoundingClientRect();
        const rootWidth = this.$root.get(0).clientWidth;
        const popWidth = this.$popover.outerWidth() || 240;
        let left = btnRect.left - rootRect.left - 8;
        if (left + popWidth > rootWidth) {
            left = Math.max(0, rootWidth - popWidth - 4);
        }
        this.$popover.css({
            top: (btnRect.bottom - rootRect.top + 4) + 'px',
            left: Math.max(0, left) + 'px'
        });
        this.$popover.removeAttr('hidden');
    }

    private closeFilter(): void {
        if (this.$popover) {
            this.$popover.attr('hidden', 'hidden').empty();
        }
        this.popoverCol = null;
    }

    /**
     * Escape dismisses the filter popover / column menu, matching the click-outside behaviour —
     * a keyboard user shouldn't have to click elsewhere to get out of an opened popover.
     */
    private onEscape(event: any): void {
        if (event.key !== 'Escape') {
            return;
        }
        if (this.$colMenu && !this.$colMenu.attr('hidden')) {
            this.closeColumnSettings();
        }
        if (this.rowMenuFor) {
            this.closeRowMenu(true);
        }
        if (this.$popover && !this.$popover.attr('hidden')) {
            // The filter button keeps focus so the popover can be reopened with the keyboard.
            const key = this.popoverCol ? this.popoverCol.key : null;
            this.closeFilter();
            if (key !== null) {
                this.$root.find('[data-role="filter-btn"][data-col="' + key + '"]').trigger('focus');
            }
        }
    }

    private maybeCloseFilter(event: any): void {
        if (this.$colMenu && !this.$colMenu.attr('hidden')
            && !$(event.target).closest('.aaxis-grid__colmenu, [data-role="columns-settings"]').length) {
            this.closeColumnSettings();
        }
        if (this.rowMenuFor && !$(event.target).closest('.aaxis-grid__rowmenu, [data-menu]').length) {
            this.closeRowMenu();
        }
        if (!this.$popover || this.$popover.attr('hidden')) {
            return;
        }
        if ($(event.target).closest('.aaxis-grid__popover, [data-role="filter-btn"]').length) {
            return;
        }
        this.closeFilter();
    }

    private renderPopover(col: GridColumn, filter: ColumnFilter): void {
        this.$popover.empty();

        // For JSON columns, an optional attribute path (dot-separated) to filter a nested value.
        if (col.type === 'json') {
            const $pathRow = $('<div/>', {'class': 'aaxis-grid__popover-row'});
            $pathRow.append($('<input/>', {
                type: 'text', 'class': 'form-control', 'data-role': 'json-path',
                placeholder: __('aaxis.common.grid.json_path_placeholder'), autocomplete: 'off'
            }).val(filter.jsonPath != null ? String(filter.jsonPath) : ''));
            this.$popover.append($pathRow);
        }

        const $opRow = $('<div/>', {'class': 'aaxis-grid__popover-row'});
        const $op = $('<select/>', {'class': 'form-control aaxis-grid__popover-op', 'data-role': 'op'});
        this.operatorsFor(col.type).forEach(op => {
            $op.append($('<option/>', {value: op, text: __('aaxis.common.grid.op.' + op)}));
        });
        $op.val(filter.operator);
        $opRow.append($op);
        this.$popover.append($opRow);

        const $valueWrap = $('<div/>', {'class': 'aaxis-grid__popover-value', 'data-role': 'value-wrap'});
        this.$popover.append($valueWrap);
        this.renderValueControl(col, filter, $valueWrap);

        $op.on('change', () => {
            this.renderValueControl(col, {operator: String($op.val()), value: '', dateMode: filter.dateMode}, $valueWrap);
        });

        const $actions = $('<div/>', {'class': 'aaxis-grid__popover-actions'});
        $actions.append(
            $('<button/>', {type: 'button', 'class': 'btn btn-sm', 'data-role': 'filter-clear', text: __('aaxis.common.grid.filter_clear')}),
            $('<button/>', {type: 'button', 'class': 'btn btn-sm btn-primary', 'data-role': 'filter-apply', text: __('aaxis.common.grid.filter_apply')})
        );
        this.$popover.append($actions);

        $actions.find('[data-role="filter-apply"]').on('click', () => this.applyFilter(col));
        $actions.find('[data-role="filter-clear"]').on('click', () => this.clearFilter(col));
        this.$popover.find('input').on('keydown', (e: any) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.applyFilter(col);
            }
        });
    }

    private renderValueControl(col: GridColumn, filter: ColumnFilter, $wrap: any): void {
        $wrap.empty();
        if (filter.operator === 'not_empty') {
            return;
        }

        if (col.type === 'boolean') {
            $wrap.append($('<select/>', {'class': 'form-control', 'data-role': 'value'}).append(
                $('<option/>', {value: 'yes', text: __('aaxis.common.grid.yes')}),
                $('<option/>', {value: 'no', text: __('aaxis.common.grid.no')})
            ).val(filter.value === 'no' ? 'no' : 'yes'));
            return;
        }

        if (col.type === 'number') {
            $wrap.append($('<input/>', {
                type: 'number', 'class': 'form-control', 'data-role': 'value',
                placeholder: __('aaxis.common.grid.filter_placeholder')
            }).val(filter.value != null ? String(filter.value) : ''));
            return;
        }

        if (col.type === 'datetime') {
            const mode = filter.dateMode || 'datetime';
            const $modeSel = $('<select/>', {'class': 'form-control aaxis-grid__popover-datemode', 'data-role': 'date-mode'}).append(
                $('<option/>', {value: 'datetime', text: __('aaxis.common.grid.date_mode_datetime')}),
                $('<option/>', {value: 'date', text: __('aaxis.common.grid.date_mode_date')})
            ).val(mode);
            const $input = $('<input/>', {
                type: mode === 'date' ? 'date' : 'datetime-local',
                'class': 'form-control', 'data-role': 'value'
            }).val(filter.value != null ? String(filter.value) : '');
            $wrap.append($modeSel, $input);
            $modeSel.on('change', () => {
                const newMode = String($modeSel.val());
                $input.attr('type', newMode === 'date' ? 'date' : 'datetime-local').val('');
            });
            return;
        }

        $wrap.append($('<input/>', {
            type: 'text', 'class': 'form-control', 'data-role': 'value',
            placeholder: __('aaxis.common.grid.filter_placeholder'), autocomplete: 'off'
        }).val(filter.value != null ? String(filter.value) : ''));
    }

    private applyFilter(col: GridColumn): void {
        const operator = String(this.$popover.find('[data-role="op"]').val());
        const $value = this.$popover.find('[data-role="value"]');
        const value = $value.length ? String($value.val() || '') : '';
        const dateMode = this.$popover.find('[data-role="date-mode"]').length
            ? String(this.$popover.find('[data-role="date-mode"]').val())
            : undefined;
        const $path = this.$popover.find('[data-role="json-path"]');
        const jsonPath = $path.length ? String($path.val() || '').trim() : undefined;

        const hasValue = operator === 'not_empty' || value.trim() !== '';
        if (!hasValue && !(jsonPath && jsonPath !== '')) {
            // Nothing to filter by — treat as cleared.
            delete this.filters[col.key];
        } else {
            this.filters[col.key] = {
                operator,
                value,
                dateMode: dateMode as 'date' | 'datetime' | undefined,
                jsonPath: jsonPath || undefined
            };
        }
        this.updateFilterIndicators();
        this.closeFilter();
        this.currentPage = 1;
        this.refresh();
        this.syncUrlState();
    }

    /**
     * Applies a column filter programmatically — for deep links that arrive pre-filtered (e.g.
     * "show the Data View for THIS entity"). Pass null to clear the column's filter. Mirrors what
     * the filter popover does on Apply, including resetting to page 1.
     */
    setFilter(key: string, filter: {operator: string; value: any; jsonPath?: string} | null): void {
        if (filter === null) {
            delete this.filters[key];
        } else {
            this.filters[key] = {
                operator: filter.operator,
                value: filter.value,
                jsonPath: filter.jsonPath
            };
        }
        // Dismiss the popovers, like Apply/Clear do: an in-cell control that filters programmatically
        // (e.g. the Events page's "same uuid" button) stops the click from reaching the document
        // handler that would normally close them, and a popover left open still shows the PREVIOUS
        // filter — its Apply would then silently overwrite what was just set.
        this.closeFilter();
        this.closeColumnSettings();
        this.updateFilterIndicators();
        this.currentPage = 1;
        this.refresh();
        this.syncUrlState();
    }

    private clearFilter(col: GridColumn): void {
        delete this.filters[col.key];
        this.updateFilterIndicators();
        this.closeFilter();
        this.currentPage = 1;
        this.refresh();
        this.syncUrlState();
    }

    // --- Filtering / sorting -------------------------------------------------

    private matchFilter(col: GridColumn, rowValue: any, f: ColumnFilter): boolean {
        if (col.type === 'json') {
            return this.matchJson(rowValue, f);
        }
        if (f.operator === 'not_empty') {
            return rowValue !== null && rowValue !== undefined && String(rowValue).trim() !== '';
        }
        if (col.type === 'boolean') {
            return f.operator === 'equals' ? (!!rowValue === (String(f.value) === 'yes')) : true;
        }
        if (col.type === 'number') {
            return DataGrid.matchNumber(rowValue, f);
        }
        if (col.type === 'datetime') {
            return this.matchDateTime(rowValue, f);
        }

        return DataGrid.matchText(String(rowValue ?? '').toLowerCase(), f);
    }

    /** Unparseable filter input matches everything, so the grid does not blank out while typing. */
    private static matchNumber(rowValue: any, f: ColumnFilter): boolean {
        const rv = Number(rowValue);
        const fv = Number(f.value);
        if (Number.isNaN(fv)) {
            return true;
        }
        if (f.operator === 'gt') return rv > fv;
        if (f.operator === 'lt') return rv < fv;
        if (f.operator === 'equals') return rv === fv;

        return true;
    }

    /** A row whose date (or the filter's) cannot be parsed never matches. */
    private matchDateTime(rowValue: any, f: ColumnFilter): boolean {
        const rt = this.toTime(rowValue, f.dateMode);
        const ft = this.toTime(f.value, f.dateMode);
        if (rt === null || ft === null) {
            return false;
        }
        if (f.operator === 'after') return rt > ft;
        if (f.operator === 'before') return rt < ft;
        if (f.operator === 'equals') return rt === ft;

        return true;
    }

    /** The text operators, shared by plain-text columns and by JSON path lookups. */
    private static matchText(haystack: string, f: ColumnFilter): boolean {
        const fs = String(f.value ?? '').toLowerCase();
        switch (f.operator) {
            case 'contains': return haystack.includes(fs);
            case 'not_contains': return !haystack.includes(fs);
            case 'starts_with': return haystack.startsWith(fs);
            case 'ends_with': return haystack.endsWith(fs);
            case 'equals': return haystack === fs;
            default: return true;
        }
    }

    private matchJson(rowValue: any, f: ColumnFilter): boolean {
        const resolved = this.jsonValueAt(rowValue, f.jsonPath);
        if (f.operator === 'not_empty') {
            return resolved !== null && resolved.trim() !== '';
        }

        return DataGrid.matchText((resolved ?? '').toLowerCase(), f);
    }

    /**
     * Resolves a value inside a JSON payload. With no path, returns the whole JSON text; with a
     * dot-separated path, navigates nested keys and returns that value's text (objects are
     * JSON-stringified). Returns '' when the path is missing.
     */
    private jsonValueAt(rowValue: any, path?: string): string {
        let obj: any = rowValue;
        if (typeof rowValue === 'string') {
            try {
                obj = JSON.parse(rowValue);
            } catch (e) {
                // Not valid JSON — fall back to the raw text.
                return path ? '' : String(rowValue);
            }
        }
        if (!path) {
            return typeof obj === 'object' && obj !== null ? JSON.stringify(obj) : String(obj ?? '');
        }
        let cur = obj;
        const parts = path.split('.');
        for (const part of parts) {
            if (cur === null || typeof cur !== 'object') {
                return '';
            }
            cur = cur[part];
        }
        if (cur === null || cur === undefined) {
            return '';
        }
        return typeof cur === 'object' ? JSON.stringify(cur) : String(cur);
    }

    private toTime(value: any, mode?: 'date' | 'datetime'): number | null {
        if (value === null || value === undefined || value === '') {
            return null;
        }
        // A bare 'YYYY-MM-DD' (what the date box yields) is a LOCAL calendar day; `new Date()` would
        // read it as UTC midnight, i.e. the previous evening west of Greenwich.
        const d = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
            ? new Date(value + 'T00:00:00')
            : new Date(value);
        if (Number.isNaN(d.getTime())) {
            return null;
        }
        if (mode === 'date') {
            return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        }
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()).getTime();
    }

    private filteredSortedRows(): any[] {
        let rows = this.rows.slice();

        Object.keys(this.filters).forEach(key => {
            const col = this.columns.find(c => c.key === key);
            if (!col) {
                return;
            }
            const f = this.filters[key];
            rows = rows.filter(row => this.matchFilter(col, row[key], f));
        });

        if (this.sortKey) {
            const key = this.sortKey;
            const dir = this.sortDir === 'asc' ? 1 : -1;
            rows.sort((a, b) => {
                const av = a[key];
                const bv = b[key];
                if (typeof av === 'number' && typeof bv === 'number') {
                    return (av - bv) * dir;
                }
                return String(av ?? '').localeCompare(String(bv ?? ''), undefined, {numeric: true}) * dir;
            });
        }

        return rows;
    }

    private renderBody(): void {
        if (!this.$tbody) {
            return;
        }
        // Its button is about to be re-rendered (and its row may be gone).
        this.closeRowMenu();
        this.$tbody.empty();

        // Until the first setRows() call, keep the body blank (no "empty" message): the loading
        // overlay (see updateOverlay) covers the grid instead of a misleading "no records" state.
        if (!this.loaded) {
            this.updatePager(0, 0, 0);
            return;
        }

        // Remote mode: `rows` already IS the page, and the server counted the rest.
        const all = this.source ? null : this.filteredSortedRows();
        const total = all ? all.length : this.remoteTotal;
        const span = this.visibleColumns().length + (this.actions.length ? 1 : 0);

        if (total === 0) {
            this.$tbody.append($('<tr/>').append(
                $('<td/>', {colspan: span, 'class': 'aaxis-grid__empty text-muted', text: this.emptyText})
            ));
            this.updatePager(0, 0, 0);
            return;
        }

        const totalPages = Math.max(1, Math.ceil(total / this.pageSize));
        if (this.currentPage > totalPages) {
            this.currentPage = totalPages;
        }
        if (this.currentPage < 1) {
            this.currentPage = 1;
        }
        const start = (this.currentPage - 1) * this.pageSize;
        const pageRows = all ? all.slice(start, start + this.pageSize) : this.rows;

        pageRows.forEach(row => this.$tbody.append(this.renderRow(row)));
        this.updatePager(total, start + 1, start + pageRows.length);
    }

    // --- Column visibility / settings ----------------------------------------

    /** Opens (or closes) the column show/hide + reorder menu, anchored to the given element. */
    toggleColumnSettings(anchorEl: any): void {
        if (!this.$colMenu) {
            return;
        }
        if (!this.$colMenu.attr('hidden')) {
            this.closeColumnSettings();
            return;
        }
        this.closeFilter();

        this.$colMenu.empty();
        this.$colMenu.append($('<div/>', {'class': 'aaxis-grid__colmenu-title', text: __('aaxis.common.grid.columns_title')}));
        this.orderedColumns().forEach(col => {
            const $row = $('<div/>', {'class': 'aaxis-grid__colmenu-item', 'data-col-key': col.key})
                .attr('draggable', 'true');
            $row.append($('<span/>', {'class': 'fa fa-bars aaxis-grid__colmenu-handle', 'aria-hidden': 'true'}));
            const $label = $('<label/>', {'class': 'aaxis-grid__colmenu-label'});
            const $cb = $('<input/>', {type: 'checkbox', 'data-col-toggle': col.key});
            $cb.prop('checked', this.hiddenColumns[col.key] !== true);
            if (col.hideable === false) {
                $cb.prop('disabled', true).prop('checked', true);
            }
            $label.append($cb, $('<span/>', {text: col.label}));
            $row.append($label);
            this.$colMenu.append($row);
        });

        const rect = anchorEl.getBoundingClientRect();
        const menuWidth = 240;
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
        this.$colMenu.css({position: 'fixed', top: (rect.bottom + 4) + 'px', left: left + 'px', width: menuWidth + 'px'});
        this.$colMenu.removeAttr('hidden');
    }

    private closeColumnSettings(): void {
        if (this.$colMenu) {
            this.$colMenu.attr('hidden', 'hidden');
        }
    }

    private onColumnToggle(event: any): void {
        const $cb = $(event.currentTarget);
        const key = String($cb.attr('data-col-toggle'));
        this.hiddenColumns[key] = !$cb.is(':checked');
        this.renderHead();
        this.renderBody();
        this.savePreferences();
    }

    private onColDragStart(event: any): void {
        this.dragKey = String($(event.currentTarget).attr('data-col-key'));
        $(event.currentTarget).addClass('is-dragging');
        const dt = event.originalEvent.dataTransfer;
        if (dt) {
            dt.effectAllowed = 'move';
            dt.setData('text/plain', this.dragKey);
        }
    }

    private onColDragOver(event: any): void {
        event.preventDefault();
        if (this.dragKey === null) {
            return;
        }
        const $target = $(event.currentTarget);
        const targetKey = String($target.attr('data-col-key'));
        if (targetKey === this.dragKey) {
            return;
        }
        const $dragged = this.$colMenu.find('[data-col-key="' + this.dragKey + '"]');
        const rect = $target.get(0).getBoundingClientRect();
        const after = event.originalEvent.clientY > rect.top + rect.height / 2;
        if (after) {
            $target.after($dragged);
        } else {
            $target.before($dragged);
        }
    }

    private onColDragEnd(): void {
        this.$colMenu.find('.is-dragging').removeClass('is-dragging');
        this.dragKey = null;
        // Read the new order from the menu DOM.
        const newOrder: string[] = [];
        this.$colMenu.find('[data-col-key]').each((_i: number, el: any) => {
            newOrder.push(String(el.dataset.colKey));
        });
        if (newOrder.length) {
            this.columnOrder = newOrder;
            this.renderHead();
            this.renderBody();
            this.savePreferences();
        }
    }

    // --- Per-user preferences ------------------------------------------------

    private csrf(): string {
        const name = window.location.protocol === 'https:' ? 'https-_csrf' : '_csrf';
        const match = new RegExp('(?:^|; )' + name + '=([^;]*)').exec(document.cookie);
        return match ? decodeURIComponent(match[1]) : '';
    }

    private loadPreferences(): void {
        if (!this.preferencesUrl) {
            return;
        }
        fetch(this.preferencesUrl, {credentials: 'same-origin'})
            .then(r => r.json())
            .then((data: {state?: {order?: string[]; hidden?: string[]; pageSize?: number}}) => {
                const state = data.state;
                if (!state) {
                    return;
                }
                if (Array.isArray(state.order) && state.order.length) {
                    this.columnOrder = state.order.filter(key => this.columns.some(c => c.key === key));
                    this.columns.forEach(c => {
                        if (!this.columnOrder.includes(c.key)) {
                            this.columnOrder.push(c.key);
                        }
                    });
                }
                this.hiddenColumns = {};
                (state.hidden || []).forEach(key => {
                    this.hiddenColumns[key] = true;
                });
                const pageSizeChanged = !!state.pageSize && state.pageSize !== this.pageSize
                    && this.pageSizeOptions.includes(state.pageSize);
                if (pageSizeChanged) {
                    this.pageSize = state.pageSize!;
                    this.$pager.find('[data-role="page-size"]').val(String(this.pageSize));
                }
                this.renderHead();
                if (this.source && pageSizeChanged) {
                    // The page on screen was cut at the old size.
                    this.currentPage = 1;
                    void this.fetchPage();
                } else {
                    this.renderBody();
                }
            })
            .catch(() => { /* preferences are best-effort */ });
    }

    private savePreferences(): void {
        if (!this.preferencesUrl) {
            return;
        }
        const hidden = Object.keys(this.hiddenColumns).filter(key => this.hiddenColumns[key]);
        const state = {order: this.columnOrder, hidden, pageSize: this.pageSize};
        fetch(this.preferencesUrl, {
            method: 'PUT',
            credentials: 'same-origin',
            headers: {'Content-Type': 'application/json', 'X-CSRF-Header': this.csrf()},
            body: JSON.stringify({state})
        }).catch(() => { /* best-effort */ });
    }

    private updatePager(total: number, start: number, end: number): void {
        if (!this.$pager) {
            return;
        }
        // Every body render ends here, and the pager appearing/disappearing above the table
        // shifts the scroll container — refit it either way.
        this.fitScrollHeight();
        if (total === 0) {
            this.$pager.attr('hidden', 'hidden');
            return;
        }
        this.$pager.removeAttr('hidden');

        const totalPages = Math.max(1, Math.ceil(total / this.pageSize));
        this.$pager.find('[data-role="page-number"]').text(String(this.currentPage));
        this.$pager.find('[data-role="page-info-rest"]').text(
            __('aaxis.common.grid.page_of', {total: String(totalPages)})
        );
        this.$pager.find('[data-role="prev"]').prop('disabled', this.currentPage <= 1);
        this.$pager.find('[data-role="next"]').prop('disabled', this.currentPage >= totalPages);
    }

    private renderRow(row: any): any {
        const $tr = $('<tr/>');
        this.visibleColumns().forEach(col => $tr.append(this.renderCell(col, row)));

        if (this.actions.length) {
            $tr.append(this.renderActionsCell(row));
        }

        if (this.onRowClick) {
            $tr.addClass('aaxis-grid__row--clickable');
            $tr.on('click', (e: any) => {
                // Interactive elements keep their own behavior (action buttons, links, inputs).
                if ($(e.target).closest('button, a, input, select, label, .aaxis-grid__col-actions').length) {
                    return;
                }
                this.onRowClick!(row, (e.originalEvent || e) as MouseEvent);
            });
        }

        return $tr;
    }

    private renderCell(col: GridColumn, row: any): any {
        const $td = $('<td/>', {'data-col-key': col.key});
        if (col.type === 'number' || col.type === 'boolean') {
            $td.addClass('aaxis-grid__col--center');
        }

        const copyText = this.fillCell($td, col, row);
        // Click anywhere on the cell copies its value (the preview button stops propagation) —
        // unless the grid is row-clickable: navigation owns the click then.
        if (copyText !== '' && !this.onRowClick) {
            $td.addClass('aaxis-grid__cell--copyable').attr('data-copy', copyText);
        }

        return $td;
    }

    /** Writes the cell's content and returns the text a click should copy ('' = not copyable). */
    private fillCell($td: any, col: GridColumn, row: any): string {
        if (col.render) {
            const out = col.render(row);
            if (typeof out === 'string') {
                $td.text(out);
                if (out !== '') {
                    $td.attr('title', out);
                }

                return out;
            }
            $td.append(out);

            return col.copyValue ? String(col.copyValue(row) ?? '') : '';
        }

        if (col.type === 'boolean') {
            $td.append($('<span/>', {
                'class': 'aaxis-grid__badge ' + (row[col.key]
                    ? 'aaxis-grid__badge--on'
                    : 'aaxis-grid__badge--off'),
                text: row[col.key] ? __('aaxis.common.grid.yes') : __('aaxis.common.grid.no')
            }));

            return '';
        }

        const text = String(row[col.key] ?? '');
        $td.text(text);
        if (text !== '') {
            // Full value on hover.
            $td.attr('title', text);
        }

        return text;
    }

    private renderActionsCell(row: any): any {
        const $actions = $('<td/>', {'class': 'aaxis-grid__col-actions'});
        this.actions.forEach(action => $actions.append(this.renderActionButton(action, row)));

        return $actions;
    }

    private renderActionButton(action: GridAction, row: any): any {
        if (action.menu) {
            return $('<button/>', {
                type: 'button',
                'class': 'aaxis-grid__action aaxis-grid__action--menu',
                'data-menu': action.key,
                'data-id': row[this.idKey],
                title: action.label,
                'aria-label': action.label,
                'aria-haspopup': 'menu',
                'aria-expanded': 'false'
            }).append($('<span/>', {'class': 'fa ' + (action.icon || 'fa-ellipsis-v'), 'aria-hidden': 'true'}));
        }
        const isDisabled = !!action.disabled?.(row);
        const $btn = $('<button/>', {
            type: 'button',
            'class': 'aaxis-grid__action'
                + (action.badge ? ' aaxis-grid__action--badge' : '')
                + (action.variant === 'danger' ? ' aaxis-grid__action--danger' : '')
                + (isDisabled ? ' aaxis-grid__action--disabled' : ''),
            'data-action': action.key,
            'data-id': row[this.idKey],
            title: isDisabled ? (action.disabledTitle || action.label) : action.label,
            'aria-label': action.label
        }).append(action.badge
            ? $('<span/>', {'class': 'aaxis-grid__action-badge', text: action.badge})
            : $('<span/>', {'class': 'fa ' + (action.icon || ''), 'aria-hidden': 'true'}));
        if (isDisabled) {
            $btn.prop('disabled', true).attr('aria-disabled', 'true');
        }

        return $btn;
    }

    private onActionClick(event: any): void {
        const $btn = $(event.currentTarget);
        const actionKey = String($btn.attr('data-action'));
        const id = $btn.attr('data-id');
        const row = this.rows.find(r => String(r[this.idKey]) === String(id));
        if (row && this.onAction) {
            // The raw event rides along so NAVIGATING actions can honor cmd/ctrl+click
            // (open in a new tab via navigateTo) — actions are buttons, so the browser
            // cannot do it natively.
            this.onAction(actionKey, row, (event.originalEvent || event) as MouseEvent);
        }
    }

    /** The ⋮ button of a GridAction.menu: opens its dropdown under it, or closes it when open. */
    private onRowMenuButton(event: any): void {
        const $btn = $(event.currentTarget);
        const key = String($btn.attr('data-menu'));
        const id = String($btn.attr('data-id'));
        const wasOpen = this.rowMenuFor?.key === key && this.rowMenuFor.id === id;
        this.closeRowMenu();
        const action = this.actions.find(a => a.key === key);
        const row = this.rows.find(r => String(r[this.idKey]) === id);
        if (wasOpen || !action?.menu || !row) {
            return;
        }

        this.$rowMenu.empty();
        action.menu.forEach(item => {
            const isDisabled = !!item.disabled?.(row);
            const $item = $('<button/>', {
                type: 'button',
                role: 'menuitem',
                'class': 'aaxis-grid__rowmenu-item'
                    + (item.variant === 'danger' ? ' aaxis-grid__rowmenu-item--danger' : ''),
                'data-menu-action': item.key,
                title: isDisabled ? (item.disabledTitle || item.label) : item.label
            }).append(
                item.badge
                    ? $('<span/>', {'class': 'aaxis-grid__action-badge', text: item.badge})
                    : $('<span/>', {'class': 'fa fa-fw ' + (item.icon || ''), 'aria-hidden': 'true'}),
                $('<span/>', {'class': 'aaxis-grid__rowmenu-label', text: item.label})
            );
            if (isDisabled) {
                $item.prop('disabled', true).attr('aria-disabled', 'true');
            }
            this.$rowMenu.append($item);
        });
        this.rowMenuFor = {key, id};
        $btn.attr('aria-expanded', 'true').addClass('is-open');
        this.$rowMenu.removeAttr('hidden');

        // Under the button, right edges aligned; flipped above when the viewport bottom is near,
        // and kept inside the viewport horizontally.
        const rect = $btn.get(0).getBoundingClientRect();
        const width = this.$rowMenu.outerWidth() || 180;
        const height = this.$rowMenu.outerHeight() || 0;
        const below = rect.bottom + 4;
        const top = below + height > window.innerHeight && rect.top - height - 4 >= 0 ? rect.top - height - 4 : below;
        const left = Math.min(Math.max(4, rect.right - width), Math.max(4, window.innerWidth - width - 4));
        this.$rowMenu.css({top: top + 'px', left: left + 'px'});
        // Opened from the keyboard (a click with no pointer position): focus the first item.
        if (event.detail === 0) {
            this.$rowMenu.find('[data-menu-action]:not(:disabled)').first().trigger('focus');
        }
    }

    /** A pick in the row-action menu: the PICKED action's key goes to onAction, like a button's. */
    private onRowMenuPick(event: any): void {
        const key = String($(event.currentTarget).attr('data-menu-action'));
        const id = this.rowMenuFor?.id;
        this.closeRowMenu();
        const row = id === undefined ? undefined : this.rows.find(r => String(r[this.idKey]) === id);
        if (row && this.onAction) {
            this.onAction(key, row, (event.originalEvent || event) as MouseEvent);
        }
    }

    /** Up/Down move between the enabled items (wrapping); Escape is the document handler's. */
    private onRowMenuKeydown(event: any): void {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
            return;
        }
        event.preventDefault();
        const $items = this.$rowMenu.find('[data-menu-action]:not(:disabled)');
        if (!$items.length) {
            return;
        }
        const at = $items.index(document.activeElement);
        const next = at === -1 ? 0 : (at + (event.key === 'ArrowDown' ? 1 : -1) + $items.length) % $items.length;
        $items.eq(next).trigger('focus');
    }

    /** Closes the row-action menu; `refocus` hands the focus back to its button (Escape). */
    private closeRowMenu(refocus = false): void {
        if (!this.rowMenuFor || !this.$rowMenu) {
            return;
        }
        const {key, id} = this.rowMenuFor;
        this.rowMenuFor = null;
        this.$rowMenu.attr('hidden', 'hidden').empty();
        const $btn = this.$root
            ? this.$root.find('[data-menu]').filter((_i: number, el: HTMLElement) => el.getAttribute('data-menu') === key && el.getAttribute('data-id') === id)
            : $();
        $btn.attr('aria-expanded', 'false').removeClass('is-open');
        if (refocus) {
            $btn.trigger('focus');
        }
    }

    private onCellCopy(event: any): void {
        const $td = $(event.currentTarget);
        const text = $td.attr('data-copy') ?? $td.text();
        if (text === '') {
            return;
        }
        this.copyText(text);
    }

    private copyText(text: string): void {
        const done = () => this.showToast(__('aaxis.common.grid.copied'));
        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(() => { /* best effort */ });
            return;
        }
        this.copyTextFallback(text, done);
    }

    /**
     * Pre-Clipboard-API copy path. Still load-bearing: navigator.clipboard only exists in secure
     * contexts, and the admin is reachable over plain http in some installs (see {@see csrf}), so
     * execCommand remains the only way to copy there despite being deprecated.
     */
    private copyTextFallback(text: string, done: () => void): void {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        try {
            ta.select();
            if (document.execCommand('copy')) {
                done();
            }
        } finally {
            // Never leave the scratch textarea behind, even if execCommand throws.
            ta.remove();
        }
    }

    private showToast(message: string): void {
        const $toast = $('<div/>', {'class': 'aaxis-grid__toast', text: message});
        $('body').append($toast);
        window.requestAnimationFrame(() => $toast.addClass('is-visible'));
        window.setTimeout(() => {
            $toast.removeClass('is-visible');
            window.setTimeout(() => $toast.remove(), 300);
        }, 1800);
    }

    dispose(): void {
        $(document).off('click.aaxisGrid', this.onDocClick);
        $(document).off('keydown.aaxisGrid', this.onDocKeydown);
        $(window).off('resize.aaxisGrid', this.onWinResize);
        if (this.$root) {
            this.$root.off();
            this.$root.remove();
            this.$root = null;
        }
    }
}
