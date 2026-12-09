// Chat memory: short facts of the current chat, kept in the chat file and sent with every request.
// Facts are added from a character's message (button under the message) or collected from the whole chat.
// Works the same in group chats (the facts name who said or did what). Can be switched off in Interface settings.
import { t } from './i18n.js';
import { attachSaveBar } from './savebar.js';

const ctx = () => SillyTavern.getContext();
export const MEMORY_KEY = 'nlui_memory_on';
const META = 'nlui_memory';
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const memoryOn = () => localStorage.getItem(MEMORY_KEY) !== '0';
export function setMemoryOn(v) {
    localStorage.setItem(MEMORY_KEY, v ? '1' : '0');
    document.body.classList.toggle('nlui-memory-off', !v);
    applyMemory();
}

const getMemory = () => String(ctx().chatMetadata?.[META] ?? '');
async function setMemory(text) {
    const c = ctx();
    if (!c.chatMetadata) return;
    c.chatMetadata[META] = text.trim();
    await c.saveMetadata();
    applyMemory();
}

/** System injection near the top of the prompt; empty when off or nothing is remembered. */
export function applyMemory() {
    const text = memoryOn() ? getMemory() : '';
    ctx().setExtensionPrompt('nlui_memory', text ? `[Memory of this chat: key facts so far]\n${text}` : '', 0 /* IN_PROMPT */, 0, false, 0 /* SYSTEM */);
}

const clean = (raw) => String(raw || '').replace(/```[a-z]*|```/gi, '').split('\n')
    .map(l => l.trim()).filter(l => l && !/^none\.?$/i.test(l))
    .map(l => (l.startsWith('- ') ? l : `- ${l.replace(/^[-*•\d.)\s]+/, '')}`)).join('\n');

const RULES = 'Facts are short (one line each), concrete and long-lived: names, relationships, promises, secrets, injuries, possessions, places, important events and decisions. Name who did or said what. Write in the same language as the chat. No commentary, no headings.';

/** New facts from one message, appended to the memory. */
async function rememberMessage(mesId, btn) {
    const c = ctx();
    const mes = c.chat[mesId];
    if (!mes || mes.is_user) return;
    btn?.classList.add('nlui-busy');
    try {
        const known = getMemory();
        const raw = await c.generateRaw({
            prompt: [{ role: 'user', content: `Already remembered:\n${known || '(nothing yet)'}\n\nMessage from ${mes.name}:\n${mes.mes}\n\nList only NEW facts from this message worth remembering for the rest of the roleplay, as "- " lines (1–4 lines). ${RULES} If there is nothing new, reply NONE.` }],
            systemPrompt: 'You keep the long-term memory of a roleplay chat. Reply with the fact lines only.',
            responseLength: 2000, // reasoning models spend part of it thinking
            trimNames: false,
        });
        const facts = clean(raw);
        if (!facts) { toastr.info(t('Ничего нового для памяти')); return; }
        await setMemory([known, facts].filter(Boolean).join('\n'));
        toastr.success(esc(facts).replace(/\n/g, '<br>'), t('Запомнено'), { escapeHtml: false, timeOut: 4000 });
    } catch (err) {
        console.error('[nl-ui] memory', err);
        toastr.error(t('Не удалось обновить память'));
    } finally {
        btn?.classList.remove('nlui-busy');
    }
}

/** Memory rebuilt from the recent chat (merged with what is already there). */
async function collectFromChat() {
    const c = ctx();
    const lines = c.chat.filter(m => !m.is_system && m.mes).slice(-80).map(m => `${m.name}: ${m.mes}`).join('\n\n');
    if (!lines) return '';
    const raw = await c.generateRaw({
        prompt: [{ role: 'user', content: `Current memory:\n${getMemory() || '(empty)'}\n\nChat:\n${lines}\n\nRewrite the memory of this chat as one list of "- " lines (up to 25), keeping still-true facts from the current memory and adding important ones from the chat; drop outdated ones. ${RULES}` }],
        systemPrompt: 'You keep the long-term memory of a roleplay chat. Reply with the fact lines only.',
        responseLength: 4000,
        trimNames: false,
    });
    return clean(raw);
}

export function openMemoryWindow() {
    const w = document.createElement('div');
    w.className = 'nlui-modal';
    w.id = 'nlui-memory';
    w.innerHTML = `
        <div class="nlui-modal-box nlui-editor-box">
            <div class="nlui-modal-head"><span>${t('Память чата')}</span>
                <button type="button" class="nlui-btn nlui-round" data-act="close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="nlui-modal-body">
                <div class="nlui-tile">
                    <div class="nlui-mem-top"><div class="nlui-field-title">${t('Факты')}</div>
                        <div class="nlui-mem-btns">
                            <button type="button" class="nlui-pill" data-act="collect" title="${t('Пересобрать память по последним сообщениям чата')}"><i class="fa-solid fa-wand-magic-sparkles"></i> ${t('Собрать из чата')}</button>
                            <button type="button" class="nlui-pill nlui-pill-icon nlui-pill-danger" data-act="clear" title="${t('Очистить память')}"><i class="fa-solid fa-skull"></i></button>
                        </div></div>
                    <small class="nlui-extra-hint">${t('Отправляется с каждым запросом этого чата. Кнопка с мозгом у сообщения добавляет факты из него.')}</small>
                    <textarea class="nlui-tile-input nlui-mem-text" rows="12" placeholder="${t('- Пока ничего не запомнено')}"></textarea>
                </div>
            </div>
        </div>`;
    document.body.append(w);
    const ta = w.querySelector('.nlui-mem-text');
    let saved = getMemory();
    ta.value = saved;
    const bar = attachSaveBar(w.querySelector('.nlui-modal-body'), {
        onSave: async () => { await setMemory(ta.value); saved = getMemory(); ta.value = saved; refresh(); toastr.success(t('Память сохранена')); },
        onReset: () => { ta.value = saved; refresh(); },
    });
    const refresh = () => bar.update(ta.value.trim() !== saved);
    ta.addEventListener('input', refresh);
    requestAnimationFrame(() => w.classList.add('open'));
    const close = () => {
        document.removeEventListener('keydown', onKey, true);
        w.classList.remove('open');
        setTimeout(() => w.remove(), 160);
    };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    w.addEventListener('click', async (e) => {
        if (e.target === w || e.target.closest('[data-act="close"]')) return close();
        const b = e.target.closest('[data-act]');
        if (b?.dataset.act === 'clear') { ta.value = ''; refresh(); }
        if (b?.dataset.act === 'collect') {
            b.classList.add('nlui-busy'); b.disabled = true;
            try {
                const text = await collectFromChat();
                if (text) { ta.value = text; refresh(); }
            } catch (err) {
                console.error('[nl-ui] memory', err);
                toastr.error(t('Не удалось собрать память'));
            } finally { b.classList.remove('nlui-busy'); b.disabled = false; }
        }
    });
}

export function initMemory() {
    document.body.classList.toggle('nlui-memory-off', !memoryOn());
    // "Remember" button in the message template: every message gets it; CSS shows it on characters' messages only
    const tpl = document.querySelector('#message_template .mes_buttons .mes_edit');
    if (tpl && !tpl.parentElement.querySelector('.nlui-mem-btn')) {
        const b = document.createElement('div');
        b.className = 'mes_button nlui-mem-btn fa-solid fa-brain';
        b.title = t('Запомнить из этого сообщения');
        tpl.before(b);
    }
    $(document).on('click', '#chat .nlui-mem-btn', function (e) {
        e.stopPropagation();
        if (this.classList.contains('nlui-busy')) return;
        rememberMessage(Number($(this).closest('.mes').attr('mesid')), this);
    });
    const { eventSource, event_types } = ctx();
    applyMemory();
    eventSource.on(event_types.CHAT_CHANGED, applyMemory);
    eventSource.on(event_types.GENERATION_STARTED, applyMemory);
}
