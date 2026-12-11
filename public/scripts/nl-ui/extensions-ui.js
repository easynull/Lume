// Extensions window: one column of tidy cards, localized names, no deprecated Extras API.
import { enableExtension, disableExtension } from '../extensions.js';
import { t } from './i18n.js';
import { attachSaveBar } from './savebar.js';
const NAMES = {
    'Download Extensions & Assets': ['fa-download', t('Скачать расширения и ассеты')],
    'Character Expressions': ['fa-masks-theater', t('Эмоции персонажа')],
    'Image Generation': ['fa-image', t('Генерация картинок')],
    'Image Prompt Templates': ['fa-file-lines', t('Шаблоны промптов для картинок')],
    'TTS': ['fa-volume-high', t('Озвучка (TTS)')],
    'Picture Prompt': ['fa-camera', t('Промпт картинки')],
    'Quick Reply': ['fa-bolt', t('Быстрые ответы')],
    'Chat Translation': ['fa-language', t('Перевод чата')],
    'Image Captioning': ['fa-eye', t('Описание картинок')],
    'Summarize': ['fa-compress', t('Пересказ (память)')],
    'Regex': ['fa-code', t('Регулярные выражения')],
    'Vector Storage': ['fa-database', t('Векторное хранилище')],
    // ST translation keys (in Russian the titles arrive already translated, while the key stays)
    ext_translate_title: ['fa-language', t('Перевод чата')],
    ext_sum_title: ['fa-compress', t('Пересказ (память)')],
    ext_regex_title: ['fa-code', t('Регулярные выражения')],
};

// Names in "Manage" (the manifests' display names) in the interface language
const MANAGER_NAMES = {
    'Assets': t('Ассеты'),
    'Data Bank (Chat Attachments)': t('Банк данных (вложения чата)'),
    'Image Captioning': t('Описание картинок'),
    'Connection Profiles': t('Профили подключения'),
    'Character Expressions': t('Эмоции персонажа'),
    'Gallery': t('Галерея'),
    'Summarize': t('Пересказ (память)'),
    'Quick Replies': t('Быстрые ответы'),
    'Regex': t('Регулярные выражения'),
    'Image Generation': t('Генерация картинок'),
    'Token Counter': t('Счётчик токенов'),
    'Chat Translation': t('Перевод чата'),
    'TTS': t('Озвучка (TTS)'),
    'Vector Storage': t('Векторное хранилище'),
    'Picture Prompt': t('Промпт картинки'),
    'Параметры персонажа': t('Параметры персонажа'),
};

function decorate() {
    const root = document.querySelector('#rm_extensions_block .extensions_block');
    if (!root) return;
    root.classList.add('nlui-ext');
    root.querySelectorAll('.inline-drawer > .inline-drawer-toggle').forEach((tx) => {
        if (tx.dataset.nluiDone || tx.parentElement.parentElement.closest('.inline-drawer')) return;
        tx.querySelectorAll('.notes-link').forEach(a => a.remove());
        let label = tx.querySelector('b, strong') || tx.querySelector('span') || tx;
        label = label.querySelector('span') || label;
        const raw = label.textContent.replace(/\s+/g, ' ').replace(/\?$/, '').trim();
        // Key: the English original from data-i18n (in Russian ST the text is already translated), otherwise the text itself
        const keys = [label.getAttribute?.('data-i18n'), label.closest?.('[data-i18n]')?.getAttribute('data-i18n'), tx.querySelector('[data-i18n]')?.getAttribute('data-i18n'), raw]
            .filter(Boolean).map(k => String(k).replace(/^\[[^\]]*\]/, '').replace(/\?$/, '').trim());
        const hit = keys.map(k => NAMES[k]).find(Boolean);
        const icon = document.createElement('i');
        icon.className = `fa-solid ${hit ? hit[0] : 'fa-puzzle-piece'} nlui-ext-icon`;
        tx.prepend(icon);
        tx.parentElement.classList.add('nlui-ext-tile'); // top level only: styles without heavy compound selectors
        if (hit && label !== tx) { label.textContent = hit[1]; label.removeAttribute('data-i18n'); label.closest('[data-i18n]')?.removeAttribute('data-i18n'); }
        tx.dataset.nluiDone = '1';
    });
}

/**
 * An extension opens in a window of its own, like the other Lume panels: a large title with its icon, a cross,
 * the settings below as a tile. The settings block itself is moved into the window and put back on close,
 * so the extension's own code keeps working with the same elements.
 */
function openExtWindow(drawer) {
    const tx = drawer.querySelector(':scope > .inline-drawer-toggle');
    const content = drawer.querySelector(':scope > .inline-drawer-content');
    if (!tx || !content || document.getElementById('nlui-extwin')) return;
    const label = tx.querySelector('b, strong') || tx.querySelector('span') || tx;
    const w = document.createElement('div');
    w.className = 'nlui-modal';
    w.id = 'nlui-extwin';
    w.innerHTML = `
        <div class="nlui-modal-box">
            <div class="nlui-modal-head"><span class="nlui-extwin-title"><i></i><span></span></span>
                <button type="button" class="nlui-btn nlui-round" data-act="close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="nlui-modal-body nlui-ext"></div>
        </div>`;
    w.querySelector('.nlui-extwin-title > i').className = tx.querySelector('.nlui-ext-icon')?.className || 'fa-solid fa-puzzle-piece nlui-ext-icon';
    w.querySelector('.nlui-extwin-title > span').textContent = label.textContent.replace(/\s+/g, ' ').trim();
    const spot = document.createComment('nlui-ext');
    const display = content.style.display;
    content.before(spot);
    content.classList.add('nlui-extwin-content');
    content.style.display = 'block';
    w.querySelector('.nlui-modal-body').append(content);
    document.body.append(w);
    requestAnimationFrame(() => w.classList.add('open'));
    const close = () => {
        document.removeEventListener('keydown', onKey, true);
        content.classList.remove('nlui-extwin-content');
        content.style.display = display;
        spot.replaceWith(content);
        w.classList.remove('open');
        setTimeout(() => w.remove(), 160);
    };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-act="close"]')) close(); });
}

/**
 * "Manage": switches are no longer applied on click. Changes wait, a floating Reset / Save bar shows only while
 * something differs from the saved state; Save applies them and reloads the page (as ST does).
 */
function setupManager(info) {
    if (info.dataset.nluiBar) return;
    info.dataset.nluiBar = '1';
    info.querySelectorAll('.extension_name').forEach((n) => {
        const name = MANAGER_NAMES[n.textContent.trim()];
        if (name) n.textContent = name;
    });
    const es = SillyTavern.getContext().extensionSettings;
    const isOn = (name) => !es.disabledExtensions.includes(name);
    const inputs = (root = info) => [...root.querySelectorAll('.extension_toggle input[data-name]:not([disabled])')];
    const changed = () => inputs().filter(i => i.checked !== isOn(i.dataset.name));
    const paint = (i, on) => {
        i.checked = on;
        i.classList.toggle('toggle_enable', !on);
        i.classList.toggle('toggle_disable', on);
        i.classList.toggle('checkbox_disabled', !on);
    };
    const bar = attachSaveBar(info, {
        onSave: async (btn) => {
            if (btn) btn.disabled = true;
            for (const i of changed()) {
                try { await (i.checked ? enableExtension : disableExtension)(i.dataset.name, false); }
                catch (err) { console.error('[nl-ui] toggle extension', err); toastr.error(`${t('Не удалось переключить')} ${i.dataset.name}`); }
            }
            toastr.info(t('Страница перезагружается…'));
            location.reload();
        },
        onReset: () => { inputs().forEach(i => paint(i, isOn(i.dataset.name))); refresh(); },
    });
    const refresh = () => bar.update(changed().length > 0);
    // Capture: ST's own handlers (instant toggle, bulk toggle applied on close) never see these clicks
    info.addEventListener('click', (e) => {
        const box = e.target.closest('.extension_toggle input');
        if (box) { e.stopPropagation(); setTimeout(() => { paint(box, box.checked); refresh(); }, 0); return; }
        const bulk = e.target.closest('.third_party_toolbar .menu_button');
        if (bulk) {
            e.stopPropagation();
            const list = inputs(bulk.closest('.marginBot10') || info);
            const on = !list.some(i => i.checked);
            list.forEach(i => paint(i, on));
            refresh();
        }
    }, true);
}

export function initExtensionsUi() {
    // The manager is a ST popup: catch it when it appears
    new MutationObserver((records) => {
        for (const r of records) for (const n of r.addedNodes) {
            const info = n.nodeType === 1 && n.querySelector?.('.extensions_info');
            if (info) setupManager(info);
        }
    }).observe(document.body, { childList: true });
    const root = document.querySelector('#rm_extensions_block .extensions_block');
    if (!root) return;
    const head = root.firstElementChild;
    // Head like the other panels: large title, the buttons, a cross on the right; stays on top while scrolling
    head?.classList.add('nlui-ext-head', 'nlui-modal-head', 'nlui-panel-modalhead');
    const h3 = head?.querySelector('h3');
    if (h3) h3.textContent = t('Расширения');
    if (head && !head.querySelector('[data-ext-close]')) {
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'nlui-btn nlui-round';
        x.dataset.extClose = '1';
        x.title = t('Закрыть');
        x.innerHTML = '<i class="fa-solid fa-xmark"></i>';
        x.addEventListener('click', () => document.getElementById('nlui-backdrop')?.click());
        head.append(x);
    }
    const set = (sel, text) => {
        const s = head?.querySelector(`${sel} span`);
        if (s) s.textContent = text;
        // Tooltip: on small screens the button shows only its icon
        const btn = head?.querySelector(sel);
        if (btn) { btn.removeAttribute('data-i18n'); btn.title = text; }
    };
    // Extension update notifications are disabled and hidden
    const es = SillyTavern.getContext().extensionSettings;
    if (es.notifyUpdates) { es.notifyUpdates = false; $('#extensions_notify_updates').prop('checked', false); SillyTavern.getContext().saveSettingsDebounced(); }
    set('#extensions_details', t('Управление'));
    set('#third_party_extension_button', t('Установить'));
    // Deprecated Extras API is removed entirely
    $('#extensions_status').closest('.flex-container.wide100p').addClass('nl-cut');
    $('#extensions_url').closest('.flex-container').addClass('nl-cut');
    root.querySelectorAll(':scope > hr').forEach(h => h.classList.add('nl-cut'));
    decorate();
    // A tile opens its extension's window instead of unfolding in the list (capture: ST's own toggle never sees the click)
    root.addEventListener('click', (e) => {
        const tx = e.target.closest('.nlui-ext-tile > .inline-drawer-toggle');
        if (!tx || e.target.closest('input, select, a, .menu_button:not(.inline-drawer-toggle)')) return;
        e.stopPropagation();
        e.preventDefault();
        openExtWindow(tx.parentElement);
    }, true);
    // New extensions render rarely: check at most once a second and only the top level
    let timer = null;
    const later = () => { if (!timer) timer = setTimeout(() => { timer = null; decorate(); }, 1000); };
    for (const col of root.querySelectorAll('#extensions_settings, #extensions_settings2')) {
        new MutationObserver(later).observe(col, { childList: true });
    }
}
