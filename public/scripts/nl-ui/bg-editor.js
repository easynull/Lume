// Background editor: effects are rendered once on a canvas and saved as a finished JPG
// into the ST backgrounds folder. The browser then just uses the cached image; effects are never recomputed.
import { activeBackground, getBackgroundPath, getBackgrounds, isPhoneBackground, isPhoneDevice, setBackground } from '../backgrounds.js';

import { t } from './i18n.js';
import { fill } from './range-fill.js';
const ctx = () => SillyTavern.getContext();
const $ = window.jQuery;
const STORE_KEY = 'nlui_bg_fx'; // { "<fx file>": { source: "<source file>", params: {...} } }
const MAX_SIDE = 2560;          // size cap for the finished background (loads faster)

const DEFAULTS = { blur: 0, brightness: 100, contrast: 100, saturate: 100, hue: 0, darken: 0, tintColor: '#8b5cf6', tint: 0, vignette: 0, shade: 0, shadeTo: 50, shadeSide: 'bottom', grain: 0, grayscale: 0 };
// Side the shade comes from: [label, gradient from (x0, y0) to (x1, y1) in fractions of the picture]
const SHADE_SIDES = { bottom: [t('Снизу'), [0, 1, 0, 0]], top: [t('Сверху'), [0, 0, 0, 1]], left: [t('Слева'), [0, 0, 1, 0]], right: [t('Справа'), [1, 0, 0, 0]] };
const SLIDERS = [
    { key: 'blur', label: t('Размытие'), min: 0, max: 40, step: 1, unit: 'px' },
    { key: 'brightness', label: t('Яркость'), min: 20, max: 180, step: 1, unit: '%' },
    { key: 'contrast', label: t('Контраст'), min: 40, max: 180, step: 1, unit: '%' },
    { key: 'saturate', label: t('Насыщенность'), min: 0, max: 220, step: 1, unit: '%' },
    { key: 'hue', label: t('Сдвиг цвета'), min: -180, max: 180, step: 1, unit: '°' },
    { key: 'grayscale', label: t('Чёрно-белое'), min: 0, max: 100, step: 1, unit: '%' },
    { key: 'darken', label: t('Затемнение'), min: 0, max: 90, step: 1, unit: '%' },
    { key: 'tint', label: t('Тонировка'), min: 0, max: 80, step: 1, unit: '%' },
    { key: 'vignette', label: t('Виньетка'), min: 0, max: 100, step: 1, unit: '%' },
    { key: 'shade', label: t('Тень с края'), min: 0, max: 100, step: 1, unit: '%' },
    { key: 'shadeTo', label: t('Тень до уровня'), min: 5, max: 100, step: 1, unit: '%' },
    { key: 'grain', label: t('Зерно'), min: 0, max: 60, step: 1, unit: '%' },
];
const PRESETS = {
    'Без эффектов': {},
    'Ночь': { brightness: 70, contrast: 110, saturate: 80, darken: 25, tintColor: '#3b2a6e', tint: 25, vignette: 55 },
    'Мягкий фокус': { blur: 10, brightness: 85, saturate: 90, darken: 20, vignette: 30 },
    'Кино': { contrast: 125, saturate: 75, tintColor: '#14324a', tint: 18, vignette: 60, grain: 18 },
    'Неон': { contrast: 115, saturate: 160, hue: -15, darken: 15, tintColor: '#b5179e', tint: 20, vignette: 40 },
    'Под текст': { blur: 16, brightness: 60, saturate: 70, darken: 35, vignette: 35 },
};

const readStore = () => { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch { return {}; } };
const writeStore = (s) => localStorage.setItem(STORE_KEY, JSON.stringify(s));

/** File name of the background this device shows (ignoring chat locks; a phone may have its own). */
export function currentBackgroundFile() {
    return activeBackground().name || '';
}

function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(t('Не удалось загрузить картинку')));
        img.src = url;
    });
}

/** Draws the image with effects onto a canvas of the given size. scale: how many times smaller than the original (for previews). */
function renderFx(canvas, img, p, scale = 1) {
    const w = canvas.width, h = canvas.height;
    const g = canvas.getContext('2d');
    g.save();
    g.clearRect(0, 0, w, h);
    const blur = p.blur * scale * (w / 1600); // blur scales with size
    g.filter = [
        blur > 0 ? `blur(${blur.toFixed(2)}px)` : '',
        `brightness(${p.brightness}%)`, `contrast(${p.contrast}%)`, `saturate(${p.saturate}%)`,
        p.hue ? `hue-rotate(${p.hue}deg)` : '', p.grayscale ? `grayscale(${p.grayscale}%)` : '',
    ].filter(Boolean).join(' ') || 'none';
    // Zoom in slightly when blurring so there is no transparent rim at the edges
    const pad = blur > 0 ? blur * 3 : 0;
    g.drawImage(img, -pad, -pad, w + pad * 2, h + pad * 2);
    g.filter = 'none';
    if (p.tint > 0) {
        g.globalCompositeOperation = 'soft-light';
        g.globalAlpha = p.tint / 100 * 1.6 > 1 ? 1 : p.tint / 100 * 1.6;
        g.fillStyle = p.tintColor;
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = p.tint / 100 * 0.35;
        g.fillRect(0, 0, w, h);
        g.globalAlpha = 1;
    }
    if (p.darken > 0) {
        g.fillStyle = `rgba(0,0,0,${p.darken / 100})`;
        g.fillRect(0, 0, w, h);
    }
    if (p.vignette > 0) {
        const r = Math.hypot(w, h) / 2;
        const grad = g.createRadialGradient(w / 2, h / 2, r * (0.75 - p.vignette / 250), w / 2, h / 2, r);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.92, p.vignette / 100)})`);
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    }
    // Shade from one side: full strength at that edge, fading out at shadeTo % of the picture (50% = the centre)
    if (p.shade > 0) {
        const [x0, y0, x1, y1] = (SHADE_SIDES[p.shadeSide] || SHADE_SIDES.bottom)[1];
        const k = p.shadeTo / 100;
        const grad = g.createLinearGradient(x0 * w, y0 * h, (x0 + (x1 - x0) * k) * w, (y0 + (y1 - y0) * k) * h);
        const a = p.shade / 100;
        for (const [at, part] of [[0, 1], [0.3, 0.75], [0.6, 0.38], [0.85, 0.1], [1, 0]]) grad.addColorStop(at, `rgba(0,0,0,${a * part})`);
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    }
    if (p.grain > 0) {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 256;
        const tg = tile.getContext('2d');
        const data = tg.createImageData(256, 256);
        const a = Math.round(p.grain / 100 * 90);
        for (let i = 0; i < data.data.length; i += 4) {
            const v = Math.random() * 255;
            data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
            data.data[i + 3] = a;
        }
        tg.putImageData(data, 0, 0);
        g.globalCompositeOperation = 'overlay';
        g.fillStyle = g.createPattern(tile, 'repeat');
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'source-over';
    }
    g.restore();
}

function fitSize(img, maxSide) {
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    return { w: Math.round(img.naturalWidth * k), h: Math.round(img.naturalHeight * k) };
}

/** Open the editor for an ST background file. */
export async function openBgEditor(file = currentBackgroundFile()) {
    if (!file) { toastr.info(t('Сначала выберите фон')); return; }
    const store = readStore();
    const saved = store[file];
    const sourceFile = saved?.source || file;
    const params = { ...DEFAULTS, ...(saved?.params || {}) };

    let img;
    try { img = await loadImage(getBackgroundPath(sourceFile)); } catch (e) { toastr.error(String(e.message || e)); return; }

    document.getElementById('nlui-bgfx')?.remove();
    const w = document.createElement('div');
    w.id = 'nlui-bgfx';
    w.innerHTML = `
        <div class="nlui-bgfx-box">
            <div class="nlui-bgfx-head"><span>${t('Редактор фона')}</span>
                <button type="button" class="nlui-btn nlui-round" data-act="close" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button></div>
            <div class="nlui-bgfx-body">
                <div class="nlui-bgfx-stage"><canvas></canvas><div class="nlui-bgfx-src"></div></div>
                <div class="nlui-bgfx-side">
                    <div class="nlui-bgfx-presets"></div>
                    <div class="nlui-bgfx-sliders"></div>
                    <div class="nlui-bgfx-color">${t('Откуда тень')} <div class="nlui-seg nlui-bgfx-side-pick">${Object.entries(SHADE_SIDES).map(([k, [label]]) => `<button type="button" data-side="${k}">${label}</button>`).join('')}</div></div>
                    <label class="nlui-bgfx-color">${t('Цвет тонировки')} <input type="color"></label>
                </div>
            </div>
            <div class="nlui-bgfx-foot">
                <button type="button" class="nlui-pill" data-act="reset"><i class="fa-solid fa-rotate-left"></i> ${t('Сбросить')}</button>
                <span class="nlui-bgfx-hint">${t('Сохраняется готовой картинкой — эффекты не пересчитываются при каждой загрузке')}</span>
                <button type="button" class="nlui-pill nlui-pill-accent" data-act="save"><i class="fa-solid fa-check"></i> ${t('Сохранить и применить')}</button>
            </div>
        </div>`;
    document.body.append(w);
    requestAnimationFrame(() => w.classList.add('open'));
    w.querySelector('.nlui-bgfx-src').textContent = sourceFile;

    // Preview: a downscaled copy, so sliders move smoothly
    const canvas = w.querySelector('canvas');
    const pv = fitSize(img, 1100);
    canvas.width = pv.w; canvas.height = pv.h;
    const previewScale = pv.w / fitSize(img, MAX_SIDE).w;
    let raf = 0;
    const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => renderFx(canvas, img, params, previewScale)); };

    const sliders = w.querySelector('.nlui-bgfx-sliders');
    const sync = () => {
        for (const s of SLIDERS) {
            const row = sliders.querySelector(`[data-k="${s.key}"]`);
            row.querySelector('input').value = params[s.key];
            fill(row.querySelector('input'));
            row.querySelector('b').textContent = `${params[s.key]}${s.unit}`;
        }
        w.querySelector('.nlui-bgfx-color input').value = params.tintColor;
        w.querySelectorAll('[data-side]').forEach(b => b.classList.toggle('on', b.dataset.side === params.shadeSide));
        redraw();
    };
    for (const s of SLIDERS) {
        const row = document.createElement('label');
        row.className = 'nlui-bgfx-row';
        row.dataset.k = s.key;
        row.innerHTML = `<span>${s.label}</span><b></b><input type="range" min="${s.min}" max="${s.max}" step="${s.step}">`;
        row.querySelector('input').addEventListener('input', (e) => { params[s.key] = Number(e.target.value); row.querySelector('b').textContent = `${params[s.key]}${s.unit}`; redraw(); });
        row.addEventListener('dblclick', () => { params[s.key] = DEFAULTS[s.key]; sync(); });
        sliders.append(row);
    }
    w.querySelector('.nlui-bgfx-side-pick').addEventListener('click', (e) => {
        const b = e.target.closest('[data-side]');
        if (!b) return;
        params.shadeSide = b.dataset.side;
        if (!params.shade) params.shade = 60;
        sync();
    });
    w.querySelector('.nlui-bgfx-color input').addEventListener('input', (e) => { params.tintColor = e.target.value; if (!params.tint) params.tint = 25; sync(); });
    const presets = w.querySelector('.nlui-bgfx-presets');
    for (const [name, p] of Object.entries(PRESETS)) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'nlui-pill'; b.textContent = name;
        b.addEventListener('click', () => { Object.assign(params, DEFAULTS, p); sync(); });
        presets.append(b);
    }
    sync();

    const close = () => { w.classList.remove('open'); setTimeout(() => w.remove(), 160); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', onKey, true);
    w.addEventListener('click', async (e) => {
        if (e.target === w) return close();
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'close') close();
        if (act === 'reset') { Object.assign(params, DEFAULTS); sync(); }
        if (act === 'save') {
            const btn = e.target.closest('button');
            btn.disabled = true; btn.innerHTML = t('<i class="fa-solid fa-spinner fa-spin"></i> Сохраняю…');
            try { await saveFx(img, sourceFile, params); close(); } catch (err) {
                console.error('[nl-ui] bg fx', err);
                toastr.error(t('Не удалось сохранить фон'));
                btn.disabled = false; btn.innerHTML = t('<i class="fa-solid fa-check"></i> Сохранить и применить');
            }
        }
    });
}

async function saveFx(img, sourceFile, params) {
    const isDefault = Object.keys(DEFAULTS).every(k => params[k] === DEFAULTS[k]);
    if (isDefault) { applyBackground(sourceFile); toastr.success(t('Возвращён исходный фон')); return; }

    const { w, h } = fitSize(img, MAX_SIDE);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    renderFx(out, img, params, 1);
    const blob = await new Promise(r => out.toBlob(r, 'image/jpeg', 0.9));
    if (!blob) throw new Error(t('canvas.toBlob вернул пусто'));

    const base = sourceFile.split('/').pop().replace(/\.[^.]+$/, '').replace(/_fx\d*$/, '');
    const name = `${base}_fx${Date.now().toString(36)}.jpg`;
    const form = new FormData();
    form.append('avatar', new File([blob], name, { type: 'image/jpeg' }));
    // A phone keeps its finished backgrounds in its own folder (the PC does not list them)
    const res = await fetch(isPhoneDevice() ? '/api/backgrounds/phone/upload' : '/api/backgrounds/upload', { method: 'POST', headers: ctx().getRequestHeaders({ omitContentType: true }), body: form, cache: 'no-cache' });
    if (!res.ok) throw new Error(await res.text());
    const savedName = await res.text();

    // Remember the source and settings of this file so later edits start from the original
    const store = readStore();
    const old = Object.entries(store).filter(([, v]) => v.source === sourceFile).map(([k]) => k);
    store[savedName] = { source: sourceFile, params: { ...params } };
    writeStore(store);

    applyBackground(savedName);
    await getBackgrounds();
    // Remove previous effect versions of this background so they don't pile up
    for (const f of old) {
        if (f === savedName) continue;
        const phone = isPhoneBackground(f);
        await fetch(phone ? '/api/backgrounds/phone/delete' : '/api/backgrounds/delete', { method: 'POST', headers: ctx().getRequestHeaders(), body: JSON.stringify({ bg: phone ? f.split('/').pop() : f }) }).catch(() => { });
        delete store[f];
    }
    writeStore(store);
    if (old.length) await getBackgrounds();
    toastr.success(t('Фон сохранён с эффектами'));
}

/** Shows the background and remembers it (on a phone only for that phone). */
function applyBackground(file) {
    setBackground(file, `url("${getBackgroundPath(file)}")`);
}

/** "Effects" buttons on each thumbnail and in the backgrounds panel header. */
const BG_FIT = [['cover', t('Заполнить экран')], ['contain', t('Вписать целиком')], ['stretch', t('Растянуть')], ['center', t('По центру')], ['classic', t('Классика')]];
const BG_ACTIONS = { lock: t('Только для этого чата'), unlock: t('Для всех чатов'), edit: t('Переименовать'), delete: t('Удалить фон') };

/** Backgrounds window: localized labels, "Fit" as a list, no folders, auto-select or other clutter. */
function polishBgWindow() {
    const head = document.getElementById('bg-header-fixed');
    if (!head || head.dataset.nlui) return;
    head.dataset.nlui = '1';
    document.getElementById('Backgrounds')?.classList.add('nlui-bgwin');
    const h3 = head.querySelector('h3');
    if (h3) h3.innerHTML = t('Фон');
    // Fit: the native select is hidden and replaced by a list
    const sel = document.getElementById('background_fitting');
    if (sel) {
        const row = document.createElement('div');
        row.className = 'nlui-bg-fit';
        row.innerHTML = `<div class="nlui-seg" data-choice="bgfit">${BG_FIT.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>`;
        sel.after(row);
        const mark = () => row.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === sel.value));
        row.addEventListener('click', (e) => {
            const b = e.target.closest('[data-v]');
            if (!b || sel.value === b.dataset.v) return;
            sel.value = b.dataset.v;
            $(sel).trigger('change');
            mark();
        });
        mark();
        import('./choice.js').then(m => m.enhanceChoices(row));
    }
    const up = document.getElementById('add_background_button_top');
    if (up) { up.title = t('Загрузить фон'); up.querySelector('span')?.remove(); }
    const filter = document.getElementById('bg-filter');
    if (filter) filter.placeholder = t('Поиск фона');
}

function translateBgActions() {
    document.querySelectorAll('#bg_menu_content .jg-button[data-action]:not([data-nlui])').forEach((b) => {
        b.dataset.nlui = '1';
        const tx = BG_ACTIONS[b.dataset.action];
        if (tx) { b.title = tx; b.removeAttribute('data-i18n'); }
    });
}

export function initBgEditorUi() {
    const addButtons = () => {
        document.querySelectorAll('#bg_menu_content .bg_example .jg-menu:not(.nlui-fx-ready)').forEach((menu) => {
            menu.classList.add('nlui-fx-ready');
            const b = document.createElement('div');
            b.className = 'jg-button nlui-fx-btn fa-solid fa-wand-magic-sparkles fa-fw pointer';
            b.title = t('Эффекты');
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                openBgEditor(menu.closest('.bg_example').getAttribute('bgfile'));
            });
            menu.prepend(b);
        });
        translateBgActions();
        const head = document.querySelector('#bg-header-fixed');
        if (head && !document.getElementById('nlui-fx-current')) {
            const btn = document.createElement('div');
            btn.id = 'nlui-fx-current';
            btn.className = 'menu_button menu_button_icon';
            btn.title = t('Эффекты для текущего фона');
            btn.innerHTML = t('<i class="fa-solid fa-wand-magic-sparkles"></i><span>Эффекты</span>');
            btn.addEventListener('click', () => openBgEditor());
            (head.querySelector('#auto_background')?.parentElement || head).prepend(btn);
        }
    };
    addButtons();
    polishBgWindow();
    const target = document.getElementById('bg_tabs');
    if (target) new MutationObserver(addButtons).observe(target, { childList: true, subtree: true });
}
