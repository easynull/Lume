// Default assistant icon: a robot head in the accent colour instead of a picture.
// Shown wherever the default assistant's avatar (default_Assistant.png) appears,
// until the user saves their own avatar for it.

const FILE = 'default_Assistant.png';
const CUSTOM_KEY = 'nlui_asst_custom';
const MARK = 'nluiAsst';
let url = null;

const accent = () => {
    const s = getComputedStyle(document.documentElement);
    return [s.getPropertyValue('--nlui-accent').trim() || '#8b5cf6', s.getPropertyValue('--nlui-accent2').trim() || '#e879f9'];
};

/** Draw the robot glyph (Font Awesome) on a dark square. */
async function draw(size = 256) {
    try { await document.fonts.load('900 64px "Font Awesome 6 Free"'); } catch { /* font may already be loaded */ }
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = '#23232a';
    g.fillRect(0, 0, size, size);
    const [a1, a2] = accent();
    const grad = g.createLinearGradient(0, size, size, 0);
    grad.addColorStop(0, a1);
    grad.addColorStop(1, a2);
    g.fillStyle = grad;
    g.font = `900 ${Math.round(size * 0.46)}px "Font Awesome 6 Free"`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('', size / 2, size / 2 + size * 0.02);
    return c;
}

/** PNG for the avatar file of a newly created assistant. */
export async function assistantIconBlob() {
    const c = await draw(512);
    return new Promise(r => c.toBlob(r, 'image/png'));
}

const isDefault = (src) => src && src.includes(FILE) && !localStorage.getItem(CUSTOM_KEY);

function apply(root = document) {
    if (!url) return;
    root.querySelectorAll?.('img').forEach((img) => {
        const src = img.getAttribute('src');
        if (img.dataset[MARK]) {
            if (src === url) return;
            delete img.dataset[MARK]; // something else (a new avatar, a crop preview) replaced the icon: leave it
        }
        if (isDefault(src)) {
            img.dataset[MARK] = '1';
            img.src = url;
        }
    });
}

async function refresh() {
    url = (await draw()).toDataURL('image/png');
    document.querySelectorAll(`img[data-nlui-asst]`).forEach(img => { img.src = url; });
    apply();
}

/** The user saved their own avatar for the assistant: stop replacing it. */
export function markAssistantCustom(avatar) {
    if (avatar !== FILE) return;
    localStorage.setItem(CUSTOM_KEY, '1');
    document.querySelectorAll('img[data-nlui-asst]').forEach((img) => { delete img.dataset[MARK]; });
}

/** A new default assistant was created: use the robot again. */
export function resetAssistantIcon() {
    localStorage.removeItem(CUSTOM_KEY);
}

export function initAssistantIcon() {
    refresh();
    let queued = false;
    new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; apply(); });
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
    document.addEventListener('nlui-accent', refresh);
    globalThis.nluiAssistantIconBlob = assistantIconBlob;
    globalThis.nluiResetAssistantIcon = resetAssistantIcon;
}
