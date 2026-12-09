// Live generation effects: a "… is typing" bubble while the request is sent and processed,
// and stream-style emoji reactions that float up from the message while it is being written.
// Both can be switched off in Interface settings.
import { getThumbnailUrl } from '../../script.js';
import { t } from './i18n.js';

const ctx = () => SillyTavern.getContext();
export const TYPING_KEY = 'nlui_typing_on';
export const REACT_KEY = 'nlui_reactions_on';
const on = (key) => localStorage.getItem(key) !== '0';
export const setTypingOn = (v) => { localStorage.setItem(TYPING_KEY, v ? '1' : '0'); if (!v) hideTyping(); };
export const setReactionsOn = (v) => localStorage.setItem(REACT_KEY, v ? '1' : '0');
const lowMotion = () => document.body.classList.contains('reduced-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- "is typing" ----------
let typingEl = null, keeper = null, startId = -1, reuse = false;
// The bubble stays at the end of the chat. ST's reply placeholder (with the model's reasoning) stays hidden
// until the reply text itself starts: then the bubble goes and the reply appears with its reasoning.
function placeTyping() {
    const chat = document.getElementById('chat');
    if (!chat || !typingEl?.classList.contains('show')) return;
    // the reply being written: the last character message that has no text yet (a new one, or a swipe / regenerate reusing it)
    const last = [...chat.querySelectorAll('.mes[mesid]')].pop();
    chat.querySelectorAll('.nlui-typing-hidden').forEach(m => { if (m !== last) m.classList.remove('nlui-typing-hidden'); });
    if (last && last.getAttribute('is_user') !== 'true' && Number(last.getAttribute('mesid')) >= startId
        && (reuse || Number(last.getAttribute('mesid')) > startId || !visibleText(last.querySelector('.mes_text')?.textContent).trim())) {
        last.classList.add('nlui-typing-hidden');
    }
    if (chat.lastElementChild !== typingEl) chat.append(typingEl);
}
function speaker(chid) {
    const c = ctx();
    const ch = c.characters[chid ?? c.characterId];
    if (!ch) return null;
    return { name: globalThis.nluiName?.(ch.name) || ch.name, avatar: getThumbnailUrl('avatar', ch.avatar) };
}
function showTyping(who) {
    if (!on(TYPING_KEY) || !who) return;
    const chat = document.getElementById('chat');
    if (!chat) return;
    if (!typingEl) {
        typingEl = document.createElement('div');
        typingEl.id = 'nlui-typing';
        typingEl.innerHTML = '<img alt=""><span class="nlui-typing-text"><b></b> <span></span></span><span class="nlui-typing-dots"><i></i><i></i><i></i></span>';
    }
    typingEl.querySelector('img').src = who.avatar;
    typingEl.querySelector('b').textContent = who.name;
    typingEl.querySelector('.nlui-typing-text > span').textContent = t('печатает');
    typingEl.classList.add('show');
    placeTyping();
    if (!keeper) { keeper = new MutationObserver(placeTyping); keeper.observe(chat, { childList: true, subtree: true, characterData: true }); }
    if (ctx().powerUserSettings?.auto_scroll_chat_to_bottom !== false) chat.scrollTop = chat.scrollHeight;
}
function hideTyping() {
    keeper?.disconnect(); keeper = null;
    document.querySelectorAll('#chat .nlui-typing-hidden').forEach(m => m.classList.remove('nlui-typing-hidden'));
    const el = typingEl;
    if (!el?.isConnected) return;
    el.classList.remove('show');
    setTimeout(() => { if (!el.classList.contains('show')) el.remove(); }, 180);
}

// ---------- Emoji reactions ----------
// The model starts its reply with a hidden tag <!--mood:NAME--> (an HTML comment: never shown, and removed from
// the saved message). As soon as it arrives, 1–2 matching emoji float up from the reply.
// Noto animated emoji (Google, CC BY 4.0), 96px, bundled in img/lume-emoji
const EMOJI = {
    anger: ['1f620', '1f92c'],
    joy: ['1f604', '1f973'],
    sadness: ['1f622', '1f62d', '1f494'],
    indifference: ['1f610', '1f644'],
    tenderness: ['1f970', '263a_fe0f'],
    flirt: ['1f60f', '1f609'],
    love: ['2764_fe0f', '1f60d'],
    lust: ['1f975', '1f48b', '1f525'],
    fight: ['1f4a5', '1f4aa'],
    shock: ['1f633', '1f631', '1f92f'],
    fear: ['1f628', '1f631'],
    laugh: ['1f602'],
    embarrassment: ['1fae3', '1f633'],
    disgust: ['1f922'],
    pride: ['1f60e', '1f4aa'],
    mischief: ['1f608'],
    dark: ['1f480'],
    curiosity: ['1f914', '1f440'],
    calm: ['2728'],
};
const UNICODE = {
    '1f620': '😠', '1f92c': '🤬', '1f604': '😄', '1f973': '🥳', '1f622': '😢', '1f62d': '😭', '1f494': '💔', '1f610': '😐', '1f644': '🙄',
    '1f970': '🥰', '263a_fe0f': '☺️', '1f60f': '😏', '1f609': '😉', '2764_fe0f': '❤️', '1f60d': '😍', '1f975': '🥵', '1f48b': '💋', '1f525': '🔥',
    '1f4a5': '💥', '1f4aa': '💪', '1f633': '😳', '1f631': '😱', '1f92f': '🤯', '1f628': '😨', '1f602': '😂', '1fae3': '🫣', '1f922': '🤢',
    '1f60e': '😎', '1f608': '😈', '1f480': '💀', '1f914': '🤔', '1f440': '👀', '2728': '✨',
};
const MOOD_TAG = /^\s*<!--\s*mood\s*:\s*([a-z]+)\s*-->\s*/i;
const PARTIAL_TAG = /^\s*<!?-?-?[^>]*$|^\s*<!--[^>]*-->\s*/;
const MOOD_PROMPT = `[Begin your reply with a hidden mood tag for its emotional tone, exactly in the form <!--mood:NAME--> where NAME is one of: ${Object.keys(EMOJI).join(', ')}. Then write the reply as usual. Never mention the tag.]`;
// Fallback when the model skipped the tag: a guess by words
const GUESS = [
    ['lust', /стон|обнаж|возбу|раздев|moan|naked|aroused/i], ['flirt', /подмиг|флирт|игрив|wink|flirt|teas/i],
    ['love', /люблю|love you/i], ['tenderness', /нежн|обня|ласк|tender|hug|gentle/i], ['laugh', /смех|смеё|хохо|laugh|giggl/i],
    ['fight', /удар|бой|атак|sword|strike|fight|attack/i], ['anger', /гнев|ярост|рыч|angr|rage|growl/i],
    ['shock', /замер|вздрог|ахну|froze|gasp|startl/i], ['fear', /страх|испуг|ужас|fear|terrif/i],
    ['sadness', /слез|плач|груст|tear|cry|sad/i], ['indifference', /пожал плечами|равнодуш|shrug|indifferent/i],
];
const guess = (text) => GUESS.find(([, re]) => re.test(text))?.[0] || 'calm';

let layer = null, streamText = '', generating = false, reacted = false, askedMood = false;
const visibleText = (text) => String(text || '').replace(PARTIAL_TAG, '');

function origin() {
    const mes = document.querySelector('#chat .mes.last_mes:not([is_user="true"]):not(.nlui-typing-hidden) .mes_block');
    const r = (mes || (typingEl?.isConnected ? typingEl : null))?.getBoundingClientRect();
    return r?.width ? r : null;
}
function spawn(cp) {
    const r = origin();
    if (!r || r.bottom < 0 || r.top > innerHeight) return;
    if (!layer) { layer = document.createElement('div'); layer.id = 'nlui-react-layer'; document.body.append(layer); }
    const el = document.createElement('img');
    el.className = 'nlui-react';
    el.alt = UNICODE[cp] || '';
    el.src = `img/lume-emoji/${cp}.webp`;
    el.onerror = () => { const s = document.createElement('span'); s.className = 'nlui-react'; s.textContent = UNICODE[cp] || '✨'; s.style.cssText = el.style.cssText; el.replaceWith(s); };
    const size = 38 + Math.random() * 14;
    const x = r.right - 50 - Math.random() * Math.min(140, r.width * .35);
    const y = Math.min(r.bottom, innerHeight - 20) - size;
    el.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;font-size:${size * .85}px`;
    layer.append(el);
    const dx = (Math.random() - .5) * 90, rise = 170 + Math.random() * 120, dur = 2300 + Math.random() * 700;
    el.animate([
        { transform: 'translate(0,0) scale(.4) rotate(0deg)', opacity: 0 },
        { transform: `translate(${dx * .3}px,-${rise * .25}px) scale(1.1) rotate(${dx * .1}deg)`, opacity: 1, offset: .18 },
        { transform: `translate(${dx * .8}px,-${rise * .75}px) scale(1) rotate(${-dx * .08}deg)`, opacity: .9, offset: .7 },
        { transform: `translate(${dx}px,-${rise}px) scale(.85)`, opacity: 0 },
    ], { duration: dur, easing: 'cubic-bezier(.2,.7,.3,1)' }).finished.then(() => el.remove(), () => el.remove());
}
/** 1–2 emoji of the mood, the second a moment later. */
function react(mood) {
    if (reacted || !on(REACT_KEY) || lowMotion() || document.visibilityState !== 'visible') return;
    reacted = true;
    const list = EMOJI[mood] || EMOJI.calm;
    const pick = () => list[Math.floor(Math.random() * list.length)];
    // let the reply appear first, so the emoji start from it
    setTimeout(() => spawn(pick()), 150);
    if (Math.random() < .6) setTimeout(() => spawn(pick()), 650);
}
function onStream(text) {
    streamText = String(text || '');
    if (!reacted) {
        const m = streamText.match(MOOD_TAG);
        if (m) react(m[1].toLowerCase());
        else if (!askedMood && visibleText(streamText).length > 160) react(guess(streamText));
    }
}
/** The mood tag is removed from the saved reply (and its swipe), so it never goes back into the prompt. */
function stripTag(id) {
    const mes = ctx().chat[id];
    if (!mes || mes.is_user || typeof mes.mes !== 'string') return;
    const m = mes.mes.match(MOOD_TAG);
    if (!m) return;
    if (!reacted) react(m[1].toLowerCase());
    mes.mes = mes.mes.replace(MOOD_TAG, '');
    if (Array.isArray(mes.swipes) && typeof mes.swipes[mes.swipe_id] === 'string') mes.swipes[mes.swipe_id] = mes.swipes[mes.swipe_id].replace(MOOD_TAG, '');
}
function setMoodPrompt(type) {
    askedMood = on(REACT_KEY) && !['continue', 'impersonate', 'quiet'].includes(type);
    ctx().setExtensionPrompt('nlui_mood', askedMood ? MOOD_PROMPT : '', 1 /* IN_CHAT */, 0, false, 0 /* SYSTEM */);
}

export function initLive() {
    const { eventSource, event_types } = ctx();
    eventSource.on(event_types.GENERATION_STARTED, (type, _opts, dryRun) => {
        if (dryRun) return;
        setMoodPrompt(type);
        if (type === 'quiet') return;
        generating = true;
        reacted = false;
        streamText = '';
        // swipe / regenerate rewrite the last reply in place: it is hidden from the start, old text included
        reuse = ['swipe', 'regenerate'].includes(type);
        startId = Math.max(-1, ...[...document.querySelectorAll('#chat .mes[mesid]')].map(m => Number(m.getAttribute('mesid'))));
        if (!ctx().groupId) showTyping(speaker());
    });
    // Groups: the speaker is known once a member is drafted
    eventSource.on(event_types.GROUP_MEMBER_DRAFTED, (chid) => { if (generating) { reacted = false; showTyping(speaker(chid)); } });
    eventSource.on(event_types.STREAM_TOKEN_RECEIVED, (text) => {
        onStream(text);
        if (visibleText(text).trim()) hideTyping();
    });
    eventSource.on(event_types.MESSAGE_RECEIVED, (id) => { stripTag(id); hideTyping(); });
    const end = () => {
        // the model skipped the tag (or streaming is off and nothing was seen yet): guess by words
        if (generating && !reacted && streamText) react(guess(streamText));
        generating = false;
        hideTyping();
    };
    eventSource.on(event_types.GENERATION_ENDED, end);
    eventSource.on(event_types.GENERATION_STOPPED, end);
    eventSource.on(event_types.CHAT_CHANGED, () => { generating = false; hideTyping(); });
}
