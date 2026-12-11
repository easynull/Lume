// Request: the model writes or edits a character in the editor. A built-in Lume feature.
// Extensions add their own fields via registerRequestProvider (see below).
import { t } from './i18n.js';
import { enhanceChoices } from './choice.js';
const $ = window.jQuery;
const ctx = () => SillyTavern.getContext();
const $id = (s) => document.getElementById(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function editorCharacter() {
    const c = ctx();
    if (c.characterId === undefined || c.characterId === null) return null;
    if ($('#create_button').attr('value') === 'Create') return null;
    return c.characters[c.characterId] ?? null;
}

function extractJson(text) {
    const s = String(text ?? '');
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error(t('нет JSON в ответе'));
    return JSON.parse(s.slice(start, end + 1));
}

/**
 * Extra field provider:
 * { key, label, available(), current(), rule(), shape, naming, reasonKeys,
 *   normalize(data) → value|null, apply(value, {reset}) → label|null,
 *   proposalItems(value, reasons) → [{kind:'age'|'value'|'flag'|'float', key, label, reason, short, value}],
 *   fromItems(items) → value }
 */
const PROVIDERS = [];
export function registerRequestProvider(p) {
    const i = PROVIDERS.findIndex(x => x.key === p.key);
    if (i >= 0) PROVIDERS.splice(i, 1, p); else PROVIDERS.push(p);
}
globalThis.nluiRegisterRequestProvider = registerRequestProvider;

export function initRequest() {
    ensureRequestButton();
    const { eventSource, event_types } = ctx();
    eventSource.on(event_types.ONLINE_STATUS_CHANGED, syncRequestButton);
    eventSource.on(event_types.CHARACTER_PAGE_LOADED, syncRequestButton);
}

/**
 * "New character" starts with a choice, before the editor opens: written by the model through the Request, or by hand.
 * openEditor opens the empty character editor (the Request fills it, so it opens under the Request too).
 */
export function openCreateChoice(openEditor) {
    if ($id('ts-create-choice')) return;
    const online = apiOnline();
    const w = document.createElement('div');
    w.id = 'ts-create-choice';
    w.className = 'nlui-modal';
    w.innerHTML = `
        <div class="nlui-modal-box ts-choice-box">
            <div class="nlui-modal-head"><span>${t('Новый персонаж')}</span>
                <button type="button" class="nlui-btn nlui-round" data-act="cancel" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="nlui-modal-body">
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Как создать')}</div>
                    <small class="nlui-extra-hint">${online ? t('Запрос можно открыть и позже — кнопкой в редакторе') : t('Запрос недоступен: нет подключения к API')}</small>
                    <div class="ts-cards">
                        <button type="button" data-act="request" ${online ? '' : 'disabled'}><i class="fa-solid fa-wand-magic-sparkles"></i><b>${t('Запрос')}</b><small>${t('Нейросеть напишет по описанию')}</small></button>
                        <button type="button" data-act="manual"><i class="fa-solid fa-pen"></i><b>${t('Вручную')}</b><small>${t('Заполнить поля самому')}</small></button>
                    </div>
                </div>
            </div>
        </div>`;
    document.body.append(w);
    requestAnimationFrame(() => w.classList.add('open'));
    const close = () => { w.classList.remove('open'); setTimeout(() => w.remove(), 200); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    w.addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (e.target === w || act === 'cancel') { close(); return; } // changed one's mind: nothing opens
        if (act === 'manual') { close(); openEditor(); }
        if (act === 'request') {
            close();
            openEditor();
            // The Request works on the empty editor: wait until it is on screen
            let tries = 0;
            const wait = () => { if ($('#rm_ch_create_block').is(':visible') || tries++ > 30) openRequest(); else setTimeout(wait, 100); };
            setTimeout(wait, 150);
        }
    });
}

function ensureRequestButton() {
    const row = document.querySelector('#avatar_controls .form_create_bottom_buttons_block');
    if (!row || $id('nlui_request')) return;
    const b = document.createElement('div');
    b.id = 'nlui_request';
    b.className = 'menu_button fa-solid fa-wand-magic-sparkles interactable';
    b.title = t('Запрос: нейросеть заполнит персонажа');
    b.tabIndex = 0;
    b.setAttribute('role', 'button');
    b.addEventListener('click', () => { if (apiOnline()) openRequest(); });
    row.prepend(b);
    syncRequestButton();
}

const apiOnline = () => { const s = ctx().onlineStatus; return !!s && s !== 'no_connection'; };
/** Without a model connection the button is disabled. */
function syncRequestButton() {
    const b = $id('nlui_request');
    if (!b) return;
    const on = apiOnline();
    b.classList.toggle('nlui-disabled', !on);
    b.setAttribute('aria-disabled', String(!on));
    b.tabIndex = on ? 0 : -1;
    if (!on && document.activeElement === b) b.blur();
    b.title = on ? t('Запрос: нейросеть заполнит персонажа') : t('Запрос недоступен: нет подключения к API');
}

/** Where to take the avatar from: a new (unsaved) one from the preview, or the character file. */
function avatarSource() {
    const prev = String($('#avatar_load_preview').attr('src') || '');
    // A letter picture (no avatar of its own, see avatar-display.js) is not an avatar
    if (prev.startsWith('data:') && !prev.startsWith('data:image/svg+xml')) return prev;
    const ch = editorCharacter();
    if (ch?.avatar && ch.avatar !== 'none' && !globalThis.nluiIsStockAvatar?.('avatar', ch.avatar)) return `/characters/${encodeURIComponent(ch.avatar)}`;
    return null;
}

// Avatar quality for the model: original size, standard or smaller (fewer tokens)
const IMG_Q_KEY = 'nlui_req_img_q';
const IMG_SIZES = { orig: Infinity, std: 1024, small: 512 };
const imgQuality = () => (localStorage.getItem(IMG_Q_KEY) in IMG_SIZES ? localStorage.getItem(IMG_Q_KEY) : 'std');

/** Image → JPEG data URL, at most `max` px on the long side. */
function toDataUrl(src, max = IMG_SIZES[imgQuality()]) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
            const cv = document.createElement('canvas');
            cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
            cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
            resolve(cv.toDataURL('image/jpeg', 0.9));
        };
        img.onerror = () => reject(new Error(t('не удалось загрузить аватарку')));
        img.src = src;
    });
}

async function visionSupported() {
    try { return (await import('/scripts/openai.js')).isImageInliningSupported(); } catch { return false; }
}

// Fields Request can fill. key: the key in the JSON reply.
const REQ_FIELDS = [
    { key: 'name', label: t('Имя'), sel: '#character_name_pole' },
    { key: 'description', label: t('Личность'), sel: '#description_textarea' },
    { key: 'greetings', label: t('Приветствия') },
    { key: 'scenario', label: t('Сценарий'), sel: '#scenario_pole' },
    { key: 'mes_example', label: t('Примеры диалогов'), sel: '#mes_example_textarea' },
    { key: 'creator_notes', label: t('Описание карточки'), sel: '#creator_notes_textarea' },
];
/** Extra fields from extensions (e.g. character parameters) that are available now. */
const providers = () => PROVIDERS.filter(p => { try { return p.available(); } catch { return false; } });
const allFields = () => [...REQ_FIELDS, ...providers().map(p => ({ key: p.key, label: p.label, provider: p }))];
const LOCKS_KEY = 'ts_request_locks';

const fieldVal = (sel) => String($(sel).val() ?? '');
const currentGreetings = () => [fieldVal('#firstmessage_textarea'), ...(globalThis.nluiGetGreetings?.() ?? [])].filter(g => g.trim());
// Macros both ways: ST would substitute {{char}} in the request itself, so the model gets %CHAR%/%USER%
const toModel = (v) => String(v ?? '').replace(/\{\{char\}\}/gi, '%CHAR%').replace(/\{\{user\}\}/gi, '%USER%');
const fromModel = (v) => String(v ?? '').replace(/%CHAR%/g, '{{char}}').replace(/%USER%/g, '{{user}}').trim();

const SYS_KEY = 'ts_request_sys';
/** Enabled system prompts of the current preset (Chat Completion: from the prompt manager, otherwise the system prompt). */
async function presetPrompts() {
    const c = ctx();
    try {
        if (c.mainApi === 'openai') {
            const { promptManager } = await import('/scripts/openai.js');
            if (!promptManager?.activeCharacter) return [];
            return promptManager.getPromptsForCharacter(promptManager.activeCharacter, true)
                .filter(p => !p.marker && p.role !== 'assistant' && String(p.content ?? '').trim())
                .map(p => ({ name: String(p.name || p.identifier), content: String(p.content) }));
        }
        const sp = c.powerUserSettings?.sysprompt;
        const out = [];
        if (sp?.enabled && String(sp.content ?? '').trim()) out.push({ name: sp.name || t('Системный промт'), content: String(sp.content) });
        if (sp?.enabled && String(sp.post_history ?? '').trim()) out.push({ name: 'Post-History Instructions', content: String(sp.post_history) });
        return out;
    } catch (err) {
        console.warn(t('[Параметры персонажа] системные промты'), err);
        return [];
    }
}

async function openRequest() {
    $id('ts-request')?.remove();
    let src = avatarSource();
    const vision = await visionSupported();
    let canImg = !!src && vision;
    const imgHintFor = () => (!src ? t('У персонажа нет аватарки') : !vision ? t('Текущая модель не читает изображения (или в настройках API выключена отправка картинок)') : t('Внешность и настроение с картинки войдут в контекст'));
    const imgHint = imgHintFor();
    const langLabel = globalThis.nluiLang?.langLabel?.() || t('Русский');
    const sysList = await presetPrompts();
    const sysHint = sysList.length
        ? `${t('Включённые в пресете:')} ${sysList.map(p => p.name).slice(0, 5).join(', ')}${sysList.length > 5 ? ` ${t('и ещё')} ${sysList.length - 5}` : ''}`
        : t('В текущем пресете нет включённых системных промтов');
    const hasContent = !!(fieldVal('#description_textarea').trim() || fieldVal('#firstmessage_textarea').trim());
    const fields = allFields();
    let locks = new Set();
    try { locks = new Set(JSON.parse(localStorage.getItem(LOCKS_KEY) || '[]')); } catch { /* empty */ }

    const w = document.createElement('div');
    w.id = 'ts-request';
    w.className = 'nlui-modal';
    w.innerHTML = `
        <div class="nlui-modal-box nlui-editor-box ts-req-box">
            <div class="nlui-modal-head"><span><i class="fa-solid fa-wand-magic-sparkles"></i> ${t('Запрос')}</span>
                <button type="button" class="nlui-btn nlui-round" data-act="close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="nlui-modal-body"><div class="ts-step1">
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Режим')}</div>
                    <small class="nlui-extra-hint ts-mode-hint"></small>
                    <div class="ts-mode ts-cards">
                        <button type="button" data-mode="new"><i class="fa-solid fa-user-plus"></i><b>${t('Новый персонаж')}</b><small>${t('Написать с нуля')}</small></button>
                        <button type="button" data-mode="edit" ${hasContent ? '' : t('disabled title="Поля пока пустые — править нечего"')}><i class="fa-solid fa-pen"></i><b>${t('Правка')}</b><small>${t('Изменить текущего')}</small></button>
                    </div>
                </div>
                <div class="nlui-tile ts-new-only ts-av-tile">
                    <div class="nlui-field-title">${t('Аватар')}</div>
                    <small class="nlui-extra-hint">${t('Нейросеть опишет внешность по этой картинке. Она же станет аватаркой персонажа')}</small>
                    <button type="button" class="ts-av-pick" data-act="avatar" title="${t('Сменить аватарку')}">
                        <img class="ts-av-img" src="${esc(src || '/img/ai4.png')}" alt=""><span><i class="fa-solid fa-camera"></i></span>
                    </button>
                </div>
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Запрос')}</div>
                    <small class="nlui-extra-hint">${t('Что нужно сделать. Своими словами')}</small>
                    <textarea class="nlui-tile-input ts-request-text" rows="5"></textarea>
                </div>
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Не трогать')}</div>
                    <small class="nlui-extra-hint">${t('Эти поля нейросеть не изменит')}</small>
                    <div class="ts-locks">${fields.map(f => `<button type="button" class="ts-lock ${locks.has(f.key) ? 'on' : ''}" data-key="${f.key}"><i class="fa-solid fa-lock"></i> ${esc(f.label)}</button>`).join('')}</div>
                </div>
                <div class="nlui-tile ts-new-only">
                    <div class="nlui-field-title">${t('Приветствия')}</div>
                    <small class="nlui-extra-hint">${t('Сколько вариантов начала чата. Настроение — по желанию')}</small>
                    <label class="nlui-us-row ts-greet-count-row"><span>${t('Количество')}</span><input type="number" class="nlui-tile-input nlui-num ts-greet-count" min="1" max="10" step="1" value="1"></label>
                    <div class="ts-greet-moods"></div>
                    <label class="nlui-us-row"><span>${t('На языке персонажей')}<small class="nlui-us-sub">${esc(langLabel)}. ${t('Иначе на английском, как остальные поля')}</small></span>
                        <input type="checkbox" class="nlui-switch" data-native checked></label>
                </div>
                <div class="nlui-tile">
                    <div class="nlui-field-title">${t('Учитывать')}</div>
                    <label class="nlui-us-row ${sysList.length ? '' : 'ts-off'}"><span>${t('Мои системные промты')}<small class="nlui-us-sub">${esc(sysHint)}</small></span>
                        <input type="checkbox" class="nlui-switch" data-sys ${sysList.length ? '' : 'disabled'} ${sysList.length && localStorage.getItem(SYS_KEY) !== '0' ? 'checked' : ''}></label>
                    <label class="nlui-us-row ts-img-row ${canImg ? '' : 'ts-off'}"><span>${t('Аватарку')}<small class="nlui-us-sub ts-img-hint">${esc(imgHint)}</small></span>
                        <input type="checkbox" class="nlui-switch" data-img ${canImg ? 'checked' : 'disabled'}></label>
                    <div class="nlui-us-row nlui-us-segrow ts-img-q ${canImg ? '' : 'ts-off'}"><span>${t('Качество аватарки')}<small class="nlui-us-sub">${t('Выше качество — точнее внешность, но больше токенов')}</small></span>
                        <div class="nlui-seg" data-choice="${IMG_Q_KEY}">${[['orig', t('Исходное')], ['std', t('Стандартное')], ['small', t('Меньше')]].map(([v, l]) => `<button type="button" data-v="${v}" class="${imgQuality() === v ? 'on' : ''}" ${canImg ? '' : 'disabled'}>${l}</button>`).join('')}</div></div>
                </div>
                ${providers().filter(p => p.lockGroups).map(p => `<div class="nlui-tile ts-plocks" data-provider="${p.key}">
                    <div class="nlui-field-title">${esc(p.label)}: ${t('не трогать')}</div>
                    <small class="nlui-extra-hint">${t('Отмеченное нейросеть оставит как есть. Название категории — вся категория целиком')}</small>
                    ${p.lockGroups().map(g => `<div class="ts-lock-group">
                        <button type="button" class="ts-lock ts-lock-cat ${locks.has(`${p.key}:${g.id}`) ? 'on' : ''}" data-key="${esc(`${p.key}:${g.id}`)}"><i class="fa-solid fa-lock"></i> ${esc(g.label)}</button>
                        ${g.items.length > 1 ? g.items.map(it => `<button type="button" class="ts-lock ${locks.has(`${p.key}:${it.id}`) ? 'on' : ''}" data-key="${esc(`${p.key}:${it.id}`)}"><i class="fa-solid fa-lock"></i> ${esc(it.label)}</button>`).join('') : ''}
                    </div>`).join('')}
                </div>`).join('')}
            </div><div class="ts-step2" hidden></div></div>
            <div class="nlui-modal-foot">
                <button type="button" class="nlui-pill ts-s1" data-act="close">${t('Отмена')}</button>
                <button type="button" class="nlui-pill nlui-pill-accent ts-s1" data-act="go"><i class="fa-solid fa-wand-magic-sparkles"></i> <span>${t('Заполнить')}</span></button>
                <button type="button" class="nlui-pill ts-s2" data-act="back" style="display:none"><i class="fa-solid fa-arrow-left"></i> ${t('Назад')}</button>
                <button type="button" class="nlui-pill ts-s2" data-act="refine" style="display:none"><i class="fa-solid fa-rotate"></i> <span>${t('Доработать')}</span></button>
                <button type="button" class="nlui-pill nlui-pill-accent ts-s2" data-act="apply" style="display:none"><i class="fa-solid fa-check"></i> <span>${t('Применить')}</span></button>
            </div>
        </div>`;
    document.body.append(w);
    enhanceChoices(w); // avatar quality: a dropdown, like the other settings
    requestAnimationFrame(() => w.classList.add('open'));
    const ta = w.querySelector('.ts-request-text');

    // Avatar tile: uploads through the editor's own avatar picker (crop included), so the picture
    // becomes the character's avatar; the Request reads whatever the editor shows now
    const avImg = w.querySelector('.ts-av-img');
    const imgBox = w.querySelector('[data-img]');
    const refreshAvatar = () => {
        const had = canImg;
        src = avatarSource();
        canImg = !!src && vision;
        avImg.setAttribute('src', src || '/img/ai4.png');
        w.querySelector('.ts-img-hint').textContent = imgHintFor();
        w.querySelector('.ts-img-row').classList.toggle('ts-off', !canImg);
        w.querySelector('.ts-img-q').classList.toggle('ts-off', !canImg);
        imgBox.disabled = !canImg;
        if (!canImg) imgBox.checked = false;
        else if (!had) imgBox.checked = true; // a picture just appeared: it is read by default
        w.querySelectorAll('.ts-img-q [data-v]').forEach(b => { b.disabled = !canImg; });
        w.querySelector('.ts-img-q .nlui-choice')?.toggleAttribute('disabled', !canImg);
    };
    const preview = $id('avatar_load_preview');
    const avWatch = preview ? new MutationObserver(refreshAvatar) : null;
    avWatch?.observe(preview, { attributes: true, attributeFilter: ['src'] });
    new MutationObserver(() => { if (!w.isConnected) avWatch?.disconnect(); }).observe(document.body, { childList: true });
    w.querySelector('[data-act="avatar"]').addEventListener('click', () => $id('add_avatar_button')?.click());
    setTimeout(() => ta.focus(), 50);

    let mode = 'new';
    const setMode = (m) => {
        mode = m;
        w.querySelectorAll('.ts-mode [data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
        w.querySelectorAll('.ts-new-only').forEach(el => { el.hidden = m !== 'new'; });
        w.querySelector('.ts-mode-hint').textContent = m === 'new'
            ? t('Нейросеть напишет персонажа с нуля')
            : t('Нейросеть предложит правки, вы подтвердите каждую');
        ta.placeholder = '';
        w.querySelector('[data-act="go"] span').textContent = m === 'new' ? t('Заполнить') : t('Предложить');
    };
    setMode(hasContent ? 'edit' : 'new');
    w.querySelector('.ts-mode').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b && !b.disabled) setMode(b.dataset.mode); });

    w.querySelector('[data-sys]').addEventListener('change', (e) => localStorage.setItem(SYS_KEY, e.target.checked ? '1' : '0'));
    w.querySelector('.ts-img-q .nlui-seg').addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (!b || b.disabled) return;
        localStorage.setItem(IMG_Q_KEY, b.dataset.v);
        b.parentElement.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b));
    });
    // A whole category locked: its parameters show as locked too
    const syncCats = () => w.querySelectorAll('.ts-lock-group').forEach((g) => {
        const cat = g.querySelector('.ts-lock-cat')?.classList.contains('on');
        g.querySelectorAll('.ts-lock:not(.ts-lock-cat)').forEach(b => b.classList.toggle('ts-implied', !!cat));
    });
    syncCats();
    w.querySelector('.ts-step1').addEventListener('click', (e) => {
        const b = e.target.closest('.ts-lock');
        if (!b) return;
        b.classList.toggle('on');
        b.classList.contains('on') ? locks.add(b.dataset.key) : locks.delete(b.dataset.key);
        localStorage.setItem(LOCKS_KEY, JSON.stringify([...locks]));
        syncCats();
    });

    const moodsEl = w.querySelector('.ts-greet-moods');
    const setCount = (n) => {
        const old = [...moodsEl.querySelectorAll('input')].map(i => i.value);
        moodsEl.innerHTML = Array.from({ length: n }, (_, i) => `<input class="nlui-tile-input" placeholder="${i ? `${t('Вариант')} ${i + 1}` : t('Основное')}: ${t('настроение')}">`).join('');
        moodsEl.querySelectorAll('input').forEach((el, i) => { el.value = old[i] ?? ''; });
    };
    setCount(1);
    const countEl = w.querySelector('.ts-greet-count');
    const readCount = () => Math.max(1, Math.min(10, Math.round(Number(countEl.value) || 1)));
    countEl.addEventListener('input', () => { if (countEl.value !== '') setCount(readCount()); });
    countEl.addEventListener('change', () => { countEl.value = String(readCount()); setCount(readCount()); });

    let busy = false;
    let proposal = null;
    const step2 = w.querySelector('.ts-step2');
    const showStep = (n) => {
        w.querySelector('.ts-step1').hidden = n !== 1;
        step2.hidden = n !== 2;
        w.querySelectorAll('.ts-s1').forEach(b => { b.style.display = n === 1 ? '' : 'none'; });
        w.querySelectorAll('.ts-s2').forEach(b => { b.style.display = n === 2 ? '' : 'none'; });
    };
    const updateApply = () => {
        const n = step2.querySelectorAll('.ts-change > .nlui-switch:checked').length;
        const b = w.querySelector('[data-act="apply"]');
        b.disabled = !n;
        b.querySelector('span').textContent = n ? `${t('Применить (')}${n})` : t('Применить');
    };
    let round = 0;
    const feedbacks = []; // all user remarks across refinement rounds
    const numKinds = new Set(['age', 'value', 'float']);
    const valueEditor = (it, i) => {
        if (it.kind === 'text') {
            return `<details class="ts-ch-text" ${String(it.text).length < 500 ? 'open' : ''}><summary>${t('Было и стало')}</summary>
                <div class="ts-ch-label">${t('Было')}</div><div class="ts-ch-old">${esc(it.old || '—')}</div>
                <div class="ts-ch-label">${t('Стало — можно править')}</div><textarea class="ts-ch-new ts-ch-edit" data-i="${i}" rows="${Math.min(12, Math.max(2, Math.ceil(String(it.text).length / 70)))}">${esc(it.text)}</textarea></details>`;
        }
        if (it.kind === 'greetings') {
            return `<details class="ts-ch-text"><summary>${t('Было и стало')}</summary>
                <div class="ts-ch-label">${t('Было')}</div><div class="ts-ch-old">${esc(it.old || '—')}</div>
                ${it.value.map((g, gi) => `<div class="ts-ch-label">${gi ? `${t('Вариант')} ${gi + 1}` : t('Основное')} — ${t('можно править')}</div>
                    <textarea class="ts-ch-new ts-ch-edit" data-i="${i}" data-gi="${gi}" rows="6">${esc(g)}</textarea>`).join('')}</details>`;
        }
        return '';
    };
    const shortHtml = (it, i) => {
        if (numKinds.has(it.kind)) {
            const was = String(it.short).split('→')[0].trim();
            return `<span class="ts-ch-val">${esc(was)} → <input type="number" class="ts-ch-num" data-i="${i}" value="${esc(it.value)}" ${it.kind === 'float' ? 'step="0.05"' : 'step="1"'}></span>`;
        }
        return it.short ? `<span class="ts-ch-val">${esc(it.short)}</span>` : '';
    };
    const renderProposal = () => {
        const p = proposal;
        round++;
        step2.innerHTML = `
            <div class="nlui-tile"><div class="nlui-field-title">${t('Мысль нейросети')}${round > 1 ? ` <span class="nlui-count">${t('вариант')} ${round}</span>` : ''}</div>
            <div class="ts-thought">${esc(p.thought || t('Нейросеть не объяснила ход мысли.'))}</div></div>
            <div class="nlui-tile"><div class="nlui-field-title">${t('Предлагаемые изменения')}</div>
            ${p.items.length ? t('<small class="nlui-extra-hint">Снимите галочку с лишнего, значения можно править.</small>') : ''}
            <div class="ts-changes">${p.items.map((it, i) => `
                <div class="ts-change">
                    <input type="checkbox" class="nlui-switch" data-i="${i}" ${it.accepted === false ? '' : 'checked'}>
                    <div class="ts-ch-body">
                        <div class="ts-ch-head"><b>${esc(it.label)}</b>${shortHtml(it, i)}</div>
                        <div class="ts-ch-reason">${esc(it.reason || t('Без объяснения.'))}</div>
                        ${valueEditor(it, i)}
                    </div>
                </div>`).join('') || t('<div class="nlui-empty">Нейросеть считает, что менять нечего.</div>')}</div></div>
            <div class="nlui-tile"><div class="nlui-field-title">${t('Доработка')}</div>
            <small class="nlui-extra-hint">${t('Что поправить в предложении')}</small>
            <textarea class="nlui-tile-input ts-feedback" rows="3"></textarea></div>`;
        step2.querySelectorAll('.ts-change > .nlui-switch').forEach(cb => cb.addEventListener('change', () => { p.items[Number(cb.dataset.i)].accepted = cb.checked; updateApply(); }));
        step2.querySelectorAll('.ts-ch-edit').forEach(ta2 => ta2.addEventListener('input', () => {
            const it = p.items[Number(ta2.dataset.i)];
            if (ta2.dataset.gi !== undefined) it.value[Number(ta2.dataset.gi)] = ta2.value; else it.text = ta2.value;
        }));
        step2.querySelectorAll('.ts-ch-num').forEach(inp => inp.addEventListener('input', () => {
            const it = p.items[Number(inp.dataset.i)];
            if (inp.value !== '') it.value = Number(inp.value);
        }));
        updateApply();
        showStep(2);
        step2.scrollTop = 0;
        w.querySelector('.nlui-modal-body').scrollTop = 0;
    };
    /** The proposal in a form the model understands: with the user's edits and unchecked items. */
    const serializeProposal = (p) => ({
        thought: p.thought,
        changes: p.items.map(it => ({
            field: it.key,
            accepted: it.accepted !== false,
            value: it.kind === 'text' ? toModel(it.text) : it.kind === 'greetings' ? it.value.map(toModel) : it.value,
            reason: it.reason || '',
        })),
    });
    const close = () => { if (busy) return; w.classList.remove('open'); setTimeout(() => w.remove(), 160); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    w.addEventListener('click', async (e) => {
        if (e.target === w) return close();
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'close') return close();
        if (act === 'back') { showStep(1); return; }
        if (act === 'apply' && proposal) {
            const picked = new Set([...step2.querySelectorAll('.ts-change > .nlui-switch:checked')].map(cb => Number(cb.dataset.i)));
            const changed = applyProposal(proposal, picked);
            close();
            if (changed.length) toastr.success(`${t('Изменено:')} ${changed.join(', ')}. ${t('Проверьте и сохраните.')}`);
            return;
        }
        if (act === 'refine' && proposal && !busy) {
            const fb = step2.querySelector('.ts-feedback').value.trim();
            if (!fb) { toastr.warning(t('Напишите, что поправить в предложении')); step2.querySelector('.ts-feedback').focus(); return; }
            const btn = e.target.closest('[data-act]');
            const html = btn.innerHTML;
            busy = true; btn.disabled = true; btn.innerHTML = t('<i class="fa-solid fa-spinner fa-spin"></i> Дорабатываю…');
            try {
                const image = w.querySelector('[data-img]').checked && src ? await toDataUrl(src) : null;
                feedbacks.push(fb);
                proposal = await fillFromRequest(ta.value.trim(), image, {
                    mode: 'edit', locks: new Set(locks), sys: w.querySelector('[data-sys]').checked ? sysList : [],
                    refine: { previous: serializeProposal(proposal), feedbacks: [...feedbacks] },
                });
                renderProposal();
            } catch (err) {
                feedbacks.pop();
                console.error(t('[Параметры персонажа] доработка'), err);
                toastr.error(String(err?.message || '').includes('JSON') ? t('Ответ нейросети оборвался или не похож на JSON — попробуйте ещё раз') : t('Не удалось получить ответ нейросети'));
            } finally {
                busy = false; btn.disabled = false; btn.innerHTML = html;
            }
            return;
        }
        if (act !== 'go' || busy) return;
        const request = ta.value.trim();
        if (!request) { toastr.warning(mode === 'new' ? t('Опишите, какой персонаж нужен') : t('Напишите, что изменить')); return; }
        const open = fields.filter(f => !locks.has(f.key));
        if (!open.length) { toastr.warning(t('Все поля отмечены «Не трогать» — менять нечего')); return; }
        const btn = e.target.closest('[data-act]');
        const html = btn.innerHTML;
        busy = true; btn.disabled = true; btn.innerHTML = t('<i class="fa-solid fa-spinner fa-spin"></i> Думаю…');
        try {
            const image = w.querySelector('[data-img]').checked && src ? await toDataUrl(src) : null;
            const moods = [...moodsEl.querySelectorAll('input')].map(i => i.value.trim());
            const changed = await fillFromRequest(request, image, {
                mode, locks: new Set(locks), moods, native: w.querySelector('[data-native]').checked,
                sys: w.querySelector('[data-sys]').checked ? sysList : [],
            });
            busy = false;
            if (mode === 'edit') { proposal = changed; round = 0; feedbacks.length = 0; btn.disabled = false; btn.innerHTML = html; renderProposal(); return; }
            close();
            if (changed.length) toastr.success(`${t('Изменено:')} ${changed.join(', ')}. ${t('Проверьте и сохраните.')}`);
            else toastr.info(t('Нейросеть решила, что менять нечего'));
        } catch (err) {
            console.error(t('[Параметры персонажа] запрос'), err);
            toastr.error(String(err?.message || '').includes('JSON') ? t('Ответ нейросети оборвался или не похож на JSON — попробуйте ещё раз') : t('Не удалось получить ответ нейросети'));
            busy = false; btn.disabled = false; btn.innerHTML = html;
        }
    });
}

/** How many tokens to allow for the reply, based on how much the model has to write. */
function responseBudget(mode, { count, native }) {
    const cyr = (s) => (s.match(/[А-яЁё]/g) || []).length;
    if (mode === 'new') {
        const perGreeting = native && (globalThis.nluiLang?.targetLang?.() || 'en') !== 'en' ? 800 : 500;
        return Math.min(12000, 2200 + count * perGreeting);
    }
    // Edit: the model may return any field in full, so budget for the current fields with headroom
    const text = [fieldVal('#description_textarea'), ...currentGreetings(), fieldVal('#scenario_pole'), fieldVal('#mes_example_textarea'), fieldVal('#creator_notes_textarea')].join('\n');
    const est = Math.round((text.length - cyr(text)) / 3.5 + cyr(text) / 2);
    return Math.min(12000, Math.max(2500, Math.round(est * 1.3) + 800));
}

async function fillFromRequest(request, image, { mode = 'new', locks = new Set(), moods = [''], native = false, sys = [], refine = null } = {}) {
    const P = providers();
    // Each provider gets its own locked parts ("traits:joy" → "joy")
    for (const p of P) p.setLocks?.(new Set([...locks].filter(k => k.startsWith(`${p.key}:`)).map(k => k.slice(p.key.length + 1))));
    const keys = allFields().map(f => f.key);
    const open = (key) => !locks.has(key) && keys.includes(key);
    const count = Math.max(1, moods.length);
    const chatLang = native ? (globalThis.nluiLang?.langName?.() || 'Russian') : 'English';
    const NL = String.fromCharCode(10);
    const uiLangName = globalThis.nluiLang?.langName?.(globalThis.nluiLang?.uiLang?.() || 'ru') || 'Russian';

    // Current character state: everything for an edit, only locked fields for a new one
    const cur = {
        name: fieldVal('#character_name_pole').trim(),
        description: fieldVal('#description_textarea'),
        greetings: currentGreetings(),
        scenario: fieldVal('#scenario_pole'),
        mes_example: fieldVal('#mes_example_textarea'),
        creator_notes: fieldVal('#creator_notes_textarea'),
    };
    const shown = {};
    for (const f of REQ_FIELDS) {
        if (mode === 'edit' || !open(f.key)) {
            const v = f.key === 'greetings' ? cur.greetings.map(toModel) : toModel(cur[f.key]);
            if (Array.isArray(v) ? v.length : String(v).trim()) shown[f.key] = v;
        }
    }
    for (const p of P) if (mode === 'edit' || !open(p.key)) shown[p.key] = p.current();

    const fieldRules = {
        name: '- name (English, Latin letters): the character\'s name only (no titles or quotes).',
        description: `- description (English): the main prompt, 200–400 words, in this exact layout (one block per line, keep the labels):
  %CHAR% is <one-sentence summary: who they are>.
  [Appearance]: <body, face, hair, eyes, clothing, notable details>
  [Personality]: <core traits, temperament, contradictions>
  [Speech]: <how they talk: tone, vocabulary, verbal habits>
  [Background]: <short history that shaped them>
  [Likes]: <comma-separated>
  [Dislikes]: <comma-separated>
  [Goals]: <what they want right now and in general>
  [Behavior with %USER%]: <how they treat %USER% at the start>`,
        greetings: mode === 'edit'
            ? `- greetings: array of opening messages, each 2–4 short paragraphs, third person present tense from %CHAR%'s side. Actions in *asterisks*, spoken lines in "quotes". Never write %USER%'s actions or words.`
            : `- greetings: array of exactly ${count} opening message${count > 1 ? 's' : ''} (${chatLang}), each 2–4 short paragraphs, third person present tense from %CHAR%'s side. Actions in *asterisks*, spoken lines in "quotes". Set the scene, end with something %USER% can react to. Never write %USER%'s actions or words.${count > 1 ? ' Each one is a different start of the story.' : ''}
${moods.map((m, i) => `  ${i + 1}. ${m ? `mood / situation: ${m}` : 'your choice (make it distinct from the others)'}`).join(NL)}`,
        scenario: '- scenario (English): 1–3 sentences, present tense: where and why %CHAR% and %USER% meet.',
        mes_example: `- mes_example: exactly two short example exchanges (${chatLang}) in this format:
  <START>
  %USER%: "..."
  %CHAR%: *action* "line" *action*
  <START>
  %USER%: "..."
  %CHAR%: ...`,
        creator_notes: '- creator_notes (English): 1–2 sentences for the character\'s card in a list (not part of the prompt).',
    };
    for (const p of P) fieldRules[p.key] = p.rule();
    const openKeys = keys.filter(open);
    const lockedKeys = keys.filter(k => !open(k));
    const jsonShape = '{' + openKeys.map(k => ({
        name: '"name": ""', description: '"description": ""', greetings: '"greetings": [""]', scenario: '"scenario": ""',
        mes_example: '"mes_example": ""', creator_notes: '"creator_notes": ""',
        ...Object.fromEntries(P.map(p => [p.key, p.shape])),
    })[k]).join(', ') + '}';

    let text;
    if (mode === 'new') {
        text = `Create a roleplay character card from the user's request.

Request: ${request}
${image ? '\nThe character\'s avatar is attached: take appearance, clothing, style and mood from it.\n' : ''}${Object.keys(shown).length ? `
These parts are fixed and already written — do not output them, but keep everything you write consistent with them:
${JSON.stringify(shown, null, 1)}
` : ''}
Never write the character's actual name inside texts: always %CHAR% for the character and %USER% for the person they talk to. Fields to write (anything not listed must not appear in the reply):
${openKeys.map(k => fieldRules[k]).join(NL)}

Reply with JSON only, no comments:
${jsonShape}`;
    } else {
        text = `You are editing an existing roleplay character card. Apply the user's instruction and nothing else.

Instruction: ${request}

How the user names the fields (the instruction and feedback use these names):
- «Имя» → name
- «Личность» → description (the main prompt)
- «Описание карточки» or «Описание» → creator_notes. IMPORTANT: this is NOT description. When the user says «описание карточки», they mean creator_notes only.
- «Приветствия» / «Приветствие» → greetings
- «Сценарий» → scenario
- «Примеры диалогов» → mes_example
${P.map(p => p.naming + NL).join('')}${image ? '\nThe character\'s avatar is attached for reference.\n' : ''}
Current card (%CHAR% = the character's name, %USER% = the person they talk to; "greetings"[0] is the main greeting, the rest are alternatives):
${JSON.stringify(shown, null, 1)}

Rules:
- Return ONLY the fields that the instruction requires to change. Omit every other field.
- A changed field is returned whole (for greetings: the whole array, in order, including unchanged items).
- For small or partial requests, edit minimally: keep the rest of that field's text word for word.
- In texts write %CHAR% and %USER%, never the actual names.
- Keep each field's current language and format unless the instruction asks otherwise. An empty field you fill is written in English, except greetings and mes_example, which follow the language of the existing greetings.
${lockedKeys.length ? `- Never return these locked fields: ${lockedKeys.join(', ')}.${NL}` : ''}- Allowed fields and their format, for reference:
${openKeys.map(k => fieldRules[k].replace(/ \(English\)| \(English, Latin letters\)/, '')).join(NL)}

${refine ? `Your previous proposal. The user may have edited its values by hand; "accepted": false means the user rejected that change:
${JSON.stringify(refine.previous, null, 1)}

User's feedback on your proposals (oldest first, the last one is the newest):
${refine.feedbacks.map((f, i) => `${i + 1}. ${f}`).join(NL)}

Make a revised proposal that follows the feedback. Keep the user's hand edits and rejections unless the feedback says otherwise. The revised proposal is relative to the CURRENT card above: list every change you now propose, including ones carried over from the previous proposal.

` : ''}First think, then decide. Reply with JSON only, no comments, keys in this order:
1. "thought": 2–5 sentences in ${uiLangName}: how you understood the instruction, what you will change and what you deliberately leave as is.
2. "reasons": an object with one short sentence in ${uiLangName} per change, explaining why exactly this new value. Keys: the changed field name (name, description, greetings, scenario, mes_example, creator_notes)${P.map(p => ', ' + p.reasonKeys).join('')}.
3. The changed fields themselves (include only changed keys), shaped like: ${jsonShape}`;
    }

    const content = image ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: image } }] : text;
    const raw = await ctx().generateRaw({
        prompt: [
            // The user's own system prompts: rules and style, while the task below sets the reply format
            ...(sys.length ? [{ role: 'system', content: `The user's own system instructions follow. Respect their content rules, tone and style preferences when writing the character. They do not change the task or the required JSON reply format.

${sys.map(p => `### ${p.name}
${p.content.trim()}`).join(String.fromCharCode(10, 10))}` }] : []),
            { role: 'user', content },
        ],
        systemPrompt: mode === 'new'
            ? 'You are an experienced roleplay character writer. You reply with strict JSON only.'
            : 'You are a careful editor of roleplay character cards. You change only what you are asked to and reply with strict JSON only.',
        responseLength: responseBudget(mode, { count, native }) + (mode === 'edit' ? 600 : 0) + (refine ? 800 : 0),
        trimNames: false,
    });
    const data = extractJson(raw);
    const result = normalizeResult(data, { open, cur });
    // The model sometimes writes more greetings than requested: keep exactly the selected count
    if (mode === 'new' && result.greetings) result.greetings = result.greetings.slice(0, count);
    if (mode === 'edit') return buildProposal(result, data, cur);
    return applyResult(result, { reset: true });
}

const TEXT_SEL = {
    name: '#character_name_pole', description: '#description_textarea', scenario: '#scenario_pole',
    mes_example: '#mes_example_textarea', creator_notes: '#creator_notes_textarea',
};

/** Model reply → ready values: only unlocked fields, macros restored, nothing empty or unchanged. */
function normalizeResult(data, { open, cur }) {
    // If the model still wrote the character's name into the text, restore the macro
    const names = [...new Set([cur.name, typeof data.name === 'string' ? data.name.trim() : ''].filter(n => n.length > 1))];
    const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const unname = (tx) => names.reduce((acc, n) => acc.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escRe(n)}(?![\\p{L}\\p{N}])`, 'gu'), '{{char}}'), tx);
    const out = { text: {}, greetings: null, ext: {} };
    for (const [key, sel] of Object.entries(TEXT_SEL)) {
        const v = data[key];
        if (!open(key) || typeof v !== 'string' || !v.trim()) continue;
        const nv = key === 'name' || key === 'creator_notes' ? fromModel(v) : unname(fromModel(v));
        if (nv !== fieldVal(sel)) out.text[key] = nv;
    }
    if (open('greetings') && (Array.isArray(data.greetings) || typeof data.first_mes === 'string')) {
        const list = (Array.isArray(data.greetings) ? data.greetings : [data.first_mes]).filter(g => typeof g === 'string' && g.trim()).map(g => unname(fromModel(g)));
        if (list.length && JSON.stringify(list) !== JSON.stringify(cur.greetings)) out.greetings = list;
    }
    for (const p of providers()) {
        if (!open(p.key)) continue;
        const v = p.normalize(data);
        if (v) out.ext[p.key] = v;
    }
    return out;
}

function applyResult(res, { reset = false } = {}) {
    const changed = [];
    for (const [key, v] of Object.entries(res.text)) {
        $(TEXT_SEL[key]).val(v).trigger('input');
        changed.push(REQ_FIELDS.find(f => f.key === key).label);
    }
    if (res.greetings) {
        $('#firstmessage_textarea').val(res.greetings[0]).trigger('input');
        globalThis.nluiSetGreetings?.(res.greetings.slice(1));
        changed.push(t('Приветствия'));
    }
    for (const [key, v] of Object.entries(res.ext || {})) {
        const label = PROVIDERS.find(p => p.key === key)?.apply(v, { reset });
        if (label) changed.push(label);
    }
    return changed;
}

/** Edit: a list of changes with reasons, applied only after confirmation. */
function buildProposal(res, data, cur) {
    const reasons = data.reasons && typeof data.reasons === 'object' ? data.reasons : {};
    const items = [];
    for (const [key, v] of Object.entries(res.text)) {
        items.push({ kind: 'text', key, label: REQ_FIELDS.find(f => f.key === key).label, reason: reasons[key], old: fieldVal(TEXT_SEL[key]), text: v,
            short: key === 'name' ? `${fieldVal(TEXT_SEL.name)} → ${v}` : '' });
    }
    if (res.greetings) {
        const fmt = (list) => list.map((g, i) => `${i ? `${t('Вариант')} ${i + 1}` : t('Основное')}:\n${g}`).join('\n\n');
        items.push({ kind: 'greetings', key: 'greetings', label: t('Приветствия'), reason: reasons.greetings, old: fmt(cur.greetings), text: fmt(res.greetings), value: res.greetings });
    }
    for (const [key, v] of Object.entries(res.ext || {})) {
        const p = PROVIDERS.find(x => x.key === key);
        if (p) items.push(...p.proposalItems(v, reasons).map(it => ({ ...it, provider: key })));
    }
    return { thought: typeof data.thought === 'string' ? data.thought.trim() : '', items };
}

function applyProposal(p, picked) {
    const res = { text: {}, greetings: null, ext: {} };
    const byProvider = {};
    p.items.forEach((it, i) => {
        if (!picked.has(i)) return;
        if (it.provider) (byProvider[it.provider] ??= []).push(it);
        else if (it.kind === 'text') res.text[it.key] = it.text;
        else if (it.kind === 'greetings') res.greetings = it.value;
    });
    for (const [key, items] of Object.entries(byProvider)) {
        const prov = PROVIDERS.find(x => x.key === key);
        if (prov) res.ext[key] = prov.fromItems(items);
    }
    return applyResult(res);
}
