// Personas: list on the home page, own create/edit window, deletion.
// A persona is chosen per chat (picker on a new chat, "Current persona" in the menu) and stored in chat_metadata.persona.
import { getThumbnailUrl, saveSettingsDebounced, getRequestHeaders, setUserName, chat_metadata, getCurrentChatId, saveMetadata } from '../../script.js';
import { power_user } from '../power-user.js';
import {
    user_avatar, setUserAvatar, initPersona, getUserAvatars, setPersonaDescription, deletePersona,
} from '../personas.js';
import { Popup, POPUP_TYPE } from '../popup.js';

import { t } from './i18n.js';
import { attachSaveBar } from './savebar.js';
import { displayName } from './lang.js';
const ctx = () => SillyTavern.getContext();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEFAULT_AVATAR = 'img/user-default.png';

export const personaThumb = (id) => getThumbnailUrl('persona', id);

/** All personas: [{ id, name, description }] alphabetically */
export function listPersonas() {
    return Object.entries(power_user.personas || {}).map(([id, name]) => {
        const d = power_user.persona_descriptions?.[id] || {};
        return { id, name: String(name || ''), description: String(d.description || ''), title: String(d.title || ''), fav: d.fav === true };
    }).sort((a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name, 'ru'));
}

/** Make the persona current and bind it to the open chat. */
async function usePersonaInChat(id) {
    if (id !== user_avatar) await setUserAvatar(id, { toastPersonaNameChange: false });
    if (getCurrentChatId() && chat_metadata.persona !== id) {
        chat_metadata.persona = id;
        await saveMetadata(); // write to the chat file immediately: a deferred write was lost on fast chat switches
    }
    ctx().eventSource.emit('nlui_persona_changed');
}

export async function removePersona(id) {
    const ok = await deletePersona(id);
    if (ok) ctx().eventSource.emit('nlui_persona_changed');
}

async function uploadAvatar(file, id, crop) {
    const fd = new FormData();
    fd.append('avatar', file);
    fd.append('overwrite_name', id);
    const url = '/api/avatars/upload' + (crop ? `?crop=${encodeURIComponent(JSON.stringify(crop))}` : '');
    const res = await fetch(url, { method: 'POST', headers: getRequestHeaders({ omitContentType: true }), cache: 'no-cache', body: fd });
    if (!res.ok) throw new Error('upload failed');
}

/** Persona create/edit window. No id: create a new one. */
export async function openPersonaEditor(id = null) {
    document.getElementById('nlui-persona-editor')?.remove();
    const isNew = !id;
    const desc = id ? (power_user.persona_descriptions?.[id] || {}) : {};
    let pendingFile = null, pendingCrop = null;

    const w = document.createElement('div');
    w.id = 'nlui-persona-editor';
    w.className = 'nlui-modal';
    w.innerHTML = `
        <div class="nlui-modal-box nlui-editor-box">
            <div class="nlui-modal-head"><span>${isNew ? t('Новая персона') : t('Персона')}</span>
                <button type="button" class="nlui-btn nlui-round" data-act="close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="nlui-modal-body">
                <div class="nlui-tile nlui-head-tile">
                    <label class="nlui-pe-avatar" title="${t('Сменить аватарку')}">
                        <img src="${id ? personaThumb(id) : DEFAULT_AVATAR}" alt="">
                        <span><i class="fa-solid fa-camera"></i></span>
                        <input type="file" accept="image/*" hidden>
                    </label>
                    <div class="nlui-head-name">${esc(id ? displayName(power_user.personas[id]) : '') || t('Новая персона')}</div>
                    ${isNew ? '' : `<div class="nlui-head-btns">
                        <button type="button" class="nlui-tile-btn nlui-pe-fav ${power_user.persona_descriptions?.[id]?.fav ? 'fav_on' : ''}" data-act="fav" title="${t('В избранное')}"><i class="fa-solid fa-star"></i></button>
                        <button type="button" class="nlui-tile-btn danger" data-act="delete" title="${t('Удалить персону')}"><i class="fa-solid fa-skull"></i></button></div>`}
                </div>
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Имя')}</div>
                    <small class="nlui-extra-hint">${t('Имя персоны. Влияет на контекст')}</small>
                    <input class="nlui-tile-input" data-f="name" value="${esc(id ? power_user.personas[id] : '')}">
                </div>
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Описание')}</div>
                    <small class="nlui-extra-hint">${t('Описание персоны для карточки. Не влияет на контекст')}</small>
                    <textarea class="nlui-tile-input" data-f="title" rows="2">${esc(desc.title || '')}</textarea>
                </div>
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Личность')}</div>
                    <small class="nlui-extra-hint">${t('Основной промт персоны. Влияет на контекст')}</small>
                    <textarea class="nlui-tile-input" data-f="description" rows="7">${esc(desc.description || '')}</textarea>
                </div>

            </div>

        </div>`;
    document.body.append(w);
    requestAnimationFrame(() => w.classList.add('open'));

    const close = () => { w.classList.remove('open'); setTimeout(() => w.remove(), 160); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);

    // Like the character editor: the name next to the avatar follows the field; Save only appears with changes
    const nameEl = w.querySelector('[data-f="name"]');
    const descEl = w.querySelector('[data-f="description"]');
    const titleEl = w.querySelector('[data-f="title"]');
    const initial = { name: nameEl.value, description: descEl.value, title: titleEl.value };
    const markDirty = () => {
        w.querySelector('.nlui-head-name').textContent = displayName(nameEl.value.trim()) || t('Новая персона');
        if (!isNew) bar.update(!!pendingFile || nameEl.value !== initial.name || descEl.value !== initial.description || titleEl.value !== initial.title);
    };
    const bar = attachSaveBar(w.querySelector('.nlui-modal-body'), {
        create: isNew,
        onReset: () => {
            nameEl.value = initial.name; descEl.value = initial.description; titleEl.value = initial.title;
            if (pendingFile) { pendingFile = null; pendingCrop = null; w.querySelector('.nlui-pe-avatar img').src = initialSrc; }
            markDirty();
        },
    });
    const initialSrc = w.querySelector('.nlui-pe-avatar img')?.src;
    w.addEventListener('input', markDirty);

    const fileInput = w.querySelector('.nlui-pe-avatar input');
    fileInput.addEventListener('change', async () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(f); });
        const dlg = new Popup(t('<h3>Кадрирование аватарки</h3>'), POPUP_TYPE.CROP, '', { cropImage: data, cropAspect: 1, okButton: t('Готово'), cancelButton: t('Отмена') });
        const cropped = await dlg.show();
        fileInput.value = '';
        if (!cropped) return;
        pendingFile = f; pendingCrop = dlg.cropData;
        w.querySelector('.nlui-pe-avatar img').src = String(cropped);
        markDirty();
    });

    w.addEventListener('click', async (e) => {
        if (e.target === w) return close();
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'close') return close();
        if (act === 'fav') {
            const d = (power_user.persona_descriptions[id] ??= { description: '', position: 0 });
            d.fav = !d.fav;
            e.target.closest('[data-act]').classList.toggle('fav_on', d.fav);
            saveSettingsDebounced();
            ctx().eventSource.emit('nlui_persona_changed');
            return;
        }
        if (act === 'delete') {
            const ok = await deletePersona(id);
            if (ok) { close(); ctx().eventSource.emit('nlui_persona_changed'); }
            return;
        }
        if (act !== 'save') return;

        const name = w.querySelector('[data-f="name"]').value.replace(/\s+/g, ' ').trim();
        const description = w.querySelector('[data-f="description"]').value;
        const cardTitle = w.querySelector('[data-f="title"]').value.trim();
        if (!name) { toastr.warning(t('Введите имя персоны')); return; }
        const btn = e.target.closest('[data-act]');
        btn.disabled = true;
        try {
            let pid = id;
            if (isNew) {
                pid = `${Date.now()}-${name.replace(/[^a-zA-Z0-9]/g, '') || 'persona'}.png`;
                const file = pendingFile || new File([await (await fetch(DEFAULT_AVATAR)).blob()], 'avatar.png', { type: 'image/png' });
                await uploadAvatar(file, pid, pendingFile ? pendingCrop : null);
                await initPersona(pid, name, description, cardTitle);
            } else {
                if (pendingFile) {
                    await uploadAvatar(pendingFile, pid, pendingCrop);
                    (globalThis.nluiAvatarVer ??= {})[pid] = Date.now();
                await globalThis.nluiRefreshAnimated?.();
                    await fetch(`/thumbnail?type=persona&file=${encodeURIComponent(pid)}`, { cache: 'reload' }).catch(() => { });
                }
                power_user.personas[pid] = name;
                power_user.persona_descriptions[pid] = { ...(power_user.persona_descriptions[pid] || {}), description, title: cardTitle };
            }
            saveSettingsDebounced();
            if (pid === user_avatar) { setUserName(name, { toastPersonaNameChange: false }); setPersonaDescription(); }
            await getUserAvatars(false);
            toastr.success(isNew ? t('Персона создана') : t('Сохранено'));
            close();
            ctx().eventSource.emit('nlui_persona_changed');
        } catch (err) {
            console.error('[nl-ui] persona save', err);
            toastr.error(t('Не удалось сохранить персону'));
            btn.disabled = false;
        }
    });
}

/**
 * Persona picker for the open chat.
 * mode 'new': when a chat starts, the choice is bound to the chat (closing keeps the current one);
 * mode 'current': from the chat menu, the current persona and switching to another.
 */
export function openPersonaPicker({ mode = 'current' } = {}) {
    document.getElementById('nlui-persona-picker')?.remove();
    const all = listPersonas();
    const cur = all.find(p => p.id === user_avatar) || null;
    const others = mode === 'current' ? all.filter(p => p.id !== user_avatar) : all;
    const item = (p) => `
        <button type="button" class="nlui-pp-item ${p.id === user_avatar ? 'on' : ''}" data-id="${esc(p.id)}">
            <img src="${personaThumb(p.id)}" alt="" loading="lazy">
            <span class="nlui-pp-text"><b>${esc(p.name)}</b>${p.title ? `<small>${esc(p.title.replace(/\s+/g, ' ').slice(0, 110))}</small>` : ''}</span>
        </button>`;
    const w = document.createElement('div');
    w.id = 'nlui-persona-picker';
    w.className = 'nlui-modal';
    w.innerHTML = `
        <div class="nlui-modal-box">
            <div class="nlui-modal-head"><span>${mode === 'new' ? t('Кем вы будете в этом чате?') : t('Текущая персона')}</span>
                <button type="button" class="nlui-btn nlui-round" data-act="close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="nlui-modal-body">
                ${mode === 'current' && cur ? `
                    <div class="nlui-pp-current">
                        <img src="${personaThumb(cur.id)}" alt="">
                        <div><div class="nlui-pp-name">${esc(cur.name)}</div>
                            <div class="nlui-pp-desc">${esc(cur.description) || t('Описания нет.')}</div></div>
                    </div>
                    ${others.length ? t('<div class="nlui-field-title">Сменить на</div>') : t('<div class="nlui-empty">Других персон нет — создайте их через меню на главной.</div>')}` : ''}
                ${mode === 'new' ? t('<small class="nlui-extra-hint">Персона закрепится за этим чатом. Сменить её можно в меню чата → «Текущая персона».</small>') : ''}
                <div class="nlui-pp-list">${others.map(item).join('')}</div>
            </div>
        </div>`;
    document.body.append(w);
    requestAnimationFrame(() => w.classList.add('open'));
    const close = async (pick = null) => {
        w.classList.remove('open');
        setTimeout(() => w.remove(), 160);
        document.removeEventListener('keydown', onKey, true);
        if (pick) {
            await usePersonaInChat(pick);
            toastr.success(`${t('В этом чате вы — «')}${power_user.personas[pick]}»`, '', { timeOut: 1800 });
        } else if (mode === 'new' && user_avatar) {
            await usePersonaInChat(user_avatar); // window closed: bind the current one
        }
    };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    w.addEventListener('click', (e) => {
        if (e.target === w || e.target.closest('[data-act="close"]')) return close();
        const b = e.target.closest('.nlui-pp-item');
        if (b) close(b.dataset.id);
    });
}

/** A persona per chat: a new chat opens the picker, an old unbound chat gets the current one. */
export function initPersonaChats() {
    const { eventSource, event_types } = ctx();
    // Linked personas and the default persona are no longer used: remove their traces from settings
    let dirty = false;
    if (power_user.default_persona) { power_user.default_persona = null; dirty = true; }
    for (const d of Object.values(power_user.persona_descriptions || {})) {
        if (Array.isArray(d.connections) && d.connections.length) { d.connections = []; dirty = true; }
    }
    if (power_user.persona_show_notifications) { power_user.persona_show_notifications = false; dirty = true; }
    if (dirty) saveSettingsDebounced();

    const asked = new Set();
    eventSource.on(event_types.CHAT_CHANGED, () => setTimeout(() => {
        const chatId = getCurrentChatId();
        if (!chatId || chat_metadata.persona || asked.has(chatId)) return;
        if (document.body.classList.contains('nlui-edit-from-home')) return; // chat is open in the background under the editor
        const started = ctx().chat.some(m => m.is_user);
        if (started || listPersonas().length < 2) { usePersonaInChat(user_avatar); return; }
        asked.add(chatId);
        openPersonaPicker({ mode: 'new' });
    }, 400));
}

/** First run: "Welcome! What should we call you?" with the current persona's avatar and name. */
export function openWelcome() {
    const id = user_avatar;
    if (!id || document.getElementById('nlui-welcome')) return;
    let pendingFile = null, pendingCrop = null;
    const w = document.createElement('div');
    w.id = 'nlui-welcome';
    w.className = 'nlui-modal';
    w.innerHTML = `
        <div class="nlui-modal-box nlui-welcome-box">
            <div class="nlui-welcome-title">${t('Добро пожаловать!')}</div>
            <div class="nlui-welcome-sub">${t('Как вас называть?')}</div>
            <label class="nlui-pe-avatar nlui-welcome-avatar" title="${t('Сменить аватарку')}">
                <img src="${personaThumb(id)}" alt="">
                <span><i class="fa-solid fa-camera"></i></span>
                <input type="file" accept="image/*" hidden>
            </label>
            <input class="nlui-tile-input nlui-welcome-name" maxlength="64" placeholder="${t('Ваше имя')}" value="${esc(/^(\[.*\]|User)$/.test(power_user.personas[id] || '') ? '' : power_user.personas[id])}">
            <small class="nlui-extra-hint">${t('Имя и аватарку можно поменять позже в разделе «Персоны».')}</small>
            <button type="button" class="nlui-pill nlui-welcome-go" data-act="go">${t('Начать')}</button>
        </div>`;
    document.body.append(w);
    requestAnimationFrame(() => w.classList.add('open'));
    const nameEl = w.querySelector('.nlui-welcome-name');
    setTimeout(() => { nameEl.focus(); nameEl.select(); }, 200);

    const fileInput = w.querySelector('input[type=file]');
    fileInput.addEventListener('change', async () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(f); });
        const dlg = new Popup(t('<h3>Кадрирование аватарки</h3>'), POPUP_TYPE.CROP, '', { cropImage: data, cropAspect: 1, okButton: t('Готово'), cancelButton: t('Отмена') });
        const cropped = await dlg.show();
        fileInput.value = '';
        if (!cropped) return;
        pendingFile = f; pendingCrop = dlg.cropData;
        w.querySelector('.nlui-welcome-avatar img').src = String(cropped);
    });

    const finish = async () => {
        const name = nameEl.value.replace(/\s+/g, ' ').trim();
        if (!name) { toastr.warning(t('Введите имя персоны')); nameEl.focus(); return; }
        const btn = w.querySelector('[data-act="go"]');
        btn.disabled = true;
        try {
            if (pendingFile) {
                await uploadAvatar(pendingFile, id, pendingCrop);
                (globalThis.nluiAvatarVer ??= {})[id] = Date.now();
                await globalThis.nluiRefreshAnimated?.();
                await fetch(`/thumbnail?type=persona&file=${encodeURIComponent(id)}`, { cache: 'reload' }).catch(() => { });
            }
            power_user.personas[id] = name;
            power_user.persona_descriptions[id] ??= { description: '', position: 0 };
            setUserName(name, { toastPersonaNameChange: false });
            saveSettingsDebounced();
            await getUserAvatars(false);
            w.classList.remove('open');
            setTimeout(() => w.remove(), 160);
            ctx().eventSource.emit('nlui_persona_changed');
        } catch (err) {
            console.error('[nl-ui] welcome', err);
            toastr.error(t('Не удалось сохранить персону'));
            btn.disabled = false;
        }
    };
    w.querySelector('[data-act="go"]').addEventListener('click', finish);
    nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(); });
}
