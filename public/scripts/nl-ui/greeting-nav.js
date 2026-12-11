// Greeting of a fresh chat (the first message before anyone replies).
// 1) Its swipe arrows show only when there is a greeting that way (ST loops them round).
// 2) In a group: the greeting comes from the first member that has one; arrows with a person
//    above the swipe arrows switch it to the previous / next member's greeting.
import { nluiGroupApi as api } from '../group-chats.js';
import { t } from './i18n.js';

const ctx = () => SillyTavern.getContext();
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shown = (name) => globalThis.nluiName?.(name) || name;

function render() {
    document.querySelectorAll('#chat .nlui-greet-who').forEach(el => el.remove());
    document.querySelectorAll('#chat .mes.nlui-greet-first, #chat .mes.nlui-greet-last').forEach(el => el.classList.remove('nlui-greet-first', 'nlui-greet-last'));
    const c = ctx();
    const msg = c.chat?.[0];
    const el = document.querySelector('#chat .mes[mesid="0"]');
    if (!msg || !el || msg.is_user || c.chatMetadata?.tainted) return; // only a greeting nobody answered yet
    const count = msg.swipes?.length ?? 1;
    const id = msg.swipe_id ?? 0;
    el.classList.toggle('nlui-greet-first', id <= 0);
    el.classList.toggle('nlui-greet-last', id >= count - 1);

    const sw = c.groupId ? api.greetingSwitch() : null;
    if (!sw || (!sw.prev && !sw.next)) return;
    const tmp = document.createElement('div'); // the buttons go straight into the message, over its swipe arrows
    const btn = (dir, name) => name
        ? `<button type="button" class="nlui-greet-who" data-dir="${dir}" title="${esc(`${dir < 0 ? t('Приветствие предыдущего участника') : t('Приветствие следующего участника')}: ${shown(name)}`)}">
            ${dir < 0 ? '<i class="fa-solid fa-chevron-left"></i><i class="fa-solid fa-user"></i>' : '<i class="fa-solid fa-user"></i><i class="fa-solid fa-chevron-right"></i>'}</button>`
        : '';
    tmp.innerHTML = btn(-1, sw.prev) + btn(1, sw.next);
    el.append(...tmp.children);
}

let busy = false;
export function initGreetingNav() {
    const { eventSource, event_types } = ctx();
    const later = () => setTimeout(render, 0);
    for (const ev of [event_types.CHAT_CHANGED, event_types.MESSAGE_SWIPED, event_types.CHARACTER_MESSAGE_RENDERED, event_types.MESSAGE_RECEIVED,
        event_types.MESSAGE_SENT, event_types.MESSAGE_DELETED, event_types.MESSAGE_UPDATED, event_types.GROUP_UPDATED, 'nlui_names_changed']) {
        if (ev) eventSource.on(ev, later);
    }
    document.addEventListener('click', async (e) => {
        const b = e.target.closest?.('.nlui-greet-who');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        if (busy) return;
        busy = true;
        try { await api.switchGreeting(Number(b.dataset.dir)); } finally { busy = false; render(); }
    }, true);
}
