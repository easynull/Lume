// Character language: names translated for display (the prompt keeps original names)
// and the language the model replies in.
import { getCurrentLocale } from '../i18n.js';

import { t } from './i18n.js';
import { power_user } from '../power-user.js';
const ctx = () => SillyTavern.getContext();
const KEY = 'nlui_char_lang';      // ui | orig | language code
const MAP_KEY = 'nlui_name_tr';    // { maps: { language code: { original: translation } } }
const REPLY_KEY = 'nlui_reply_lang'; // '1' | '0'

export const LANGS = [
    ['ui', t('Как интерфейс')], ['orig', t('Оригинал')], ['ru', t('Русский')], ['en', 'English'], ['uk', t('Українська')],
    ['de', 'Deutsch'], ['fr', 'Français'], ['es', 'Español'], ['ja', '日本語'], ['zh', '中文'],
];
const ENGLISH_NAMES = {
    ru: 'Russian', en: 'English', uk: 'Ukrainian', de: 'German', fr: 'French', es: 'Spanish', ja: 'Japanese', zh: 'Chinese',
    it: 'Italian', pt: 'Portuguese', ko: 'Korean', pl: 'Polish', tr: 'Turkish', nl: 'Dutch', vi: 'Vietnamese', ar: 'Arabic',
};

export const uiLang = () => String(getCurrentLocale() || 'en').split('-')[0];
export const langSetting = () => localStorage.getItem(KEY) || 'ui';
/** Language for names, replies and generated texts. "Original" keeps names but replies in the UI language. */
export const targetLang = () => { const v = langSetting(); return v === 'ui' || v === 'orig' ? uiLang() : v; };
export const langName = (code = targetLang()) => ENGLISH_NAMES[code] || code;
export const replyLangOn = () => localStorage.getItem(REPLY_KEY) !== '0';

let cache = null;
function store() {
    if (!cache) {
        try { cache = JSON.parse(localStorage.getItem(MAP_KEY) || 'null'); } catch { cache = null; }
        if (!cache || typeof cache.maps !== 'object') cache = { maps: {} };
        if (typeof cache.desc !== 'object' || !cache.desc) cache.desc = {};
    }
    return cache;
}
const currentMap = () => (langSetting() === 'orig' ? null : store().maps[targetLang()] || null);

/** Name to display in the UI. */
export function displayName(name) {
    if (!name) return name;
    return currentMap()?.[name] || name;
}
/** Card description (creator_notes) to display: the translation, if it was made for this same text. */
export function displayDesc(avatar, text) {
    if (!text || langSetting() === 'orig') return text;
    const e = store().desc[targetLang()]?.[avatar];
    return e && e.src === text ? e.tr : text;
}
export const translatedCount = () => Object.keys(currentMap() || {}).length;
export const langLabel = (code = targetLang()) => LANGS.find(([v]) => v === code)?.[1] || langName(code);

function allNames() {
    const c = ctx();
    const personas = Object.values(power_user.personas || {});
    return [...new Set([...c.characters.map(ch => ch.name), ...c.groups.map(g => g.name), ...personas].map(n => String(n || '').trim()).filter(Boolean))];
}

function extractJson(text) {
    const s = String(text ?? '');
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error(t('нет JSON в ответе'));
    return JSON.parse(s.slice(a, b + 1));
}

let running = null;
/**
 * Translate the names of all characters, groups and personas. Only the list of names is sent to the model.
 * missingOnly: translate just the names the map doesn't have yet (new or renamed), keep the rest, forget deleted ones.
 */
export function translateNames({ missingOnly = false } = {}) {
    if (running) return running;
    running = (async () => {
        if (langSetting() === 'orig') return 0;
        const all = allNames();
        const old = store().maps[targetLang()] || {};
        const names = missingOnly ? all.filter(n => !(n in old)) : all;
        if (!names.length) return 0;
        const lang = langName();
        const prompt = `Localize these roleplay character names for display to a ${lang}-speaking user.
Use the form a native ${lang} speaker would expect: the established official localization if the character is well known, otherwise a natural transliteration. Names already written in ${lang} stay unchanged. Do not add titles, explanations or quotes inside values.

Names (JSON array):
${JSON.stringify(names)}

Reply with a single JSON object only, mapping every original name to its ${lang} form: {"original": "localized"}`;
        const raw = await ctx().generateRaw({
            prompt: [{ role: 'user', content: prompt }],
            systemPrompt: 'You localize proper names. Reply with JSON only.',
            responseLength: Math.min(6000, 2000 + names.length * 40), // room for models that think first
            trimNames: false,
        });
        const data = extractJson(raw);
        const map = missingOnly ? Object.fromEntries(Object.entries(old).filter(([k]) => all.includes(k))) : {};
        for (const n of names) {
            const v = typeof data[n] === 'string' ? data[n].trim() : '';
            if (v && v.length <= 80) map[n] = v;
            else if (missingOnly) map[n] = n; // keep as is, so the same name isn't sent again and again
        }
        store().maps[targetLang()] = map;
        localStorage.setItem(MAP_KEY, JSON.stringify(cache));
        try { await translateDescriptions(); } catch (err) { console.error('[nl-ui] descriptions', err); }
        refreshNames();
        return Object.keys(map).length;
    })().finally(() => { running = null; });
    return running;
}

/** Translate card descriptions of characters, groups and personas (display only; never sent in the prompt). */
async function translateDescriptions() {
    const lang = langName();
    const code = targetLang();
    const descs = {};
    for (const ch of ctx().characters) {
        const raw = String(ch?.data?.creator_notes || ch?.creatorcomment || '').trim();
        if (raw) descs[ch.avatar] = raw.slice(0, 1500);
    }
    for (const g of ctx().groups) {
        const raw = String(g?.description || '').trim();
        if (raw) descs[`group:${g.id}`] = raw.slice(0, 1500);
    }
    for (const [id, d] of Object.entries(power_user.persona_descriptions || {})) {
        const raw = String(d?.title || '').trim();
        if (raw && power_user.personas?.[id] !== undefined) descs[`persona:${id}`] = raw.slice(0, 1500);
    }
    const keys = Object.keys(descs);
    const done = store().desc[code] || {};
    const todo = keys.filter(k => done[k]?.src !== descs[k]);
    if (!todo.length) return 0;
    const input = Object.fromEntries(todo.map(k => [k, descs[k]]));
    const prompt = `Translate these short card descriptions (characters, groups, user personas) into ${lang} for display to a ${lang}-speaking user. Keep the meaning, tone and any {{char}} / {{user}} macros. Texts already in ${lang} stay unchanged.

Input (JSON object, key: description):
${JSON.stringify(input, null, 1)}

Reply with a single JSON object only, with the same keys: {"key": "translated description"}`;
    const raw = await ctx().generateRaw({
        prompt: [{ role: 'user', content: prompt }],
        systemPrompt: 'You translate short texts. Reply with JSON only.',
        responseLength: Math.min(8000, 2000 + todo.reduce((n, k) => n + Math.ceil(descs[k].length / 2), 0)),
        trimNames: false,
    });
    const data = extractJson(raw);
    for (const k of todo) {
        const v = typeof data[k] === 'string' ? data[k].trim() : '';
        if (v) done[k] = { src: descs[k], tr: v };
    }
    // Don't keep descriptions of deleted characters, groups or personas
    for (const k of Object.keys(done)) if (!descs[k]) delete done[k];
    store().desc[code] = done;
    localStorage.setItem(MAP_KEY, JSON.stringify(cache));
    return todo.length;
}

/** Names of the current chat (characters and the user's persona) that have a translation: [[original, shown]]. */
function chatNamePairs() {
    const map = currentMap();
    if (!map) return [];
    const c = ctx();
    const names = new Set([c.name1, c.name2]);
    if (c.groupId) {
        const g = c.groups.find(x => x.id === c.groupId);
        for (const av of g?.members || []) names.add(c.characters.find(ch => ch.avatar === av)?.name);
    }
    return [...names].filter(n => n && map[n] && map[n] !== n).map(n => [n, map[n]]).sort((a, b) => b[0].length - a[0].length);
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Show translated names in a plain display text (chat previews), for the given original names only. */
export function namesInText(text, names) {
    const map = currentMap();
    const src = String(text ?? '');
    if (!map || !src) return src;
    const list = [...new Set(names)].filter(n => n && map[n] && map[n] !== n).sort((a, b) => b.length - a.length);
    if (!list.length) return src;
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])(${list.map(escRe).join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
    return src.replace(re, (m) => map[m] || m);
}

/** Show translated names inside message text (display only: the stored message and the prompt keep the originals). */
export function translateMessageText(root = document.getElementById('chat')) {
    const pairs = chatNamePairs();
    if (!root || !pairs.length) return;
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])(${pairs.map(p => escRe(p[0])).join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
    const to = Object.fromEntries(pairs);
    root.querySelectorAll('.mes_text').forEach((box) => {
        const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, {
            acceptNode: (n) => (n.parentElement?.closest('code, pre') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
        });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        for (const n of nodes) {
            re.lastIndex = 0;
            if (re.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(re, (m) => to[m] || m);
        }
    });
}

/** Fill {{char}} / {{user}} in a short display text with the shown names. */
export function fillMacros(text, charName) {
    const user = displayName(ctx().name1);
    return String(text ?? '')
        .replace(/\{\{char\}\}/gi, charName ? displayName(charName) : '')
        .replace(/\{\{user\}\}/gi, user || '');
}

/** Redraw names where they are already shown. */
export function refreshNames() {
    document.querySelectorAll('#chat .mes[ch_name]').forEach((m) => {
        const el = m.querySelector('.ch_name .name_text');
        const n = displayName(m.getAttribute('ch_name'));
        if (el && el.textContent !== n) el.textContent = n;
    });
    translateMessageText();
    ctx().eventSource.emit('nlui_names_changed');
}

export function setLangSetting(v) {
    localStorage.setItem(KEY, v);
    applyReplyLang();
    refreshNames();
}
export function setReplyLang(on) {
    localStorage.setItem(REPLY_KEY, on ? '1' : '0');
    applyReplyLang();
}

/** "Reply in …" instruction: a system injection before the last message. */
export function applyReplyLang() {
    const c = ctx();
    const text = replyLangOn() ? `[Write all your replies in ${langName()}.]` : '';
    c.setExtensionPrompt('nlui_reply_lang', text, 1 /* IN_CHAT */, 1, false, 0 /* SYSTEM */);
}

/**
 * Names were translated once, then a character was added or renamed, or a persona appeared: translate just those,
 * quietly, when the API is connected. Never starts the first translation (that is the user's choice in the settings).
 */
let autoTimer = null;
const autoFailed = new Set();
function translateNewNames() {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(async () => {
        const st = ctx().onlineStatus;
        if (!st || st === 'no_connection' || langSetting() === 'orig') return;
        const old = store().maps[targetLang()];
        if (!old) return;
        const missing = allNames().filter(n => !(n in old));
        const key = `${targetLang()}|${missing.join('|')}`;
        if (!missing.length || autoFailed.has(key)) return;
        try { await translateNames({ missingOnly: true }); } catch (err) { autoFailed.add(key); console.warn('[nl-ui] new names', err); }
    }, 1500);
}

export function initLang() {
    globalThis.nluiName = displayName;
    globalThis.nluiLang = { displayName, displayDesc, langName, langLabel, targetLang, uiLang, fillMacros };
    const { eventSource, event_types } = ctx();
    for (const ev of [event_types.APP_READY, event_types.ONLINE_STATUS_CHANGED, event_types.CHAT_CHANGED, event_types.CHARACTER_EDITED, event_types.CHARACTER_RENAMED, event_types.GROUP_UPDATED, event_types.SETTINGS_UPDATED]) {
        if (ev) eventSource.on(ev, translateNewNames);
    }
    applyReplyLang();
    eventSource.on(event_types.CHAT_CHANGED, applyReplyLang);
    eventSource.on(event_types.GENERATION_STARTED, applyReplyLang);
    // Translated names inside messages: after each render, edit, swipe and chat load
    const one = (id) => { const m = document.querySelector(`#chat .mes[mesid="${id}"]`); if (m) translateMessageText(m); };
    for (const ev of [event_types.CHARACTER_MESSAGE_RENDERED, event_types.USER_MESSAGE_RENDERED, event_types.MESSAGE_UPDATED, event_types.MESSAGE_SWIPED]) {
        eventSource.on(ev, (id) => setTimeout(() => (id === undefined ? translateMessageText() : one(id)), 0));
    }
    for (const ev of [event_types.CHAT_CHANGED, event_types.MORE_MESSAGES_LOADED]) eventSource.on(ev, () => setTimeout(translateMessageText, 50));
}
