import $ from 'jquery';
import {afterEach, describe, expect, it, vi} from 'vitest';
import type {GridColumn, GridPage, GridQuery} from '../../../../Resources/js-src/app/widgets/data-grid';
import {applyFilter, columnTexts, flush, mountGrid, openFilter} from './support/data-grid';

const columns: GridColumn[] = [
    {key: 'name', label: 'Name'},
    {key: 'qty', label: 'Qty', type: 'number'},
    {key: 'at', label: 'At', type: 'datetime'}
];

function rows(from: number, count: number): any[] {
    return Array.from({length: count}, (_v, i) => ({id: from + i, name: 'row' + (from + i), qty: from + i, at: null}));
}

/** A server that answers each query from `total` numbered rows (no filtering of its own). */
function server(total: number): ReturnType<typeof vi.fn<(query: GridQuery) => Promise<GridPage>>> {
    return vi.fn((query: GridQuery) => {
        const from = (query.page - 1) * query.pageSize + 1;
        const count = Math.max(0, Math.min(query.pageSize, total - from + 1));

        return Promise.resolve({rows: rows(from, count), total});
    });
}

/** A source whose answers the test releases by hand, in any order. */
function manualSource(): {
    source: ReturnType<typeof vi.fn<(query: GridQuery) => Promise<GridPage>>>;
    answer: (index: number, page: GridPage) => void;
    fail: (index: number) => void;
} {
    const pending: Array<{resolve: (page: GridPage) => void; reject: (e: unknown) => void}> = [];
    const source = vi.fn(() => new Promise<GridPage>((resolve, reject) => {
        pending.push({resolve, reject});
    }));

    return {
        source,
        answer: (index, page) => pending[index].resolve(page),
        fail: index => pending[index].reject(new Error('offline'))
    };
}

const lastQuery = (source: ReturnType<typeof vi.fn>): GridQuery => source.mock.calls.at(-1)![0];
const page = (): string => $('[data-role="page-number"]').text();

afterEach(() => {
    window.history.replaceState(null, '', '/');
});

describe('DataGrid remote mode (source)', () => {
    it('asks for the first page on mount and shows what the server answered', async () => {
        const source = server(60);
        const {$root} = mountGrid({columns, source});

        expect(source).toHaveBeenCalledTimes(1);
        expect(lastQuery(source)).toEqual({page: 1, pageSize: 25, sort: null, filters: []});
        expect($root.find('.aaxis-grid__overlay').attr('hidden')).toBeUndefined();

        await flush();

        expect(columnTexts('name')).toHaveLength(25);
        expect(columnTexts('name')[0]).toBe('row1');
        expect($root.find('.aaxis-grid__overlay').attr('hidden')).toBe('hidden');

        // 60 rows = 3 pages: a typed page past them lands on the last one.
        $('[data-role="page-number"]').text('9').trigger($.Event('keydown', {key: 'Enter'}));
        await flush();
        expect(lastQuery(source).page).toBe(3);
        expect($('[data-role="next"]').prop('disabled')).toBe(true);
    });

    it('marks the grid busy while a page is on its way', async () => {
        const {source, answer} = manualSource();
        const {$root} = mountGrid({columns, source});

        expect($root.hasClass('aaxis-grid--fetching')).toBe(true);
        expect($root.attr('aria-busy')).toBe('true');

        answer(0, {rows: rows(1, 3), total: 3});
        await flush();

        expect($root.hasClass('aaxis-grid--fetching')).toBe(false);
        expect($root.attr('aria-busy')).toBeUndefined();
    });

    it('asks for the next page through the pager', async () => {
        const source = server(60);
        mountGrid({columns, source});
        await flush();

        $('[data-role="next"]').trigger('click');
        await flush();

        expect(lastQuery(source).page).toBe(2);
        expect(columnTexts('name')[0]).toBe('row26');
        expect(page()).toBe('2');
    });

    it('does not ask again for the page already shown', async () => {
        const source = server(60);
        mountGrid({columns, source});
        await flush();

        const $page = $('[data-role="page-number"]').text('1');
        $page.trigger($.Event('keydown', {key: 'Enter'}));
        await flush();

        expect(source).toHaveBeenCalledTimes(1);
        expect(page()).toBe('1');
    });

    it('sends the header sort and goes back to the first page', async () => {
        const source = server(60);
        mountGrid({columns, source});
        await flush();
        $('[data-role="next"]').trigger('click');
        await flush();

        $('th[data-sort-key="qty"]').trigger('click');
        await flush();
        expect(lastQuery(source)).toMatchObject({page: 1, sort: {key: 'qty', dir: 'asc'}});

        $('th[data-sort-key="qty"]').trigger('click');
        await flush();
        expect(lastQuery(source).sort).toEqual({key: 'qty', dir: 'desc'});
    });

    it('sends the filters as the popover set them, from the first page', async () => {
        const source = server(60);
        mountGrid({columns, source});
        await flush();
        $('[data-role="next"]').trigger('click');
        await flush();

        openFilter('name');
        applyFilter({op: 'starts_with', value: 'Ro'});
        await flush();

        expect(lastQuery(source)).toMatchObject({page: 1, filters: [{key: 'name', operator: 'starts_with', value: 'Ro'}]});

        openFilter('name');
        $('.aaxis-grid__popover [data-role="filter-clear"]').trigger('click');
        await flush();
        expect(lastQuery(source).filters).toEqual([]);
    });

    it('turns a datetime filter into the UTC interval of the local minute — or day', async () => {
        const source = server(1);
        mountGrid({columns, source});
        await flush();

        openFilter('at');
        applyFilter({op: 'after', value: '2026-03-04T10:15'});
        await flush();
        expect(lastQuery(source).filters[0]).toEqual({
            key: 'at', operator: 'after', value: '2026-03-04T10:15', dateMode: 'datetime',
            range: {
                start: new Date(2026, 2, 4, 10, 15).toISOString(),
                end: new Date(2026, 2, 4, 10, 16).toISOString()
            }
        });

        openFilter('at');
        applyFilter({op: 'equals', mode: 'date', value: '2026-03-04'});
        await flush();
        expect(lastQuery(source).filters[0].range).toEqual({
            start: new Date(2026, 2, 4).toISOString(),
            end: new Date(2026, 2, 5).toISOString()
        });
    });

    it('sends no interval for an unreadable date, and none for "not empty"', async () => {
        const source = server(1);
        const {grid} = mountGrid({columns, source});
        await flush();

        grid.setFilter('at', {operator: 'before', value: 'soon'});
        await flush();
        expect(lastQuery(source).filters[0].range).toBeNull();

        grid.setFilter('at', {operator: 'not_empty', value: ''});
        await flush();
        expect(lastQuery(source).filters[0]).not.toHaveProperty('range');
    });

    it('passes a json column path along, and leaves out filters on columns the grid lacks', async () => {
        const source = server(1);
        const {grid} = mountGrid({columns: [...columns, {key: 'payload', label: 'Payload', type: 'json'}], source});
        await flush();

        grid.setFilter('ghost', {operator: 'contains', value: 'x'});
        grid.setFilter('payload', {operator: 'contains', value: 'x', jsonPath: 'address.city'});
        await flush();

        expect(lastQuery(source).filters).toEqual([{key: 'payload', operator: 'contains', value: 'x', jsonPath: 'address.city'}]);
    });

    it('sends the new page size from the first page', async () => {
        const source = server(60);
        mountGrid({columns, source});
        await flush();
        $('[data-role="next"]').trigger('click');
        await flush();

        $('[data-role="page-size"]').val('50').trigger('change');
        await flush();

        expect(lastQuery(source)).toMatchObject({page: 1, pageSize: 50});
        expect(columnTexts('name')).toHaveLength(50);
    });

    it('shows only the latest answer when an older one arrives late', async () => {
        const {source, answer} = manualSource();
        mountGrid({columns, source});
        answer(0, {rows: rows(1, 25), total: 60});
        await flush();

        $('[data-role="next"]').trigger('click');
        $('[data-role="next"]').trigger('click');
        answer(2, {rows: rows(51, 10), total: 60});
        await flush();
        answer(1, {rows: rows(26, 25), total: 60});
        await flush();

        expect(columnTexts('name')[0]).toBe('row51');
    });

    it('keeps the rows shown when a request fails', async () => {
        const {source, answer, fail} = manualSource();
        const {$root} = mountGrid({columns, source});
        answer(0, {rows: rows(1, 25), total: 60});
        await flush();

        $('[data-role="next"]').trigger('click');
        fail(1);
        await flush();

        expect(columnTexts('name')[0]).toBe('row1');
        expect($root.hasClass('aaxis-grid--fetching')).toBe(false);
    });

    it('drops the loading overlay for the empty text when the first request fails', async () => {
        const {source, fail} = manualSource();
        const {$root} = mountGrid({columns, source, emptyText: 'Nothing here'});

        fail(0);
        await flush();

        expect($root.find('.aaxis-grid__overlay').attr('hidden')).toBe('hidden');
        expect($root.find('.aaxis-grid__empty').text()).toBe('Nothing here');
    });

    it('follows the page the server says it served', async () => {
        const source = vi.fn(() => Promise.resolve({rows: rows(51, 10), total: 60, page: 3}));
        mountGrid({columns, source});
        await flush();

        expect(page()).toBe('3');
        expect($('[data-role="next"]').prop('disabled')).toBe(true);
    });

    it('asks for the last page when the page asked no longer exists', async () => {
        const source = vi.fn((query: GridQuery) => Promise.resolve(
            query.page === 2 ? {rows: rows(26, 5), total: 30} : {rows: [], total: 30}
        ));
        window.history.replaceState(null, '', '/');
        const {grid} = mountGrid({columns, source});
        await flush();
        // Pretend the grid was on page 5 of a longer list that shrank meanwhile.
        (grid as any).currentPage = 5;

        await grid.reload();

        expect(source.mock.calls.map(call => call[0].page)).toEqual([1, 5, 2]);
        expect(page()).toBe('2');
        expect(columnTexts('name')[0]).toBe('row26');
    });

    it('reload() asks for the same page again and resolves once it is shown', async () => {
        const source = server(60);
        const {grid} = mountGrid({columns, source});
        await flush();
        $('[data-role="next"]').trigger('click');
        await flush();

        await grid.reload();

        expect(source).toHaveBeenCalledTimes(3);
        expect(lastQuery(source).page).toBe(2);
    });

    it('carries a filter set before mount into the first request', async () => {
        const source = server(3);
        const {DataGrid} = await import('../../../../Resources/js-src/app/widgets/data-grid').then(m => ({DataGrid: m.default}));
        const grid = new DataGrid({columns, source});
        grid.setFilter('name', {operator: 'equals', value: 'row2'});
        expect(source).not.toHaveBeenCalled();

        grid.mount($('<div/>').appendTo(document.body));
        await flush();

        expect(source).toHaveBeenCalledTimes(1);
        expect(lastQuery(source).filters).toEqual([{key: 'name', operator: 'equals', value: 'row2'}]);
        grid.dispose();
    });

    it('starts from the sort and filters the URL carries', async () => {
        window.history.replaceState(null, '', '/?sort=-qty&f.name=contains:7');
        const source = server(3);
        mountGrid({columns, source, urlState: true});
        await flush();

        expect(lastQuery(source)).toMatchObject({
            sort: {key: 'qty', dir: 'desc'},
            filters: [{key: 'name', operator: 'contains', value: '7'}]
        });
    });

    it('asks again when the saved preferences change the page size', async () => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({json: () => Promise.resolve({state: {pageSize: 10}})})));
        const source = server(60);
        mountGrid({columns, source, preferencesUrl: '/prefs'});
        await flush();

        expect(source.mock.calls.map(call => call[0].pageSize)).toEqual([25, 10]);
        expect(columnTexts('name')).toHaveLength(10);
    });

    it('leaves client mode alone: reload() has nothing to do', async () => {
        const {grid} = mountGrid({columns}, rows(1, 3));

        await expect(grid.reload()).resolves.toBeUndefined();
        expect(columnTexts('name')).toEqual(['row1', 'row2', 'row3']);
    });
});
