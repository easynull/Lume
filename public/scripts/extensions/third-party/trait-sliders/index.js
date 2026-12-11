// Character emotion and trait sliders. 0 = the parameter is not sent.
// Subsection: sections: [{ title: 'Name', items: [...] }] inside a group.
// New slider: a row ['id', 'Name'] in GROUPS. Checkbox: a third element { id, label, text }.
// Float field in a subsection: floats: [{ id, label, min, max, step, base, describe(value, section) }].
import { t } from '/scripts/nl-ui/i18n.js';
const KEY = 'trait_sliders';
const MIN_ADULT_AGE = 18;
const IN_CHAT = 1;
const DEPTH = 1;
const MAX_VALUE = 50;

// Absolute scale: the value does not depend on MAX_VALUE, so 25 is always weaker than 50.
// Narrow tiers so almost every point changes the description.
const TIERS = [
    [2, t('едва заметно')],
    [4, t('слабо')],
    [6, t('средне, как у обычного человека')],
    [9, t('выше среднего')],
    [12, t('ярко выражено')],
    [15, t('сильно')],
    [18, t('исключительно')],
    [21, t('на грани человеческих возможностей')],
    [25, t('предел человеческих возможностей')],
    [30, t('слегка сверхчеловечески')],
    [35, t('сверхчеловечески')],
    [40, t('чудовищно')],
    [45, t('гротескно, почти нереально')],
    [MAX_VALUE, t('абсолютный максимум')],
];

// Tier and position within it: lower bound, middle or upper bound.
function describeValue(value) {
    const index = TIERS.findIndex(([limit]) => value <= limit);
    const [limit, label] = TIERS[index];
    const from = index === 0 ? 1 : TIERS[index - 1][0] + 1;
    const width = limit - from;
    if (width === 0) return label;
    const position = (value - from) / width;
    const place = position < 1 / 3 ? t('нижняя граница') : position > 2 / 3 ? t('верхняя граница') : t('середина');
    return `${label}, ${place} ${t('уровня')}`;
}

const formatFloat = (value) => Number(value).toFixed(2).replace(/\.?0+$/, '');

const GROUPS = [
    { title: t('Эмоции'), items: [['joy', t('Радость')], ['anger', t('Злость')], ['sadness', t('Грусть')], ['fear', t('Страх')], ['confidence', t('Уверенность')]] },
    { title: t('Тело'), items: [['muscle', t('Мускулатура'), { id: 'hypertrophy', label: t('Гипертрофия'), text: t('гипертрофированная') }], ['fat', t('Жир')], ['hairiness', t('Волосатость')]] },
    { title: t('Разум'), items: [['intellect', t('Ум')], ['dominance', t('Доминантность')]] },
    { title: t('Гениталии'), adult: true, items: [['balls', t('Яйца'), { id: 'assymetric', label: t('Ассиметричность'), text: t('ассиметричные') }]], sections: [
        {
            title: t('Пенис'),
            items: [['penis_girth', t('Толщина')], ['penis_length', t('Длина')]],
            floats: [{
                id: 'penis_erection',
                label: t('Множитель эрекции'),
                min: 1,
                max: 3,
                step: 0.05,
                base: 1,
                describe: (value) => `${t('Пенис, эрекция:')} ×${formatFloat(value)} ${t('(длина и толщина выше указаны в покое; в полной эрекции обе умножаются на')} ${formatFloat(value)})`,
            }],
        },
    ] },
];

const groupItems = (group) => [
    ...(group.items ?? []),
    ...(group.sections ?? []).flatMap(section => section.items.map(([id, label, flag]) => [id, `${section.title}, ${label}`, flag])),
];

const ctx = () => SillyTavern.getContext();

// Characters in the current chat: one in a normal chat, all active members in a group.
function activeCharacters() {
    const c = ctx();
    if (c.groupId) {
        const group = c.groups?.find(g => g.id === c.groupId);
        const disabled = new Set(group?.disabled_members ?? []);
        return (group?.members ?? [])
            .filter(avatar => !disabled.has(avatar))
            .map(avatar => c.characters.find(ch => ch.avatar === avatar))
            .filter(Boolean);
    }
    return c.characterId === undefined ? [] : [c.characters[c.characterId]].filter(Boolean);
}

// Whose sliders are open in the panel (chosen from a list in a group).
function root() {
    const settings = ctx().extensionSettings;
    settings[KEY] ??= { characters: {} };
    settings[KEY].enabled ??= true;
    return settings[KEY];
}

// A record is created only when saving (create = true): plain reads leave no empty records
function getState(character, create = false) {
    const all = root().characters;
    const state = all[character.avatar] ?? { age: null, values: {} };
    if (create) all[character.avatar] = state;
    state.flags ??= {};
    state.floats ??= {};
    state.preface ??= '';
    return state;
}

const isAdult = (state) => Number(state.age) >= MIN_ADULT_AGE;

// Shared values for groups with shared: true.
function sharedState() {
    const shared = root().shared ??= {};
    shared.values ??= {};
    shared.flags ??= {};
    shared.floats ??= {};
    return shared;
}

// Shared 18+ parameters apply only if every character in the chat has an age of 18 or more.
function allAdult() {
    const list = activeCharacters();
    return list.length > 0 && list.every(character => isAdult(getState(character)));
}

function partsFor(groups, state) {
    const parts = groups
        .flatMap(groupItems)
        .filter(([id]) => state.values[id] > 0)
        .map(([id, label, flag]) => {
            const value = state.values[id];
            const notes = [describeValue(value), flag && state.flags[flag.id] ? flag.text : null].filter(Boolean);
            return `${label}: ${value}/${MAX_VALUE} (${notes.join('; ')})`;
        });
    parts.push(...groups.flatMap(group => floatParts(group, state)));
    return parts;
}

function buildSharedBlock() {
    const groups = GROUPS.filter(group => group.shared && (!group.adult || allAdult()));
    const parts = partsFor(groups, sharedState());
    return parts.length ? `[${t('Общие параметры сцены для всех персонажей, по той же шкале от 1 до')} ${MAX_VALUE}: ${parts.join('; ')}.]` : '';
}

// Float fields are sent only if their subsection has at least one slider set and the value differs from the base.
function floatParts(group, state) {
    return (group.sections ?? []).flatMap(section => (section.floats ?? [])
        .filter(float => section.items.some(([id]) => state.values[id] > 0))
        .filter(float => (state.floats[float.id] ?? float.base) !== float.base)
        .map(float => float.describe(state.floats[float.id], section)));
}

function updatePrompt() {
    const text = root().enabled ? [...activeCharacters().map(buildBlock), buildSharedBlock()].filter(Boolean).join('\n') : '';
    ctx().setExtensionPrompt(KEY, text, IN_CHAT, DEPTH);
}

function buildBlock(character) {
    let text = '';
    {
        const state = getState(character);
        const groups = GROUPS.filter(group => !group.shared && (!group.adult || isAdult(state)));
        const parts = partsFor(groups, state);

        const blocks = [];
        if (state.preface.trim()) blocks.push(state.preface.trim());
        // Age is set only here (cards have no age), so it is always sent when present.
        if (state.age !== null && state.age !== '' && Number(state.age) > 0) blocks.push(`[${t('Возраст персонажа')} ${character.name}: ${Number(state.age)}.]`);
        if (parts.length) {
            blocks.push(`[${t('Текущие параметры персонажа')} ${character.name} ${t('по абсолютной шкале от 1 до')} ${MAX_VALUE}: 5 — ${t('обычный человек, 25 — предел человеческих возможностей, выше — сверхчеловеческий уровень,')} ${MAX_VALUE} — ${t('абсолютный максимум.')} ` +
                t('Каждый балл имеет значение: +1 — небольшое, но различимое усиление, +3 — заметная разница, +5 — явно другой уровень. ') +
                t('Не округляй значения до уровня: 22 и 25 описывай по-разному. Передавай параметры через описание тела, поведения и реакций. ') +
                t('Это постоянные факты о теле, а не задание на каждый ответ: подробно показывай их, когда они впервые видны или что-то в них меняется, дальше хватит пары слов. ') +
                `${parts.join('; ')}.]`);
        }
        text = blocks.join('\n');
    }
    return text;
}

// ======================= UI: tiles in the character and group editors =======================
// Editor edits are a draft; they reach settings only on Save (the nlui_saved event).
// Reset in the editor restores the fields, and the draft follows via input events.

const $id = (s) => document.getElementById(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let draft = null;
let draftAvatar = null;

function editorCharacter() {
    const c = ctx();
    if (c.characterId === undefined || c.characterId === null) return null;
    if ($('#create_button').attr('value') === 'Create') return null;
    return c.characters[c.characterId] ?? null;
}

// A character that is being created has no file yet: its parameters wait here until "Create"
let newDraft = null;
const creating = () => $('#create_button').attr('value') === 'Create' && $('#rm_ch_create_block').is(':visible');
const freshState = () => ({ age: null, values: {}, flags: {}, floats: {}, preface: '' });

function loadDraft() {
    if (creating()) {
        newDraft ??= freshState();
        draftAvatar = null;
        draft = newDraft;
        return;
    }
    const ch = editorCharacter();
    draftAvatar = ch?.avatar ?? null;
    draft = ch ? structuredClone(getState(ch)) : null;
}

/** The draft matches what the editor shows now (the Request may open before the editor redraws). */
function syncDraft() {
    if (creating() ? draft !== newDraft || !draft : draftAvatar !== (editorCharacter()?.avatar ?? null)) loadDraft();
}

/** "Create" pressed: the new character's parameters go to its file once it appears. */
function adoptNewDraft() {
    if (!creating() || !newDraft) return;
    const state = newDraft;
    const before = new Set(ctx().characters.map(x => x.avatar));
    let tries = 0;
    const look = () => {
        const ch = ctx().characters.find(x => !before.has(x.avatar));
        if (ch) {
            root().characters[ch.avatar] = structuredClone(state);
            newDraft = null;
            commit();
            renderEditor();
            return;
        }
        if (tries++ < 40) setTimeout(look, 250); // creation failed or was cancelled: the draft stays for another try
    };
    setTimeout(look, 250);
}

const draftAdult = () => draft && Number(draft.age) >= MIN_ADULT_AGE;

function sliderRow(id, label, value, locked) {
    return `<label class="ts-row ${locked ? 'ts-disabled' : ''}"><span>${esc(label)}</span>
        <input type="range" id="ts_v_${id}" data-trait="${id}" min="0" max="${MAX_VALUE}" value="${value ?? 0}" ${locked ? 'disabled' : ''}>
        <output>${value ?? 0}</output></label>`;
}

function groupHtml(group, target, locked) {
    let html = `<div class="ts-group" ${group.adult && !group.shared ? 'data-adult="1"' : ''}><div class="ts-group-title">${esc(group.title)}</div>`;
    if (group.adult) html += `<small class="ts-note" ${locked ? '' : 'hidden'}>${group.shared
        ? `${t('Работает, только если всем персонажам в чате указан возраст от')} ${MIN_ADULT_AGE}.`
        : `${t('Доступно для персонажей от')} ${MIN_ADULT_AGE} ${t('лет — укажите возраст выше.')}`}</small>`;
    for (const block of [{ items: group.items ?? [] }, ...(group.sections ?? [])]) {
        if (block.title) html += `<div class="ts-sub">${esc(block.title)}</div>`;
        for (const [id, label, flag] of block.items) {
            html += sliderRow(id, label, target.values[id], locked);
            if (flag) html += `<label class="ts-flag ${locked ? 'ts-disabled' : ''}"><span>${esc(flag.label)}</span>
                <input type="checkbox" class="nlui-switch" id="ts_f_${flag.id}" data-flag="${flag.id}" ${target.flags[flag.id] ? 'checked' : ''} ${locked ? 'disabled' : ''}></label>`;
        }
        for (const float of block.floats ?? []) {
            html += `<label class="ts-row ts-floatrow ${locked ? 'ts-disabled' : ''}"><span>${esc(float.label)}</span>
                <input type="number" class="ts-float" id="ts_fl_${float.id}" data-float="${float.id}" min="${float.min}" max="${float.max}" step="${float.step}" value="${target.floats[float.id] ?? float.base}" ${locked ? 'disabled' : ''}>
                <output>×</output></label>`;
        }
    }
    return html + '</div>';
}

// ---------- "Age" tile after the name ----------
function ensureAgeTile() {
    const anchor = $id('nlui-name-wrap');
    if (!anchor) return false;
    let tile = $id('ts-age-wrap');
    if (!tile) {
        tile = document.createElement('div');
        tile.id = 'ts-age-wrap';
        tile.className = 'flex-container flexFlowColumn nlui-extra-field';
        tile.innerHTML = `<div class="title_restorable"><span class="nlui-field-title">${t('Возраст')}</span></div>
            <div><small class="nlui-extra-hint">${t('Возраст персонажа. Влияет на контекст')}</small></div>
            <div class="ts-age-line"><input type="number" id="ts_age" min="0" max="10000"></div>`;
        anchor.after(tile);
        tile.querySelector('#ts_age').addEventListener('input', (e) => {
            if (!draft) return;
            draft.age = e.target.value === '' ? null : Number(e.target.value);
            updateLocks(); // 18+ locks (no redraw: Reset in the editor goes through the same elements)
        });
    }
    return true;
}

// ---------- Accordion tile with parameters at the bottom of the character editor ----------
function ensureTraitsTile() {
    const block = $id('rm_ch_create_block');
    if (!block) return false;
    let tile = $id('ts-traits-wrap');
    if (!tile) {
        tile = document.createElement('div');
        tile.id = 'ts-traits-wrap';
        tile.className = 'nlui-extra-field ts-accordion';
        tile.innerHTML = `
            <button type="button" class="ts-acc-head"><i class="fa-solid fa-sliders"></i><span>${t('Параметры персонажа')}</span>
                <span class="ts-acc-count"></span><i class="fa-solid fa-chevron-down ts-acc-chev"></i></button>
            <div class="ts-acc-body">
                <div class="nlui-field-title">${t('Текст перед параметрами')}</div>
                <small class="nlui-extra-hint">${t('Вступление к параметрам. Влияет на контекст')}</small>
                <textarea id="ts_preface" rows="2"></textarea>
                <div class="ts-groups"></div>
                <small class="nlui-extra-hint">${t('Черты персонажа, 0 — не задано. Влияет на контекст')}</small>
            </div>`;
        const bar = block.querySelector(':scope > .nlui-edit-bar');
        bar ? block.insertBefore(tile, bar) : block.append(tile);
        tile.querySelector('.ts-acc-head').addEventListener('click', () => tile.classList.toggle('open'));
        tile.querySelector('#ts_preface').addEventListener('input', (e) => { if (draft) draft.preface = e.target.value; });
        bindInputs(tile, () => draft);
    }
    return true;
}

function bindInputs(rootEl, getTarget) {
    rootEl.addEventListener('input', (e) => {
        const tx = getTarget();
        if (!tx) return;
        const el = e.target;
        if (el.dataset.trait) {
            tx.values[el.dataset.trait] = Number(el.value);
            el.closest('.ts-row').querySelector('output').textContent = el.value;
            updateCount();
        } else if (el.dataset.flag) {
            tx.flags[el.dataset.flag] = el.checked;
        } else if (el.dataset.float) {
            const f = GROUPS.flatMap(g => g.sections ?? []).flatMap(s => s.floats ?? []).find(x => x.id === el.dataset.float);
            if (f) tx.floats[f.id] = Math.min(f.max, Math.max(f.min, Number(el.value) || f.base));
        }
        if (getTarget === sharedState) commit(); // shared scene parameters are saved immediately
    });
    rootEl.addEventListener('change', (e) => { if (e.target.dataset.flag) e.target.dispatchEvent(new Event('input', { bubbles: true })); });
}

function updateCount() {
    const el = document.querySelector('#ts-traits-wrap .ts-acc-count');
    if (!el || !draft) return;
    const n = Object.values(draft.values).filter(v => v > 0).length;
    el.textContent = n ? `${t('задано:')} ${n}` : '';
}

function updateLocks() {
    const locked = !draftAdult();
    document.querySelectorAll('#ts-traits-wrap .ts-group[data-adult]').forEach((g) => {
        g.querySelector('.ts-note')?.toggleAttribute('hidden', !locked);
        g.querySelectorAll('input').forEach(i => { i.disabled = locked; });
        g.querySelectorAll('.ts-row, .ts-flag').forEach(r => r.classList.toggle('ts-disabled', locked));
    });
}

function renderTraits() {
    const tile = $id('ts-traits-wrap');
    if (!tile) return;
    const groupsEl = tile.querySelector('.ts-groups');
    if (!draft) {
        tile.hidden = true;
        return;
    }
    tile.hidden = false;
    groupsEl.innerHTML = GROUPS.filter(g => !g.shared).map(g => groupHtml(g, draft, g.adult && !draftAdult())).join('');
    updateCount();
}

function renderEditor() {
    loadDraft();
    if (!ensureAgeTile() || !ensureTraitsTile()) return false;
    const age = $id('ts_age');
    $id('ts-age-wrap').hidden = !draft;
    if (age) age.value = draft?.age ?? '';
    const pre = $id('ts_preface');
    if (pre) pre.value = draft?.preface ?? '';
    renderTraits();
    return true;
}

function saveDraft() {
    const c = ctx();
    const ch = c.characters.find(x => x.avatar === draftAvatar);
    if (!ch || !draft) return;
    Object.assign(getState(ch, true), structuredClone(draft));
    commit();
}

// ---------- Shared scene parameters in the group editor ----------
function renderGroupTile() {
    // There are no shared scene parameters at the moment, so the group editor tile is hidden
    if (!GROUPS.some(g => g.shared)) { $id('ts-scene-wrap')?.remove(); return; }
    const block = $id('rm_group_chats_block');
    if (!block) return;
    let tile = $id('ts-scene-wrap');
    if (!tile) {
        tile = document.createElement('div');
        tile.id = 'ts-scene-wrap';
        tile.className = 'nlui-extra-field ts-accordion';
        tile.innerHTML = `<button type="button" class="ts-acc-head"><i class="fa-solid fa-sliders"></i><span>${t('Параметры сцены')}</span><i class="fa-solid fa-chevron-down ts-acc-chev"></i></button>
            <div class="ts-acc-body"><small class="nlui-extra-hint">${t('Общие для всех персонажей чата. Сохраняются сразу.')}</small><div class="ts-groups"></div></div>`;
        const bar = block.querySelector(':scope > .nlui-edit-bar');
        bar ? block.insertBefore(tile, bar) : block.append(tile);
        tile.querySelector('.ts-acc-head').addEventListener('click', () => tile.classList.toggle('open'));
        bindInputs(tile, sharedState);
    }
    tile.querySelector('.ts-groups').innerHTML = GROUPS.filter(g => g.shared).map(g => groupHtml(g, sharedState(), g.adult && !allAdult())).join('');
}

// ---------- Fields for Lume Request: age and parameters ----------
function traitCatalog(adult) {
    const lines = [];
    for (const g of GROUPS.filter(x => !x.shared && (!x.adult || adult))) {
        for (const [id, label, flag] of groupItems(g)) {
            lines.push(`- ${id}: ${g.title} / ${label} (0–${MAX_VALUE})`);
            if (flag) lines.push(`- flag ${flag.id}: ${flag.label} (true/false)`);
        }
        for (const s of g.sections ?? []) for (const f of s.floats ?? []) lines.push(`- float ${f.id}: ${s.title} / ${f.label} (${f.min}–${f.max}, ${t('обычно')} ${f.base})`);
    }
    return lines.join('\n');
}

// Set age and parameters from the model reply (through the fields, so the draft and Reset follow them).
function applyTraits(data, { reset = false, forceAge = false } = {}) {
    if (!draft) return 0;
    if ((forceAge || !draft.age) && Number(data.age) > 0) {
        draft.age = Math.round(Number(data.age));
        $id('ts_age').value = String(draft.age);
        $id('ts_age').dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (reset) {
        const fire = (el) => el.dispatchEvent(new Event('input', { bubbles: true }));
        // Parameters locked in Request keep their values
        const keep = (el, attr) => reqLocked.has(el.getAttribute(attr));
        document.querySelectorAll('#ts-traits-wrap [data-trait]').forEach((el) => { if (keep(el, 'data-trait')) return; el.value = '0'; fire(el); });
        document.querySelectorAll('#ts-traits-wrap [data-flag]').forEach((el) => { if (keep(el, 'data-flag')) return; el.checked = false; fire(el); });
        document.querySelectorAll('#ts-traits-wrap [data-float]').forEach((el) => { if (keep(el, 'data-float')) return; el.value = el.min || '1'; fire(el); });
    }
    const adult = draftAdult();
    const allowed = new Map();
    for (const g of GROUPS.filter(x => !x.shared && (!x.adult || adult))) for (const [id, , flag] of groupItems(g)) { allowed.set(id, 'v'); if (flag) allowed.set(flag.id, 'f'); }
    const floats = GROUPS.filter(x => !x.shared && (!x.adult || adult)).flatMap(g => g.sections ?? []).flatMap(s => s.floats ?? []);
    let n = 0;
    for (const [id, v] of Object.entries(data.values ?? {})) {
        if (allowed.get(id) !== 'v') continue;
        const el = $id(`ts_v_${id}`);
        if (!el) continue;
        el.value = String(Math.max(0, Math.min(MAX_VALUE, Math.round(Number(v) || 0))));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        n++;
    }
    for (const [id, v] of Object.entries(data.flags ?? {})) {
        const el = allowed.get(id) === 'f' && $id(`ts_f_${id}`);
        if (!el) continue;
        el.checked = !!v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    for (const f of floats) {
        const v = data.floats?.[f.id];
        const el = $id(`ts_fl_${f.id}`);
        if (v === undefined || !el) continue;
        el.value = String(Math.min(f.max, Math.max(f.min, Number(v) || f.base)));
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return n;
}

/** Current age and non-zero parameters, as context for an edit. */
function currentTraits() {
    if (!draft) return null;
    const values = Object.fromEntries(Object.entries(draft.values || {}).filter(([, v]) => v > 0));
    const flags = Object.fromEntries(Object.entries(draft.flags || {}).filter(([, v]) => v));
    return { age: draft.age ?? null, values, flags, floats: draft.floats || {} };
}

// ---------- Locks in Request: single parameters or a whole category stay as they are ----------
// Request passes the chosen lock ids (lockGroups ids) before every run; a category id expands to its parameters.
let reqLocked = new Set();
function lockGroups() {
    const groups = [{ id: 'g:age', label: t('Возраст'), items: [{ id: 'age', label: t('Возраст') }] }];
    for (const g of GROUPS.filter(x => !x.shared)) {
        const items = [];
        for (const [id, label, flag] of groupItems(g)) { items.push({ id, label }); if (flag) items.push({ id: flag.id, label: flag.label }); }
        for (const sec of g.sections ?? []) for (const f of sec.floats ?? []) items.push({ id: f.id, label: f.label });
        groups.push({ id: `g:${g.title}`, label: g.title, items });
    }
    return groups;
}
function setLocks(ids) {
    reqLocked = new Set();
    for (const g of lockGroups()) {
        const whole = ids.has(g.id);
        for (const it of g.items) if (whole || ids.has(it.id)) reqLocked.add(it.id);
    }
}
const stripLocked = (v) => {
    if (!v) return v;
    const out = { age: reqLocked.has('age') ? undefined : v.age, values: {}, flags: {}, floats: {} };
    for (const k of ['values', 'flags', 'floats']) for (const [id, x] of Object.entries(v[k] ?? {})) if (!reqLocked.has(id)) out[k][id] = x;
    return out;
};

const TRAITS_PROVIDER = {
    key: 'traits',
    label: t('Возраст и параметры'),
    available: () => { syncDraft(); return !!draft; },
    current: () => currentTraits(),
    rule: () => {
        const NL = String.fromCharCode(10);
        return `- age: number, or null if not applicable.
- values / flags / floats: character parameters. Absolute scale 0–${MAX_VALUE}: 0 = not set, 5 = average person, 12 = pronounced, 25 = human limit, above = superhuman. Emotions are the base state. Groups marked 18+ (${GROUPS.filter(g => g.adult && !g.shared).map(g => g.title).join(', ')}) only if the character is ${MIN_ADULT_AGE} or older.
  Parameters (id: group / label):
${traitCatalog(true).split(NL).map(l => '  ' + l).join(NL)}${reqLocked.size ? `
  Locked by the user, leave them exactly as they are and do not return them: ${[...reqLocked].join(', ')}.` : ''}`;
    },
    lockGroups,
    setLocks,
    shape: '"age": null, "values": {"id": 0}, "flags": {"id": true}, "floats": {"id": 1}',
    naming: '- «Возраст» → age; «Параметры» or slider names → values / flags / floats',
    reasonKeys: '"age", or a parameter id',
    normalize: (data) => ('values' in data || 'age' in data || 'flags' in data || 'floats' in data)
        ? stripLocked({ age: data.age, values: data.values ?? {}, flags: data.flags ?? {}, floats: data.floats ?? {} }) : null,
    apply: (v, { reset = false } = {}) => {
        const n = applyTraits(v, { reset, forceAge: true });
        if (!n && !(Number(v.age) > 0)) return null;
        $id('ts-traits-wrap')?.classList.add('open');
        return t('Возраст и параметры');
    },
    proposalItems: (tx, reasons) => {
        const items = [];
        if (!draft) return items;
        const labels = new Map();
        for (const g of GROUPS.filter(x => !x.shared)) {
            for (const [id, label, flag] of groupItems(g)) { labels.set(id, `${g.title}: ${label}`); if (flag) labels.set(flag.id, `${g.title}: ${flag.label}`); }
            for (const s of g.sections ?? []) for (const f of s.floats ?? []) labels.set(f.id, `${g.title}: ${f.label}`);
        }
        if (Number(tx.age) > 0 && Math.round(Number(tx.age)) !== Number(draft.age)) {
            items.push({ kind: 'age', key: 'age', label: t('Возраст'), reason: reasons.age, short: `${draft.age ?? t('не указан')} → ${Math.round(Number(tx.age))}`, value: Math.round(Number(tx.age)) });
        }
        for (const [id, v] of Object.entries(tx.values)) {
            const nv = Math.max(0, Math.min(MAX_VALUE, Math.round(Number(v) || 0)));
            if (!labels.has(id) || nv === (draft.values[id] ?? 0)) continue;
            items.push({ kind: 'value', key: id, label: labels.get(id), reason: reasons[id], short: `${draft.values[id] ?? 0} → ${nv}`, value: nv });
        }
        for (const [id, v] of Object.entries(tx.flags)) {
            if (!labels.has(id) || !!v === !!draft.flags[id]) continue;
            items.push({ kind: 'flag', key: id, label: labels.get(id), reason: reasons[id], short: v ? t('выкл → вкл') : t('вкл → выкл'), value: !!v });
        }
        for (const [id, v] of Object.entries(tx.floats)) {
            if (!labels.has(id) || Number(v) === Number(draft.floats[id] ?? 1)) continue;
            items.push({ kind: 'float', key: id, label: labels.get(id), reason: reasons[id], short: `${draft.floats[id] ?? 1} → ${v}`, value: Number(v) });
        }
        return items;
    },
    fromItems: (items) => {
        const tr = { values: {}, flags: {}, floats: {} };
        for (const it of items) {
            if (it.kind === 'age') tr.age = it.value;
            else if (it.kind === 'value') tr.values[it.key] = it.value;
            else if (it.kind === 'flag') tr.flags[it.key] = it.value;
            else tr.floats[it.key] = it.value;
        }
        return tr;
    },
};

function commit() {
    updatePrompt();
    ctx().saveSettingsDebounced();
}

jQuery(() => {
    (globalThis.nluiRegisterRequestProvider ?? (() => { }))(TRAITS_PROVIDER);
    const { eventSource, eventTypes } = ctx();
    // The NSFW section was removed: clear saved shared values
    const shared = root().shared;
    if (shared && (shared.values?.stronge_nsfw !== undefined || shared.values?.erotic !== undefined)) {
        delete shared.values.stronge_nsfw;
        delete shared.values.erotic;
        ctx().saveSettingsDebounced();
    }
    const refresh = () => { renderEditor(); renderGroupTile(); };
    // The name tile is created by the UI: wait for it to appear
    let tries = 0;
    const boot = () => { if (!renderEditor() && tries++ < 40) setTimeout(boot, 250); else renderGroupTile(); };
    boot();
    eventSource.on(eventTypes.CHAT_CHANGED, () => { refresh(); updatePrompt(); });
    eventSource.on(eventTypes.CHARACTER_PAGE_LOADED, refresh);
    eventSource.on(eventTypes.GROUP_UPDATED, renderGroupTile);
    eventSource.on('nlui_saved', saveDraft);
    // A new character: empty parameters each time; Create hands them to the new file
    $(document).on('click', '#rm_button_create', () => { newDraft = null; draft = null; setTimeout(renderEditor, 300); });
    document.addEventListener('click', (e) => { if (e.target.closest?.('#create_button')) adoptNewDraft(); }, true);
    // Renaming changes the avatar file name: parameters move with the character
    eventSource.on(eventTypes.CHARACTER_RENAMED, (oldAvatar, newAvatar) => {
        const all = root().characters;
        if (!oldAvatar || !newAvatar || oldAvatar === newAvatar || !all[oldAvatar]) return;
        // No file had the new name before the rename: a record under it, if any, is left over from an old character
        all[newAvatar] = all[oldAvatar];
        delete all[oldAvatar];
        if (draftAvatar === oldAvatar) draftAvatar = newAvatar;
        commit();
    });
    // Group membership may have changed (a member was muted or added): recompute before every reply.
    eventSource.on(eventTypes.GENERATION_STARTED, updatePrompt);
    updatePrompt();
});
