import $ from 'jquery';
import {describe, expect, it, vi} from 'vitest';
import type {FieldChangeContext, FormField} from '../../../../Resources/js-src/app/widgets/record-form-modal';
import {$modal, alertText, control, flush, openForm, submit} from './support/record-form';

const text = (key: string): FormField => ({key, label: key.toUpperCase(), type: 'text'});
const veil = (): any => $('.aaxis-rfm__busy');

describe('RecordFormModal busy state', () => {
    it('veils the form with a spinner and what it waits for, blocking Submit until it is lifted', async () => {
        const onSubmit = vi.fn();
        const form = openForm({fields: [text('name')], values: {name: 'x'}, onSubmit});

        expect(veil().hasClass('is-active')).toBe(false);
        form.busy('Loading the entities…');

        expect(veil().hasClass('is-active')).toBe(true);
        expect(veil().find('[data-role="busy-text"]').text()).toBe('Loading the entities…');
        expect(veil().find('.fa-spinner')).toHaveLength(1);
        expect($('[data-role="form"]').attr('aria-busy')).toBe('true');
        expect($('[data-role="submit"]').prop('disabled')).toBe(true);
        expect(form.isBusy()).toBe(true);
        submit();
        await flush();
        expect(onSubmit).not.toHaveBeenCalled();

        form.busy(null);
        expect(veil().hasClass('is-active')).toBe(false);
        expect($('[data-role="form"]').attr('aria-busy')).toBe('false');
        expect($('[data-role="submit"]').prop('disabled')).toBe(false);
        submit();
        await flush();
        expect(onSubmit).toHaveBeenCalledWith({name: 'x'});
    });

    it('says "Loading…" without a message, and Cancel still closes a busy form', () => {
        const form = openForm({fields: [text('name')]});

        form.busy('');
        expect(veil().find('[data-role="busy-text"]').text()).toBe('aaxis.common.grid.loading');

        $('.aaxis-rfm__actions [data-role="cancel"]').trigger('click');
        vi.runAllTimers(); // the fade-out
        expect($modal()).toHaveLength(0);
        expect(() => form.busy(null)).not.toThrow(); // a late answer after closing
        expect(form.isBusy()).toBe(false);
    });

    it('rebuilds the fields in place with new values, and ignores a rebuild once closed', () => {
        const form = openForm({fields: [text('name')], values: {name: 'kept'}});

        form.rebuild([text('name'), text('code')], {code: 'C-1'});
        expect(control('name').val()).toBe('kept');
        expect(control('code').val()).toBe('C-1');

        form.close();
        expect(() => form.rebuild([text('other')])).not.toThrow();
    });

    it('lets a field change say it waits and report a failure; an empty message clears the box', () => {
        const form = openForm({
            fields: [text('name')],
            onFieldChange: (ctx: FieldChangeContext) => {
                ctx.api.busy('Loading…');
                ctx.api.showError('Could not read it.');
            }
        });

        control('name').val('y').trigger('change');
        expect(veil().hasClass('is-active')).toBe(true);
        expect(alertText()).toBe('Could not read it.');

        form.showError('');
        expect($('.aaxis-rfm__alert').attr('hidden')).toBe('hidden');
        expect(alertText()).toBe('');
    });

    it('shows the error box right above the buttons, where the eye is after Submit', () => {
        openForm({fields: [text('name')]});

        const order = $('[data-role="form"]').children().map((_i, el) => el.className.split(' ')[0]).get();
        expect(order.indexOf('aaxis-rfm__alert')).toBeGreaterThan(order.indexOf('aaxis-rfm__body'));
        expect(order.indexOf('aaxis-rfm__alert')).toBeLessThan(order.indexOf('aaxis-rfm__actions'));
    });
});
