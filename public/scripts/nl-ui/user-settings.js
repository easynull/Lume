// Interface settings: a short list of useful options instead of ST's long sheet.
// Our controls only proxy native ST fields (hidden, but they work and save as before).
const $ = window.jQuery;
import { enhanceChoices } from './choice.js';
import { FIX_KEY, CONTINUE_KEY, setFixMarkdown, setSmartContinue } from './reply-fix.js';
import { MEMORY_KEY, setMemoryOn } from './memory.js';
import { TYPING_KEY, REACT_KEY, setTypingOn, setReactionsOn } from './live.js';
import { LANGS, langSetting, setLangSetting, translateNames, translatedCount, replyLangOn, setReplyLang, langLabel } from './lang.js';

import { t } from './i18n.js';
// All fonts are local: webfonts/lume (Cyrillic + Latin), no external requests
const FONTS = [
    { id: 'noto', label: t('Noto Sans (стандартный)'), css: '"Noto Sans", sans-serif' },
    { id: 'system', label: t('Системный'), css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
    { id: 'inter', label: 'Inter', css: '"Inter", sans-serif' },
    { id: 'manrope', label: 'Manrope', css: '"Manrope", sans-serif' },
    { id: 'onest', label: 'Onest', css: '"Onest", sans-serif' },
    { id: 'golos', label: 'Golos Text', css: '"Golos Text", sans-serif' },
    { id: 'rubik', label: 'Rubik', css: '"Rubik", sans-serif' },
    { id: 'nunito', label: 'Nunito', css: '"Nunito", sans-serif' },
    { id: 'montserrat', label: 'Montserrat', css: '"Montserrat", sans-serif' },
    { id: 'raleway', label: 'Raleway', css: '"Raleway", sans-serif' },
    { id: 'exo2', label: 'Exo 2', css: '"Exo 2", sans-serif' },
    { id: 'comfortaa', label: t('Comfortaa (округлый)'), css: '"Comfortaa", sans-serif' },
    { id: 'unbounded', label: t('Unbounded (широкий)'), css: '"Unbounded", sans-serif' },
    { id: 'ptserif', label: t('PT Serif (с засечками)'), css: '"PT Serif", serif' },
    { id: 'literata', label: t('Literata (книжный)'), css: '"Literata", serif' },
    { id: 'lora', label: t('Lora (с засечками)'), css: '"Lora", serif' },
    { id: 'jetbrains', label: t('JetBrains Mono (моноширинный)'), css: '"JetBrains Mono", monospace' },
];
export function applyFont(id = localStorage.getItem('nlui_font') || 'noto') {
    const f = FONTS.find(x => x.id === id) || FONTS[0];
    document.getElementById('nlui-font-link')?.remove(); // Google Fonts link from older versions
    document.documentElement.style.setProperty('--mainFontFamily', f.css);
}

const REASONING_KEY = 'nlui_show_reasoning';

const SECTIONS = [
    {
        title: t('Чат'), items: [
            { type: 'select', id: 'send_on_enter', label: t('Отправка по Enter'), options: [['-1', t('Нет')], ['0', t('Авто (ПК)')], ['1', t('Да')]] },
            { type: 'check', id: 'swipes-checkbox', label: t('Свайпы — листать варианты ответа') },
            { type: 'check', id: 'messageTimestampsEnabled', label: t('Время у сообщений') },
            { type: 'check', id: 'auto_scroll_chat_to_bottom', label: t('Прокручивать к новому сообщению') },
            { type: 'check', id: 'confirm_message_delete', label: t('Спрашивать перед удалением сообщения') },
            { type: 'check', id: 'restore_user_input', label: t('Помнить недописанное сообщение') },
            { type: 'check', id: 'auto-load-chat-checkbox', label: t('Открывать последний чат при запуске') },
        ],
    },
    {
        title: t('Вид'), items: [
            { type: 'local', id: 'nlui_theme', label: t('Тема'), options: [['system', t('Как в системе')], ['dark', t('Тёмная')], ['light', t('Светлая')], ['oled', t('Чёрная')], ['midnight', t('Полночь')], ['coffee', t('Кофейная')]], def: 'dark', apply: applyTheme },
            { type: 'local', id: 'nlui_font', label: t('Шрифт'), options: FONTS.map(f => [f.id, f.label]), def: 'noto', apply: applyFont },
            { type: 'select', id: 'avatar_style', label: t('Форма аватарок'), options: { '0': t('Круг'), '2': t('Квадрат') } },
            { type: 'local', id: 'nlui_av_quality', label: t('Качество аватарок'), options: { full: t('Исходное'), std: t('Стандарт'), thumb: t('Меньше') }, def: 'thumb', reload: true },
            { type: 'local', id: 'nlui_av_blur', label: t('Размытие аватарок'), options: [['all', t('Везде')], ['home', t('На главной')], ['off', t('Выкл')]], def: 'off', apply: applyAvatarBlur },
            { type: 'select', id: 'chat_display', label: t('Стиль сообщений'), options: { '0': t('Плоский'), '1': t('Пузыри'), '2': t('Документ') } },
            { type: 'check', id: 'waifuMode', label: t('Режим визуальной новеллы') },
            { type: 'check', id: 'hideChatAvatarsEnabled', label: t('Скрыть аватарки в чате') },
            { type: 'range', id: 'chat_width_slider', label: t('Ширина чата'), suffix: '%' },
            { type: 'range', id: 'font_scale', label: t('Размер текста'), fmt: v => Math.round(v * 100) + '%' },
            { type: 'range', id: 'blur_strength', label: t('Размытие фона под сообщениями') },
            { type: 'check', id: 'reduced_motion', label: t('Меньше анимаций') },
        ],
    },
    {
        title: t('Ответы'), items: [
            { type: 'check', id: 'smooth_streaming', label: t('Плавный вывод текста') },
            { type: 'check', id: 'stream_fade_in', label: t('Текст проявляется постепенно') },
            { type: 'localcheck', id: FIX_KEY, label: t('Чинить разметку: *действия* и "речь"'), def: true, apply: setFixMarkdown },
            { type: 'localcheck', id: CONTINUE_KEY, label: t('«Продолжить» без повторов и бреда'), def: true, apply: setSmartContinue },
            { type: 'check', id: 'play_message_sound', label: t('Звук нового сообщения') },
            { type: 'localcheck', id: TYPING_KEY, label: t('«Печатает…», пока готовится ответ'), def: true, apply: setTypingOn },
            { type: 'localcheck', id: REACT_KEY, label: t('Реакции-эмодзи во время ответа'), def: true, apply: setReactionsOn },
            { type: 'localcheck', id: MEMORY_KEY, label: t('Память чата'), def: true, apply: setMemoryOn },
            { type: 'localcheck', id: REASONING_KEY, label: t('Показывать размышления модели'), def: true, apply: applyReasoning },
        ],
    },
];

const ACTIONS = [
    { icon: 'fa-rotate', label: t('Перерисовать чат'), sel: '#reload_chat' },
    { icon: 'fa-broom', label: t('Очистка файлов'), sel: '#data_maid_button' },
];

const ACCENTS = [['#8b5cf6', '#e879f9'], ['#3b82f6', '#22d3ee'], ['#10b981', '#a3e635'], ['#f43f5e', '#fb923c'], ['#ec4899', '#f472b6'], ['#64748b', '#cbd5e1']];
const ACCENT_KEY = 'nlui_accent';
const shift = (hex, deg) => { // second gradient colour: a hue shift
    const n = parseInt(hex.slice(1), 16); let r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    let h = 0, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + deg + 360) % 360; const l2 = Math.min(.75, l + .12);
    const f = (k) => { const a = s * Math.min(l2, 1 - l2), x = (k + h / 30) % 12; return Math.round(255 * (l2 - a * Math.max(-1, Math.min(x - 3, 9 - x, 1)))); };
    return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
};
export function applyAccent(a = JSON.parse(localStorage.getItem(ACCENT_KEY) || 'null') || ACCENTS[0]) {
    // Custom colour: the second gradient colour is a lighter shade of the same hue (a hue shift turned blue/red purple)
    if (!ACCENTS.some(p => p[0] === a[0])) a = [a[0], shift(a[0], 0)];
    document.documentElement.style.setProperty('--nlui-accent', a[0]);
    document.documentElement.style.setProperty('--nlui-accent2', a[1]);
    localStorage.setItem(ACCENT_KEY, JSON.stringify(a));
    document.dispatchEvent(new Event('nlui-accent'));
}
const curAccent = () => JSON.parse(localStorage.getItem(ACCENT_KEY) || 'null') || ACCENTS[0];

/** Avatar blur: a class on body, hover reveals. */
// Model reasoning ("Thought for …") under messages: shown or hidden. It is still received and kept in the chat.
export function applyReasoning(on = (localStorage.getItem(REASONING_KEY) ?? '1') === '1') {
    localStorage.setItem(REASONING_KEY, on ? '1' : '0');
    document.body.classList.toggle('nlui-no-reasoning', !on);
}

// ---------- Theme ----------
const THEMES = ['dark', 'light', 'oled', 'midnight', 'coffee'];
const darkMq = window.matchMedia?.('(prefers-color-scheme: dark)');
/** Interface theme: one of THEMES, or "system" (dark or light as the OS is set). */
export function applyTheme(v = localStorage.getItem('nlui_theme') || 'dark') {
    const theme = v === 'system' ? (darkMq && !darkMq.matches ? 'light' : 'dark') : (THEMES.includes(v) ? v : 'dark');
    for (const x of THEMES) document.body.classList.toggle(`nlui-theme-${x}`, x === theme && x !== 'dark');
    document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark';
}
darkMq?.addEventListener?.('change', () => { if ((localStorage.getItem('nlui_theme') || 'dark') === 'system') applyTheme(); });

export function applyAvatarBlur(v = localStorage.getItem('nlui_av_blur') || 'off') {
    document.body.classList.toggle('nlui-blur-all', v === 'all');
    document.body.classList.toggle('nlui-blur-home', v === 'home');
}

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const native = (id) => document.getElementById(id);

function rowHtml(it) {
    if (it.type === 'localcheck') {
        return `<label class="nlui-us-row"><span>${esc(it.label)}</span>
            <input type="checkbox" class="nlui-switch" data-for="${it.id}"></label>`;
    }
    if (it.type === 'local') {
        return `<div class="nlui-us-row nlui-us-segrow"><span>${esc(it.label)}</span>
            <div class="nlui-seg" data-for="${it.id}">${(Array.isArray(it.options) ? it.options : Object.entries(it.options)).map(([v, t]) => `<button type="button" data-v="${v}">${esc(t)}</button>`).join('')}</div></div>`;
    }
    const n = native(it.id);
    if (!n) return '';
    if (it.type === 'check') {
        return `<label class="nlui-us-row"><span>${esc(it.label)}</span>
            <input type="checkbox" class="nlui-switch" data-for="${it.id}"></label>`;
    }
    if (it.type === 'select') {
        return `<div class="nlui-us-row nlui-us-segrow"><span>${esc(it.label)}</span>
            <div class="nlui-seg" data-for="${it.id}">${(Array.isArray(it.options) ? it.options : Object.entries(it.options)).map(([v, t]) => `<button type="button" data-v="${v}">${esc(t)}</button>`).join('')}</div></div>`;
    }
    return `<div class="nlui-us-row nlui-us-range"><div class="nlui-us-range-top"><span>${esc(it.label)}</span><b data-val="${it.id}"></b></div>
        <input type="range" data-for="${it.id}" min="${n.min}" max="${n.max}" step="${n.step}"></div>`;
}

const allItems = () => SECTIONS.flatMap(s => s.items);

function sync(root) {
    for (const it of allItems()) {
        if (it.type === 'localcheck') {
            const el = root.querySelector(`[data-for="${it.id}"]`);
            if (el) el.checked = (localStorage.getItem(it.id) ?? (it.def ? '1' : '0')) === '1';
            continue;
        }
        if (it.type === 'local') {
            const el = root.querySelector(`[data-for="${it.id}"]`);
            if (el) markSeg(el, localStorage.getItem(it.id) || it.def);
            continue;
        }
        const n = native(it.id), el = root.querySelector(`[data-for="${it.id}"]`);
        if (!n || !el) continue;
        if (it.type === 'check') el.checked = n.checked;
        else if (it.type === 'select') markSeg(el, n.value);
        else el.value = n.value;
        if (it.type === 'range') root.querySelector(`[data-val="${it.id}"]`).textContent = it.fmt ? it.fmt(Number(n.value)) : n.value + (it.suffix || '');
    }
}

function markSeg(seg, v) {
    seg.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === String(v)));
}

function push(el, segValue) {
    const it = allItems().find(x => x.id === el.dataset.for);
    if (it.type === 'localcheck') { it.apply(el.checked); return; }
    if (segValue !== undefined) el = { value: segValue, checked: false, dataset: el.dataset };
    if (it.type === 'local') {
        if ((localStorage.getItem(it.id) || it.def) === el.value) return;
        localStorage.setItem(it.id, el.value);
        if (it.apply) { it.apply(el.value); return; }
        if (it.reload) { toastr.info(t('Применяю…')); setTimeout(() => location.reload(), 400); }
        return;
    }
    const n = native(it.id);
    if (it.type === 'check') { if (n.checked === el.checked) return; n.checked = el.checked; }
    else n.value = el.value;
    $(n).trigger('input').trigger('change');
}

/** List of ST UI languages; the default follows the system (setting unset). */
async function loadUiLanguages(root) {
    const seg = root.querySelector('[data-choice="uilang"]');
    try {
        const list = await (await fetch('/locales/lang.json')).json();
        const langs = [{ lang: 'en', display: 'English' }, ...list.filter(l => l.lang !== 'en')];
        seg.insertAdjacentHTML('beforeend', langs.map(l => `<button type="button" data-v="${esc(l.lang)}">${esc(l.display)}</button>`).join(''));
    } catch (err) { console.warn('[nl-ui] languages', err); }
    markSeg(seg, localStorage.getItem('language') || '');
}

/**
 * "Background" tile: fit style + a thumbnail of the current background; the thumbnail opens the gallery.
 * The gallery is ST's own (moved, so its handlers keep working) and lives in a hidden holder between openings.
 */
function initBgTile(root) {
    const bgWin = document.getElementById('Backgrounds');
    if (!bgWin) return;
    const gallery = document.createElement('div');
    gallery.className = 'nlui-bgwin nlui-bg-gallery';
    gallery.append(...bgWin.children);
    const fit = gallery.querySelector('.nlui-bg-fit');
    if (fit) root.querySelector('.nlui-us-bgfit').append(fit);
    const holder = document.createElement('div');
    holder.hidden = true;
    holder.append(gallery);
    document.body.append(holder);

    const thumb = root.querySelector('.nlui-us-bgthumb');
    const bg1 = document.getElementById('bg1');
    const paint = () => { thumb.style.backgroundImage = bg1 ? getComputedStyle(bg1).backgroundImage : ''; };
    paint();
    if (bg1) new MutationObserver(paint).observe(bg1, { attributes: true, attributeFilter: ['style', 'class'] });

    thumb.addEventListener('click', () => {
        const w = document.createElement('div');
        w.className = 'nlui-modal';
        w.innerHTML = `
            <div class="nlui-modal-box nlui-bg-picker">
                <div class="nlui-modal-head"><span class="nlui-bg-picker-title">${t('Выбор фона')}</span>
                    <button type="button" class="nlui-btn nlui-round" data-act="close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
                <div class="nlui-modal-body"></div>
            </div>`;
        w.querySelector('.nlui-modal-body').append(gallery);
        // "Upload background" sits right after the title while the window is open (a label for ST's file input: works anywhere)
        const up = w.querySelector('#add_background_button_top');
        const upSpot = up && document.createComment('nlui-bg-upload');
        if (up) { up.before(upSpot); w.querySelector('.nlui-bg-picker-title').append(up); }
        document.body.append(w);
        requestAnimationFrame(() => w.classList.add('open'));
        const close = () => {
            document.removeEventListener('keydown', onKey, true);
            w.classList.remove('open');
            setTimeout(() => { upSpot?.replaceWith(up); holder.append(gallery); w.remove(); paint(); }, 160);
        };
        const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !document.getElementById('nlui-bgfx')) { e.stopPropagation(); close(); } };
        document.addEventListener('keydown', onKey, true);
        w.addEventListener('click', (e) => {
            if (e.target === w || e.target.closest('[data-act="close"]')) return close();
            // Picking a background (not its action buttons) closes the window
            if (e.target.closest('.bg_example') && !e.target.closest('.jg-menu, .jg-button')) setTimeout(close, 120);
        });
    });
}

export function initUserSettings() {
    const block = document.getElementById('user-settings-block');
    if (!block || block.querySelector('#nlui-us')) return;
    block.classList.add('nlui-us-block');
    const root = document.createElement('div');
    root.id = 'nlui-us';
    root.innerHTML = `
        <div class="nlui-modal-head nlui-panel-modalhead"><span>${t('Настройки интерфейса')}</span>
            <button type="button" class="nlui-btn nlui-round" data-us-close title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
        <div class="nlui-us-title">${t('Цвет интерфейса')}</div><section>
            <div class="nlui-us-row"><span>${t('Акцент')}</span><div class="nlui-us-colors">
                ${ACCENTS.map((a, i) => `<button type="button" data-accent="${i}" style="background:linear-gradient(135deg,${a[0]},${a[1]})"></button>`).join('')}
                <input type="color" class="nlui-us-custom" title="${t('Свой цвет')}"></div></div></section>
        <div class="nlui-us-title">${t('Фон')}</div><section class="nlui-us-bg">
            <div class="nlui-us-row nlui-us-segrow"><span>${t('Стиль')}</span><div class="nlui-us-bgfit"></div></div>
            <div class="nlui-us-row"><span>${t('Фон')}</span><button type="button" class="nlui-us-bgthumb" title="${t('Выбрать фон')}"></button></div>
        </section>
        <div class="nlui-us-title">${t('Язык интерфейса')}</div><section>
            <div class="nlui-us-row nlui-us-segrow"><span>${t('Язык')}</span><div class="nlui-seg" data-choice="uilang"><button type="button" data-v="">${t('Как в системе')}</button></div></div>
        </section>
        <div class="nlui-us-title">${t('Язык персонажей')}</div><section>
            <div class="nlui-us-row nlui-us-segrow nlui-us-langrow"><span>${t('Имена и ответы')}</span>
                <div class="nlui-seg nlui-seg-wrap" data-lang>${LANGS.map(([v, t]) => `<button type="button" data-v="${v}">${esc(t)}</button>`).join('')}</div></div>
            <div class="nlui-us-row"><span>${t('Имена и описания')}<small class="nlui-us-sub" data-lang-status></small></span>
                <button type="button" class="nlui-pill" data-lang-refresh><i class="fa-solid fa-language"></i> ${t('Обновить')}</button></div>
            <label class="nlui-us-row"><span>${t('Нейросеть отвечает на этом языке')}</span><input type="checkbox" class="nlui-switch" data-reply-lang></label>
            <small class="nlui-extra-hint nlui-us-note">${t('Нейросеть получает только список имён и переводит их для показа. В промпте имена остаются оригинальными.')}</small>
        </section>
        ${SECTIONS.map(s => `<div class="nlui-us-title">${esc(s.title)}</div><section>${s.items.map(rowHtml).join('')}</section>`).join('')}
        <div class="nlui-us-title">${t('Сервис')}</div><section>
            <div class="nlui-us-actions">${ACTIONS.map((a, i) => `<button type="button" class="nlui-pill" data-act="${i}"><i class="fa-solid ${a.icon}"></i> ${esc(a.label)}</button>`).join('')}</div>
        </section>`;
    block.prepend(root);
    initBgTile(root);
    // ST's rectangle/rounded shapes break the chat layout: keep only circle and square
    const av = native('avatar_style');
    if (av && !['0', '2'].includes(av.value)) { av.value = '0'; $(av).trigger('change'); }

    root.addEventListener('input', (e) => {
        if (!e.target.dataset.for) return;
        push(e.target);
        sync(root);
    });
    root.addEventListener('change', (e) => { if (e.target.dataset.for) push(e.target); });
    const markAccent = () => {
        const a = curAccent();
        root.querySelectorAll('[data-accent]').forEach(b => b.classList.toggle('on', ACCENTS[b.dataset.accent][0] === a[0]));
        root.querySelector('.nlui-us-custom').value = a[0];
    };
    root.querySelector('.nlui-us-custom').addEventListener('input', (e) => { e.stopPropagation(); applyAccent([e.target.value, shift(e.target.value, 0)]); markAccent(); });
    const langSeg = root.querySelector('[data-lang]');
    const langStatus = () => {
        markSeg(langSeg, langSetting());
        const n = translatedCount();
        root.querySelector('[data-lang-status]').textContent = langSetting() === 'orig' ? t('показываются как в карточках')
            : n ? `${t('переведено:')} ${n} · ${langLabel()}` : t('ещё не переведены — нажмите «Обновить»');
        const online = (() => { const st = SillyTavern.getContext().onlineStatus; return !!st && st !== 'no_connection'; })();
        const rb = root.querySelector('[data-lang-refresh]');
        rb.disabled = langSetting() === 'orig' || !online;
        rb.title = online ? '' : t('Нет подключения к API');
        root.querySelector('[data-reply-lang]').checked = replyLangOn();
    };
    const runTranslate = async () => {
        const btn = root.querySelector('[data-lang-refresh]');
        const html = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = t('<i class="fa-solid fa-spinner fa-spin"></i> Перевожу…');
        try { const n = await translateNames(); toastr.success(`${t('Имена и описания переведены. Имён:')} ${n}`); }
        catch (err) { console.error('[nl-ui] names', err); toastr.error(t('Не удалось перевести имена — проверьте подключение к API')); }
        finally { btn.innerHTML = html; langStatus(); }
    };
    SillyTavern.getContext().eventSource.on(SillyTavern.getContext().event_types.ONLINE_STATUS_CHANGED, () => langStatus());
    root.querySelector('[data-reply-lang]').addEventListener('change', (e) => { e.stopPropagation(); setReplyLang(e.target.checked); });
    root.addEventListener('click', (e) => {
        if (e.target.closest('[data-us-close]')) { document.getElementById('nlui-backdrop')?.click(); return; }
        const ub = e.target.closest('[data-choice="uilang"] [data-v]');
        if (ub) {
            const cur = localStorage.getItem('language') || '';
            if (ub.dataset.v === cur) return;
            if (ub.dataset.v) localStorage.setItem('language', ub.dataset.v); else localStorage.removeItem('language');
            toastr.info(t('Применяю…'));
            setTimeout(() => location.reload(), 400);
            return;
        }
        if (e.target.closest('[data-lang-refresh]')) { runTranslate(); return; }
        const lb = e.target.closest('[data-lang] [data-v]');
        if (lb) {
            if (lb.dataset.v === langSetting()) return;
            setLangSetting(lb.dataset.v); langStatus();
            if (lb.dataset.v !== 'orig' && !translatedCount()) runTranslate();
            return;
        }
        const sb = e.target.closest('.nlui-seg [data-v]');
        if (sb) { const seg = sb.closest('.nlui-seg'); push(seg, sb.dataset.v); markSeg(seg, sb.dataset.v); return; }
        const ab = e.target.closest('[data-accent]');
        if (ab) { applyAccent(ACCENTS[ab.dataset.accent]); markAccent(); return; }
        const b = e.target.closest('[data-act]');
        if (!b) return;
        $(ACTIONS[Number(b.dataset.act)].sel).trigger('click');
    });
    new MutationObserver(() => { if (block.classList.contains('openDrawer')) sync(root); })
        .observe(block, { attributes: true, attributeFilter: ['class'] });
    sync(root);
    langStatus();
    loadUiLanguages(root);
    enhanceChoices(root);
    applyAccent();
    applyAvatarBlur();
    applyTheme();
    applyFont();
    applyReasoning();
    markAccent();
}
