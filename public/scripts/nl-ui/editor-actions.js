// Save / Reset buttons at the bottom of the character and group editors.
// Save writes the current fields to the server immediately (no waiting for autosave) and refreshes avatars.
// Reset returns the fields to their state when the editor was opened.
import { markAssistantCustom } from './assistant-icon.js';
import { createOrEditCharacter, renameCharacter, create_save, menu_type, nlClearPendingAvatar, unshallowCharacter } from '../../script.js';
import { editGroup } from '../group-chats.js';

import { t } from './i18n.js';
const ctx = () => SillyTavern.getContext();
const $ = window.jQuery;

const BLOCKS = {
    char: { block: '#rm_ch_create_block' },
    group: { block: '#rm_group_chats_block' },
};
const snapshots = { char: null, group: null };

function fields(kind) {
    const root = document.querySelector(BLOCKS[kind].block);
    if (!root) return [];
    return [...root.querySelectorAll('input[id], textarea[id], select[id]')].filter(el =>
        el.type !== 'file' && el.type !== 'search' && el.type !== 'button' && el.type !== 'submit' && el.type !== 'hidden' && // ST changes hidden service fields itself (current chat, card JSON)
        !el.closest('.nlui-edit-bar') && !el.closest('#nlui-greetings') && !el.classList.contains('nlui-autosave') && el.id !== 'fav_checkbox');
}

function takeSnapshot(kind) {
    const map = new Map();
    for (const el of fields(kind)) map.set(el.id, el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value);
    snapshots[kind] = { map, key: kind === 'char' ? ctx().characterId : ctx().groupId };
    if (kind === 'char') {
        snapshots.char.preview = $('#avatar_load_preview').attr('src');
        snapshots.char.greetings = JSON.stringify(greetArray());
    }
}

function isDirty(kind) {
    const snap = snapshots[kind];
    if (!snap) return false;
    // Snapshot belongs to another character/group (editor still switching): no edits yet
    if (String(snap.key) !== String(kind === 'char' ? ctx().characterId : ctx().groupId)) return false;
    if (kind === 'char' && globalThis.nluiAvatarPending && menu_type !== 'create') return true;
    if (kind === 'char' && menu_type !== 'create' && snap.greetings !== undefined && !ctx().characters[ctx().characterId]?.shallow && snap.greetings !== JSON.stringify(greetArray())) return true;
    return fields(kind).some(el => snap.map.has(el.id) && snap.map.get(el.id) !== (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value));
}

async function bustAvatar(avatar) {
    if (!avatar) return;
    const ver = Date.now();
    (globalThis.nluiAvatarVer ??= {})[avatar] = ver; // new getThumbnailUrl links get ?v=…
    await globalThis.nluiRefreshAnimated?.(); // the new avatar may be (or no longer be) animated
    const enc = encodeURIComponent(avatar);
    // Refresh every cached variant: thumbnail, "standard" copy, original
    await Promise.all([`/thumbnail?type=avatar&file=${enc}`, `/thumbnail?type=avatar&file=${enc}&size=std`, `/characters/${enc}`]
        .map(u => fetch(u, { cache: 'reload' }).catch(() => { })));
    const matches = (src) => {
        try {
            const u = new URL(src, location.origin);
            const file = u.searchParams.get('file') || decodeURIComponent(u.pathname.split('/').pop() || '');
            return file === avatar;
        } catch { return false; }
    };
    document.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src') || '';
        if (!src || src.startsWith('data:') || !matches(src)) return;
        const u = new URL(src, location.origin);
        ['_t', 't', 'v'].forEach(k => u.searchParams.delete(k));
        u.searchParams.set('v', String(ver));
        img.src = u.pathname + u.search;
    });
    ctx().eventSource.emit('nlui_saved'); // redraw the header and home page
}

async function save(kind, btn) {
    const c = ctx();
    btn.disabled = true;
    const label = btn.innerHTML;
    btn.innerHTML = t('<i class="fa-solid fa-spinner fa-spin"></i> Сохраняю…');
    try {
        if (kind === 'char') {
            const isCreate = $('#create_button').attr('value') === 'Create' || c.characterId === undefined;
            if (isCreate) { $('#create_button').trigger('click'); return; }
            await ensureFull(); // greetings of a shallow record would otherwise be saved empty
            const newName = String($('#character_name_pole').val() || '').trim();
            const oldName = c.characters[c.characterId]?.name;
            const hadAvatar = !!globalThis.nluiAvatarPending;
            if (newName && newName !== oldName) {
                // Renaming reloads the character and refills the editor from the file,
                // so save all edits (avatar, fields, parameters) under the old name first, then rename.
                const txt = (v) => $('<div>').text(v).html();
                const hasChats = !!c.characters[c.characterId]?.chat;
                const renameChats = hasChats
                    ? !!(await c.callGenericPopup(`<h3>${t('Переименовать в «')}${txt(newName)}»</h3>${t('Обновить имя персонажа и в прошлых чатах? Иначе старые сообщения останутся подписаны «')}${txt(oldName)}».`, c.POPUP_TYPE.CONFIRM, '', { okButton: t('Да, обновить'), cancelButton: t('Нет') }))
                    : false;
                $('#character_name_pole').val(oldName);
                try {
                    await createOrEditCharacter();
                } finally {
                    $('#character_name_pole').val(newName);
                }
                nlClearPendingAvatar();
                c.eventSource.emit('nlui_saved'); // extensions (character parameters) save their draft before the rename
                const ok = await renameCharacter(newName, { silent: true, renameChats });
                if (ok === false) throw new Error('rename failed');
            } else {
                await createOrEditCharacter();
                nlClearPendingAvatar();
            }
            if (hadAvatar) {
                const avatar = ctx().characters[ctx().characterId]?.avatar;
                markAssistantCustom(avatar);
                await bustAvatar(avatar);
            }
        } else {
            if (globalThis.nluiGroupCreating?.()) {
                if ($('#rm_group_submit').prop('disabled')) { toastr.warning(t('Добавьте в группу хотя бы одного участника')); return; }
                $('#rm_group_submit').trigger('click');
                return;
            }
            if (!c.groupId) return;
            const g = c.groups.find(x => x.id === c.groupId);
            const desc = document.getElementById('nlui_group_desc');
            if (g && desc) g.description = desc.value.trim();
            // The chat prompt first: saving the group redraws the editor, which must not see the old values
            await globalThis.nluiSaveGroupPrompt?.();
            await editGroup(c.groupId, true, true);
        }
        takeSnapshot(kind);
        toastr.success(t('Сохранено'));
        c.eventSource.emit('nlui_saved');
    } catch (err) {
        console.error('[nl-ui] save', err);
        toastr.error(t('Не удалось сохранить'));
    } finally {
        btn.disabled = false;
        btn.innerHTML = label;
        updateBars();
    }
}

function reset(kind) {
    const snap = snapshots[kind];
    if (!snap) return;
    let changed = 0;
    for (const el of fields(kind)) {
        if (!snap.map.has(el.id)) continue;
        const v = snap.map.get(el.id);
        if (el.type === 'checkbox' || el.type === 'radio') {
            if (el.checked === v) continue;
            el.checked = v;
        } else {
            if (el.value === v) continue;
            el.value = v;
        }
        changed++;
        $(el).trigger('input').trigger('change');
    }
    if (kind === 'char' && snap.greetings !== undefined && snap.greetings !== JSON.stringify(greetArray())) {
        const arr = greetArray();
        arr.splice(0, arr.length, ...JSON.parse(snap.greetings));
        renderGreetings();
        changed++;
    }
    if (kind === 'char' && globalThis.nluiAvatarPending) {
        nlClearPendingAvatar();
        if (snap.preview) $('#avatar_load_preview').attr('src', snap.preview);
        changed++;
    }
    toastr.info(changed ? `${t('Возвращено полей:')} ${changed}` : t('Изменений не было'));
    updateBars();
}

function buildBar(kind) {
    const root = document.querySelector(BLOCKS[kind].block);
    if (!root || root.querySelector(':scope > .nlui-edit-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'nlui-edit-bar';
    bar.innerHTML = `
        <button type="button" class="nlui-pill" data-act="reset"><i class="fa-solid fa-rotate-left"></i> ${t('Сбросить')}</button>
        <button type="button" class="nlui-pill nlui-pill-accent" data-act="save"><i class="fa-solid fa-floppy-disk"></i> ${t('Сохранить')}</button>`;
    bar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        if (btn.dataset.act === 'save') save(kind, btn);
        else reset(kind);
    });
    root.append(bar);
}

function updateBars() {
    for (const kind of Object.keys(BLOCKS)) {
        const bar = document.querySelector(`${BLOCKS[kind].block} > .nlui-edit-bar`);
        if (!bar) continue;
        // Creating a character or a group: the bar offers Create, like Save
        const isCreate = kind === 'char' ? $('#create_button').attr('value') === 'Create' : !!globalThis.nluiGroupCreating?.();
        bar.querySelector('[data-act="save"]').innerHTML = isCreate
            ? t('<i class="fa-solid fa-user-plus"></i> Создать')
            : t('<i class="fa-solid fa-floppy-disk"></i> Сохранить');
        const dirty = isDirty(kind);
        bar.classList.toggle('dirty', dirty || isCreate);
        bar.parentElement?.classList.toggle('nlui-has-dirty', dirty || isCreate);
        bar.classList.toggle('create', isCreate);
    }
}


/** Scenario and dialogue examples go straight into the editor, below the first message (from "Advanced definitions"). */
function moveExtraFields() {
    const anchor = document.getElementById('firstMessageWrapper');
    if (!anchor || document.getElementById('nlui-scenario-wrap')) return;
    const make = (id, wrapId, title, hint) => {
        const ta = document.getElementById(id);
        if (!ta) return;
        const w = document.createElement('div');
        w.id = wrapId;
        w.className = 'flex-container flexFlowColumn flex1 nlui-extra-field';
        w.innerHTML = `<div class="title_restorable"><div class="flex-container alignitemscenter flex1"><span class="nlui-field-title">${title}</span>
            <i data-title="${title}" class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="${id}" title="${t('Развернуть')}"></i></div></div>
            <small class="nlui-extra-hint">${hint}</small>`;
        ta.rows = 5;
        ta.placeholder = '';
        w.append(ta);
        return w;
    };
    const a = make('scenario_pole', 'nlui-scenario-wrap', t('Сценарий'), t('Обстановка и обстоятельства встречи. Влияет на контекст'));
    const b = make('mes_example_textarea', 'nlui-examples-wrap', t('Примеры диалогов'), t('Образцы речи персонажа. Влияет на контекст'));
    anchor.after(...[a, b].filter(Boolean));
}

/** Name as its own tile right after the avatar and buttons block. */
function moveNameField() {
    const block = document.getElementById('avatar-and-name-block');
    const name = document.getElementById('name_div');
    if (!block || !name || document.getElementById('nlui-name-wrap')) return;
    const w = document.createElement('div');
    w.id = 'nlui-name-wrap';
    w.className = 'flex-container flexFlowColumn nlui-extra-field';
    w.innerHTML = t('<div class="title_restorable"><span class="nlui-field-title">Имя</span></div><div><small class="nlui-extra-hint">Имя персонажа. Влияет на контекст</small></div>');
    w.append(name);
    block.after(w);
    // Current name next to the avatar, vertically centred
    const avatarLabel = document.getElementById('avatar_div_div');
    if (avatarLabel && !document.getElementById('nlui-avatar-name')) {
        const n = document.createElement('div');
        n.id = 'nlui-avatar-name';
        avatarLabel.after(n);
        const sync = () => { const v = String($('#character_name_pole').val() || '').trim(); n.textContent = globalThis.nluiName?.(v) ?? v; };
        $('#character_name_pole').on('input change', sync);
        const { eventSource, event_types } = ctx();
        for (const ev of [event_types.CHARACTER_PAGE_LOADED, event_types.CHAT_CHANGED, 'nlui_saved', 'nlui_names_changed']) eventSource.on(ev, () => setTimeout(sync, 0));
        sync();
    }
    // "Card description" is the native creator_notes field: shown only on the home page, never sent in the prompt
    const notes = document.getElementById('creator_notes_textarea');
    if (notes && !document.getElementById('nlui-carddesc-wrap')) {
        const d = document.createElement('div');
        d.id = 'nlui-carddesc-wrap';
        d.className = 'flex-container flexFlowColumn nlui-extra-field';
        d.innerHTML = `<div class="title_restorable"><span class="nlui-field-title">${t('Описание')}</span></div>
            <small class="nlui-extra-hint">${t('Описание персонажа для карточки. Не влияет на контекст')}</small>`;
        notes.rows = 2;
        notes.placeholder = '';
        d.append(notes);
        w.after(d);
    }
}

// ---------- Alternate first messages as a list of fields ----------
/** Load the full card of the current character if ST holds a shallow copy. */
async function ensureFull() {
    const id = ctx().characterId;
    if (id !== undefined && ctx().characters[id]?.shallow) {
        try { await unshallowCharacter(id); } catch (err) { console.error('[nl-ui] unshallow', err); }
    }
}
const refreshEditor = (kinds) => ensureFull().then(() => { renderGreetings(); kinds.forEach(takeSnapshot); updateBars(); });

function greetArray() {
    const c = ctx();
    if (menu_type === 'create' || c.characterId === undefined) {
        if (!Array.isArray(create_save.alternate_greetings)) create_save.alternate_greetings = [];
        return create_save.alternate_greetings;
    }
    const ch = c.characters[c.characterId];
    if (!ch) return [];
    // Shallow ST record (no greetings etc.): leave it alone, or an "empty" list would overwrite the real one on save
    if (ch.shallow) return [];
    ch.data = ch.data || {};
    if (!Array.isArray(ch.data.alternate_greetings)) ch.data.alternate_greetings = [];
    return ch.data.alternate_greetings;
}
globalThis.nluiGetGreetings = () => [...greetArray()];
/** For Request: replace the alternate greetings (unsaved edit). */
globalThis.nluiSetGreetings = (list) => {
    const arr = greetArray();
    arr.splice(0, arr.length, ...list.map(String));
    renderGreetings();
    updateBars();
};
function scheduleGreetSave() {
    // Saved together with the character via the Save button
    updateBars();
}
function renderGreetings() {
    const box = document.getElementById('nlui-greetings');
    if (!box) return;
    const arr = greetArray();
    box.querySelector('.nlui-greet-list').innerHTML = arr.map((g, i) => `
        <div class="nlui-greet" data-i="${i}">
            <div class="nlui-greet-head"><span>${t('Вариант')} ${i + 2}</span>
                <i class="editor_maximize fa-solid fa-maximize right_menu_button" data-for="nlui_greet_${i}" data-title="${t('Первое сообщение — вариант')} ${i + 2}" title="${t('Развернуть')}"></i>
                <button type="button" class="nlui-greet-del" title="${t('Удалить вариант')}"><i class="fa-solid fa-xmark"></i></button></div>
            <textarea id="nlui_greet_${i}" rows="4"></textarea>
            <div class="extension_token_counter nlui-greet-tokens">${t('Токены:')} <span>…</span></div>
        </div>`).join('');
    box.querySelectorAll('.nlui-greet textarea').forEach((ta, i) => { ta.value = arr[i] ?? ''; countGreetTokens(ta); });
}
/** Token counter under each greeting variant, like native fields. */
const tokenTimers = new WeakMap();
function countGreetTokens(ta) {
    clearTimeout(tokenTimers.get(ta));
    tokenTimers.set(ta, setTimeout(async () => {
        const out = ta.closest('.nlui-greet')?.querySelector('.nlui-greet-tokens span');
        if (!out) return;
        try {
            const c = ctx();
            out.textContent = String(await c.getTokenCountAsync(c.substituteParams(ta.value || '')));
        } catch { out.textContent = '?'; }
    }, 400));
}
function buildGreetings() {
    const anchor = document.getElementById('firstmessage_textarea');
    if (!anchor || document.getElementById('nlui-greetings')) return;
    const box = document.createElement('div');
    box.id = 'nlui-greetings';
    box.innerHTML = `<div class="nlui-greet-list"></div>
        <button type="button" class="nlui-pill nlui-greet-add"><i class="fa-solid fa-plus"></i> ${t('Добавить вариант первого сообщения')}</button>`;
    anchor.closest('#firstMessageWrapper').append(box);
    box.addEventListener('input', (e) => {
        const item = e.target.closest('.nlui-greet');
        if (!item) return;
        greetArray()[Number(item.dataset.i)] = e.target.value;
        countGreetTokens(e.target);
        scheduleGreetSave();
    });
    box.addEventListener('click', (e) => {
        if (e.target.closest('.nlui-greet-add')) {
            greetArray().push('');
            renderGreetings();
            box.querySelector('.nlui-greet:last-child textarea')?.focus();
            scheduleGreetSave();
        } else if (e.target.closest('.nlui-greet-del')) {
            const i = Number(e.target.closest('.nlui-greet').dataset.i);
            greetArray().splice(i, 1);
            renderGreetings();
            scheduleGreetSave();
        }
    });
    renderGreetings();
}

// ---------- The editor cannot be closed with unsaved edits ----------
function warnUnsaved() {
    const bar = document.querySelector('#rm_ch_create_block > .nlui-edit-bar');
    bar?.classList.remove('nlui-shake');
    void bar?.offsetWidth;
    bar?.classList.add('nlui-shake');
    toastr.warning(t('Есть несохранённые изменения — сохраните или сбросьте их'), '', { preventDuplicates: true, timeOut: 2500 });
}
function guardClosing() {
    // Block only closing an open editor, not opening it
    const blocked = () => document.getElementById('right-nav-panel')?.classList.contains('openDrawer') && globalThis.nluiEditorDirty?.();
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); warnUnsaved(); };
    document.addEventListener('click', (e) => {
        if (!blocked()) return;
        if (e.target.closest('#rightNavHolder > .drawer-toggle, #rightNavDrawerIcon, #nlui-backdrop')) stop(e);
        // Other ST buttons that close or switch the right panel
        else if (e.target.closest('.drawer-toggle, #rm_button_characters, #rm_button_back, .character_select, .group_select')) stop(e);
    }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && blocked()) stop(e); }, true);
}

export function initEditorActions() {
    // Native token counters use the same wording as the variants
    document.querySelectorAll('[data-i18n="extension_token_counter"]').forEach((el) => { el.removeAttribute('data-i18n'); el.textContent = t('Токены:'); });
    buildGreetings();
    moveExtraFields();
    moveNameField();
    buildBar('char');
    buildBar('group');
    const panel = document.getElementById('right-nav-panel');
    let wasOpen = false;
    const onPanel = () => {
        const open = panel.classList.contains('openDrawer');
        if (open && !wasOpen) { renderGreetings(); takeSnapshot('char'); takeSnapshot('group'); refreshEditor(['char', 'group']); }
        wasOpen = open;
        updateBars();
    };
    new MutationObserver(onPanel).observe(panel, { attributes: true, attributeFilter: ['class'] });
    // A new character/group in the editor gets a new snapshot
    const { eventSource, event_types } = ctx();
    eventSource.on(event_types.CHAT_CHANGED, () => setTimeout(() => refreshEditor(['char', 'group']), 300));
    eventSource.on(event_types.CHARACTER_PAGE_LOADED, () => setTimeout(() => refreshEditor(['char']), 300));
    $(document).on('input change', `${BLOCKS.char.block}, ${BLOCKS.group.block}`, () => requestAnimationFrame(updateBars));
    // A new avatar waits for Save
    $('#avatar_load_preview').on('nlui-avatar-pending', () => updateBars());
    // Opening "Create character" switches the editor into create mode without reopening the panel
    $(document).on('click', '#rm_button_create', () => setTimeout(() => { takeSnapshot('char'); updateBars(); }, 250));
    globalThis.nluiEditorDirty = () => $('#right-nav-panel').hasClass('openDrawer') && isDirty('char') && menu_type !== 'create';
    guardClosing();
    globalThis.nluiTakeSnapshot = takeSnapshot;
    takeSnapshot('char');
    takeSnapshot('group');
    updateBars();
}
