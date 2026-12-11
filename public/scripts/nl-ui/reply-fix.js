// Model replies: fix *action* and "speech" markup, smart Continue without repeats.
import { substituteParams } from '../../script.js';
import { oai_settings } from '../openai.js';

import { t } from './i18n.js';
const ctx = () => SillyTavern.getContext();
export const FIX_KEY = 'nlui_fix_md';          // '1' | '0'
export const CONTINUE_KEY = 'nlui_smart_continue'; // '1' | '0'
const on = (key) => localStorage.getItem(key) !== '0';

// ---------- Markup ----------
const QUOTE_RE = /("[^"\n]*"|«[^»\n]*»|“[^”\n]*”)/;
const BOLD = '\u0001';

/** One line: close a stray *, move "speech" out of *italics*. */
function fixLine(line) {
    if (!line.includes('*')) return line;
    let tx = line.replace(/\*\*/g, BOLD); // leave **bold** alone
    const stars = (tx.match(/\*/g) || []).length;
    if (stars % 2 === 1) {
        // Unclosed *: close it at the end of the line (before trailing spaces)
        tx = tx.replace(/(\s*)$/, '*$1');
    }
    // *He nods "Yes" and leaves* → *He nods* "Yes" *and leaves*
    tx = tx.replace(/\*([^*]+)\*/g, (m, inner) => {
        if (!QUOTE_RE.test(inner)) return m;
        return inner.split(QUOTE_RE).map((part, i) => {
            if (i % 2 === 1) return part; // speech goes without asterisks
            if (!part.trim()) return part;
            const lead = part.match(/^\s*/)[0];
            const tail = part.match(/\s*$/)[0];
            return `${lead}*${part.trim()}*${tail}`;
        }).join('');
    });
    return tx.replace(new RegExp(BOLD, 'g'), '**');
}

/** The whole reply: line by line, code blocks untouched. */
export function fixMarkdownText(text) {
    let inCode = false;
    return String(text).split('\n').map((line) => {
        if (/^\s*```/.test(line)) { inCode = !inCode; return line; }
        return inCode ? line : fixLine(line);
    }).join('\n');
}

// ---------- Continue ----------
let pendingContinue = null; // { id, original }

/** Drop from the continuation whatever repeats the existing text. */
export function trimRepeat(original, added) {
    const lead = added.match(/^\s*/)[0];
    let a = added.slice(lead.length);
    if (!a) return added;
    // 1) The continuation starts by repeating the tail of the original text
    const max = Math.min(original.length, a.length);
    for (let k = max; k >= 20; k--) {
        if (original.endsWith(a.slice(0, k))) { a = a.slice(k); return (a.trim() ? lead + a.trimStart() : ''); }
    }
    // 2) The continuation starts from the very beginning of the original message: the model rewrote it
    const head = original.trim().slice(0, 40);
    if (head.length >= 20 && a.startsWith(head)) {
        let i = 0;
        const o = original.trim();
        while (i < o.length && i < a.length && o[i] === a[i]) i++;
        // cut at a word boundary
        while (i > 0 && i < a.length && /\S/.test(a[i]) && /\S/.test(a[i - 1])) i--;
        const rest = a.slice(i).trimStart();
        return rest ? lead + rest : '';
    }
    return added;
}

function nudgeText(original) {
    const tail = original.trim().slice(-400);
    const name = ctx().name2 || 'the character';
    return `[Continue ${name}'s last message from exactly where it stops. It currently ends with:
"…${tail}"
Write only what comes next: pick up mid-sentence if needed, keep the same scene, tense, point of view and formatting. Do not repeat, restate or summarize anything already written, and do not start a new reply or a new scene.]`;
}

// ---------- Wiring ----------
function applyFormatRule() {
    const text = on(FIX_KEY)
        ? '[Formatting: narration and actions go in *single asterisks*, always closed within the same paragraph. Spoken lines go in "double quotes" outside the asterisks. Never put quotes inside asterisks.]'
        : '';
    ctx().setExtensionPrompt('nlui_format', text, 1 /* IN_CHAT */, 1, false, 0 /* SYSTEM */);
}
export const setFixMarkdown = (v) => { localStorage.setItem(FIX_KEY, v ? '1' : '0'); applyFormatRule(); };
export const setSmartContinue = (v) => localStorage.setItem(CONTINUE_KEY, v ? '1' : '0');
export const fixMarkdownOn = () => on(FIX_KEY);
export const smartContinueOn = () => on(CONTINUE_KEY);

const emptyRetried = new Set();
const cutRetried = new Set();

export function initReplyFix() {
    const { eventSource, event_types } = ctx();
    applyFormatRule();
    eventSource.on(event_types.CHAT_CHANGED, applyFormatRule);

    eventSource.on(event_types.GENERATION_STARTED, (type, _opts, dryRun) => {
        if (dryRun) return;
        const chat = ctx().chat;
        const last = chat.length - 1;
        pendingContinue = type === 'continue' && last >= 0 && !chat[last].is_user ? { id: last, original: String(chat[last].mes ?? '') } : null;
    });

    // Hint for the model: where exactly the message stopped
    eventSource.on(event_types.CHAT_COMPLETION_PROMPT_READY, (data) => {
        if (!pendingContinue || data?.dryRun || !smartContinueOn() || !Array.isArray(data?.chat)) return;
        const nudge = substituteParams(String(oai_settings.continue_nudge_prompt || '')).trim();
        if (!nudge) return;
        for (let i = data.chat.length - 1; i >= 0; i--) {
            const m = data.chat[i];
            if (typeof m?.content === 'string' && m.content.includes(nudge)) {
                m.content = m.content.replace(nudge, nudgeText(pendingContinue.original));
                // ST attaches old reasoning (…</think>) to the continued message, which confuses the model
                const prev = data.chat[i - 1];
                const suffix = String(ctx().powerUserSettings?.reasoning?.suffix || '</think>');
                if (prev?.role === 'assistant' && typeof prev.content === 'string' && prev.content.includes(suffix)) {
                    prev.content = prev.content.slice(prev.content.lastIndexOf(suffix) + suffix.length).replace(/^\s+/, '');
                }
                return;
            }
        }
    });

    eventSource.on(event_types.MESSAGE_RECEIVED, async (id, type) => {
        const c = ctx();
        const msg = c.chat[id];
        if (!msg || msg.is_user || msg.is_system) return;
        let text = String(msg.mes ?? '');
        let changed = false;

        // The model only thought and wrote nothing (or nothing new on Continue): ask once more to write the reply itself
        const before = type === 'continue' && pendingContinue?.id === id ? pendingContinue.original : '';
        const added = text.slice(before.length).trim();
        const retryKey = `${c.chatId}:${id}:${msg.swipe_id ?? 0}`;
        if (!added && String(msg.extra?.reasoning ?? '').trim() && !emptyRetried.has(retryKey) && ['normal', 'swipe', 'regenerate', 'continue', undefined].includes(type)) {
            emptyRetried.add(retryKey);
            pendingContinue = null;
            toastr.info(t('Модель только подумала, а ответ не написала — дописываю'), '', { timeOut: 2500 });
            setTimeout(() => c.generate('continue').catch?.((err) => console.warn('[nl-ui] empty reply retry', err)), 300);
            return;
        }
        // The reply hit the length limit and stops mid-word or mid-sentence: continue it once
        const end = text.trim().slice(-1);
        if (added && end && !/[.!?…"»*)\]~—–-]/.test(end) && !cutRetried.has(retryKey)) {
            cutRetried.add(retryKey);
            pendingContinue = null;
            toastr.info(t('Ответ оборвался — дописываю'), '', { timeOut: 2500 });
            setTimeout(() => c.generate('continue').catch?.((err) => console.warn('[nl-ui] cut reply continue', err)), 300);
            return;
        }

        if (type === 'continue' && pendingContinue?.id === id && smartContinueOn()) {
            const orig = pendingContinue.original;
            if (text.startsWith(orig) && text.length > orig.length) {
                const added = text.slice(orig.length);
                const trimmed = trimRepeat(orig, added);
                if (trimmed !== added) {
                    text = orig + trimmed;
                    changed = true;
                    toastr.info(trimmed.trim() ? t('Убрал из продолжения повтор уже написанного') : t('Продолжение повторяло уже написанное — убрал его'), '', { timeOut: 2500 });
                }
            }
        }
        pendingContinue = null;

        if (fixMarkdownOn()) {
            const fixed = fixMarkdownText(text);
            if (fixed !== text) { text = fixed; changed = true; }
        }
        if (!changed) return;
        msg.mes = text;
        if (Array.isArray(msg.swipes) && msg.swipe_id !== undefined) msg.swipes[msg.swipe_id] = text;
        c.updateMessageBlock(id, msg);
        await c.saveChat();
    });
}
