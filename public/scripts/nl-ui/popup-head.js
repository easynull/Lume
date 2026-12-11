// ST windows that only offer a "Close" (or "Done") button at the bottom get a Lume header instead:
// a large title and a cross on the right; the footer with "Close" goes away.
import { t } from './i18n.js';

const CLOSE_RE = /^\s*(close|закрыть|done|готово)\s*$/i;
// Windows without a heading of their own
const TITLES = [
    ['.extensions_info', () => t('Управление расширениями')],
    ['.dataMaidDialogContainer', () => t('Очистка файлов')],
];

const shown = (el) => el && el.style.display !== 'none' && !el.classList.contains('displayNone');

/** The heading the window starts with (nothing but empty space before it), if any. */
function leadingHeading(content) {
    const h = content.querySelector('h1, h2, h3');
    if (!h) return null;
    const range = document.createRange();
    range.setStart(content, 0);
    range.setEndBefore(h);
    return range.toString().trim() ? null : h;
}

/** Lume header: the title and a cross that presses the given ST button (whatever ST does on close still runs). */
function addHead(dlg, title, closeBtn) {
    const head = document.createElement('div');
    head.className = 'nlui-modal-head nlui-popup-head';
    head.innerHTML = `<span></span><button type="button" class="nlui-btn nlui-round" title="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button>`;
    head.querySelector('span').textContent = title;
    head.querySelector('button').addEventListener('click', () => closeBtn.click());
    dlg.querySelector('.popup-content').before(head);
}

/** Extension install: header with a cross instead of "Cancel", fields with hints, short button names. */
function decorateInstall(dlg) {
    const cancel = dlg.querySelector('.popup-button-cancel');
    addHead(dlg, t('Установка расширения'), cancel);
    dlg.classList.add('nlui-install-dlg');
    const url = dlg.querySelector('.popup-input');
    if (url) { url.rows = 1; url.placeholder = 'https://github.com/author/extension-name'; }
    const branch = dlg.querySelector('#extension_branch_name');
    if (branch) branch.placeholder = 'main, dev, v1.0.0';
    const ok = dlg.querySelector('.popup-button-ok');
    const all = [...dlg.querySelectorAll('.popup-controls .menu_button')].find(b => b !== ok && b !== cancel);
    if (all) { ok.textContent = t('Только мне'); all.textContent = t('Для всех пользователей'); }
    else ok.textContent = t('Установить');
}

function decorate(dlg) {
    if (dlg.dataset.nluiHead) return;
    const content = dlg.querySelector('.popup-content');
    if (content?.querySelector('.nlui-install-ext')) { dlg.dataset.nluiHead = '1'; decorateInstall(dlg); return; }
    // Expanded text editor ("Expand" next to a field): its title in the header, a cross instead of "OK"
    if (content?.querySelector('.maximized_textarea')) {
        const ok = dlg.querySelector('.popup-button-ok');
        if (!ok) return;
        dlg.dataset.nluiHead = '1';
        const src = content.querySelector('.nlui-max-title');
        src?.classList.add('nlui-popup-head-src');
        addHead(dlg, src?.textContent.trim() || t('Редактор'), ok);
        dlg.classList.add('nlui-closehead', 'nlui-max-dlg');
        return;
    }
    const controls = dlg.querySelector('.popup-controls');
    const ok = controls?.querySelector('.popup-button-ok');
    const buttons = [...(controls?.children || [])].filter(shown);
    if (!ok || buttons.length !== 1 || buttons[0] !== ok || !CLOSE_RE.test(ok.textContent)) return;
    if ([...dlg.querySelectorAll('.popup-input, .popup-inputs')].some(shown)) return;
    dlg.dataset.nluiHead = '1';
    let title = TITLES.find(([sel]) => content.querySelector(sel))?.[1]() || '';
    const h = title ? null : leadingHeading(content);
    if (h) { title = h.textContent.replace(/\s+/g, ' ').replace(/:$/, '').trim(); h.classList.add('nlui-popup-head-src'); }
    addHead(dlg, title, ok);
    dlg.classList.add('nlui-closehead');
}

export function initPopupHead() {
    new MutationObserver((records) => {
        for (const r of records) for (const n of r.addedNodes) {
            if (n.nodeType === 1 && n.matches('dialog.popup')) decorate(n);
        }
    }).observe(document.body, { childList: true });
}
