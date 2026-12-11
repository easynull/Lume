// Home page: pinned assistant, character and group lists, a separate chats window.
import { getPermanentAssistantAvatar, openPermanentAssistantChat } from '../welcome-screen.js';
import { letterUrl } from './avatar-display.js';
import { openGroupById, deleteGroupChatByName } from '../group-chats.js';
import { doNewChat, deleteCharacter, getThumbnailUrl, deleteCharacterChatByName } from '../../script.js';
import { getCurrentLocale } from '../i18n.js';
import { accountStorage } from '../util/AccountStorage.js';
import { displayName as dn, namesInText } from './lang.js';
import { listPersonas, personaThumb, removePersona, openPersonaEditor } from './personas.js';

import { t } from './i18n.js';
/** Pinned bot: the one set in ST, otherwise the character named like the assistant (e.g. after a rename). */
function resolveAssistant() {
    const c = ctx();
    const avatar = getPermanentAssistantAvatar();
    let ch = c.characters.find(x => x.avatar === avatar);
    if (!ch) {
        ch = c.characters.find(x => /^(assistant|ai assistant|ассистент|ии ассистент)$/i.test(String(x.name || '').trim()));
        if (ch) accountStorage.setItem('assistant', ch.avatar);
    }
    return ch || null;
}

const isRu = () => /^(ru|uk|be)/i.test(String(getCurrentLocale?.() || navigator.language || ''));
const assistantFallbackName = () => isRu() ? t('ИИ Ассистент') : 'AI Assistant';

/** Open a group the way ST does: select it first, then the chat. */
async function openGroup(groupId, chatId) {
    await openGroupById(groupId);
    const c = ctx();
    if (chatId && c.getCurrentChatId?.() !== chatId) await c.openGroupChat(groupId, chatId);
}

const ctx = () => SillyTavern.getContext();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const thumb = (avatar) => getThumbnailUrl('avatar', avatar);

/** A picture the user set for the group: not ST's stock image and not a letter picture (once saved by mistake). */
export const isCustomGroupAvatar = (g) => {
    const url = String(g?.avatar_url || '');
    return !!url && !url.startsWith('data:image/svg+xml') && !/(^|\/)img\/ai4\.png$|default/.test(url);
};

/** Group avatar: its own picture; otherwise the first member, or the first two side by side; no members: a letter. */
export function groupCollage(group, cls = '') {
    const c = ctx();
    if (isCustomGroupAvatar(group)) return `<img class="${cls}" src="${esc(group.avatar_url)}" alt="">`;
    const imgs = (group?.members || []).map(m => c.characters.find(ch => ch.avatar === m)).filter(Boolean).slice(0, 2);
    if (!imgs.length) {
        const name = String(group?.name || '').trim();
        return `<img class="${cls}" src="${letterUrl(globalThis.nluiName?.(name) || name)}" alt="">`;
    }
    return `<span class="${cls} nlui-collage n${imgs.length}">${imgs.map(ch => `<img src="${thumb(ch.avatar)}" alt="">`).join('')}</span>`;
}

// The card shows only the "card description" (creator_notes, never sent in the prompt). The character description is prompt text and is not shown.
const shortText = (ch) => {
    const src = ch?.data?.creator_notes || ch?.creatorcomment || '';
    const raw = globalThis.nluiLang?.displayDesc?.(ch?.avatar, String(src).trim()) ?? src;
    return withNames(raw, ch?.name);
};
/** {{char}} / {{user}} → shown names; other macros are dropped. */
const withNames = (text, charName) => String(globalThis.nluiLang?.fillMacros?.(text, charName) ?? text)
    .replace(/\{\{[^}]+\}\}/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);

const cardText = (key, src) => withNames(globalThis.nluiLang?.displayDesc?.(key, String(src || '').trim()) ?? src ?? '');
const groupText = (g) => cardText(`group:${g.id}`, g.description);

/**
 * Chat file name → readable title. ST names chats "<name> - YYYY-MM-DD@HHhMMmSSsMSms" (machine local time);
 * shown as "HH:MM DD.MM.YY" in Russian and "YY.MM.DD HH:MM" otherwise. Checkpoints and branches add
 * " - Checkpoint #N" / " - Branch #N" (possibly several, or as an old-style prefix): shown as "… — Сохранение №N" / "… — Ветка №N".
 * Custom names stay as they are.
 */
export function chatTitle(fileName) {
    let name = String(fileName || '').replace(/\.jsonl$/, '');
    const marks = [];
    let m;
    while ((m = name.match(/ - (Checkpoint|Branch) #(\d+)$/))) { marks.unshift([m[1], m[2]]); name = name.slice(0, m.index); }
    while ((m = name.match(/^(Checkpoint|Branch) #(\d+) - /))) { marks.unshift([m[1], m[2]]); name = name.slice(m[0].length); }
    const label = ([kind, n]) => (isRu() ? `${kind === 'Branch' ? 'Ветка' : 'Сохранение'} №${n}` : `${kind} #${n}`);
    const d = name.match(/^(?:.* - )?(\d{4})-(\d{1,2})-(\d{1,2}) ?@(\d{1,2})h ?(\d{1,2})m ?(\d{1,2})s(?: ?\d+ms)?$/);
    if (d) {
        const p = (v) => String(v).padStart(2, '0');
        const [, y, mo, dd, h, mi] = d;
        const yy = y.slice(2);
        name = isRu() ? `${p(h)}:${p(mi)} ${p(dd)}.${p(mo)}.${yy}` : `${yy}.${p(mo)}.${p(dd)} ${p(h)}:${p(mi)}`;
    }
    return [name, ...marks.map(label)].filter(Boolean).join(' — ');
}
globalThis.nluiChatTitle = chatTitle;
const EMPTY_MES = '[The message is empty]';

const isFav = (x) => x?.fav === true || x?.fav === 'true' || x?.data?.extensions?.fav === true;
/** Favourites first, then by last chat. */
const byFavThenRecent = (a, b) => (isFav(b) - isFav(a)) || ((Number(b.date_last_chat) || 0) - (Number(a.date_last_chat) || 0));
const favBadge = (x) => isFav(x) ? t('<span class="nlui-card-fav" title="Избранное"><i class="fa-solid fa-star"></i></span>') : '';

// Who actually has chats comes from the server's chat list (ST's date_last_chat can be 0 even when chats exist)
let chatOwners = null;
let ownersLoading = false;
let ownersAt = 0;
async function refreshChatOwners() {
    if (ownersLoading || Date.now() - ownersAt < 4000) return;
    ownersAt = Date.now();
    ownersLoading = true;
    try {
        const res = await fetch('/api/chats/recent', { method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify({ max: 1000, pinned: [] }), cache: 'no-cache' });
        if (res.ok) {
            const data = await res.json();
            const next = new Set((Array.isArray(data) ? data : []).map(x => x.group ? `g:${x.group}` : `c:${x.avatar}`));
            const changed = !chatOwners || [...next].sort().join('|') !== [...chatOwners].sort().join('|');
            chatOwners = next;
            if (changed) renderHome();
        }
    } catch (err) { console.error('[nl-ui] chat owners', err); }
    ownersLoading = false;
}
/** Forget known chats and reload right away (after chats are deleted or created). */
export function invalidateChatOwners() {
    ownersAt = 0;
    chatsCache = null;
    if (ownersLoading) { setTimeout(invalidateChatOwners, 300); return; }
    refreshChatOwners();
}
const hasChats = (x) => {
    if (!chatOwners) return true; // unknown yet: show it
    return Array.isArray(x?.members) ? chatOwners.has(`g:${x.id}`) || (x.chats || []).length > 0 : chatOwners.has(`c:${x?.avatar}`);
};
const cardActions = (kind, withChat = true) => `
    <div class="nlui-card-actions">
        ${withChat ? t('<button type="button" class="nlui-ca-main" data-act="continue" title="Продолжить чат"><i class="fa-solid fa-play"></i></button>') : ''}
        <div class="nlui-ca-group">
            <button type="button" data-act="new" title="${t('Новый чат')}"><i class="fa-solid fa-plus"></i></button>
            <button type="button" data-act="edit" title="${kind === 'group' ? t('Настроить группу') : t('Редактировать')}"><i class="fa-solid fa-pen"></i></button>
            <button type="button" data-act="delete" class="danger" title="${kind === 'group' ? t('Удалить группу') : t('Удалить персонажа')}"><i class="fa-solid fa-skull"></i></button>
        </div>
    </div>`;

let homeEl = null;
let query = '';

export function buildHome() {
    if (homeEl) return homeEl;
    homeEl = document.createElement('div');
    homeEl.id = 'nlui-home';
    homeEl.innerHTML = `
        <div class="nlui-home-inner">
            <label class="nlui-search"><i class="fa-solid fa-magnifying-glass"></i><input type="search" placeholder="${t('Поиск по главной')}" autocomplete="off"></label>
            <section class="nlui-pinned"></section>
            <div class="nlui-section-title nlui-chars-title"><span>${t('Персонажи')}</span><span class="nlui-count"></span></div>
            <div class="nlui-grid nlui-chars-grid"></div>
            <div class="nlui-section-title nlui-groups-title"><span>${t('Группы')}</span><span class="nlui-count"></span></div>
            <div class="nlui-grid nlui-groups-grid"></div>
            <div class="nlui-section-title nlui-personas-title"><span>${t('Персоны')}</span><span class="nlui-count"></span></div>
            <div class="nlui-grid nlui-personas-grid"></div>
        </div>`;
    document.body.append(homeEl);
    homeEl.querySelector('input').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); renderHome(); });
    homeEl.addEventListener('click', onHomeClick);
    const { eventSource, event_types } = ctx();
    for (const ev of [event_types.CHAT_DELETED, event_types.GROUP_CHAT_DELETED, event_types.CHAT_CREATED, event_types.GROUP_CHAT_CREATED, event_types.CHARACTER_DELETED]) {
        if (ev) eventSource.on(ev, () => invalidateChatOwners());
    }
    return homeEl;
}

async function openCard(kind, id) {
    const c = ctx();
    if (kind === 'assistant') {
        await openPermanentAssistantChat();
    } else if (kind === 'char') {
        const index = c.characters.findIndex(ch => ch.avatar === id);
        if (index !== -1) await c.selectCharacterById(index);
    } else if (kind === 'group') {
        const g = c.groups.find(x => x.id === id);
        if (g) await openGroup(g.id);
    }
}

async function cardAction(act, kind, id) {
    const c = ctx();
    const name = kind === 'group' ? c.groups.find(x => x.id === id)?.name : c.characters.find(x => x.avatar === id)?.name;
    if (act === 'continue') return openCard(kind, id);
    if (act === 'edit') {
        // The editor opens over the home page: the chat loads in the background and closes again when the editor closes
        const fromHome = document.body.classList.contains('nlui-at-home');
        if (fromHome) document.body.classList.add('nlui-edit-from-home');
        await openCard(kind, id);
        const panel = document.getElementById('right-nav-panel');
        if (!panel.classList.contains('openDrawer')) $('#rightNavDrawerIcon').trigger('click');
        if (fromHome) {
            const mo = new MutationObserver(() => {
                if (panel.classList.contains('openDrawer')) return;
                mo.disconnect();
                document.body.classList.remove('nlui-edit-from-home');
                $('#option_close_chat').trigger('click');
            });
            setTimeout(() => mo.observe(panel, { attributes: true, attributeFilter: ['class'] }), 400);
        }
        return;
    }
    if (act === 'new') {
        await openCard(kind, id);
        await doNewChat();
        return;
    }
    if (act === 'delete') {
        if (kind === 'group') {
            await openCard(kind, id);
            $('#rm_group_delete').trigger('click'); // ST's native confirmation
            return;
        }
        const ok = await c.callGenericPopup(`<h3>${t('Удалить «')}${esc(name)}»?</h3>${t('Персонаж и все его чаты будут удалены без возможности восстановления.')}`, c.POPUP_TYPE.CONFIRM);
        if (!ok) return;
        await deleteCharacter(id, { deleteChats: true });
        renderHome();
    }
}

const personaActions = () => `
    <div class="nlui-card-actions">
        <button type="button" class="nlui-ca-main" data-act="edit" title="${t('Редактировать')}"><i class="fa-solid fa-pen"></i></button>
        <div class="nlui-ca-group">
            <button type="button" data-act="delete" class="danger" title="${t('Удалить персону')}"><i class="fa-solid fa-skull"></i></button>
        </div>
    </div>`;

async function personaAction(act, id) {
    if (act === 'delete') return removePersona(id);
    return openPersonaEditor(id); // card click and "Edit"
}

async function onHomeClick(e) {
    const card = e.target.closest('[data-kind]');
    if (!card) return;
    const { kind, id } = card.dataset;
    if (kind === 'persona' || kind === 'persona-new') {
        e.stopPropagation();
        try { await (kind === 'persona-new' ? openPersonaEditor() : personaAction(e.target.closest('[data-act]')?.dataset.act || 'edit', id)); }
        catch (err) { console.error('[nl-ui] persona', err); toastr.error(t('Не получилось')); }
        return;
    }
    const btn = e.target.closest('[data-act]');
    try {
        if (btn) { e.stopPropagation(); await cardAction(btn.dataset.act, kind === 'assistant' && id ? 'char' : kind, id); }
        else await openCard(kind, id);
    } catch (err) {
        console.error('[nl-ui] card', err);
        toastr.error(t('Не получилось'));
    }
}

export function renderHome() {
    if (!homeEl) return;
    if (!ownersLoading) setTimeout(refreshChatOwners, 0);
    const c = ctx();
    const assistant = resolveAssistant();
    const assistantAvatar = assistant?.avatar;

    homeEl.querySelector('.nlui-pinned').innerHTML = assistant ? `
        <div class="nlui-pin-card" data-kind="assistant" data-id="${esc(assistant.avatar)}">
            <img class="nlui-pin-avatar" src="${thumb(assistant.avatar)}" alt="">
            <div class="nlui-pin-info">
                <div class="nlui-pin-label"><i class="fa-solid fa-thumbtack"></i> ${t('Персонаж по умолчанию')}</div>
                <div class="nlui-pin-name">${esc(/^assistant$/i.test(assistant.name) ? assistantFallbackName() : dn(assistant.name))}</div>
                <div class="nlui-pin-desc">${esc(shortText(assistant)) || t('Просто начните писать.')}</div>
            </div>
            ${cardActions('char', hasChats(assistant))}
        </div>` : `
        <div class="nlui-pin-card" data-kind="assistant">
            <span class="nlui-pin-avatar nlui-avatar-empty"><i class="fa-solid fa-robot"></i></span>
            <div class="nlui-pin-info">
                <div class="nlui-pin-label"><i class="fa-solid fa-thumbtack"></i> ${t('Персонаж по умолчанию')}</div>
                <div class="nlui-pin-name">${esc(assistantFallbackName())}</div>
                <div class="nlui-pin-desc">${t('Просто начните писать.')}</div>
            </div>
            <span class="nlui-pin-go"><i class="fa-solid fa-arrow-right"></i></span>
        </div>`;


    const match = (name) => !query || name.toLowerCase().includes(query) || String(dn(name) || '').toLowerCase().includes(query);
    const chars = c.characters
        .filter(ch => ch.avatar !== assistantAvatar && match(ch.name || ''))
        .sort(byFavThenRecent);
    const groups = c.groups.filter(g => match(g.name || ''))
        .sort(byFavThenRecent);

    const groupCards = [
        ...groups.map(g => `
            <div class="nlui-card" data-kind="group" data-id="${esc(g.id)}">${favBadge(g)}
                ${groupCollage(g, 'nlui-card-avatar')}
                <div class="nlui-card-name">${esc(dn(g.name))}</div>
                <div class="nlui-card-desc">${esc(groupText(g) || (g.members || []).map(m => dn(c.characters.find(ch => ch.avatar === m)?.name)).filter(Boolean).join(', '))}</div>
                <span class="nlui-card-badge"><i class="fa-solid fa-users"></i></span>
                ${cardActions('group', hasChats(g))}
            </div>`),
    ];
    const charCards = [
        ...chars.map(ch => `
            <div class="nlui-card" data-kind="char" data-id="${esc(ch.avatar)}">${favBadge(ch)}
                <img class="nlui-card-avatar" src="${thumb(ch.avatar)}" alt="" loading="lazy">
                <div class="nlui-card-name">${esc(dn(ch.name))}</div>
                ${shortText(ch) ? `<div class="nlui-card-desc">${esc(shortText(ch))}</div>` : ''}
                ${cardActions('char', hasChats(ch))}
            </div>`),
    ];
    const fill = (kind, cards, empty) => {
        homeEl.querySelector(`.nlui-${kind}-grid`).innerHTML = cards.join('') || `<div class="nlui-empty">${empty}</div>`;
        homeEl.querySelector(`.nlui-${kind}-title .nlui-count`).textContent = String(cards.length);
    };
    fill('groups', groupCards, query ? t('Групп не нашлось') : t('Групп пока нет'));
    fill('chars', charCards, query ? t('Никого не нашлось') : t('Персонажей пока нет'));
    const personaCards = listPersonas().filter(p => match(p.name)).map(p => `
        <div class="nlui-card" data-kind="persona" data-id="${esc(p.id)}">${favBadge(p)}
            <img class="nlui-card-avatar" src="${personaThumb(p.id)}" alt="" loading="lazy">
            <div class="nlui-card-name">${esc(dn(p.name))}</div>
            ${p.title ? `<div class="nlui-card-desc">${esc(cardText(`persona:${p.id}`, p.title))}</div>` : ''}
            ${personaActions()}
        </div>`);
    fill('personas', personaCards, t('Персон не нашлось'));
    homeEl.querySelector('.nlui-personas-title .nlui-count').textContent = String(listPersonas().filter(p => match(p.name)).length);
    // Empty sections are not shown (while searching they stay, to say nothing was found)
    for (const [kind, cards] of [['chars', charCards], ['groups', groupCards], ['personas', personaCards]]) {
        const hide = !cards.length && !query;
        homeEl.querySelector(`.nlui-${kind}-title`).classList.toggle('nlui-hidden', hide);
        homeEl.querySelector(`.nlui-${kind}-grid`).classList.toggle('nlui-hidden', hide);
    }
}

// ---------- Chats window ----------
let chatsCache = null;
const CHATS_SORT_KEY = 'nlui_chats_sort';
export async function openChatsWindow() {
    document.getElementById('nlui-chats')?.remove();
    const c = ctx();
    const w = document.createElement('div');
    w.id = 'nlui-chats';
    w.innerHTML = `
        <div class="nlui-chats-box">
            <div class="nlui-chats-head"><span>${t('Чаты')}</span>
                <div class="nlui-chats-tools">
                    <div class="nlui-seg nlui-chats-sort">
                        <button type="button" data-sort="time">${t('По времени')}</button>
                        <button type="button" data-sort="owner">${t('По персонажу')}</button>
                    </div>
                    <button type="button" class="nlui-btn nlui-round nlui-chats-select" title="${t('Выбрать несколько')}"><i class="fa-solid fa-list-check"></i></button>
                    <button type="button" class="nlui-btn nlui-round nlui-chats-close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button>
                </div></div>
            <div class="nlui-chats-list"><div class="nlui-empty">${t('Загрузка…')}</div></div>
            <div class="nlui-chats-selbar">
                <span class="nlui-sel-count">${t('Выбрано: 0')}</span>
                <button type="button" class="nlui-pill" data-sel="all">${t('Выбрать все')}</button>
                <button type="button" class="nlui-pill" data-sel="cancel">${t('Отмена')}</button>
                <button type="button" class="nlui-pill nlui-pill-danger" data-sel="delete" title="${t('Удалить')}" disabled><i class="fa-solid fa-skull"></i><span> ${t('Удалить')}</span></button>
            </div>
        </div>`;
    document.body.append(w);
    requestAnimationFrame(() => w.classList.add('open'));
    const close = () => { w.classList.remove('open'); setTimeout(() => w.remove(), 160); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => {
        if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
        e.stopPropagation();
        selecting ? setSelecting(false) : close();
    };
    document.addEventListener('keydown', onKey, true);

    const list = w.querySelector('.nlui-chats-list');
    let rows = [];
    let sort = localStorage.getItem(CHATS_SORT_KEY) || 'owner';
    let selecting = false;
    const selected = new Set(); // rowKey keys
    const time = (r) => Number(new Date(r.chat.last_mes)) || 0;
    const ownerKey = (r) => (r.g ? `g:${r.g.id}` : `c:${r.ch.avatar}`);
    const rowKey = (r) => `${ownerKey(r)}|${r.chat.file_name}`;
    const build = (data) => (Array.isArray(data) ? data : [])
        .map(chat => ({ chat, ch: c.characters.find(x => x.avatar === chat.avatar), g: c.groups.find(x => x.id === chat.group) }))
        .filter(x => x.ch || x.g)
        .sort((a, b) => time(b) - time(a));

    // Last message with translated names: the chat's characters and the user's personas
    const personaNames = listPersonas().map(p => p.name);
    const previewText = ({ chat, ch, g }) => {
        const names = g ? [g.name, ...(g.members || []).map(m => c.characters.find(x => x.avatar === m)?.name)] : [ch?.name];
        const text = String(chat.mes).replace(/\s+/g, ' ').slice(0, 160);
        return namesInText(text, [...names, ...personaNames]);
    };
    const rowHtml = (r) => {
        const { chat, ch, g } = r;
        const date = chat.last_mes ? new Date(chat.last_mes) : null;
        const when = date && !isNaN(+date) ? date.toLocaleDateString(isRu() ? 'ru-RU' : getCurrentLocale(), { day: 'numeric', month: 'short' }) : '';
        const key = rowKey(r);
        const showOwner = sort === 'time';
        const avatar = !showOwner ? '' : g ? groupCollage(g, 'nlui-row-avatar') : `<img class="nlui-row-avatar" src="${thumb(ch.avatar)}" alt="" loading="lazy" decoding="async">`;
        // Sorted by time the owner's name leads and the chat's own title follows it
        const title = showOwner
            ? `${esc(dn(g?.name || ch?.name))} <span class="nlui-row-sub">${esc(chatTitle(chat.file_name))}</span>`
            : esc(chatTitle(chat.file_name));
        return `<div class="nlui-chat-row ${showOwner ? '' : 'nlui-row-compact'} ${selected.has(key) ? 'sel' : ''}" data-key="${esc(key)}">
            <span class="nlui-row-check"><i class="fa-solid fa-check"></i></span>
            ${avatar}
            <div class="nlui-row-info">
                <div class="nlui-row-top"><span class="nlui-row-name">${title}</span><span class="nlui-row-date">${esc(when)}</span></div>
                <div class="nlui-row-msg">${esc(!chat.mes || chat.mes === EMPTY_MES ? t('Здесь пусто.') : previewText(r))}</div>
            </div>
            <div class="nlui-row-actions">
                <button type="button" data-act="open" title="${t('Продолжить')}"><i class="fa-solid fa-play"></i></button>
                <button type="button" data-act="delete" class="danger" title="${t('Удалить чат')}"><i class="fa-solid fa-skull"></i></button>
            </div></div>`;
    };
    const draw = () => {
        w.querySelectorAll('.nlui-chats-sort [data-sort]').forEach(b => b.classList.toggle('on', b.dataset.sort === sort));
        if (!rows.length) { list.innerHTML = t('<div class="nlui-empty">Чатов пока нет</div>'); updateSel(); return; }
        if (sort === 'time') {
            list.innerHTML = rows.map(rowHtml).join('');
        } else {
            // Sections per character/group: the most recent conversation on top
            const groups = new Map();
            for (const r of rows) { const k = ownerKey(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
            list.innerHTML = [...groups.entries()].map(([k, items]) => {
                const { ch, g } = items[0];
                const avatar = g ? groupCollage(g, 'nlui-row-avatar') : `<img class="nlui-row-avatar" src="${thumb(ch.avatar)}" alt="" loading="lazy" decoding="async">`;
                const all = items.every(r => selected.has(rowKey(r)));
                return `<section class="nlui-chats-owner" data-owner="${esc(k)}">
                    <div class="nlui-owner-head ${all ? 'sel' : ''}">
                        <span class="nlui-row-check"><i class="fa-solid fa-check"></i></span>
                        ${avatar}<span class="nlui-owner-name">${esc(dn(g?.name || ch?.name))}</span>
                        <span class="nlui-count">${items.length}</span>
                    </div>
                    ${items.map(rowHtml).join('')}
                </section>`;
            }).join('');
        }
        updateSel();
    };
    const updateSel = () => {
        // forget selected items that are no longer listed
        const keys = new Set(rows.map(rowKey));
        for (const k of [...selected]) if (!keys.has(k)) selected.delete(k);
        w.querySelector('.nlui-sel-count').textContent = `${t('Выбрано:')} ${selected.size}`;
        w.querySelector('[data-sel="delete"]').disabled = !selected.size;
        w.querySelector('[data-sel="all"]').textContent = selected.size && selected.size === rows.length ? t('Снять все') : t('Выбрать все');
        list.querySelectorAll('.nlui-chat-row').forEach(el => el.classList.toggle('sel', selected.has(el.dataset.key)));
        list.querySelectorAll('.nlui-chats-owner').forEach((sec) => {
            const items = [...sec.querySelectorAll('.nlui-chat-row')];
            sec.querySelector('.nlui-owner-head').classList.toggle('sel', items.length > 0 && items.every(el => selected.has(el.dataset.key)));
        });
    };
    const setSelecting = (on) => {
        selecting = on;
        if (!on) selected.clear();
        w.classList.toggle('nlui-selecting', on);
        w.querySelector('.nlui-chats-select').classList.toggle('on', on);
        updateSel();
    };

    // Show the previous list instantly, fetch a fresh one in the background
    if (chatsCache) { rows = build(chatsCache); draw(); }
    const load = async () => {
        try {
            const res = await fetch('/api/chats/recent', { method: 'POST', headers: c.getRequestHeaders(), body: JSON.stringify({ max: 2000, pinned: [] }), cache: 'no-cache' });
            if (!res.ok) return;
            const data = await res.json();
            const same = JSON.stringify(data) === JSON.stringify(chatsCache);
            chatsCache = data;
            if (!same || !rows.length) { rows = build(data); draw(); }
        } catch (err) { console.error('[nl-ui] recent chats', err); if (!rows.length) list.innerHTML = t('<div class="nlui-empty">Не удалось загрузить</div>'); }
    };
    load();

    const removeOne = async (r) => {
        const file = String(r.chat.file_name || '').replace(/\.jsonl$/, '');
        if (ctx().getCurrentChatId?.() === file) { $('#option_close_chat').trigger('click'); await new Promise(res => setTimeout(res, 400)); }
        if (r.g) await deleteGroupChatByName(r.g.id, file);
        else await deleteCharacterChatByName(String(c.characters.findIndex(x => x.avatar === r.ch.avatar)), file);
    };
    const removeRows = async (targets) => {
        let ok = 0;
        for (const r of targets) {
            try { await removeOne(r); ok++; rows.splice(rows.indexOf(r), 1); } catch (err) { console.error('[nl-ui] delete chat', err); }
        }
        chatsCache = null;
        invalidateChatOwners();
        draw();
        if (ok === targets.length) toastr.success(ok === 1 ? t('Чат удалён') : `${t('Удалено чатов:')} ${ok}`);
        else toastr.error(`${t('Удалено')} ${ok} ${t('из')} ${targets.length} — ${t('остальные удалить не удалось')}`);
    };

    w.addEventListener('click', async (e) => {
        if (e.target === w || e.target.closest('.nlui-chats-close')) return close();
        const sb = e.target.closest('.nlui-chats-sort [data-sort]');
        if (sb) { sort = sb.dataset.sort; localStorage.setItem(CHATS_SORT_KEY, sort); draw(); return; }
        if (e.target.closest('.nlui-chats-select')) { setSelecting(!selecting); return; }
        const sel = e.target.closest('[data-sel]')?.dataset.sel;
        if (sel === 'cancel') { setSelecting(false); return; }
        if (sel === 'all') {
            if (selected.size === rows.length) selected.clear(); else rows.forEach(r => selected.add(rowKey(r)));
            updateSel(); return;
        }
        if (sel === 'delete') {
            const targets = rows.filter(r => selected.has(rowKey(r)));
            if (!targets.length) return;
            const owners = [...new Set(targets.map(r => dn(r.g?.name || r.ch?.name)))];
            const ok = await c.callGenericPopup(`<h3>${t('Удалить чаты:')} ${targets.length}?</h3>${esc(owners.slice(0, 6).join(', '))}${owners.length > 6 ? t(' и др.') : ''}<br>${t('Восстановить их будет нельзя.')}`, c.POPUP_TYPE.CONFIRM);
            if (!ok) return;
            selected.clear();
            await removeRows(targets);
            if (!rows.length) setSelecting(false);
            return;
        }
        const head = e.target.closest('.nlui-owner-head');
        if (head) {
            if (!selecting) setSelecting(true);
            const keys = [...head.closest('.nlui-chats-owner').querySelectorAll('.nlui-chat-row')].map(el => el.dataset.key);
            const all = keys.every(k => selected.has(k));
            keys.forEach(k => (all ? selected.delete(k) : selected.add(k)));
            updateSel(); return;
        }
        const row = e.target.closest('.nlui-chat-row');
        if (!row) return;
        const r = rows.find(x => rowKey(x) === row.dataset.key);
        if (!r) return;
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (selecting && !act) {
            selected.has(row.dataset.key) ? selected.delete(row.dataset.key) : selected.add(row.dataset.key);
            updateSel(); return;
        }
        if (act === 'delete') {
            e.stopPropagation();
            const file = String(r.chat.file_name || '').replace(/\.jsonl$/, '');
            const ok = await c.callGenericPopup(`<h3>${t('Удалить чат?')}</h3>${esc(dn(r.g?.name || r.ch?.name))} — ${esc(file)}<br>${t('Восстановить его будет нельзя.')}`, c.POPUP_TYPE.CONFIRM);
            if (!ok) return;
            await removeRows([r]);
            return;
        }
        close();
        const file = String(r.chat.file_name || '').replace(/\.jsonl$/, '');
        try {
            if (r.g) {
                await openGroup(r.g.id, file);
            } else {
                const index = c.characters.findIndex(x => x.avatar === r.ch.avatar);
                await c.selectCharacterById(index);
                if (c.getCurrentChatId?.() !== file) await ctx().openCharacterChat(file);
            }
        } catch (err) {
            console.error('[nl-ui] open chat', err);
            toastr.error(t('Не удалось открыть чат'));
        }
    });
}
