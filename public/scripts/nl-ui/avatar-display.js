// How avatars look on screen. Only the pictures shown are swapped: links, chat files and whatever extensions send
// to the model (ST's getThumbnailUrl) keep pointing at the real files.
// 1) Animated avatars: the server keeps an uploaded GIF / animated WebP / APNG in "_lume_animated" next to the card
//    (the card itself keeps the first frame); here the picture shows the animation.
// 2) No picture of their own: ST's stock image (a character or persona created without one) is never shown;
//    a letter takes its place: the first letter of the shown (translated) name on the accent gradient.
//    The model gets nothing for these (see Picture Prompt), so the stock image is not sent anywhere either.
import { power_user } from '../power-user.js';

const ANIM_DIRS = { avatar: '/characters/_lume_animated/', persona: '/User%20Avatars/_lume_animated/' };
const STOCK_FILES = { '/img/ai4.png': 'avatar', '/img/user-default.png': 'persona' };
const anim = { avatar: {}, persona: {} };
const stock = { avatar: new Set(), persona: new Set() };
const base = (file) => String(file || '').replace(/\.png$/i, '');
const ctx = () => SillyTavern.getContext();

/** Link to the animated copy of an avatar, if there is one. */
function animatedUrl(type, file) {
    const name = anim[type]?.[base(file)];
    if (!name) return null;
    const ver = globalThis.nluiAvatarVer?.[file];
    return `${ANIM_DIRS[type]}${encodeURIComponent(name)}${ver ? `?v=${ver}` : ''}`;
}

/** Whether an avatar is only ST's stock picture (no picture of its own). */
export const isStockAvatar = (type, file) => !!file && stock[type]?.has(file);

/** What a picture link shows: an avatar file (/thumbnail?…, /characters/…, /User Avatars/…) or ST's stock image. */
function avatarOf(src) {
    try {
        const u = new URL(src, location.origin);
        if (u.origin !== location.origin) return null;
        if (u.pathname === '/thumbnail') {
            const type = u.searchParams.get('type');
            return type === 'avatar' || type === 'persona' ? { type, file: u.searchParams.get('file') } : null;
        }
        const path = decodeURIComponent(u.pathname);
        if (STOCK_FILES[path]) return { type: STOCK_FILES[path], file: null, stockImage: true };
        for (const [type, dir] of [['avatar', '/characters/'], ['persona', '/User Avatars/']]) {
            if (!path.startsWith(dir)) continue;
            const rest = path.slice(dir.length);
            if (rest.startsWith('_lume_animated/')) return { type, file: `${base(rest.slice(15).replace(/\.[^.]+$/, ''))}.png`, animated: true };
            if (!rest.includes('/')) return { type, file: rest };
        }
    } catch { /* not a link of ours */ }
    return null;
}

const NAME_FIELDS = '#character_name_pole, [data-f="name"], .nlui-welcome-name';
const EDITORS = '#rm_ch_create_block, .nlui-modal-box, .nlui-modal, .nlui-welcome';
/** The name behind a picture: in an editor, what is typed in its name field (even empty); elsewhere its character or persona. */
function nameFor(img, a) {
    const field = img.closest(EDITORS)?.querySelector(NAME_FIELDS);
    let name = field ? field.value : '';
    if (!field && a.file) name = a.type === 'avatar' ? ctx().characters.find(ch => ch.avatar === a.file)?.name : power_user.personas?.[a.file];
    if (!field && !a.file) name = img.closest('.mes')?.getAttribute('ch_name') || '';
    name = String(name || '').trim();
    return (name && globalThis.nluiName?.(name)) || name;
}

const xml = (s) => s.replace(/[&<>'"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** A square picture with the first letter of the name on the accent gradient. */
export function letterUrl(name) {
    // First letter or digit ("[Unnamed Persona]" → U); no name yet: a question mark
    const letter = (String(name || '').match(/[\p{L}\p{N}]/u)?.[0] || '?').toLocaleUpperCase();
    const css = getComputedStyle(document.documentElement);
    const a1 = css.getPropertyValue('--nlui-accent').trim() || '#8b5cf6';
    const a2 = css.getPropertyValue('--nlui-accent2').trim() || '#e879f9';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>`
        + `<stop offset='0' stop-color='${xml(a1)}'/><stop offset='1' stop-color='${xml(a2)}'/></linearGradient></defs>`
        + `<rect width='100' height='100' fill='url(#g)'/><text x='50' y='50' dy='.35em' text-anchor='middle' `
        + `font-family='Noto Sans, Segoe UI, Arial, sans-serif' font-size='50' font-weight='700' fill='#fff'>${xml(letter)}</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
const LETTER = 'data:image/svg+xml';

/** One picture: animation, letter or the real image, whichever its avatar calls for now. */
function swap(img) {
    let src = img.getAttribute('src') || '';
    if (src.startsWith(LETTER)) {
        if (!img.dataset.nluiSrc) return; // not ours
        src = img.dataset.nluiSrc;
    }
    const a = avatarOf(src);
    if (!a) { delete img.dataset.nluiSrc; return; }
    let want = src;
    if (a.stockImage || isStockAvatar(a.type, a.file)) want = letterUrl(nameFor(img, a));
    else if (animatedUrl(a.type, a.file)) want = animatedUrl(a.type, a.file);
    else if (a.animated) want = ctx().getThumbnailUrl(a.type, a.file);
    if (want.startsWith(LETTER)) img.dataset.nluiSrc = src; else delete img.dataset.nluiSrc;
    if (img.getAttribute('src') !== want) img.setAttribute('src', want);
}
const repaint = (root = document) => root.querySelectorAll('img').forEach(swap);

let loading = null;
/** Reload from the server which avatars are animated and which are only the stock picture. */
export function refreshAvatars() {
    loading ??= (async () => {
        const headers = ctx().getRequestHeaders();
        const get = (url, empty) => fetch(url, { method: 'POST', headers, body: '{}' }).then(r => (r.ok ? r.json() : empty)).catch(() => empty);
        const [aAnim, pAnim, aStock, pStock] = await Promise.all([
            get('/api/characters/animated', {}), get('/api/avatars/animated', {}),
            get('/api/characters/stock-avatars', []), get('/api/avatars/stock-avatars', []),
        ]);
        anim.avatar = aAnim || {};
        anim.persona = pAnim || {};
        stock.avatar = new Set(Array.isArray(aStock) ? aStock : []);
        stock.persona = new Set(Array.isArray(pStock) ? pStock : []);
        repaint();
    })().finally(() => { loading = null; });
    return loading;
}

export function initAvatarDisplay() {
    globalThis.nluiRefreshAnimated = refreshAvatars;
    globalThis.nluiIsStockAvatar = isStockAvatar;
    const { eventSource, event_types } = ctx();
    for (const ev of [event_types.APP_READY, event_types.CHARACTER_EDITED, event_types.CHARACTER_RENAMED, event_types.CHARACTER_DELETED,
        event_types.CHARACTER_DUPLICATED, event_types.CHARACTER_PAGE_LOADED, event_types.PERSONA_CREATED, event_types.PERSONA_UPDATED,
        event_types.PERSONA_DELETED, event_types.PERSONA_RENAMED]) {
        if (ev) eventSource.on(ev, () => refreshAvatars());
    }
    // Names shown in another language, a new accent: letters are redrawn
    eventSource.on('nlui_names_changed', () => repaint());
    document.addEventListener('nlui-accent', () => repaint());
    // Typing a name in an editor: its empty avatar follows the first letter
    document.addEventListener('input', (e) => {
        if (!e.target.matches?.(NAME_FIELDS)) return;
        repaint(e.target.closest(EDITORS) || document);
    }, true);
    // Pictures drawn later (chat messages, lists, editors, group collages) as they appear
    new MutationObserver((records) => {
        for (const r of records) {
            if (r.type === 'attributes') { if (r.target instanceof HTMLImageElement) swap(r.target); continue; }
            for (const n of r.addedNodes) {
                if (n instanceof HTMLImageElement) swap(n);
                else if (n.nodeType === 1) n.querySelectorAll?.('img').forEach(swap);
            }
        }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    repaint();
    refreshAvatars();
}
