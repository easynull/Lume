// Generation settings: localized labels, short hints, sections, toggles and choice lists instead of dropdowns.
import { enhanceChoices } from './choice.js';
import { t } from './i18n.js';
const $ = window.jQuery;

// English title → [localized title, short hint]
const RU = {
    'Chat Completion Presets': [t('Пресет'), ''],
    'Unlocked Context Size': [t('Снять лимит контекста'), t('Размер контекста без ограничения ползунка')],
    'Context Size (tokens)': [t('Размер контекста'), t('Сколько токенов истории и карточек видит модель')],
    'Max Response Length (tokens)': [t('Длина ответа'), t('Предел токенов ответа, 0 — без ограничения')],
    'Middle-out Transform': [t('Сжатие середины'), t('OpenRouter ужимает середину длинного промта')],
    'Streaming': [t('Потоковый вывод'), t('Ответ появляется по мере генерации')],
    'Temperature': [t('Температура'), t('Выше — разнообразнее, ниже — предсказуемее')],
    'Frequency Penalty': [t('Штраф за частоту'), t('Меньше повторов одних и тех же слов')],
    'Presence Penalty': [t('Штраф за повтор темы'), t('Подталкивает к новым темам')],
    'Top K': ['Top K', t('Выбор только из K самых вероятных токенов')],
    'Top P': ['Top P', t('Выбор из токенов с суммарной вероятностью P')],
    'Repetition Penalty': [t('Штраф за повторы'), t('Снижает вероятность уже встречавшихся токенов')],
    'Min P': ['Min P', t('Отсекает маловероятные токены')],
    'Top A': ['Top A', t('Отсекает токены относительно самого вероятного')],
    'Quick Prompts Edit': [t('Быстрые промты'), ''],
    'Utility Prompts': [t('Служебные промты'), ''],
    'Seed': [t('Зерно (seed)'), t('-1 — случайно, число — повторяемые ответы')],
    'Character Names Behavior': [t('Имена в сообщениях'), ''],
    'Continue Postfix': [t('Разделитель при продолжении'), ''],
    'Continue prefill': [t('Продолжение как префилл'), t('Продолжаемое сообщение уходит от лица ассистента')],
    'Squash system messages': [t('Склеивать системные сообщения'), t('Соседние системные сообщения объединяются в одно')],
    'Enable web search': [t('Поиск в интернете'), t('Платно: модель ищет в сети')],
    'Enable function calling': [t('Вызов функций'), t('Расширения могут давать модели инструменты')],
    'Interleaved Thinking': [t('Размышления между инструментами'), ''],
    'Send inline media': [t('Отправлять картинки'), t('Вложения уходят модели, если она их понимает')],
    'Inline Image Quality': [t('Качество картинок'), ''],
    'Request model reasoning': [t('Запрашивать размышления'), t('Модель показывает ход мысли')],
    'Reasoning Effort': [t('Усилие размышлений'), ''],
    'Verbosity': [t('Многословность'), ''],
    'Logit Bias': ['Logit Bias', t('Запрет или усиление отдельных токенов')],
    'View / Edit bias preset': [t('Изменить набор'), ''],
    'Prompts': [t('Промты'), ''],
};
const OPT = {
    Auto: t('Авто'), Allow: t('Разрешить'), Forbid: t('Запретить'), Disabled: t('Выключено'), 'Since Last User Message': t('С последнего сообщения'),
    'Active Tool Chain': t('Текущая цепочка'), Low: t('Низкое'), Medium: t('Среднее'), High: t('Высокое'), Minimum: t('Минимальное'), Maximum: t('Максимальное'),
    '<None>': t('По умолчанию'), 'Default (none)': t('Нет'), None: t('Нет'), Default: t('По умолчанию'), 'Message Content': t('В тексте сообщения'), Completion: t('В поле name'), '(Default)': t('По умолчанию'),
    '(Space)': t('Пробел'), '(New Line)': t('Новая строка'), '(Double New Line)': t('Пустая строка'), '(None)': t('Ничего'),
    System: t('Система'), User: t('Пользователь'), Assistant: t('Ассистент'), Relative: t('В промте'), 'In-chat': t('В чате'),
};
// Sections: a section subheading before the block with this title
const SECTIONS = {
    'Unlocked Context Size': t('Длина'),
    'Streaming': t('Вывод'),
    'Temperature': t('Сэмплинг'),
    'Quick Prompts Edit': t('Промты'),
    'Character Names Behavior': t('Сообщения'),
    'Enable web search': t('Возможности модели'),
    'Prompts': t('Состав промта'),
};

// Keyed by field, not text: Russian and English ST use different labels
const BY_ID = {
    oai_max_context_unlocked: 'Unlocked Context Size', openai_max_context: 'Context Size (tokens)', openai_max_tokens: 'Max Response Length (tokens)',
    openrouter_middleout: 'Middle-out Transform', stream_toggle: 'Streaming', temp_openai: 'Temperature', freq_pen_openai: 'Frequency Penalty',
    pres_pen_openai: 'Presence Penalty', top_k_openai: 'Top K', top_p_openai: 'Top P', repetition_penalty_openai: 'Repetition Penalty',
    min_p_openai: 'Min P', top_a_openai: 'Top A', main_prompt_quick_edit_textarea: 'Quick Prompts Edit', impersonation_prompt_textarea: 'Utility Prompts',
    seed_openai: 'Seed', character_names_none: 'Character Names Behavior', continue_postfix_none: 'Continue Postfix', continue_prefill: 'Continue prefill',
    squash_system_messages: 'Squash system messages', openai_enable_web_search: 'Enable web search', openai_function_calling: 'Enable function calling',
    tool_reasoning_mode: 'Interleaved Thinking', openai_media_inlining: 'Send inline media', openai_show_thoughts: 'Request model reasoning',
    openai_logit_bias_preset: 'Logit Bias', completion_prompt_manager: 'Prompts',
};
// Labels of individual lists inside a shared block
const SUB_LABELS = { openai_inline_image_quality: 'Inline Image Quality', openai_reasoning_effort: 'Reasoning Effort', openai_verbosity: 'Verbosity', tool_reasoning_mode: 'Interleaved Thinking' };

/** Replace the visible title text without touching nested icons. */
export function setText(el, text) {
    if (!el) return;
    const nodes = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
    if (nodes.length) { nodes[0].textContent = text; nodes.slice(1).forEach(n => { n.textContent = ''; }); return; }
    const inner = [...el.children].find(c => !c.matches('i, input, .fa-solid, a, select, .nlui-gen-hint') && c.textContent.trim());
    if (inner) setText(inner, text);
}
function titleOf(block, control) {
    if (control?.type === 'checkbox') return control.closest('label');
    if (control?.id === 'completion_prompt_manager') return block.querySelector('.completion_prompt_manager_header_advanced span');
    if (block.classList.contains('inline-drawer')) return block.querySelector(':scope > .inline-drawer-toggle b, :scope > .inline-drawer-toggle span');
    return block.querySelector('.range-block-title') || block.querySelector('.inline-drawer-toggle b, .inline-drawer-toggle strong, .inline-drawer-toggle span') || block.querySelector('h4, label');
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\s*\?\s*$/, '').trim();
const keyOf = (raw) => Object.keys(RU).find(k => raw === k || raw.startsWith(k + ' (') || raw.startsWith(k + ' '));

/** Translate an element's text nodes (the original is kept in data-nlui-key). */
function translateNode(el, dict) {
    for (const n of el.childNodes) {
        if (n.nodeType !== 3) continue;
        const raw = clean(n.textContent);
        if (!raw) continue;
        if (dict === RU) {
            const k = keyOf(raw);
            if (k) { n.textContent = RU[k][0]; return k; }
        } else if (dict[raw]) { n.textContent = dict[raw]; }
    }
    return null;
}

const blockOf = (el) => el.closest('.range-block, .inline-drawer') || el;

function addHint(block, text) {
    if (!text || block.querySelector(':scope > .nlui-gen-hint, :scope > * > .nlui-gen-hint')) return;
    const h = document.createElement('small');
    h.className = 'nlui-gen-hint';
    h.textContent = text;
    const title = block.querySelector('.range-block-title, label.checkbox_label, .inline-drawer-toggle');
    (title || block.firstElementChild)?.after(h);
}

/** Dropdown → Lume choice list (the native select is hidden and remains the value source). */
export function selectToChoice(sel) {
    if (sel.dataset.nluiChoice || !sel.options.length) return;
    sel.dataset.nluiChoice = '1';
    const seg = document.createElement('div');
    seg.className = 'nlui-seg';
    seg.dataset.choice = `gen_${sel.id || Math.random().toString(36).slice(2)}`;
    const mark = () => seg.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === sel.value));
    const fill = () => {
        seg.innerHTML = [...sel.options].filter(o => !o.hidden && !o.disabled).map((o) => {
            const tx = clean(o.textContent);
            return `<button type="button" data-v="${String(o.value).replace(/"/g, '&quot;')}">${(OPT[tx] || tx).replace(/</g, '&lt;')}</button>`;
        }).join('');
        mark();
    };
    seg.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (!b || sel.value === b.dataset.v) return;
        sel.value = b.dataset.v;
        // Native events: jQuery's trigger does not reach addEventListener handlers (e.g. the connection profile manager)
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        mark();
    });
    sel.classList.add('nlui-native-select');
    sel.after(seg);
    fill();
    enhanceChoices(seg.parentElement);
    sel.addEventListener('change', mark);
    new MutationObserver(fill).observe(sel, { childList: true });
    sel._nluiMark = mark;
}

export function decorateGenSettings() {
    const p = document.getElementById('left-nav-panel');
    if (!p) return;
    p.classList.add('nlui-gen');
    // Titles, hints, sections: by field
    for (const [id, k] of Object.entries(BY_ID)) {
        const control = document.getElementById(id);
        if (!control || !p.contains(control)) continue;
        const block = id === 'completion_prompt_manager' ? (control.closest('.range-block') || control.parentElement)
            : /quick_edit|impersonation_prompt/.test(id) ? (control.closest('.inline-drawer') || blockOf(control)) : blockOf(control);
        if (!block || block.dataset.nluiGenDone) continue;
        block.dataset.nluiGenDone = '1';
        const title = titleOf(block, control);
        if (title && SUB_LABELS[id] === undefined) { setText(title, RU[k][0]); title.dataset.nluiKey = k; title.removeAttribute('data-i18n'); title.querySelectorAll('[data-i18n]').forEach(x => x.removeAttribute('data-i18n')); }
        addHint(block, RU[k][1]);
        if (SECTIONS[k] && !block.previousElementSibling?.classList.contains('nlui-gen-section')) {
            const sec = document.createElement('div');
            sec.className = 'nlui-gen-section';
            sec.textContent = SECTIONS[k];
            block.before(sec);
        }
    }
    for (const [id, k] of Object.entries(SUB_LABELS)) {
        const control = document.getElementById(id);
        const label = control && (p.querySelector(`label[for="${id}"]`) || control.previousElementSibling);
        if (label && !label.dataset.nluiKey) { setText(label, RU[k][0]); label.dataset.nluiKey = k; label.removeAttribute('data-i18n'); label.querySelectorAll('[data-i18n]').forEach(x => x.removeAttribute('data-i18n')); }
    }
    // Fallback: by English text
    p.querySelectorAll('.range-block-title, .range-block-title > span, label, label > span, h4, h4 > span, .inline-drawer-toggle b, .inline-drawer-toggle span, .inline-drawer-toggle').forEach((el) => {
        if (el.dataset.nluiKey || el.closest('#completion_prompt_manager_popup')) return;
        const k = translateNode(el, RU);
        if (!k) return;
        el.dataset.nluiKey = k;
        el.removeAttribute('data-i18n');
        el.closest('[data-i18n]')?.removeAttribute('data-i18n');
        const block = blockOf(el);
        addHint(block, RU[k][1]);
        if (SECTIONS[k] && !block.previousElementSibling?.classList.contains('nlui-gen-section')) {
            const s = document.createElement('div');
            s.className = 'nlui-gen-section';
            s.textContent = SECTIONS[k];
            block.before(s);
        }
    });
    // Values inside collapsible block titles ("(Default)", "(Space)")
    p.querySelectorAll('.inline-drawer-toggle span:not([data-nlui-opt])').forEach((el) => {
        const tx = clean(el.textContent);
        const v = OPT[tx] || OPT[`(${tx})`];
        if (v && el.children.length === 0) { el.textContent = v; el.dataset.nluiOpt = '1'; }
    });
    // Verbosity is not needed: hide only its row
    document.getElementById('openai_verbosity')?.parentElement?.classList.add('nlui-gen-hidden');
    // Reasoning effort goes into the "Request reasoning" tile
    const effort = document.getElementById('openai_reasoning_effort')?.closest('[data-source]');
    const thoughts = document.getElementById('openai_show_thoughts')?.closest('.range-block');
    if (effort && thoughts && effort.parentElement !== thoughts) { effort.classList.add('nlui-gen-sub'); thoughts.append(effort); }
    // Checkboxes become toggles
    p.querySelectorAll('label.checkbox_label > input[type="checkbox"]').forEach((i) => {
        if (i.classList.contains('nlui-switch') || i.closest('#completion_prompt_manager_popup')) return;
        i.classList.add('nlui-switch');
        i.closest('label').classList.add('nlui-gen-switch');
    });
    // Dropdowns become choice lists
    p.querySelectorAll('select:not([multiple])').forEach((s) => {
        if (s.closest('#completion_prompt_manager_popup') || s.closest('.completion_prompt_manager_footer') || s.id === 'completion_prompt_manager_footer_append_prompt') return;
        selectToChoice(s);
    });
    p.querySelectorAll('select[data-nlui-choice]').forEach(s => s._nluiMark?.());
}

/** Close the prompt editor with its native button (the link needs a real click; jQuery does not trigger it). */
function closePromptEditor() {
    const pop = document.getElementById('completion_prompt_manager_popup');
    if (!pop?.classList.contains('openDrawer')) return;
    (document.getElementById('completion_prompt_manager_popup_entry_form_close') || document.getElementById('completion_prompt_manager_popup_close_button'))?.click();
}

export function initGenSettings() {
    const p = document.getElementById('left-nav-panel');
    if (!p) return;
    decorateGenSettings();
    // Opening the panel or switching source/preset redraws some fields
    let tx = null;
    const later = () => { clearTimeout(tx); tx = setTimeout(decorateGenSettings, 60); };
    new MutationObserver(() => {
        if (p.classList.contains('openDrawer')) later();
        else closePromptEditor(); // panel closed: the prompt editor closes with it
    }).observe(p, { attributes: true, attributeFilter: ['class'] });
    $(document).on('change', '#chat_completion_source, #settings_preset_openai, #main_api', later);
}
