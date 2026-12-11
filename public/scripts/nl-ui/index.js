import { getPermanentAssistantAvatar } from '../welcome-screen.js';
// Lume: header, minimal composer, "+" menu, image drag & drop and paste.
import { buildHome, renderHome, openChatsWindow, groupCollage } from './home.js';
import { initBgEditorUi } from './bg-editor.js';
import { initEditorActions } from './editor-actions.js';
import { initUserSettings } from './user-settings.js';
import { initExtensionsUi } from './extensions-ui.js';
import { initGenSettings } from './gen-settings.js';
import { initPresetBar } from './preset-bar.js';
import { initApiSettings } from './api-settings.js';
import { initPromptUi } from './prompt-ui.js';
import { initRequest, openCreateChoice } from './request.js';
import { initAssistantIcon } from './assistant-icon.js';
import { openPersonaEditor, openPersonaPicker, initPersonaChats, openWelcome } from './personas.js';
import { getThumbnailUrl } from '../../script.js';
import { initLang, displayName } from './lang.js';
import { initReplyFix } from './reply-fix.js';
import { initMemory, openMemoryWindow, memoryOn } from './memory.js';
import { initLive } from './live.js';
import { initPopupHead } from './popup-head.js';
import { initRangeFill } from './range-fill.js';
import { initAvatarDisplay } from './avatar-display.js';
import { initGroupEditor } from './group-editor.js';
import { initGreetingNav } from './greeting-nav.js';

import { t, translateStatic } from './i18n.js';
const ctx = () => SillyTavern.getContext();
const $ = window.jQuery;

const hasOpenChat = () => { const c = ctx(); return !!(c.groupId || c.chatId || c.getCurrentChatId?.()); };
const click = (sel) => () => $(sel).first().trigger('click');

// "+" menu items next to the composer
const PLUS_ITEMS = [
    { icon: 'fa-image', label: t('Фото'), run: () => pickImages() },
    { sep: true },
    { icon: 'fa-arrow-right', label: t('Продолжить ответ'), run: click('#option_continue'), needChat: true },
    { icon: 'fa-rotate-right', label: t('Перегенерировать'), run: click('#option_regenerate'), needChat: true },
    { icon: 'fa-user-secret', label: t('Написать за меня'), run: click('#option_impersonate'), needChat: true },
];

/** Whether the model is connected (ST status). */
export const apiOnline = () => { const s = SillyTavern.getContext().onlineStatus; return !!s && s !== 'no_connection'; };

// "☰" menu items in the header
function settingsItems() {
    const titles = {
        'ai-config-button': t('Настройки генерации'),
        'sys-settings-button': t('Подключение к API'),
        'user-settings-button': t('Настройки интерфейса'),
        'extensions-settings-button': t('Расширения'),
    };
    return Object.entries(titles).map(([id, label]) => {
        const icon = ($(`#${id} .drawer-icon`).attr('class') || '').split(' ').find(c => c.startsWith('fa-') && !['fa-solid', 'fa-fw'].includes(c)) || 'fa-gear';
        return { icon, label, run: () => openDrawer(id), dot: id === 'sys-settings-button' ? (apiOnline() ? 'on' : 'off') : null };
    });
}

/** Action from the ST character list (needs the right panel open). */
function charListAction(sel) {
    return () => {
        // Switch the panel first, then open it: opened on the native character list, Lume would close it at once
        $(sel).first().trigger('click');
        if (!$('#right-nav-panel').hasClass('openDrawer')) openDrawer('rightNavHolder');
    };
}

function homeItems() {
    return [
        { icon: 'fa-comments', label: t('Чаты'), run: () => openChatsWindow() },
        { icon: 'fa-user-plus', label: t('Создать персонажа'), run: () => openCreateChoice(charListAction('#rm_button_create')) },
        { icon: 'fa-users', label: t('Создать группу'), run: charListAction('#rm_button_group_chats') },
        { icon: 'fa-id-badge', label: t('Создать персону'), run: () => openPersonaEditor() },
        { icon: 'fa-file-import', label: t('Импорт персонажа'), run: charListAction('#character_import_button') },
        { sep: true },
        ...settingsItems(),
    ];
}

function headerItems() {
    if (!hasOpenChat()) return homeItems();
    const items = [
        { icon: 'fa-address-card', label: ctx().groupId ? t('Участники группы') : t('Персонаж'), run: () => openDrawer('rightNavHolder') },
        ...(ctx().groupId ? [
            { icon: 'fa-image', label: t('Своя аватарка группы'), run: () => editGroupAvatar() },
        ] : []),
        { icon: 'fa-user', label: t('Текущая персона'), run: () => openPersonaPicker({ mode: 'current' }) },
        { icon: 'fa-comment-medical', label: t('Новый чат'), run: click('#option_start_new_chat') },
        { icon: 'fa-book', label: t('Все чаты'), run: click('#option_select_chat') },
        ...(memoryOn() ? [{ icon: 'fa-brain', label: t('Память чата'), run: () => openMemoryWindow() }] : []),
        { icon: 'fa-flag', label: t('Сохранить чекпоинт'), run: click('#option_new_bookmark') },
        { icon: 'fa-skull', label: t('Удалить сообщения'), run: click('#option_delete_mes') },
        { sep: true },
        ...settingsItems(),
    ];
    items.push({ sep: true }, { icon: 'fa-xmark', label: t('Закрыть чат'), run: click('#option_close_chat') });
    return items;
}

const currentGroup = () => { const c = ctx(); return c.groupId ? c.groups.find(g => g.id === c.groupId) : null; };

/** Upload a group avatar with ST's native tool (needs the group editor open). */
function editGroupAvatar() {
    if (!$('#right-nav-panel').hasClass('openDrawer')) openDrawer('rightNavHolder');
    setTimeout(() => document.getElementById('group_avatar_button')?.click(), 350);
}


function openDrawer(id) {
    const toggle = $(`#${id} .drawer-toggle`).first();
    if (toggle.length) toggle.trigger('click');
    else $(`#${id} .drawer-icon`).first().trigger('click');
}

// ---------- popup menu ----------
let menuEl = null;
function closeMenu() {
    menuEl?.remove();
    menuEl = null;
    $('.nlui-btn.active').removeClass('active');
}

function openMenu(anchor, items, placement) {
    if (menuEl && menuEl.dataset.anchor === anchor.id) { closeMenu(); return; }
    closeMenu();
    const hasChat = hasOpenChat();
    menuEl = document.createElement('div');
    menuEl.className = `nlui-menu nlui-menu-${placement}`;
    menuEl.dataset.anchor = anchor.id;
    for (const it of items) {
        if (it.sep) { menuEl.append(Object.assign(document.createElement('div'), { className: 'nlui-sep' })); continue; }
        if (it.needChat && !hasChat) continue;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'nlui-item';
        row.innerHTML = `<i class="fa-solid ${it.icon} fa-fw"></i><span></span>`;
        row.querySelector('span').textContent = it.label;
        if (it.dot) row.insertAdjacentHTML('beforeend', `<i class="nlui-dot nlui-dot-${it.dot}" title="${it.dot === 'on' ? t('Подключено') : t('Нет подключения')}"></i>`);
        row.addEventListener('click', (e) => { e.stopPropagation(); closeMenu(); it.run(); });
        menuEl.append(row);
    }
    document.body.append(menuEl);
    anchor.classList.add('active');
    const r = anchor.getBoundingClientRect();
    const m = menuEl.getBoundingClientRect();
    if (placement === 'up') {
        menuEl.style.left = `${Math.max(8, r.left)}px`;
        menuEl.style.top = `${Math.max(8, r.top - m.height - 10)}px`;
    } else {
        menuEl.style.left = `${Math.max(8, r.right - m.width)}px`;
        // Not enough room below: open upwards
        menuEl.style.top = `${r.bottom + 8 + m.height > innerHeight - 8 ? Math.max(8, r.top - m.height - 8) : r.bottom + 8}px`;
    }
    // Always inside the screen
    menuEl.style.left = `${Math.min(parseFloat(menuEl.style.left), Math.max(8, innerWidth - m.width - 8))}px`;
}
// ---------- "⋯" on a message: a list of actions instead of ST's row of bare icons ----------
// Items are ST's own buttons (and those extensions add), so their handlers do the work; hidden ones are left out.
const MES_ACTIONS = {
    mes_translate: t('Перевести'),
    sd_message_gen: t('Сгенерировать картинку'),
    mes_narrate: t('Озвучить'),
    mes_prompt: t('Промпт этого ответа'),
    mes_hide: t('Исключить из промпта'),
    mes_unhide: t('Вернуть в промпт'),
    mes_media_gallery: t('Медиа галереей'),
    mes_media_list: t('Медиа списком'),
    mes_embed: t('Прикрепить файл'),
    mes_swipe_picker: t('История вариантов'),
    mes_create_bookmark: t('Создать сохранение'),
    mes_create_branch: t('Создать ветку'),
    mes_copy: t('Копировать'),
};
document.addEventListener('click', (e) => {
    const hint = e.target.closest?.('.extraMesButtonsHint');
    if (!hint) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const mes = hint.closest('.mes');
    hint.id ||= `nlui-mesact-${mes?.getAttribute('mesid') ?? Date.now()}`;
    const buttons = [...(hint.parentElement?.querySelectorAll(':scope > .extraMesButtons > .mes_button') || [])]
        .filter(b => getComputedStyle(b).display !== 'none');
    const items = buttons.map((b) => {
        const known = Object.keys(MES_ACTIONS).find(k => b.classList.contains(k));
        const icon = [...b.classList].filter(c => c.startsWith('fa-') && !['fa-solid', 'fa-regular', 'fa-fw'].includes(c)).join(' ');
        return { icon, label: known ? MES_ACTIONS[known] : (b.title || b.dataset.tooltip || '').trim(), run: () => $(b).trigger('pointerup').trigger('click') }; // some ST buttons listen to pointerup (copy, prompt)
    }).filter(it => it.label);
    if (items.length) openMenu(hint, items, 'down');
}, true);

document.addEventListener('click', (e) => {
    if (menuEl && !menuEl.contains(e.target) && !e.target.closest('.nlui-btn')) closeMenu();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

// ---------- "⋯" in the character editor instead of the English "More..." dropdown ----------
const CHAR_MORE = [
    { icon: 'fa-thumbtack', label: () => (SillyTavern.getContext().characters[SillyTavern.getContext().characterId]?.avatar === getPermanentAssistantAvatar() ? t('Убрать из персонажей по умолчанию') : t('Сделать персонажем по умолчанию')), opt: 'set_as_assistant' },
    { icon: 'fa-user-tag', label: t('Сделать из персонажа персону'), opt: 'convert_to_persona' },
    { icon: 'fa-file-import', label: t('Заменить карточку из файла'), opt: 'replace_update' },
    // ST's "Ext. Media" button (hidden next to the description) opens its own window
    { icon: 'fa-link', label: t('Внешние медиа'), click: '#character_open_media_overrides' },
];
function buildCharMore() {
    const row = document.querySelector('#avatar_controls .form_create_bottom_buttons_block');
    if (!row || document.getElementById('nlui_char_more')) return;
    const b = document.createElement('div');
    b.id = 'nlui_char_more';
    b.className = 'menu_button fa-solid fa-ellipsis interactable';
    b.title = t('Ещё');
    b.tabIndex = 0;
    b.addEventListener('click', (e) => {
        e.stopPropagation();
        openMenu(b, CHAR_MORE.map(it => ({
            icon: it.icon, label: typeof it.label === 'function' ? it.label() : it.label,
            run: () => {
                if (it.click) { $(it.click).trigger('click'); return; }
                const sel = document.getElementById('char-management-dropdown');
                const opt = document.getElementById(it.opt);
                if (!sel || !opt) return;
                sel.value = opt.value;
                $(sel).trigger('change');
            },
        })), 'down');
    });
    row.append(b);
}

// ---------- images ----------
const fileInput = () => /** @type {HTMLInputElement} */ (document.getElementById('file_form_input'));

function pickImages() {
    const inp = fileInput();
    if (!inp) return;
    const prev = inp.accept;
    inp.accept = 'image/*';
    $('#attachFile').trigger('click'); // ST's native handler: keeps already selected files and opens the dialog
    setTimeout(() => { inp.accept = prev; }, 1000);
}

/** Adds files to the attachment like the native button, but without a dialog. */
function attachFiles(files) {
    const inp = fileInput();
    if (!inp || !files.length) return;
    if (!document.getElementById('attachFile')) {
        toastr.warning(t('Включите расширение «Data Bank / Attachments», чтобы прикреплять файлы.'));
        return;
    }
    const nativeClick = inp.click;
    inp.click = () => { };
    try { $('#attachFile').trigger('click'); } finally { inp.click = nativeClick; }
    const dt = new DataTransfer();
    for (const f of inp.files) dt.items.add(f);
    for (const f of files) dt.items.add(f);
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
}

const imagesOf = (list) => [...(list || [])].filter(f => f.type?.startsWith('image/'));
const isInChat = () => hasOpenChat() && !$('#select_chat_popup').is(':visible') && !$('.popup:visible').length;
const dragHasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');

// Intercept drops in the chat before ST (otherwise it tries to import the image as a character card).
// The highlight lives only while files are actually dragged over the window: dragover repeats every ~50 ms,
// so it is cleared shortly after the last one. A dragenter/dragleave count got stuck whenever Chrome skipped
// a dragleave (Esc, leaving the window, an element redrawn under the cursor).
let dragTimer = 0;
let innerDrag = false; // pictures dragged from the page itself are not uploads
const clearDrag = () => {
    clearTimeout(dragTimer);
    document.body.classList.remove('nlui-dragging');
    document.querySelectorAll('.dragover').forEach(el => el.classList.remove('dragover'));
};
document.addEventListener('dragstart', () => { innerDrag = true; }, true);
document.addEventListener('dragend', () => { innerDrag = false; clearDrag(); }, true);
window.addEventListener('dragover', (e) => {
    if (innerDrag || !isInChat() || !dragHasFiles(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    e.dataTransfer.dropEffect = 'copy';
    document.body.classList.add('nlui-dragging');
    clearTimeout(dragTimer);
    dragTimer = setTimeout(clearDrag, 250);
}, true);
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) clearDrag(); }, true); // left the window
window.addEventListener('drop', (e) => {
    clearDrag();
    if (innerDrag || !isInChat()) return;
    const imgs = imagesOf(e.dataTransfer?.files);
    if (!imgs.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    attachFiles(imgs);
}, true);
for (const ev of ['blur', 'pointerdown']) window.addEventListener(ev, clearDrag, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') clearDrag(); }, true);

// Paste an image from the clipboard (Ctrl+V) into the composer
document.addEventListener('paste', (e) => {
    if (e.target?.id !== 'send_textarea') return;
    const imgs = imagesOf(e.clipboardData?.files);
    if (!imgs.length) return;
    e.preventDefault();
    attachFiles(imgs);
});

// Attached image previews
function renderPreview() {
    const form = document.getElementById('file_form');
    const inp = fileInput();
    if (!form || !inp) return;
    let box = form.querySelector('.nlui-thumbs');
    if (!box) { box = document.createElement('div'); box.className = 'nlui-thumbs'; form.querySelector('.file_attached')?.prepend(box); }
    box.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
    box.innerHTML = '';
    for (const f of imagesOf(inp.files)) {
        const img = document.createElement('img');
        img.src = URL.createObjectURL(f);
        img.title = f.name;
        box.append(img);
    }
    form.classList.toggle('nlui-has-thumbs', box.childElementCount > 0);
}

// ---------- header ----------
function buildHeader() {
    if (document.getElementById('nlui-header')) return;
    const h = document.createElement('div');
    h.id = 'nlui-header';
    h.innerHTML = `
        <button type="button" id="nlui-back" class="nlui-back nlui-chat-only"><i class="fa-solid fa-chevron-left"></i><span>${t('Назад')}</span></button>
        <div class="nlui-home-title nlui-home-only"><svg class="nlui-logo" viewBox="0 0 64 64" aria-label="Lume"><defs><linearGradient id="nlui-logo-g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="var(--nlui-accent)"/><stop offset="1" stop-color="var(--nlui-accent2)"/></linearGradient><mask id="nlui-logo-cut"><rect width="64" height="64" fill="#fff"/><circle cx="41" cy="23" r="15" fill="#000"/></mask></defs><circle cx="30" cy="35" r="19" fill="url(#nlui-logo-g)" mask="url(#nlui-logo-cut)"/><path d="M44 10c.9 5.6 2.9 7.6 8.5 8.5-5.6.9-7.6 2.9-8.5 8.5-.9-5.6-2.9-7.6-8.5-8.5 5.6-.9 7.6-2.9 8.5-8.5z" fill="#fff"/><circle cx="53.5" cy="30" r="1.8" fill="var(--nlui-accent2)"/></svg>${t('Главная')}</div>
        <div class="nlui-title nlui-chat-only"><span class="nlui-avatar-slot"></span><span class="nlui-name"></span></div>
        <div class="nlui-right">
            <button type="button" id="nlui-chats-btn" class="nlui-btn nlui-round nlui-home-only" title="${t('Чаты')}"><i class="fa-solid fa-comments"></i></button>
            <button type="button" id="nlui-burger" class="nlui-btn nlui-round" title="${t('Меню')}"><i class="fa-solid fa-bars"></i></button>
        </div>`;
    document.body.append(h);
    h.querySelector('#nlui-chats-btn').addEventListener('click', () => openChatsWindow());
    h.querySelector('#nlui-back').addEventListener('click', click('#option_close_chat'));
    h.querySelector('.nlui-name').addEventListener('click', () => openDrawer('rightNavHolder'));
    const burger = h.querySelector('#nlui-burger');
    burger.addEventListener('click', (e) => { e.stopPropagation(); openMenu(burger, headerItems(), 'down'); });
}

function updateHeader() {
    const c = ctx();
    const inChat = hasOpenChat() && !document.body.classList.contains('nlui-edit-from-home');
    document.body.classList.toggle('nlui-in-chat', inChat);
    document.body.classList.toggle('nlui-at-home', !inChat);
    if (!inChat) { buildHome(); renderHome(); return; }
    let name = c.name2 || '';
    let html = '';
    if (c.groupId) {
        const g = currentGroup();
        name = g?.name || name;
        html = groupCollage(g, 'nlui-avatar');
    } else if (c.characterId !== undefined && c.characters[c.characterId]) {
        const ch = c.characters[c.characterId];
        name = ch.name;
        html = `<img class="nlui-avatar" src="${getThumbnailUrl('avatar', ch.avatar)}" alt="">`;
    }
    const h = document.getElementById('nlui-header');
    h.querySelector('.nlui-name').textContent = displayName(name);
    const slot = h.querySelector('.nlui-avatar-slot');
    if (slot.dataset.html !== html) { slot.innerHTML = html; slot.dataset.html = html; }
}

// ---------- composer ----------
function buildComposer() {
    const left = document.getElementById('leftSendForm');
    if (!left || document.getElementById('nlui-plus')) return;
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.id = 'nlui-plus';
    plus.className = 'nlui-btn nlui-round nlui-plus';
    plus.title = t('Фото и действия');
    plus.innerHTML = '<i class="fa-solid fa-plus"></i>';
    plus.addEventListener('click', (e) => { e.stopPropagation(); openMenu(plus, PLUS_ITEMS, 'up'); });
    const form = document.getElementById('send_form');
    form.prepend(plus);
    // Send/continue/stop buttons as separate circles to the right of the field
    const right = document.getElementById('rightSendForm');
    if (right) form.append(right);
    const ta = document.getElementById('send_textarea');
    const ph = t('Сообщение…');
    ta.setAttribute('connected_text', ph);
    if (!ta.placeholder.includes('API') && !ta.placeholder.includes('API!')) ta.placeholder = ph;
}

// ---------- Lorebooks (World Info) are disabled entirely ----------
// 1) In code: before each generation ST loads lorebook entries; clear them so nothing reaches the prompt.
function disableWorldInfoCode() {
    const { eventSource, event_types } = ctx();
    eventSource.on(event_types.WORLDINFO_ENTRIES_LOADED, (lore) => {
        for (const key of ['globalLore', 'characterLore', 'chatLore', 'personaLore']) {
            if (Array.isArray(lore?.[key])) lore[key].splice(0);
        }
    });
    // Don't ask about importing an embedded lorebook when adding a character
    const pu = ctx().powerUserSettings;
    if (pu?.world_import_dialog) { pu.world_import_dialog = false; ctx().saveSettingsDebounced(); }
}
// 2) UI: hide the remaining lorebook toggles (in extensions and connection)
const WI_HIDE = [
    '#group-chat-lorebook-dropdown', '#character_world', '#memory_include_wi_scan', '#vectors_include_wi',
    '#vectors_enabled_world_info', '#vectors_world_info_settings', '#picture_prompt_lorebook_enabled', '#pp_lorebook_controls', '#sd_world',
];
function hideWorldInfoUi() {
    for (const sel of WI_HIDE) {
        document.querySelectorAll(sel).forEach((el) => {
            el.classList.add('nlui-wi-hidden');
            const label = el.closest('label');
            if (label) label.classList.add('nlui-wi-hidden');
        });
    }
}

// ---------- Avatar viewer ----------
function fullAvatarUrl(src) {
    try {
        const u = new URL(src, location.origin);
        if (u.pathname === '/thumbnail') {
            const file = u.searchParams.get('file');
            const type = u.searchParams.get('type');
            // After an avatar change the original is asked for anew (?v=…), or the browser shows its cached old copy
            const ver = u.searchParams.get('v') || globalThis.nluiAvatarVer?.[file];
            const q = ver ? `?v=${encodeURIComponent(ver)}` : '';
            if (type === 'avatar') return `/characters/${encodeURIComponent(file)}${q}`;
            if (type === 'persona') return `/User Avatars/${encodeURIComponent(file)}${q}`;
        }
    } catch { /* ignore */ }
    return src;
}

function openAvatarViewer(src, name) {
    document.getElementById('nlui-viewer')?.remove();
    const v = document.createElement('div');
    v.id = 'nlui-viewer';
    v.innerHTML = `
        <div class="nlui-viewer-top"><span class="nlui-viewer-name"></span>
            <a class="nlui-btn nlui-round" title="${t('Открыть оригинал')}" target="_blank"><i class="fa-solid fa-up-right-from-square"></i></a>
            <button type="button" class="nlui-btn nlui-round nlui-viewer-close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
        <img class="nlui-viewer-img" alt="" draggable="false">
        <div class="nlui-viewer-hint">${t('Колёсико — масштаб')} · ${t('перетаскивание — сдвиг')} · ${t('двойной клик — сброс')} · Esc — ${t('закрыть')}</div>`;
    const img = v.querySelector('img');
    v.querySelector('.nlui-viewer-name').textContent = name || '';
    const full = fullAvatarUrl(src);
    v.querySelector('a').href = full;
    img.src = full;
    img.onerror = () => { img.onerror = null; img.src = src; };
    let scale = 1, x = 0, y = 0, drag = null;
    const apply = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${scale})`; img.style.cursor = scale > 1 ? 'grab' : 'zoom-in'; };
    const reset = () => { scale = 1; x = 0; y = 0; apply(); };
    v.addEventListener('wheel', (e) => {
        e.preventDefault();
        const k = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        scale = Math.min(8, Math.max(1, scale * k));
        if (scale === 1) { x = 0; y = 0; }
        apply();
    }, { passive: false });
    img.addEventListener('click', (e) => { e.stopPropagation(); if (scale === 1) { scale = 2.2; apply(); } });
    img.addEventListener('dblclick', (e) => { e.stopPropagation(); reset(); });
    // Drag with one pointer; on a touch screen, pinch with two fingers to zoom, double tap to reset
    const pts = new Map();
    let pinch = null, lastTap = 0;
    const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    img.addEventListener('pointerdown', (e) => {
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        img.setPointerCapture(e.pointerId);
        if (pts.size === 2) { pinch = { d: gap(), scale }; drag = null; return; }
        if (e.pointerType === 'touch') {
            const now = Date.now();
            if (now - lastTap < 300) { reset(); lastTap = 0; return; }
            lastTap = now;
        }
        if (scale === 1) return;
        drag = { sx: e.clientX - x, sy: e.clientY - y };
        img.style.cursor = 'grabbing';
    });
    img.addEventListener('pointermove', (e) => {
        if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && pts.size === 2) {
            scale = Math.min(8, Math.max(1, pinch.scale * gap() / pinch.d));
            if (scale === 1) { x = 0; y = 0; }
            apply();
            return;
        }
        if (!drag) return;
        x = e.clientX - drag.sx; y = e.clientY - drag.sy; apply();
    });
    const lift = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null; apply(); };
    img.addEventListener('pointerup', lift);
    img.addEventListener('pointercancel', lift);
    const close = () => { v.classList.remove('open'); setTimeout(() => v.remove(), 160); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('.nlui-viewer-close')) close(); });
    document.body.append(v);
    apply();
    requestAnimationFrame(() => v.classList.add('open'));
}

// Tap or click on an avatar in a message or in the header
// (covers the whole .mes .avatar area so ST's native "zoomFor_…" window is never created).
// On a touch screen the viewer opens on touchend itself: cancelling touchend also cancels the click that would follow.
const AVATAR_SEL = '.mes .avatar, #nlui-header .nlui-avatar';
function openAvatarFrom(av) {
    if (av.matches('.mes .avatar')) av = av.querySelector('img') || av;
    if (av.tagName !== 'IMG') { openDrawer('rightNavHolder'); return; } // group collage → group editor
    const raw = av.closest('.mes')?.getAttribute('ch_name');
    const name = (raw && (globalThis.nluiName?.(raw) || raw)) || document.querySelector('.nlui-name')?.textContent;
    openAvatarViewer(av.getAttribute('src'), name);
}
let touchStart = null;
document.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    touchStart = e.touches.length === 1 && e.target.closest?.(AVATAR_SEL) ? { x: t.clientX, y: t.clientY } : null;
}, { capture: true, passive: true });
document.addEventListener('touchend', (e) => {
    const av = e.target.closest?.(AVATAR_SEL);
    if (!av || !touchStart) return;
    const t = e.changedTouches[0];
    const moved = Math.hypot(t.clientX - touchStart.x, t.clientY - touchStart.y) > 10; // a scroll, not a tap
    touchStart = null;
    if (moved) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openAvatarFrom(av);
}, true);
document.addEventListener('click', (e) => {
    const av = e.target.closest?.(AVATAR_SEL);
    if (!av) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openAvatarFrom(av);
}, true);

// ---------- Single overlay: any panel is centred, the rest is dimmed ----------
const OVERLAY_PANELS = [
    { sel: '#left-nav-panel', open: el => el.classList.contains('openDrawer'), close: () => $('#ai-config-button .drawer-toggle').trigger('click') },
    { sel: '#right-nav-panel', open: el => el.classList.contains('openDrawer'), close: () => $('#rightNavHolder .drawer-toggle').trigger('click') },
    ...['rm_api_block', 'user-settings-block', 'Backgrounds', 'rm_extensions_block'].map(id => ({
        sel: `#${id}`, open: el => el.classList.contains('openDrawer'),
        close: () => $(`#${id}`).closest('.drawer').find('.drawer-toggle').first().trigger('click'),
    })),
    { sel: '#cfgConfig', open: el => getComputedStyle(el).display !== 'none', close: () => $('#CFGClose').trigger('click') },
    { sel: '#logprobsViewer', open: el => getComputedStyle(el).display !== 'none', close: () => $('#logprobsViewerClose').trigger('click') },
];

let backdrop = null;
function syncOverlay() {
    const open = OVERLAY_PANELS.filter(p => { const el = document.querySelector(p.sel); return el && p.open(el); });
    OVERLAY_PANELS.forEach(p => document.querySelector(p.sel)?.classList.toggle('nlui-overlay-panel', open.includes(p)));
    document.body.classList.toggle('nlui-overlay-open', open.length > 0);
    if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'nlui-backdrop';
        backdrop.addEventListener('click', (e) => {
            e.stopPropagation();
            OVERLAY_PANELS.forEach(p => { const el = document.querySelector(p.sel); if (el && p.open(el)) p.close(); });
            setTimeout(syncOverlay, 350);
        });
        document.body.append(backdrop);
    }
}
function watchOverlays() {
    // At most one recalculation per frame; ST slide-out panels only on class change (style changes every animation frame)
    let queued = false;
    const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; syncOverlay(); }); };
    const byClass = new MutationObserver(schedule);
    const byStyle = new MutationObserver(schedule);
    OVERLAY_PANELS.forEach(p => {
        const el = document.querySelector(p.sel);
        if (!el) return;
        const usesDisplay = /getComputedStyle/.test(p.open.toString());
        (usesDisplay ? byStyle : byClass).observe(el, { attributes: true, attributeFilter: usesDisplay ? ['style', 'class'] : ['class'] });
    });
    syncOverlay();
}
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !document.body.classList.contains('nlui-overlay-open')) return;
    if (document.querySelector('dialog[open]') || document.getElementById('nlui-viewer') || document.getElementById('nlui-chats')) return;
    backdrop?.click();
});

/** "Original" quality: old messages store a thumbnail link; swap it for the original when rendering. */
function upgradeAvatarSrc(root = document) {
    const q = localStorage.getItem('nlui_av_quality');
    if (q !== 'full' && q !== 'std') return;
    root.querySelectorAll?.('img[src*="/thumbnail?type=avatar"], img[src*="/thumbnail?type=persona"]').forEach((img) => {
        const u = new URL(img.getAttribute('src'), location.origin);
        const file = u.searchParams.get('file');
        if (!file) return;
        if (q === 'std') {
            if (u.searchParams.get('size') !== 'std') { u.searchParams.set('size', 'std'); img.src = u.pathname + u.search; }
            return;
        }
        img.src = (u.searchParams.get('type') === 'persona' ? '/User Avatars/' : '/characters/') + encodeURIComponent(file);
    });
}

// UI images (avatars, collages, backgrounds) are not draggable: ST treated a dropped avatar as an import and duplicated the character.
// Files from the computer can still be dropped: they come from outside, not from the page.
document.addEventListener('dragstart', (e) => {
    const tx = e.target;
    if (tx instanceof HTMLImageElement || (tx instanceof Element && tx.closest('.avatar, .nlui-card, .nlui-pin-card, .group_member, .nlui-collage, .bg_example'))) e.preventDefault();
}, true);

export function initNightLounge() {
    if (['full', 'std'].includes(localStorage.getItem('nlui_av_quality'))) {
        upgradeAvatarSrc();
        new MutationObserver((list) => {
            for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) upgradeAvatarSrc(n.parentElement || n);
        }).observe(document.getElementById('chat') || document.body, { childList: true, subtree: true });
    }
// Safety net: if ST still creates its floating avatar window, remove it right away.
new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
        if (n.nodeType === 1 && (n.classList?.contains('zoomed_avatar') || n.id?.startsWith('zoomFor_'))) n.remove();
    }
}).observe(document.body, { childList: true });
document.querySelectorAll('.zoomed_avatar[forChar], [id^="zoomFor_"]').forEach(n => n.remove());

{
    document.body.classList.add('nlui');
    buildHeader();
    buildComposer();
    updateHeader();
    disableWorldInfoCode();
    watchOverlays();
    initBgEditorUi();
    translateStatic();
    initLang();
    initReplyFix();
    initPersonaChats();
    initGreetingNav();
    initGroupEditor();
    buildCharMore();
    initEditorActions();
    initUserSettings();
    initMemory();
    initLive();
    initPopupHead();
    initRangeFill();
    initAvatarDisplay();
    // Height of the floating message bar, so the chat keeps room for it under the last message
    const bar = document.getElementById('form_sheld');
    if (bar) new ResizeObserver(() => document.body.style.setProperty('--nlui-form-h', `${Math.ceil(bar.getBoundingClientRect().height)}px`)).observe(bar);
    initExtensionsUi();
    // "Expand" tooltip on every editor expand button (native ST, extensions, Lume)
    document.addEventListener('pointerover', (e) => {
        const b = e.target.closest?.('.editor_maximize');
        if (b && b.title !== t('Развернуть')) { b.removeAttribute('data-i18n'); b.title = t('Развернуть'); }
    }, true);
    initPromptUi();
    initAssistantIcon();
    if (globalThis.nluiFirstRun) SillyTavern.getContext().eventSource.once(SillyTavern.getContext().eventTypes.APP_READY, () => setTimeout(openWelcome, 300));
    initRequest();
    initApiSettings();
    initGenSettings();
    initPresetBar();
    setTimeout(initExtensionsUi, 3000);
    hideWorldInfoUi();
    setTimeout(hideWorldInfoUi, 3000); // some extensions render their settings later
    const { eventSource, event_types } = ctx();
    for (const ev of [event_types.CHAT_CHANGED, event_types.CHARACTER_EDITED, event_types.GROUP_UPDATED, event_types.APP_READY, event_types.CHARACTER_PAGE_LOADED, event_types.CHARACTER_DELETED, event_types.CHARACTER_DUPLICATED, event_types.GROUP_CHAT_CREATED, event_types.CHAT_DELETED, event_types.GROUP_CHAT_DELETED]) {
        if (ev) eventSource.on(ev, () => { updateHeader(); closeMenu(); });
    }
    eventSource.on('nlui_persona_changed', () => renderHome());
    for (const ev of [event_types.PERSONA_CHANGED]) if (ev) eventSource.on(ev, () => document.body.classList.contains('nlui-at-home') && renderHome());
    eventSource.on('nlui_saved', () => { const slot = document.querySelector('#nlui-header .nlui-avatar-slot'); if (slot) slot.dataset.html = ''; updateHeader(); });
    eventSource.on('nlui_names_changed', () => { updateHeader(); if (document.body.classList.contains('nlui-at-home')) renderHome(); });
    $(document).on('change', '#file_form_input', () => setTimeout(renderPreview, 0));
    $('#file_form').on('reset', () => setTimeout(renderPreview, 0));
    const form = document.getElementById('file_form');
    if (form) new MutationObserver(renderPreview).observe(form, { attributes: true, attributeFilter: ['class'] });
}
}
