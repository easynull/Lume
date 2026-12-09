// Floating "Unsaved changes · Reset · Save" bar for modal editors.
import { t } from './i18n.js';

/** Bar at the end of modal-body. update(dirty) shows/hides it; create=true keeps it visible with a "Create" button. */
export function attachSaveBar(body, { onSave, onReset, create = false }) {
    const bar = document.createElement('div');
    bar.className = 'nlui-edit-bar' + (create ? ' create' : '');
    bar.innerHTML = `
        <span class="nlui-edit-state"></span>
        <button type="button" class="nlui-pill" data-bar="reset" ${create ? 'hidden' : ''}><i class="fa-solid fa-rotate-left"></i> ${t('Сбросить')}</button>
        <button type="button" class="nlui-pill nlui-pill-accent" data-bar="save" data-act="save"><i class="fa-solid ${create ? 'fa-user-plus' : 'fa-floppy-disk'}"></i> ${create ? t('Создать') : t('Сохранить')}</button>`;
    bar.addEventListener('click', (e) => {
        const act = e.target.closest('[data-bar]')?.dataset.bar;
        if (act === 'save') onSave?.(e.target.closest('[data-bar]'));
        if (act === 'reset') onReset();
    });
    body.append(bar);
    return {
        el: bar,
        update(dirty) {
            bar.classList.toggle('dirty', !!dirty);
            bar.querySelector('.nlui-edit-state').textContent = dirty ? t('Есть изменения') : '';
        },
    };
}
