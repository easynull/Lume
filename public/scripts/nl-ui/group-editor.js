// Group editor in the character editor layout: an avatar tile with buttons, field tiles with hints.
// Native ST elements move into the tiles (handlers and saving stay native); dropdowns become segments.
import { enhanceChoices } from './choice.js';
import { groupCollage } from './home.js';
import { menu_type, getThumbnailUrl } from '../../script.js';
import { nluiGroupApi as api, openGroupById, editGroup } from '../group-chats.js';
import { t } from './i18n.js';
const $ = window.jQuery;
const ctx = () => SillyTavern.getContext();
const $id = (s) => document.getElementById(s);

const SEGMENTS = [
    {
        select: 'rm_group_activation_strategy', title: t('Кто отвечает'),
        hint: t('Порядок ответов участников. Не влияет на контекст'),
        options: [['0', t('Естественно')], ['1', t('По списку')], ['3', t('Пулом')], ['2', t('Вручную')]],
    },
    {
        select: 'rm_group_generation_mode', title: t('Карточки в промте'),
        hint: t('Как карточки участников попадают в промт. Влияет на контекст'),
        options: [['0', t('Подменять')], ['1', t('Склеивать')], ['2', t('Склеивать с выключенными')]],
    },
];

// Group prompt: kept in the group (group.nlui_prompt) and put into every chat of the group
// (chat_metadata, which ST reads, like its "Chat Character Settings Override" window)
const PROMPT_FIELDS = [
    { id: 'nlui_gp_scenario', key: 'scenario', title: t('Сценарий'), rows: 4, placeholder: '',
        hint: t('Сценарий группы, для всех её чатов. Влияет на контекст') },
    { id: 'nlui_gp_examples', key: 'mes_example', title: t('Примеры диалогов'), rows: 5, placeholder: '',
        hint: t('Образцы речи для всех чатов группы. Влияет на контекст') },
];
/** The group's prompt; groups saved before it existed take it from the open chat. */
function groupPrompt(g) {
    if (g?.nlui_prompt) return g.nlui_prompt;
    const c = ctx();
    return Object.fromEntries(PROMPT_FIELDS.map(f => [f.key, c.groupId === g?.id ? String(c.chatMetadata?.[f.key] ?? '') : '']));
}
/** Puts the group's prompt into the open chat when it differs (a new chat starts empty). */
async function promptToChat() {
    const c = ctx();
    const g = currentGroup();
    if (!g?.nlui_prompt || !c.getCurrentChatId?.()) return;
    let changed = false;
    for (const f of PROMPT_FIELDS) {
        const v = String(g.nlui_prompt[f.key] ?? '');
        if (String(c.chatMetadata?.[f.key] ?? '') !== v) { c.chatMetadata[f.key] = v; changed = true; }
    }
    if (changed) await c.saveMetadata();
}

function tile(cls = '') {
    const tx = document.createElement('div');
    tx.className = `nlui-tile ${cls}`.trim();
    return tx;
}
function titled(title, hint) {
    return `<div class="nlui-field-title">${title}</div>${hint ? `<small class="nlui-extra-hint">${hint}</small>` : ''}`;
}

function currentGroup() {
    const c = ctx();
    return c.groupId ? c.groups.find(g => g.id === c.groupId) : null;
}

/** Native field values → segments, name next to the avatar. */
function sync() {
    const root = $id('nlui-group-tiles');
    if (!root) return;
    for (const s of SEGMENTS) {
        const v = String($id(s.select)?.value ?? '');
        root.querySelectorAll(`.nlui-seg[data-for="${s.select}"] [data-v]`).forEach(b => b.classList.toggle('on', b.dataset.v === v));
    }
    const name = String($('#rm_group_chat_name').val() || '').trim() || currentGroup()?.name || t('Новая группа');
    const label = $id('nlui-group-name');
    if (label) label.textContent = globalThis.nluiName?.(name) ?? name;
    // Fill the description only when another group (or a new one) opens, so edits aren't overwritten
    const desc = $id('nlui_group_desc');
    const isNew = api.creating();
    const gid = isNew ? 'new' : String(ctx().groupId ?? '');
    if (desc && desc.dataset.gid !== gid) {
        desc.dataset.gid = gid;
        desc.value = isNew ? '' : String(currentGroup()?.description ?? '');
        if (isNew) for (const f of PROMPT_FIELDS) { const el = $id(f.id); if (el) el.value = ''; }
        globalThis.nluiTakeSnapshot?.('group');
    }
    // Chat prompt: only while a group chat is open (no chat exists yet while creating a group)
    const c = ctx();
    const hasChat = !!c.groupId && !!c.getCurrentChatId?.();
    const pt = $id('nlui-group-prompt');
    if (pt) {
        // A group being created has no chat yet: the fields are kept and written into its first chat
        pt.hidden = !hasChat && !api.creating();
        // Filled when another group opens; edits in progress are never overwritten by a redraw
        const key = hasChat && !api.creating() ? String(c.groupId) : '';
        if (key && pt.dataset.group !== key) {
            pt.dataset.group = key;
            const gp = groupPrompt(currentGroup());
            for (const f of PROMPT_FIELDS) {
                const el = $id(f.id);
                if (el) el.value = String(gp[f.key] ?? '');
            }
            globalThis.nluiTakeSnapshot?.('group');
        }
    }
    // Header avatar uses the same collage as the home page and chats (ST's native collage crops the halves differently)
    const avLabel = document.querySelector('.nlui-group-avatar');
    // A new group too; the letter follows the name as it is typed
    const g = { ...(api.creating() ? { members: api.members() } : currentGroup()), name: String($('#rm_group_chat_name').val() || '') };
    if (avLabel && (api.creating() || currentGroup())) {
        let mine = avLabel.querySelector('.nlui-group-collage');
        const html = groupCollage(g, 'nlui-group-collage');
        if (!mine || mine.dataset.html !== html) {
            mine?.remove();
            avLabel.insertAdjacentHTML('afterbegin', html);
            mine = avLabel.querySelector('.nlui-group-collage');
            mine.dataset.html = html;
        }
        avLabel.classList.add('nlui-own-collage');
    } else avLabel?.classList.remove('nlui-own-collage');
    const auto = $id('rm_group_automode');
    $id('nlui-automode-delay')?.classList.toggle('nlui-dim', !auto?.checked);
    renderMembers();
}

function build() {
    const block = $id('rm_group_chats_block');
    if (!block || $id('nlui-group-tiles')) return !!block;
    const controls = $id('groupControlsToggle')?.closest('.inline-drawer');
    if (!controls) return false;

    const root = document.createElement('div');
    root.id = 'nlui-group-tiles';
    block.prepend(root); // straight into the document, otherwise moved elements can't be found by id

    // 1) Avatar, name next to it, buttons on the right
    const head = tile('nlui-head-tile');
    const avatarLabel = block.querySelector('label[for="group_avatar_button"]');
    if (avatarLabel) { avatarLabel.classList.add('nlui-group-avatar'); head.append(avatarLabel); }
    const name = document.createElement('div');
    name.id = 'nlui-group-name';
    name.className = 'nlui-head-name';
    head.append(name);
    const btns = $id('GroupFavDelOkBack');
    if (btns) { btns.classList.add('nlui-head-btns'); head.append(btns); }
    $('#rm_group_delete').removeClass('fa-trash-can fa-trash').addClass('fa-skull');
    $('#group_favorite_button').attr('title', t('В избранное'));
    $('#rm_group_delete').attr('title', t('Удалить группу'));
    $('#rm_group_submit').attr('title', t('Создать группу'));
    root.append(head);

    // 2) Name
    const nameTile = tile();
    nameTile.innerHTML = titled(t('Название'), t('Название группы. Не влияет на контекст'));
    const nameInput = $id('rm_group_chat_name');
    if (nameInput) { nameInput.placeholder = ''; nameInput.classList.add('nlui-tile-input'); nameTile.append(nameInput); }
    root.append(nameTile);

    // Card description: shown on the home page only, never sent in the prompt
    const descTile = tile();
    descTile.innerHTML = `${titled(t('Описание'), t('Описание группы для карточки. Не влияет на контекст'))}
        <textarea id="nlui_group_desc" class="nlui-tile-input" rows="2"></textarea>`;
    root.append(descTile);

    // Members and adding members: one tile of cards (see renderMembers)
    const membersTile = tile('nlui-gm-tile');
    membersTile.id = 'nlui-gm-tile';
    root.append(membersTile);
    initMembers(membersTile);

    // 3) Segments instead of dropdowns
    for (const s of SEGMENTS) {
        const tx = tile();
        tx.innerHTML = `${titled(s.title, s.hint)}<div class="nlui-seg nlui-seg-wrap" data-for="${s.select}">${s.options.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div>`;
        root.append(tx);
    }

    // 4) Behaviour: toggles
    const beh = tile();
    beh.innerHTML = titled(t('Поведение'), t('Как участники ведут себя в чате. Не влияет на контекст'));
    const row = (inputId, text) => {
        const input = $id(inputId);
        if (!input) return null;
        input.closest('label')?.classList.add('nlui-native-hidden'); // the native label stays empty, so hide it
        input.classList.add('nlui-switch');
        const l = document.createElement('label');
        l.className = 'nlui-us-row';
        l.innerHTML = `<span>${text}</span>`;
        l.append(input);
        beh.append(l);
        return l;
    };
    row('rm_group_allow_self_responses', t('Персонаж может ответить сам себе'));
    const autoRow = row('rm_group_automode', t('Автоответы — персонажи продолжают разговор без вас'));
    const delay = $id('rm_group_automode_delay');
    if (autoRow && delay) {
        const d = document.createElement('label');
        d.id = 'nlui-automode-delay';
        d.className = 'nlui-us-row';
        d.innerHTML = t('<span>Пауза между автоответами, сек</span>');
        delay.classList.add('nlui-tile-input', 'nlui-num');
        d.append(delay);
        beh.append(d);
    }
    root.append(beh);

    // 5) Prompt for this group chat (formerly a separate "extra prompt" window)
    const promptTiles = document.createElement('div');
    promptTiles.id = 'nlui-group-prompt';
    promptTiles.className = 'nlui-group-prompt';
    promptTiles.innerHTML = PROMPT_FIELDS.map(f => `
        <div class="nlui-tile">
            ${titled(f.title, f.hint)}
            <textarea id="${f.id}" class="nlui-tile-input" rows="${f.rows}" placeholder="${f.placeholder}"></textarea>
        </div>`).join('');
    root.append(promptTiles);
    // A new group: its prompt fields go into the group and its first chat once it is created
    let pendingPrompt = null;
    $(document).on('click', '#rm_group_submit', () => {
        const values = Object.fromEntries(PROMPT_FIELDS.map(f => [f.key, $id(f.id)?.value ?? '']));
        pendingPrompt = Object.values(values).some(v => v.trim()) ? { values, before: new Set(ctx().groups.map(g => g.id)) } : null;
    });
    ctx().eventSource.on(ctx().eventTypes.GROUP_CHAT_CREATED, async () => {
        const c = ctx();
        if (!pendingPrompt || !c.groupId || pendingPrompt.before.has(c.groupId)) return;
        const g = currentGroup();
        if (g) { g.nlui_prompt = pendingPrompt.values; await editGroup(g.id, true, false); }
        pendingPrompt = null;
        await promptToChat();
        sync();
    });
    // Every chat of the group gets the group's prompt, a new one included
    ctx().eventSource.on(ctx().eventTypes.CHAT_CHANGED, () => { if (ctx().groupId) promptToChat(); });
    // Saved together with the group via Save on the changes bar
    // (the group itself is written right after by the same Save)
    globalThis.nluiSaveGroupPrompt = async () => {
        const g = currentGroup();
        if (!g) return;
        g.nlui_prompt = Object.fromEntries(PROMPT_FIELDS.map(f => [f.key, $id(f.id)?.value ?? '']));
        await promptToChat();
    };

    controls.classList.add('nlui-native-hidden'); // leftovers of the native block (lorebook, tags, prefixes) are not needed

    // The native paginated member lists (arrows, pages, "Group is empty") are replaced by the members tile
    for (const id of ['groupCurrentMemberListToggle', 'groupAddMemberListToggle']) $id(id)?.closest('.inline-drawer')?.classList.add('nlui-native-hidden');

    root.addEventListener('click', (e) => {
        const b = e.target.closest('.nlui-seg [data-v]');
        if (!b) return;
        const sel = $id(b.closest('.nlui-seg').dataset.for);
        if (!sel || sel.value === b.dataset.v) return;
        sel.value = b.dataset.v;
        $(sel).trigger('change');
        sync();
    });
    enhanceChoices(root);
    root.addEventListener('input', sync);
    root.addEventListener('change', sync);
    return true;
}

// ---------- Members tile ----------
const escHtml = (x) => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let memberQuery = '';

function renderMembers() {
    const el = $id('nlui-gm-tile');
    if (!el || !$('#rm_group_chats_block').is(':visible')) return;
    const c = ctx();
    const members = api.members();
    const muted = new Set(api.muted());
    const byAvatar = new Map(c.characters.map(ch => [ch.avatar, ch]));
    const shown = (ch) => globalThis.nluiName?.(ch.name) ?? ch.name;
    const card = (ch, isMember, i) => {
        const off = isMember && muted.has(ch.avatar);
        return `<div class="nlui-gm ${isMember ? 'member' : 'cand'} ${off ? 'muted' : ''}" data-id="${escHtml(ch.avatar)}" ${isMember ? `data-i="${i}"` : ''}>
            <img class="nlui-gm-av" data-act="view" src="${escHtml(getThumbnailUrl('avatar', ch.avatar))}" alt="" title="${t('Открыть персонажа')}" draggable="false">
            <div class="nlui-gm-name"><span>${escHtml(shown(ch))}</span>${off ? `<small>${t('Замучен — сам не отвечает')}</small>` : ''}</div>
            ${isMember
                ? `<button type="button" class="nlui-gm-btn nlui-gm-mute ${off ? 'on' : ''}" data-act="mute" aria-pressed="${off}" title="${off ? t('Размутить') : t('Замутить')}"><i class="fa-solid ${off ? 'fa-comment-slash' : 'fa-comment'}"></i></button>
                   <button type="button" class="nlui-gm-btn" data-act="remove" title="${t('Убрать из группы')}"><i class="fa-solid fa-xmark"></i></button>`
                : `<button type="button" class="nlui-gm-btn nlui-gm-add" data-act="add" title="${t('Добавить в группу')}"><i class="fa-solid fa-plus"></i></button>`}
        </div>`;
    };
    const q = memberQuery.trim().toLowerCase();
    const cands = c.characters.filter(ch => !members.includes(ch.avatar))
        .filter(ch => !q || shown(ch).toLowerCase().includes(q) || String(ch.name).toLowerCase().includes(q));
    const total = c.characters.length - members.length;
    const focus = document.activeElement?.classList.contains('nlui-gm-search');
    el.innerHTML = `${titled(t('Участники'), t('Перетащите карточку, чтобы поменять порядок. Нажмите на аватарку, чтобы открыть персонажа'))}
        <div class="nlui-gm-list">${members.map((a, i) => [byAvatar.get(a), i]).filter(([ch]) => ch).map(([ch, i]) => card(ch, true, i)).join('') || `<div class="nlui-gm-empty">${t('Пока никого — добавьте участников ниже')}</div>`}</div>
        ${total ? `<div class="nlui-gm-sub">${t('Добавить')}</div>
        ${total > 6 ? `<input type="search" class="nlui-tile-input nlui-gm-search" placeholder="${t('Поиск персонажей')}" value="${escHtml(memberQuery)}">` : ''}
        <div class="nlui-gm-list nlui-gm-cands">${cands.map(ch => card(ch, false)).join('') || `<div class="nlui-gm-empty">${t('Никого не найдено')}</div>`}</div>` : ''}`;
    if (focus) { const s = el.querySelector('.nlui-gm-search'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); }
}

function initMembers(el) {
    let busy = false;
    const run = async (fn) => { if (busy) return; busy = true; try { await fn(); } catch (err) { console.error('[nl-ui] group members', err); } finally { busy = false; renderMembers(); } };
    el.addEventListener('click', (e) => {
        if (dragged) return;
        const b = e.target.closest('[data-act]');
        const cardEl = b?.closest('.nlui-gm');
        const id = cardEl?.dataset.id;
        if (!b || !id) return;
        e.preventDefault();
        const act = b.dataset.act;
        if (act === 'view') run(() => openMember(id));
        if (act === 'add') run(() => api.add(id));
        if (act === 'remove') run(() => api.remove(Number(cardEl.dataset.i)));
        if (act === 'mute') run(() => api.setMuted(id, !api.muted().includes(id)));
    });
    el.addEventListener('input', (e) => { if (e.target.classList.contains('nlui-gm-search')) { memberQuery = e.target.value; renderMembers(); } });

    // Drag to reorder: mouse after a small move, finger after a short hold (so the list still scrolls)
    let drag = null;
    let dragged = false;
    const cardsOf = () => [...el.querySelectorAll('.nlui-gm-list:not(.nlui-gm-cands) > .nlui-gm')];
    const begin = () => {
        drag.on = true;
        drag.card.classList.add('dragging');
        el.classList.add('nlui-gm-sorting');
        drag.card.setPointerCapture?.(drag.pid);
    };
    el.addEventListener('pointerdown', (e) => {
        const card = e.target.closest('.nlui-gm.member');
        if (!card || e.target.closest('button') || e.button > 0) return;
        dragged = false;
        drag = { card, pid: e.pointerId, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType === 'touch' };
        if (drag.touch) drag.timer = setTimeout(() => { if (drag && !drag.on) begin(); }, 300);
    });
    el.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.pid) return;
        const dy = e.clientY - drag.y, dx = e.clientX - drag.x;
        if (!drag.on) {
            if (drag.touch) { if (Math.hypot(dx, dy) > 8) { clearTimeout(drag.timer); drag = null; } return; }
            if (Math.hypot(dx, dy) < 5) return;
            begin();
        }
        e.preventDefault();
        drag.card.style.transform = `translateY(${dy}px)`;
        // Where it would land: before the first card whose middle is below the pointer
        const others = cardsOf().filter(x => x !== drag.card);
        let idx = others.findIndex(x => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
        if (idx < 0) idx = others.length;
        drag.idx = idx;
        others.forEach((x, i) => x.classList.toggle('drop-before', i === idx));
        el.querySelector('.nlui-gm-list')?.classList.toggle('drop-end', idx === others.length);
    });
    const end = (e) => {
        if (!drag || (e && e.pointerId !== drag.pid)) return;
        clearTimeout(drag.timer);
        const d = drag;
        drag = null;
        if (!d.on) return;
        dragged = true;
        setTimeout(() => { dragged = false; }, 0); // the click after a drag does nothing
        d.card.style.transform = '';
        d.card.classList.remove('dragging');
        el.classList.remove('nlui-gm-sorting');
        el.querySelectorAll('.drop-before').forEach(x => x.classList.remove('drop-before'));
        el.querySelector('.drop-end')?.classList.remove('drop-end');
        const from = Number(d.card.dataset.i);
        if (d.idx !== undefined && d.idx !== from) run(() => api.move(from, d.idx));
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', (e) => { if (drag?.touch) e.preventDefault(); }); // a long press drags, no menu
}

// ---------- A member's card opened from the group card ----------
const scroller = () => document.querySelector('#right-nav-panel .scrollableInner');
const toTop = () => { const sc = scroller(); if (sc) sc.scrollTop = 0; };
let peek = null; // { groupId, scroll } while a member's card is open from its group card

/**
 * Opens the member's real character card, the same one as "Edit" on the home page
 * (the native group "peek" is a bare ST view without Lume's fields).
 * This switches to the character's chat; closing the card brings back the group chat.
 */
async function openMember(avatar) {
    const c = ctx();
    const index = c.characters.findIndex(ch => ch.avatar === avatar);
    if (index < 0 || !c.groupId) return;
    const back = { groupId: c.groupId, scroll: scroller()?.scrollTop ?? 0 };
    await c.selectCharacterById(index);
    if (!$('#rm_ch_create_block').is(':visible')) $('#rm_button_selected_ch').trigger('click');
    peek = back;
    panelHead();
    toTop();
}

/** Back from the member's card to its group chat and group card, at the scroll it had. */
async function backToGroup() {
    const p = peek;
    peek = null;
    if (!p || !ctx().groups.some(g => g.id === p.groupId)) return;
    await openGroupById(p.groupId); // also opens the group card in the panel
    if (!$('#rm_group_chats_block').is(':visible')) $('#rm_button_selected_ch').trigger('click');
    panelHead();
    sync();
    setTimeout(() => { const sc = scroller(); if (sc) sc.scrollTop = p.scroll; }, 200);
}

function watchPeek() {
    const panel = $id('right-nav-panel');
    const closing = (e) => {
        if (!peek || !panel?.classList.contains('openDrawer') || globalThis.nluiEditorDirty?.()) return false;
        if (!$('#rm_ch_create_block').is(':visible')) { peek = null; return false; }
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        backToGroup();
        return true;
    };
    document.addEventListener('click', (e) => { if (e.target.closest('#nlui-backdrop, #rightNavDrawerIcon, #rightNavHolder > .drawer-toggle')) closing(e); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closing(e); }, true);
}

/** Right panel header like the persona window: "Character" / "Group" and a close button. */
function panelHead() {
    const panel = $id('right-nav-panel');
    if (!panel) return;
    let head = $id('nlui-panel-head');
    if (!head) {
        head = document.createElement('div');
        head.id = 'nlui-panel-head';
        head.className = 'nlui-modal-head';
        head.innerHTML = t('<span></span><button type="button" class="nlui-btn nlui-round" title="Закрыть"><i class="fa-solid fa-xmark"></i></button>');
        panel.querySelector('.scrollableInner')?.before(head);
        // Closing via the backdrop goes through the same unsaved-edits guard
        head.querySelector('button').addEventListener('click', () => $id('nlui-backdrop')?.click());
    }
    // ST's native character list (search, sorting, bulk edit) is not needed: the home page replaces it
    if (menu_type === 'characters' && panel.classList.contains('openDrawer')) { $id('nlui-backdrop')?.click(); return; }
    const isGroup = $('#rm_group_chats_block').is(':visible');
    const creating = isGroup ? api.creating() : ctx().characterId === undefined;
    head.querySelector('span').textContent = isGroup ? (creating ? t('Новая группа') : t('Группа')) : (creating ? t('Новый персонаж') : t('Персонаж'));
}

// Auto replies wait while the home page or the character / group editor is in front
globalThis.nluiAutoModePaused = () => document.body.classList.contains('nlui-at-home')
    || document.body.classList.contains('nlui-edit-from-home')
    || !!$id('right-nav-panel')?.classList.contains('openDrawer');

globalThis.nluiGroupCreating = () => $('#rm_group_chats_block').is(':visible') && api.creating();

export function initGroupEditor() {
    let tries = 0;
    const boot = () => { if (!build() && tries++ < 40) setTimeout(boot, 250); else sync(); };
    boot();
    const { eventSource, event_types } = ctx();
    const later = () => setTimeout(() => { sync(); panelHead(); }, 150);
    panelHead();
    for (const ev of [event_types.CHAT_CHANGED, event_types.GROUP_UPDATED, 'nlui_names_changed']) if (ev) eventSource.on(ev, later);
    // The native group editor fills its fields on open, so sync when the panel opens
    const panel = $id('right-nav-panel');
    let wasOpen = false;
    // Every card opens from its top
    if (panel) new MutationObserver(() => {
        const open = panel.classList.contains('openDrawer');
        if (!open && wasOpen) {
            peek = null; // closed some other way
            api.restartAutoMode(); // the auto reply pause counts from the moment the editor closes
        }
        if (open && !wasOpen) {
            peek = null;
            // A group chat always opens its own card, even if a member's card was the last one shown
            if (ctx().groupId && $('#rm_ch_create_block').is(':visible')) $('#rm_button_selected_ch').trigger('click');
            toTop();
            later();
        }
        wasOpen = open;
    }).observe(panel, { attributes: true, attributeFilter: ['class'] });
    watchPeek();
    $(document).on('click', '#rm_button_group_chats, .group_select, #rm_group_submit', later);
}
