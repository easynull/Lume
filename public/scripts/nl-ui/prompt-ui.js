// Prompt list (ST prompt manager): clear names, removal from the list, own edit window.
// ST's native editor window is hidden and serves as form storage: Lume fills its fields and presses the native Save.
import { t } from './i18n.js';
import { enhanceChoices } from './choice.js';
import { attachSaveBar } from './savebar.js';
const $ = window.jQuery;

// Built-in prompts and markers → clear names
const NAMES = {
    main: 'Основной промт', nsfw: 'NSFW-промт', jailbreak: 'Инструкции после истории', enhanceDefinitions: 'Улучшение описаний',
    personaDescription: 'Описание персоны', charDescription: 'Личность персонажа', charPersonality: 'Характер персонажа',
    scenario: 'Сценарий', dialogueExamples: 'Примеры диалогов', chatHistory: 'История чата',
    worldInfoBefore: 'Лорбук (до карточки)', worldInfoAfter: 'Лорбук (после карточки)',
};
// These cannot be removed: without them there is no prompt base, character or conversation
const PROTECTED = new Set(['main', 'charDescription', 'chatHistory']);

const $id = (s) => document.getElementById(s);
const F = (k) => $id(`completion_prompt_manager_popup_entry_form_${k}`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let pm = null;
async function manager() {
    if (!pm) pm = (await import('../openai.js')).promptManager;
    return pm;
}

// ---------- List ----------
function decorateList() {
    const list = $id('completion_prompt_manager_list');
    if (!list) return;
    list.querySelectorAll('li.completion_prompt_manager_prompt[data-pm-identifier]').forEach((li) => {
        const id = li.dataset.pmIdentifier;
        // Name
        const nameEl = li.querySelector('.completion_prompt_manager_prompt_name a.prompt-manager-inspect-action') || li.querySelector('.completion_prompt_manager_prompt_name > span[title]:not(.fa-solid):not(.fa-xs)');
        if (nameEl && NAMES[id] && !nameEl.dataset.nlui) {
            nameEl.dataset.nlui = '1';
            nameEl.textContent = t(NAMES[id]);
            nameEl.title = t(NAMES[id]);
        }
        // Removal from the list (except the base)
        const controls = li.querySelector('.prompt_manager_prompt_controls');
        if (controls && !PROTECTED.has(id) && !controls.querySelector('.nlui-pm-remove, .prompt-manager-detach-action')) {
            const x = document.createElement('span');
            x.className = 'nlui-pm-remove fa-solid fa-xmark';
            x.title = t('Убрать из промта');
            x.addEventListener('click', (e) => { e.stopPropagation(); removeFromList(id); });
            controls.prepend(x);
        }
        li.classList.toggle('nlui-pm-protected', PROTECTED.has(id));
    });
    // List header
    const HEAD = { 'Name': 'Название', 'Tokens': 'Токены', 'Total Tokens:': 'Всего токенов:', 'Prompts': 'Промты' };
    $id('completion_prompt_manager')?.querySelectorAll('.completion_prompt_manager_list_head span, .completion_prompt_manager_header span, .completion_prompt_manager_list_head div').forEach((el) => {
        if (el.children.length) return;
        const k = el.textContent.trim();
        if (HEAD[k]) { el.textContent = t(HEAD[k]); el.removeAttribute('data-i18n'); }
    });
    // Button labels under the list
    const titles = {
        'fa-chain': t('Добавить выбранный промт'), 'fa-x': t('Удалить выбранный промт'), 'fa-file-import': t('Импорт списка'),
        'fa-file-export': t('Экспорт списка'), 'fa-undo': t('Сбросить список'), 'fa-plus-square': t('Новый промт'),
    };
    $id('completion_prompt_manager')?.querySelectorAll('.completion_prompt_manager_footer .menu_button').forEach((b) => {
        const k = Object.keys(titles).find(c => b.classList.contains(c));
        if (k) { b.title = titles[k]; b.removeAttribute('data-i18n'); }
    });
}

async function removeFromList(id) {
    const m = await manager();
    const prompt = m?.getPromptById(id);
    if (!prompt || !m.activeCharacter) return;
    const name = NAMES[id] ? t(NAMES[id]) : prompt.name;
    const ok = await SillyTavern.getContext().callGenericPopup(`<h3>${t('Убрать из промта')}: «${esc(name)}»?</h3>${t('Вернуть его можно через список под промтами.')}`, SillyTavern.getContext().POPUP_TYPE.CONFIRM);
    if (!ok) return;
    m.detachPrompt(prompt, m.activeCharacter);
    m.render();
    m.saveServiceSettings();
}

// ---------- Editor window ----------
const ROLE_OPTS = [['system', 'Система'], ['user', 'Пользователь'], ['assistant', 'Ассистент']];
const POS_OPTS = [['0', 'В промте'], ['1', 'В чате на глубине']];

function stPopupOpen() {
    const pop = $id('completion_prompt_manager_popup');
    return pop?.classList.contains('openDrawer') && getComputedStyle($id('completion_prompt_manager_popup_edit') || pop).display !== 'none';
}

function openEditor() {
    $id('nlui-pm-editor')?.remove();
    const nameF = F('name'), roleF = F('role'), posF = F('injection_position'), depthF = F('injection_depth'), orderF = F('injection_order');
    const trigF = F('injection_trigger'), textF = F('prompt'), forbidF = F('forbid_overrides');
    const saveBtn = F('save');
    const id = saveBtn?.dataset.pmPrompt || '';
    const isMarker = !!textF?.disabled;
    const triggers = trigF ? [...trigF.options].map(o => [o.value, o.textContent.trim(), o.selected]) : [];
    const forbidVisible = $id('completion_prompt_manager_forbid_overrides_block')?.style.visibility !== 'hidden';
    const w = document.createElement('div');
    w.id = 'nlui-pm-editor';
    w.className = 'nlui-modal';
    const seg = (key, opts, val) => `<div class="nlui-seg" data-choice="pm_${key}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(val) === v ? 'on' : ''}">${esc(t(l))}</button>`).join('')}</div>`;
    w.innerHTML = `
        <div class="nlui-modal-box nlui-editor-box nlui-pm-box">
            <div class="nlui-modal-head"><span>${id ? t('Промт') : t('Новый промт')}</span>
                <button type="button" class="nlui-btn nlui-round" data-act="close" title="${esc(t('Закрыть'))}"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="nlui-modal-body">
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Название')}</div>
                    <small class="nlui-extra-hint">${t('Название промта в списке. Не влияет на контекст')}</small>
                    <input class="nlui-tile-input" data-f="name" value="${esc(nameF?.value)}" ${nameF?.disabled ? 'disabled' : ''}>
                </div>
                <div class="nlui-tile nlui-pm-row">
                    <div><div class="nlui-field-title">${t('Роль')}</div><small class="nlui-extra-hint">${t('От чьего имени сообщение')}</small>${seg('role', ROLE_OPTS, roleF?.value)}</div>
                    <div><div class="nlui-field-title">${t('Позиция')}</div><small class="nlui-extra-hint">${t('Среди промтов или внутри чата')}</small>${seg('pos', POS_OPTS, posF?.value)}</div>
                </div>
                <div class="nlui-tile nlui-pm-row nlui-pm-depth" ${posF?.value === '1' ? '' : 'hidden'}>
                    <div><div class="nlui-field-title">${t('Глубина')}</div><small class="nlui-extra-hint">${t('0 — после последнего сообщения')}</small>
                        <input type="number" class="nlui-tile-input nlui-num" data-f="depth" min="0" max="9999" value="${esc(depthF?.value ?? 4)}"></div>
                    <div><div class="nlui-field-title">${t('Порядок')}</div><small class="nlui-extra-hint">${t('При одинаковой глубине')}</small>
                        <input type="number" class="nlui-tile-input nlui-num" data-f="order" value="${esc(orderF?.value ?? 100)}"></div>
                </div>
                ${triggers.length ? `<div class="nlui-tile">
                    <div class="nlui-field-title">${t('Когда срабатывает')}</div>
                    <small class="nlui-extra-hint">${t('Ничего не выбрано — всегда')}</small>
                    <div class="nlui-pm-chips">${triggers.map(([v, l, on]) => `<button type="button" class="nlui-pm-chip ${on ? 'on' : ''}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>
                </div>` : ''}
                ${isMarker ? `<div class="nlui-tile"><small class="nlui-extra-hint">${t('Это место в промте, куда подставляются данные персонажа или чата. Текста у него нет.')}</small></div>` : `
                <div class="nlui-tile nlui-pm-text">
                    <div class="nlui-pm-texthead"><div class="nlui-field-title">${t('Текст промта')}</div>
                        <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="nlui_pm_text" data-title="${esc(t('Текст промта'))}" title="${esc(t('Развернуть'))}"></i></div>
                    <small class="nlui-extra-hint">${t('Уходит модели. Влияет на контекст')}</small>
                    <textarea id="nlui_pm_text" class="nlui-tile-input" data-f="text" rows="14">${esc(textF?.value)}</textarea>
                </div>`}
                ${forbidVisible ? `<div class="nlui-tile"><label class="nlui-us-row"><span>${t('Запретить замену карточкой')}<small class="nlui-us-sub">${t('Карточка персонажа не заменит этот промт')}</small></span>
                    <input type="checkbox" class="nlui-switch" data-f="forbid" ${forbidF?.checked ? 'checked' : ''}></label></div>` : ''}
            </div>

        </div>`;
    document.body.append(w);
    enhanceChoices(w);
    const bar = attachSaveBar(w.querySelector('.nlui-modal-body'), { onReset: () => { w.remove(); document.removeEventListener('keydown', onKey, true); openEditor(); } });
    const snap = () => JSON.stringify([...w.querySelectorAll('[data-f]')].map(e => e.type === 'checkbox' ? e.checked : e.value).concat([...w.querySelectorAll('.nlui-seg .on, .nlui-pm-chip.on')].map(b => b.dataset.v)));
    const initialState = snap();
    const refresh = () => requestAnimationFrame(() => bar.update(snap() !== initialState));
    w.addEventListener('input', refresh); w.addEventListener('change', refresh); w.addEventListener('click', refresh);
    requestAnimationFrame(() => w.classList.add('open'));

    const val = { role: roleF?.value, pos: posF?.value };
    w.addEventListener('click', (e) => {
        const sb = e.target.closest('.nlui-seg [data-v]');
        if (sb) {
            const key = sb.closest('.nlui-seg').dataset.choice.replace('pm_', '');
            val[key] = sb.dataset.v;
            sb.closest('.nlui-seg').querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b === sb));
            if (key === 'pos') w.querySelector('.nlui-pm-depth').hidden = sb.dataset.v !== '1';
            return;
        }
        const chip = e.target.closest('.nlui-pm-chip');
        if (chip) { chip.classList.toggle('on'); return; }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (e.target === w || act === 'close') return close(false);
        if (act === 'save') return close(true);
    });
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.stopPropagation(); close(false); } };
    document.addEventListener('keydown', onKey, true);

    function close(save) {
        document.removeEventListener('keydown', onKey, true);
        if (save) {
            const q = (k) => w.querySelector(`[data-f="${k}"]`);
            if (nameF && !nameF.disabled) nameF.value = q('name').value;
            if (roleF && val.role) { roleF.value = val.role; $(roleF).trigger('change'); }
            if (posF && val.pos) { posF.value = val.pos; $(posF).trigger('change'); }
            if (depthF && q('depth')) depthF.value = q('depth').value;
            if (orderF && q('order')) orderF.value = q('order').value;
            if (trigF) {
                const on = new Set([...w.querySelectorAll('.nlui-pm-chip.on')].map(c => c.dataset.v));
                [...trigF.options].forEach(o => { o.selected = on.has(o.value); });
                $(trigF).trigger('change');
            }
            if (textF && q('text') && !textF.disabled) { textF.value = q('text').value; textF.dispatchEvent(new Event('input', { bubbles: true })); }
            if (forbidF && q('forbid')) forbidF.checked = q('forbid').checked;
            saveBtn?.click();
        } else {
            F('close')?.click();
        }
        w.classList.remove('open');
        setTimeout(() => w.remove(), 160);
    }
}

export function initPromptUi() {
    const pop = $id('completion_prompt_manager_popup');
    if (pop) {
        pop.classList.add('nlui-pm-hidden');
        // ST opened its form (editing or a new prompt): show the Lume window
        let wasOpen = false;
        new MutationObserver(() => {
            const open = stPopupOpen();
            if (open && !wasOpen && !$id('nlui-pm-editor')) setTimeout(openEditor, 0);
            wasOpen = open;
        }).observe(pop, { attributes: true, attributeFilter: ['class', 'style'] });
    }
    // The prompt list is redrawn entirely: decorate after each redraw
    const host = $id('completion_prompt_manager');
    if (host) {
        let timer = null;
        new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(decorateList, 30); }).observe(host, { childList: true, subtree: true });
        decorateList();
    }
}
