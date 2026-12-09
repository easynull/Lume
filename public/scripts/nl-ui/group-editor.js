// Group editor in the character editor layout: an avatar tile with buttons, field tiles with hints.
// Native ST elements move into the tiles (handlers and saving stay native); dropdowns become segments.
import { enhanceChoices } from './choice.js';
import { groupCollage } from './home.js';
import { menu_type } from '../../script.js';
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

// Override fields for the open group chat (chat_metadata), like ST's "Chat Character Settings Override" window
const PROMPT_FIELDS = [
    { id: 'nlui_gp_system', key: 'system_prompt', title: t('Основной промт'), rows: 5, placeholder: '',
        hint: t('Основной промт этого чата. Влияет на контекст') },
    { id: 'nlui_gp_scenario', key: 'scenario', title: t('Сценарий'), rows: 4, placeholder: '',
        hint: t('Сценарий этого чата для всей группы. Влияет на контекст') },
    { id: 'nlui_gp_examples', key: 'mes_example', title: t('Примеры диалогов'), rows: 5, placeholder: '',
        hint: t('Образцы речи для этого чата. Влияет на контекст') },
];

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
    const isNew = $('#rm_group_submit').is(':visible');
    const gid = isNew ? 'new' : String(ctx().groupId ?? '');
    if (desc && desc.dataset.gid !== gid) {
        desc.dataset.gid = gid;
        desc.value = isNew ? '' : String(currentGroup()?.description ?? '');
        globalThis.nluiTakeSnapshot?.('group');
    }
    // Chat prompt: only while a group chat is open (no chat exists yet while creating a group)
    const c = ctx();
    const hasChat = !!c.groupId && !!c.getCurrentChatId?.();
    const pt = $id('nlui-group-prompt');
    if (pt) {
        pt.hidden = !hasChat;
        if (hasChat) for (const f of PROMPT_FIELDS) {
            const el = $id(f.id);
            if (el && document.activeElement !== el) el.value = String(c.chatMetadata?.[f.key] ?? '');
        }
    }
    // Header avatar uses the same collage as the home page and chats (ST's native collage crops the halves differently)
    const avLabel = document.querySelector('.nlui-group-avatar');
    const g = currentGroup();
    if (avLabel && g) {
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
    $('#rm_group_restore_avatar').attr('title', t('Вернуть коллаж'));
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
    // Saved together with the group via Save on the changes bar
    globalThis.nluiSaveGroupPrompt = async () => {
        const c = ctx();
        if (!c.groupId || !c.getCurrentChatId?.()) return;
        let changed = false;
        for (const f of PROMPT_FIELDS) {
            const el = $id(f.id);
            if (el && String(c.chatMetadata[f.key] ?? '') !== el.value) { c.chatMetadata[f.key] = el.value; changed = true; }
        }
        if (changed) await c.saveMetadata();
    };

    controls.classList.add('nlui-native-hidden'); // leftovers of the native block (lorebook, tags, prefixes) are not needed

    // Members: localized titles, tiles
    const rename = (toggleId, text) => {
        const tx = $id(toggleId);
        const span = tx?.querySelector('span');
        if (span) { span.removeAttribute('data-i18n'); span.textContent = text; }
        tx?.closest('.inline-drawer')?.classList.add('nlui-tile', 'nlui-group-drawer');
    };
    rename('groupCurrentMemberListToggle', t('Участники'));
    rename('groupAddMemberListToggle', t('Добавить участников'));
    $('#rm_group_members_filter').attr('placeholder', t('Поиск среди участников'));
    $('#rm_group_filter').attr('placeholder', t('Поиск персонажей'));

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
    const creating = isGroup ? $('#rm_group_submit').is(':visible') : ctx().characterId === undefined;
    head.querySelector('span').textContent = isGroup ? (creating ? t('Новая группа') : t('Группа')) : (creating ? t('Новый персонаж') : t('Персонаж'));
}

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
    if (panel) new MutationObserver(() => { if (panel.classList.contains('openDrawer')) later(); }).observe(panel, { attributes: true, attributeFilter: ['class'] });
    $(document).on('click', '#rm_button_group_chats, .group_select, #rm_group_submit', later);
}
