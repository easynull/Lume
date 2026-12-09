// "Connect to API": localized labels and short hints keyed by field (not by text, so it works in any ST language),
// choice lists instead of dropdowns, toggles, clear buttons and status.
import { setText, selectToChoice } from './gen-settings.js';
import { t } from './i18n.js';
const $ = window.jQuery;

// Rule: [field id check, title, hint]
const FIELDS = [
    [id => id === 'connection_profiles', t('Пресет'), ''],
    [id => id === 'main_api', t('Тип API'), t('Chat Completion — облачные модели; остальные — локальные и особые')],
    [id => id === 'chat_completion_source', t('Источник'), t('Сервис, через который идут запросы')],
    [id => id.startsWith('api_key_'), t('Ключ API'), t('Хранится на сервере и не показывается в браузере')],
    [id => /^model_.*(select|_id)?$/.test(id) || id.startsWith('model_'), t('Модель'), ''],
    [id => /providers/.test(id), t('Провайдеры'), t('Через каких провайдеров OpenRouter отправлять запросы')],
    [id => /quantizations/.test(id), t('Квантизация'), t('Пусто — любая')],
    [id => id === 'custom_prompt_post_processing', t('Обработка промта'), t('Как склеивать роли перед отправкой')],
];
const CHECKS = {
    openrouter_use_fallback: t('Разрешить запасные модели'),
    openrouter_allow_fallbacks: t('Разрешить запасных провайдеров'),
};
const STATUS = { Valid: t('Подключено'), 'Not connected...': t('Не подключено'), 'No connection...': t('Нет подключения') };
const PROFILE_BTNS = {
    view_connection_profile: t('Что в профиле'), create_connection_profile: t('Новый профиль'), update_connection_profile: t('Сохранить профиль'),
    edit_connection_profile: t('Переименовать'), reload_connection_profile: t('Загрузить заново'), delete_connection_profile: t('Удалить профиль'),
};

/** Field title: the nearest preceding h3/h4 in the same container. */
function headingOf(el) {
    let n = el.closest('.select2-container') ? el.closest('.select2-container') : el;
    for (let up = 0; up < 4 && n; up++) {
        let s = n.previousElementSibling;
        while (s) {
            if (s.matches('h3, h4')) return s;
            if (s.querySelector?.(':scope > h3, :scope > h4')) return s.querySelector(':scope > h3, :scope > h4');
            s = s.previousElementSibling;
        }
        n = n.parentElement;
        if (n?.id === 'rm_api_block') break;
    }
    return null;
}

function addHint(after, text) {
    if (!text || after.nextElementSibling?.classList.contains('nlui-api-hint')) return;
    const h = document.createElement('small');
    h.className = 'nlui-api-hint';
    h.textContent = text;
    after.after(h);
}

const HEAD_SEL = ':scope > h3, :scope > h4';
const hasHeading = (el) => el.matches?.('h3, h4') || !!el.querySelector?.('h3, h4');

/** Panel head like the character editor: title and a close button. */
function buildHead(p) {
    if (document.getElementById('nlui-api-head')) return;
    const head = document.createElement('div');
    head.id = 'nlui-api-head';
    head.className = 'nlui-modal-head';
    head.innerHTML = `<span>${t('Подключение к API')}</span><button type="button" class="nlui-btn nlui-round" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button>`;
    head.querySelector('button').addEventListener('click', () => document.getElementById('nlui-backdrop')?.click());
    p.prepend(head);
}

/** Every section (a title with its fields) becomes one card, like the tiles in the editors. */
function buildTiles(p) {
    // "API type": its title sits outside the block with the selector; move it in
    const apiSel = document.getElementById('main-API-selector-block');
    const apiTitle = document.getElementById('title_api');
    if (apiSel && apiTitle && apiTitle.parentElement !== apiSel) {
        const hint = apiTitle.nextElementSibling?.classList.contains('nlui-api-hint') ? apiTitle.nextElementSibling : null;
        apiSel.prepend(apiTitle);
        if (hint) apiTitle.after(hint);
    }
    p.querySelectorAll('h3, h4').forEach((h) => {
        if (h.dataset.nluiTile || h.closest('.nlui-api-tile, #nlui-api-head, .inline-drawer')) return;
        h.dataset.nluiTile = '1';
        // The heading opens a container of its own: that container is the card
        let box = h;
        while (box.parentElement && box.parentElement !== p && box.parentElement.tagName !== 'FORM'
            && box.parentElement.firstElementChild === box && box.parentElement.querySelectorAll('h3, h4').length === 1) box = box.parentElement;
        let tile;
        if (box !== h) {
            tile = box;
        } else {
            // Otherwise: the heading and the following fields up to the next section
            tile = document.createElement('div');
            const items = [h];
            let n = h.nextElementSibling;
            while (n && !hasHeading(n)) { items.push(n); n = n.nextElementSibling; }
            h.before(tile);
            tile.append(...items);
        }
        tile.classList.add('nlui-api-tile');
        // Switches right after a section belong to it
        let n = tile.nextElementSibling;
        while (n && n.matches('label.checkbox_label')) { const next = n.nextElementSibling; tile.append(n); n = next; }
    });
    // A card for a source that is not selected has nothing visible: hide it
    // (a hidden card hides its fields too, so unhide all first and measure in the same frame)
    const tiles = [...p.querySelectorAll('.nlui-api-tile')];
    tiles.forEach(tile => tile.classList.remove('nlui-api-tile-empty'));
    tiles.forEach((tile) => {
        const visible = [...tile.children].some(c => !c.matches('h3, h4, .nlui-api-hint') && getComputedStyle(c).display !== 'none' && c.getClientRects().length);
        tile.classList.toggle('nlui-api-tile-empty', !visible && p.classList.contains('openDrawer'));
    });
}

export function decorateApiSettings() {
    const p = document.getElementById('rm_api_block');
    if (!p) return;
    // Only when missing: re-adding a class still notifies the observers and would redraw the panel forever
    if (!p.classList.contains('nlui-api')) p.classList.add('nlui-api');
    buildHead(p);
    p.querySelectorAll('select[id], input[id]').forEach((c) => {
        const rule = FIELDS.find(([test]) => test(c.id));
        if (!rule) return;
        const h = headingOf(c);
        if (h && !h.dataset.nluiApi) {
            setText(h, rule[1]);
            h.dataset.nluiApi = '1';
            h.removeAttribute('data-i18n');
            h.querySelectorAll('[data-i18n]').forEach(x => x.removeAttribute('data-i18n'));
            addHint(h, rule[2]);
        }
    });
    for (const [id, text] of Object.entries(CHECKS)) {
        const i = document.getElementById(id);
        const l = i?.closest('label');
        if (!l || l.dataset.nluiApi) continue;
        l.dataset.nluiApi = '1';
        i.classList.add('nlui-switch');
        l.classList.add('nlui-api-switch');
        setText(l, text);
        l.querySelectorAll('[data-i18n]').forEach(x => x.removeAttribute('data-i18n'));
    }
    for (const [id, title] of Object.entries(PROFILE_BTNS)) { const b = document.getElementById(id); if (b) { b.title = title; b.removeAttribute('data-i18n'); } }
    // Buttons
    p.querySelectorAll('.api_button').forEach((b) => { if (!b.dataset.nluiApi) { b.dataset.nluiApi = '1'; b.removeAttribute('data-i18n'); setText(b, t('Подключиться')); b.classList.add('nlui-api-primary'); } });
    p.querySelectorAll('.openrouter_authorize').forEach((b) => { if (!b.dataset.nluiApi) { b.dataset.nluiApi = '1'; b.removeAttribute('data-i18n'); setText(b, t('Войти через OpenRouter')); } });
    const test = document.getElementById('test_api_button');
    if (test && !test.dataset.nluiApi) { test.dataset.nluiApi = '1'; test.removeAttribute('data-i18n'); setText(test, t('Проверить')); }
    p.querySelectorAll('a.openrouter_view_credits, .openrouter_view_credits').forEach((a) => { setText(a, t('Баланс')); a.removeAttribute('data-i18n'); });
    // "Click Authorize below or get the key from" → a short "Get a key:" before the site link
    p.querySelectorAll('[data-i18n*="get the key from"]').forEach((el) => { el.removeAttribute('data-i18n'); el.textContent = t('Получить ключ: '); });
    // ...and no stray full stop after the site link
    p.querySelectorAll('div:has(> a[href^="http"])').forEach((d) => d.childNodes.forEach((n) => { if (n.nodeType === 3 && n.textContent.trim() === '.') n.textContent = ' '; }));
    // Key field: "Key saved (date)" → localized
    p.querySelectorAll('input[id^="api_key_"]').forEach((i) => { if (/Key saved/i.test(i.placeholder)) i.placeholder = i.placeholder.replace(/Key saved/i, t('Ключ сохранён')); });
    // Other English leftovers
    p.querySelectorAll('.select2-search__field').forEach((i) => { if (/quantizations/i.test(i.placeholder)) i.placeholder = t('Пусто — любая квантизация'); });
    p.querySelectorAll('.inline-drawer-toggle b, .inline-drawer-toggle span, a, span').forEach((el) => {
        if (el.children.length) return;
        const tx = el.textContent.trim();
        const ru = { 'Model Sorting': t('Сортировка моделей'), 'View hidden API keys': t('Показать скрытые ключи') }[tx];
        if (ru) { el.textContent = ru; el.removeAttribute('data-i18n'); }
    });
    // The instruct-formatting hint for Text Completion is noise
    p.querySelectorAll('.fa-lightbulb').forEach((ic) => ic.parentElement?.classList.add('nlui-api-cut'));
    // Status
    p.querySelectorAll('.online_status_text').forEach((s) => { const tx = s.textContent.trim(); if (STATUS[tx]) s.textContent = STATUS[tx]; s.removeAttribute('data-i18n'); });
    // Choice lists instead of plain dropdowns (large model lists with search stay native)
    ['connection_profiles', 'main_api', 'chat_completion_source', 'custom_prompt_post_processing'].forEach((id) => {
        const s = document.getElementById(id);
        if (s && !s.classList.contains('select2-hidden-accessible')) selectToChoice(s);
    });
    p.querySelectorAll('select[data-nlui-choice]').forEach(s => s._nluiMark?.());
    buildTiles(p);
}

export function initApiSettings() {
    const p = document.getElementById('rm_api_block');
    if (!p) return;
    decorateApiSettings();
    let tx = null;
    const later = () => { clearTimeout(tx); tx = setTimeout(decorateApiSettings, 80); };
    new MutationObserver((list) => { if (p.classList.contains('openDrawer') && list.some(m => m.oldValue !== p.getAttribute('class'))) later(); }).observe(p, { attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
    $(document).on('change', '#main_api, #chat_completion_source, #connection_profiles', later);
    // A connection preset switches source, model and fields asynchronously: redraw once it has been applied,
    // and whenever ST shows or hides fields inside the open panel
    const { eventSource, eventTypes } = SillyTavern.getContext();
    if (eventTypes.CONNECTION_PROFILE_LOADED) eventSource.on(eventTypes.CONNECTION_PROFILE_LOADED, later);
    // (only real changes: re-setting an attribute to the same value also produces a record)
    const real = (m) => m.type === 'childList'
        ? [...m.addedNodes, ...m.removedNodes].some(n => n.nodeType === 1)
        : m.oldValue !== m.target.getAttribute(m.attributeName) && !m.target.classList.contains('nlui-api-tile');
    new MutationObserver((list) => {
        if (p.classList.contains('openDrawer') && list.some(real)) later();
    }).observe(p, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['style', 'class'] });
    // ST rewrites the connection status itself, so translate after the fact
    const status = p.querySelector('.online_status_text');
    if (status) new MutationObserver(() => { const s = status.textContent.trim(); if (STATUS[s]) status.textContent = STATUS[s]; }).observe(status, { childList: true, characterData: true, subtree: true });
}
