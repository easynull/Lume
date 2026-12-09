// Chat Completion preset: a plain "Preset" title, pill buttons next to the preset list
// (rename, export, import, delete) and the floating Reset / Save bar when the current preset has unsaved changes.
import { t } from './i18n.js';
import { attachSaveBar } from './savebar.js';
const $ = window.jQuery;

let oai = null;
let bar = null;

// Connection fields are not part of a Lume preset and are not compared
const CONN = /^(chat_completion_source|bind_preset_to_connection|reverse_proxy|proxy_password|custom_|openrouter_|chutes_|electronhub_|nanogpt_|siliconflow_|minimax_|pollinations_|zai_|azure_|vertexai_|workers_ai_|show_external_models|bypass_status_check|group_models|sort_models)|_model$/;
const DEFAULT_PRESET = 'Default';

const norm = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''));

function storedPreset() {
    const i = oai.openai_setting_names?.[oai.oai_settings.preset_settings_openai];
    return i === undefined ? null : oai.openai_settings?.[i];
}

/** Prompts and their order are compared only for what the stored preset has (ST adds missing defaults on its own). */
function samePrompts(saved, cur) {
    const byId = new Map((cur || []).map(p => [p.identifier, p]));
    return (saved || []).every(p => byId.has(p.identifier) && norm(p) === norm(byId.get(p.identifier)));
}
function sameOrder(saved, cur) {
    const byChar = new Map((cur || []).map(o => [String(o.character_id), o.order]));
    return (saved || []).every(o => !byChar.has(String(o.character_id)) || norm(o.order) === norm(byChar.get(String(o.character_id))));
}

function isDirty() {
    const saved = storedPreset();
    if (!saved) return false;
    const cur = oai.getChatCompletionPreset(oai.oai_settings);
    for (const k of Object.keys(saved)) {
        if (CONN.test(k) || !(k in cur)) continue;
        if (k === 'prompts' ? !samePrompts(saved[k], cur[k]) : k === 'prompt_order' ? !sameOrder(saved[k], cur[k]) : norm(saved[k]) !== norm(cur[k])) return true;
    }
    return false;
}

let tx = null;
function refresh() {
    clearTimeout(tx);
    tx = setTimeout(() => {
        if (!oai) return;
        bar?.update(isDirty());
        const del = document.querySelector('#nlui-preset-pills [data-pp="delete"]');
        if (del) del.hidden = oai.oai_settings.preset_settings_openai === DEFAULT_PRESET;
    }, 120);
}

/** Panel head like the character editor: title and a close button (closes through the backdrop, like the editors). */
function buildHead() {
    const panel = document.getElementById('left-nav-panel');
    const scroll = panel?.querySelector('.scrollableInner');
    if (!scroll || document.getElementById('nlui-gen-head')) return;
    const head = document.createElement('div');
    head.id = 'nlui-gen-head';
    head.className = 'nlui-modal-head';
    head.innerHTML = `<span>${t('Настройки генерации')}</span><button type="button" class="nlui-btn nlui-round" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button>`;
    head.querySelector('button').addEventListener('click', () => document.getElementById('nlui-backdrop')?.click());
    scroll.before(head);
}

function build() {
    buildHead();
    const select = document.getElementById('settings_preset_openai');
    const row = select?.parentElement;
    if (!row || document.getElementById('nlui-preset-pills')) return;
    document.getElementById('openai_api-presets')?.classList.add('nlui-preset-block');
    const pills = document.createElement('div');
    pills.id = 'nlui-preset-pills';
    pills.innerHTML = [
        ['rename', 'fa-pencil', t('Переименовать')],
        ['export', 'fa-file-export', t('Экспорт')],
        ['import', 'fa-file-import', t('Импорт')],
        ['delete', 'fa-skull', t('Удалить')],
    ].map(([a, icon, title]) => `<button type="button" class="nlui-pill nlui-pill-icon${a === 'delete' ? ' nlui-pill-danger' : ''}" data-pp="${a}" title="${title}"><i class="fa-solid ${icon}"></i></button>`).join('');
    pills.addEventListener('click', (e) => {
        const a = e.target.closest('[data-pp]')?.dataset.pp;
        const native = { rename: '[data-preset-manager-rename="openai"]', export: '#export_oai_preset', import: '#import_oai_preset', delete: '#delete_oai_preset' }[a];
        if (native) document.querySelector(native)?.click();
    });
    row.append(pills);

    const scroll = document.querySelector('#left-nav-panel .scrollableInner');
    if (scroll) {
        bar = attachSaveBar(scroll, {
            onSave: async () => { $('#update_oai_preset').trigger('click'); setTimeout(refresh, 400); },
            // Re-applying the selected preset brings back its saved values
            onReset: () => { $('#settings_preset_openai').trigger('change'); setTimeout(refresh, 400); },
        });
        bar.el.id = 'nlui-preset-savebar';
    }
}

export async function initPresetBar() {
    oai = await import('../openai.js');
    build();
    refresh();
    const ctx = SillyTavern.getContext();
    // Any edit in the generation panel or in the prompt list may change the preset
    $(document).on('input change', '#left-nav-panel', refresh);
    $(document).on('click', '#left-nav-panel, #completion_prompt_manager_popup', refresh);
    ctx.eventSource.on(ctx.eventTypes.OAI_PRESET_CHANGED_AFTER, refresh);
    ctx.eventSource.on(ctx.eventTypes.SETTINGS_UPDATED, refresh);
}
