import $ from 'jquery';
import {describe, expect, it, vi} from 'vitest';
import type {FormField} from '../../../../Resources/js-src/app/widgets/record-form-modal';
import {flush, openForm, submit} from './support/record-form';

const items = (extra: Partial<FormField> = {}): FormField => ({
    key: 'items',
    label: 'Items',
    type: 'collection',
    fields: [
        {key: 'name', label: 'Name', type: 'text', required: true, width: '180px'},
        {key: 'qty', label: 'Qty', type: 'number'},
        {key: 'on', label: 'On', type: 'boolean'},
        {key: 'kind', label: 'Kind', type: 'select', options: [{value: 'a', label: 'A'}, {value: 'b', label: 'B'}]}
    ],
    ...extra
});

const rowsInDom = (): any => $('[data-collection="items"] [data-role="collection-rows"] tr');

async function submitted(): Promise<Record<string, any>> {
    submit();
    await flush();

    return onSubmit.mock.calls[0][0];
}

let onSubmit: ReturnType<typeof vi.fn>;

function open(fields: FormField[], values?: Record<string, any>): void {
    onSubmit = vi.fn();
    openForm({fields, values, onSubmit});
}

describe('RecordFormModal collections', () => {
    it('renders a titled table with a header cell per sub-field plus an actions column', () => {
        open([items()]);

        expect($('.aaxis-rfm__collection-title').text()).toBe('Items');
        const $headers = $('.aaxis-rfm__collection-table thead th');
        expect($headers).toHaveLength(5);
        expect($headers.slice(0, 4).map((_i, el) => $(el).clone().children().remove().end().text()).get())
            .toEqual(['Name', 'Qty', 'On', 'Kind']);
        expect($headers.eq(0).get(0)!.style.width).toBe('180px');
        expect($headers.eq(0).find('.aaxis-rfm__req')).toHaveLength(1);
        expect($headers.eq(1).find('.aaxis-rfm__req')).toHaveLength(0);
        expect($headers.eq(2).hasClass('aaxis-rfm__collection-col--center')).toBe(true);
        expect($headers.eq(4).hasClass('aaxis-rfm__collection-actions')).toBe(true);
    });

    it('wraps the table in its scroll box, and fills the form only when asked', () => {
        open([items()]);
        expect($('[data-collection="items"] > [data-role="collection-scroll"] > .aaxis-rfm__collection-table')).toHaveLength(1);
        expect($('.aaxis-rfm__collection--fill, .aaxis-rfm__body--fill')).toHaveLength(0);

        $('.aaxis-rfm').remove();
        open([{key: 'title', label: 'Title', type: 'text'}, items({fill: true})]);
        expect($('[data-collection="items"]').hasClass('aaxis-rfm__collection--fill')).toBe(true);
        expect($('.aaxis-rfm__body').hasClass('aaxis-rfm__body--fill')).toBe(true);
    });

    it('does not fill from inside a tab strip (the strip owns the layout)', () => {
        open([items({fill: true, tabGroup: 't'}), {key: 'notes', label: 'Notes', type: 'textarea', tabGroup: 't'}]);

        expect($('.aaxis-rfm__collection--fill, .aaxis-rfm__body--fill')).toHaveLength(0);
    });

    it('scrolls a new row into view', () => {
        open([items({fill: true})], {items: [{name: 'a'}, {name: 'b'}]});
        const scroller = $('[data-role="collection-scroll"]').get(0) as HTMLElement;
        Object.defineProperty(scroller, 'scrollHeight', {configurable: true, value: 640});

        $('[data-role="add-row"]').trigger('click');

        expect(scroller.scrollTop).toBe(640);
    });

    it('renders the row delete as a bare glyph button, without the button box', () => {
        open([items()], {items: [{name: 'a'}]});
        const $remove = $('[data-role="remove-row"]');

        expect($remove.hasClass('aaxis-rfm__row-remove')).toBe(true);
        expect($remove.hasClass('btn')).toBe(false);
        expect($remove.find('.fa-trash-o')).toHaveLength(1);
    });

    it('starts without rows when the value is missing or not an array', () => {
        open([items()], {items: 'nope'});

        expect(rowsInDom()).toHaveLength(0);
    });

    it('renders one row per value, with the sub-field controls filled in', () => {
        open([items()], {items: [{name: 'Bolt', qty: 4, on: true, kind: 'b'}, {name: 'Nut'}]});

        const $rows = rowsInDom();
        expect($rows).toHaveLength(2);
        const $first = $rows.eq(0);
        expect($first.find('[data-field="name"]').val()).toBe('Bolt');
        expect($first.find('[data-field="qty"]').val()).toBe('4');
        expect($first.find('[data-field="on"]').prop('checked')).toBe(true);
        expect($first.find('[data-field="kind"]').val()).toBe('b');
        expect($first.find('td').eq(2).hasClass('aaxis-rfm__collection-col--center')).toBe(true);
        expect($rows.eq(1).find('[data-field="name"]').val()).toBe('Nut');
        expect($rows.eq(1).find('[data-field="on"]').prop('checked')).toBe(false);
    });

    it('tolerates null entries among the rows', () => {
        open([items()], {items: [null]});

        expect(rowsInDom()).toHaveLength(1);
        expect(rowsInDom().find('[data-field="name"]').val()).toBe('');
    });

    it('uses the add label, or a default one', () => {
        open([items({addLabel: 'Add item'})]);
        expect($('[data-role="add-row"]').text().trim()).toBe('Add item');

        $('.aaxis-rfm').remove();
        open([items()]);
        expect($('[data-role="add-row"]').text().trim()).toBe('aaxis.common.grid.add_row');
    });

    it('appends an empty row when the add button is clicked, and upgrades its select', () => {
        open([items()]);

        $('[data-role="add-row"]').trigger('click');
        $('[data-role="add-row"]').trigger('click');

        expect(rowsInDom()).toHaveLength(2);
        expect(rowsInDom().eq(1).find('[data-field="name"]').val()).toBe('');
        expect(rowsInDom().eq(1).find('select[data-field="kind"]').data('aaxis-select2')).toBe(true);
    });

    it('does not submit the form when adding or removing a row', () => {
        open([items()], {items: [{name: 'Bolt'}]});
        const add = $.Event('click');
        const remove = $.Event('click');

        $('[data-role="add-row"]').trigger(add);
        $('[data-role="remove-row"]').first().trigger(remove);

        expect(add.isDefaultPrevented()).toBe(true);
        expect(remove.isDefaultPrevented()).toBe(true);
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('adds rows only to the collection whose button was clicked', () => {
        open([items(), items({key: 'other', label: 'Other'})]);

        $('[data-role="add-row"][data-collection="other"]').trigger('click');

        expect(rowsInDom()).toHaveLength(0);
        expect($('[data-collection="other"] [data-role="collection-rows"] tr')).toHaveLength(1);
    });

    it('removes just the row whose trash button was clicked', () => {
        open([items()], {items: [{name: 'One'}, {name: 'Two'}, {name: 'Three'}]});

        rowsInDom().eq(1).find('[data-role="remove-row"]').trigger('click');

        expect(rowsInDom().map((_i: number, tr: any) => $(tr).find('[data-field="name"]').val()).get()).toEqual(['One', 'Three']);
    });

    it('labels the remove button for assistive tech', () => {
        open([items()], {items: [{name: 'One'}]});

        const $button = $('[data-role="remove-row"]');
        expect($button.attr('aria-label')).toBe('Delete');
        expect($button.attr('title')).toBe('Delete');
        expect($button.find('.fa').hasClass('fa-trash-o')).toBe(true);
    });

    it('submits the rows as an array of objects, typed per sub-field', async () => {
        open([items()], {items: [{name: '  Bolt ', qty: 4, on: true, kind: 'b'}, {name: 'Nut', qty: null, on: false, kind: 'a'}]});
        rowsInDom().eq(1).find('[data-field="qty"]').val('12');

        expect((await submitted()).items).toEqual([
            {name: 'Bolt', qty: 4, on: true, kind: 'b'},
            {name: 'Nut', qty: 12, on: false, kind: 'a'}
        ]);
    });

    it('drops rows where every field is empty', async () => {
        open([{
            key: 'items', label: 'Items', type: 'collection',
            fields: [{key: 'name', label: 'Name', type: 'text'}, {key: 'qty', label: 'Qty', type: 'number'}]
        }], {items: [{name: 'Keep'}, {}, {qty: 3}]});
        $('[data-role="add-row"]').trigger('click');

        expect((await submitted()).items).toEqual([
            {name: 'Keep', qty: null},
            {name: '', qty: 3}
        ]);
    });

    it('keeps a row whose only content is a switch, since a switch always has a value', async () => {
        open([items()], {items: [{}]});

        expect((await submitted()).items).toHaveLength(1);
    });

    it('submits an empty array for a collection without rows', async () => {
        open([items()]);

        expect((await submitted()).items).toEqual([]);
    });

    it('does not validate collection sub-fields, even required ones', async () => {
        open([items()], {items: [{qty: 2}]});

        // A select with no value selects nothing (there is no empty option), so it reads back as ''.
        expect((await submitted()).items).toEqual([{name: '', qty: 2, on: false, kind: ''}]);
    });

    it('disables the controls of a disabled sub-field but still collects them', async () => {
        open([{
            key: 'items', label: 'Items', type: 'collection',
            fields: [{key: 'name', label: 'Name', type: 'text', disabled: true}]
        }], {items: [{name: 'Fixed'}]});

        expect(rowsInDom().find('[data-field="name"]').prop('disabled')).toBe(true);
        expect((await submitted()).items).toEqual([{name: 'Fixed'}]);
    });

    it('collects several collections independently', async () => {
        open([items(), items({key: 'other', label: 'Other'})], {items: [{name: 'A'}], other: [{name: 'B'}, {name: 'C'}]});

        const values = await submitted();

        expect(values.items.map((r: any) => r.name)).toEqual(['A']);
        expect(values.other.map((r: any) => r.name)).toEqual(['B', 'C']);
    });
});

describe('RecordFormModal read-only collections and reload', () => {
    const rows = [
        {name: 'sku', qty: 2, on: true, kind: 'b'},
        {name: 'price', qty: null, on: false, kind: 'x'}
    ];

    it('shows readonly rows as text — option labels, a check mark — with no add-row button', () => {
        open([items({readonly: true})], {items: rows});

        expect($('[data-role="add-row"]')).toHaveLength(0);
        expect($('.aaxis-rfm__collection-tools')).toHaveLength(0);
        const $first = rowsInDom().eq(0);
        expect($first.find('.aaxis-rfm__readonly-text').map((_i, el) => $(el).text()).get()).toEqual(['sku', '2', 'B']);
        expect($first.find('.aaxis-rfm__readonly-check')).toHaveLength(1);
        expect(rowsInDom().eq(1).find('.aaxis-rfm__readonly-off')).toHaveLength(1);
        // An option the field does not know shows its raw value.
        expect(rowsInDom().eq(1).find('.aaxis-rfm__readonly-text').last().text()).toBe('x');
        expect($first.find('input:not([hidden]):not([type="hidden"]), select')).toHaveLength(0);
        expect($first.find('[data-role="remove-row"]')).toHaveLength(1);
    });

    it('still submits the readonly values, minus the rows removed', async () => {
        open([items({readonly: true})], {items: rows});

        rowsInDom().eq(1).find('[data-role="remove-row"]').trigger('click');

        // A number cell still submits a number.
        expect(await submitted()).toEqual({items: [{name: 'sku', qty: 2, on: true, kind: 'b'}]});
    });

    it('reloads the rows through `load`, which gets the current ones, and spins meanwhile', async () => {
        let release: (value: any[]) => void = () => undefined;
        const load = vi.fn(() => new Promise<any[]>(resolve => {
            release = resolve;
        }));
        open([items({readonly: true, reload: {label: 'Refresh', load}})], {items: rows});
        const $reload = $('[data-role="reload-rows"]');
        expect($reload.text().trim()).toBe('Refresh');

        $reload.trigger('click');
        await Promise.resolve();
        expect(load).toHaveBeenCalledWith([
            {name: 'sku', qty: 2, on: true, kind: 'b'},
            {name: 'price', qty: null, on: false, kind: 'x'}
        ]);
        expect($reload.prop('disabled')).toBe(true);
        expect($reload.find('.fa').hasClass('fa-spin')).toBe(true);
        $reload.trigger('click');
        expect(load).toHaveBeenCalledTimes(1);

        release([{name: 'cost', qty: 1, on: false, kind: 'a'}]);
        await flush();

        expect(rowsInDom()).toHaveLength(1);
        expect(rowsInDom().find('.aaxis-rfm__readonly-text').first().text()).toBe('cost');
        expect($reload.prop('disabled')).toBe(false);
        expect($reload.find('.fa').hasClass('fa-spin')).toBe(false);
    });

    it('marks a readonly collection (its cells tint as read-only) and shows a hint under the title', () => {
        open([items({readonly: true, hint: 'Mirrors the source entity.'})], {items: rows});

        expect($('[data-collection="items"]').hasClass('aaxis-rfm__collection--readonly')).toBe(true);
        expect($('.aaxis-rfm__collection-title + .aaxis-rfm__collection-hint').text()).toBe('Mirrors the source entity.');

        $('.aaxis-rfm').remove();
        open([items()], {items: rows});
        expect($('[data-collection="items"]').hasClass('aaxis-rfm__collection--readonly')).toBe(false);
        expect($('.aaxis-rfm__collection-hint')).toHaveLength(0);
    });

    it('keeps the rows when the reload fails, and offers reload beside add-row on an editable collection', async () => {
        open([items({reload: {label: 'Refresh', load: () => Promise.reject(new Error('offline'))}})], {items: rows});
        expect($('.aaxis-rfm__collection-tools [data-role="add-row"] + [data-role="reload-rows"]')).toHaveLength(1);

        $('[data-role="reload-rows"]').trigger('click');
        await flush();

        expect(rowsInDom()).toHaveLength(2);
        expect($('[data-role="reload-rows"]').prop('disabled')).toBe(false);
    });

    it('gives rows the class rowClass picks from their values', () => {
        open([items({rowClass: row => (row.name === 'sku' ? 'aaxis-rfm__collection-row--new' : null)})], {items: rows});

        expect(rowsInDom().eq(0).hasClass('aaxis-rfm__collection-row--new')).toBe(true);
        expect(rowsInDom().eq(1).hasClass('aaxis-rfm__collection-row--new')).toBe(false);
        $('[data-role="add-row"]').trigger('click');
        expect(rowsInDom().eq(2).hasClass('aaxis-rfm__collection-row--new')).toBe(false);
    });

    it('shows the message a reload resolves with beside its button, and an error\'s reason', async () => {
        let answer: any = {rows: [{name: 'new', on: false}], message: '1 new attribute found.'};
        const load = vi.fn(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
        open([items({readonly: true, reload: {label: 'Refresh', load}})], {items: rows});
        const $status = $('[data-role="reload-status"]');
        expect($status.attr('aria-live')).toBe('polite');

        $('[data-role="reload-rows"]').trigger('click');
        await flush();
        expect(rowsInDom()).toHaveLength(1);
        expect($status.text()).toBe('1 new attribute found.');
        expect($status.hasClass('is-error')).toBe(false);

        answer = new Error('Could not read it.');
        $('[data-role="reload-rows"]').trigger('click');
        await flush();
        expect(rowsInDom()).toHaveLength(1);
        expect($status.text()).toBe('Could not read it.');
        expect($status.hasClass('is-error')).toBe(true);

        answer = [{name: 'plain'}];
        $('[data-role="reload-rows"]').trigger('click');
        await flush();
        expect($status.text()).toBe('');
        expect($status.hasClass('is-error')).toBe(false);
    });

    it('lets rebuildFields replace values on the way', async () => {
        onSubmit = vi.fn();
        openForm({
            fields: [{key: 'kind', label: 'Kind', type: 'text'}, items()],
            values: {kind: 'k', items: rows},
            onFieldChange: ctx => ctx.api.rebuildFields([{key: 'kind', label: 'Kind', type: 'text'}, items({readonly: true})], {items: [{name: 'only'}]}),
            onSubmit
        });

        $('.aaxis-rfm__field [data-field="kind"]').val('changed').trigger('change');

        expect(rowsInDom()).toHaveLength(1);
        expect(rowsInDom().find('.aaxis-rfm__readonly-text').first().text()).toBe('only');
        expect((await submitted()).kind).toBe('changed');
    });
});

describe('RecordFormModal collection columns: editable, disabledWhen, dimsRow', () => {
    const withSwitch = (extra: Partial<FormField> = {}): FormField => items({
        readonly: true,
        fields: [
            {key: 'name', label: 'Name', type: 'text'},
            {key: 'on', label: 'On', type: 'boolean', editable: true, dimsRow: true, ...extra}
        ]
    });
    const rows = [{name: 'id', on: true}, {name: 'owner', on: false}];
    const switchOf = (index: number): any => rowsInDom().eq(index).find(':checkbox[data-field="on"]');

    it('keeps an editable column a real control in a readonly collection', async () => {
        open([withSwitch()], {items: rows});

        expect(rowsInDom().eq(0).find('.aaxis-rfm__readonly-text').text()).toBe('id');
        expect(rowsInDom().eq(0).find('.aaxis-rfm__switch')).toHaveLength(1);
        expect(switchOf(0).is('[hidden]')).toBe(false);
        expect(switchOf(1).prop('checked')).toBe(false);

        switchOf(1).prop('checked', true).trigger('change');

        expect(await submitted()).toEqual({items: [{name: 'id', on: true}, {name: 'owner', on: true}]});
    });

    it('dims a row while its switch is off, and follows the switch', () => {
        open([withSwitch()], {items: rows});

        expect(rowsInDom().eq(0).hasClass('aaxis-rfm__collection-row--off')).toBe(false);
        expect(rowsInDom().eq(1).hasClass('aaxis-rfm__collection-row--off')).toBe(true);

        switchOf(0).prop('checked', false).trigger('change');
        switchOf(1).prop('checked', true).trigger('change');

        expect(rowsInDom().eq(0).hasClass('aaxis-rfm__collection-row--off')).toBe(true);
        expect(rowsInDom().eq(1).hasClass('aaxis-rfm__collection-row--off')).toBe(false);
    });

    it('locks the control of the rows disabledWhen picks, still collecting it', async () => {
        open([withSwitch({disabledWhen: row => row.name === 'id'})], {items: rows});

        expect(switchOf(0).prop('disabled')).toBe(true);
        expect(switchOf(1).prop('disabled')).toBe(false);
        expect((await submitted()).items[0]).toEqual({name: 'id', on: true});
    });

    it('leaves rows alone without dimsRow, and a non-editable column stays text', () => {
        open([items({readonly: true})], {items: [{name: 'x', on: false}]});

        expect(rowsInDom().eq(0).hasClass('aaxis-rfm__collection-row--off')).toBe(false);
        expect(rowsInDom().eq(0).find('[data-dims-row]')).toHaveLength(0);
        expect(rowsInDom().eq(0).find('.aaxis-rfm__switch')).toHaveLength(0);
    });

    it('applies disabledWhen and dimsRow on an editable collection too', () => {
        open([items({fields: [
            {key: 'name', label: 'Name', type: 'text', disabledWhen: row => row.name === 'id'},
            {key: 'on', label: 'On', type: 'boolean', dimsRow: true}
        ]})], {items: rows});

        expect(rowsInDom().eq(0).find('[data-field="name"]').prop('disabled')).toBe(true);
        expect(rowsInDom().eq(1).find('[data-field="name"]').prop('disabled')).toBe(false);
        expect(rowsInDom().eq(1).hasClass('aaxis-rfm__collection-row--off')).toBe(true);
    });
});
