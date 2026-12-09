// Choice list: a button showing the current value → a vertical list. Works for any number of options.
// Source: a .nlui-seg segment with [data-v] buttons (its handlers save the value); the segment itself is hidden.
import { t } from './i18n.js';
let pop = null;

function closePop() {
    pop?.remove();
    pop = null;
    document.querySelectorAll('.nlui-choice.open').forEach(b => b.classList.remove('open'));
}

function openPop(trigger, seg) {
    if (pop && pop.dataset.for === trigger.dataset.for) { closePop(); return; }
    closePop();
    pop = document.createElement('div');
    pop.className = 'nlui-choice-pop';
    pop.dataset.for = trigger.dataset.for;
    for (const b of seg.querySelectorAll('[data-v]')) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `nlui-choice-item${b.classList.contains('on') ? ' on' : ''}`;
        item.innerHTML = '<span></span><i class="fa-solid fa-check"></i>';
        item.querySelector('span').textContent = b.textContent.trim();
        item.disabled = b.disabled;
        item.addEventListener('click', (e) => { e.stopPropagation(); closePop(); b.click(); });
        pop.append(item);
    }
    document.body.append(pop);
    trigger.classList.add('open');
    const r = trigger.getBoundingClientRect();
    pop.style.minWidth = `${Math.max(r.width, 180)}px`;
    const h = pop.getBoundingClientRect().height;
    const below = window.innerHeight - r.bottom - 8;
    pop.style.left = `${Math.min(Math.max(8, r.right - pop.getBoundingClientRect().width), window.innerWidth - pop.getBoundingClientRect().width - 8)}px`;
    pop.style.top = `${h <= below || r.top < h ? r.bottom + 6 : r.top - h - 6}px`;
    pop.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}

document.addEventListener('click', (e) => { if (pop && !pop.contains(e.target) && !e.target.closest('.nlui-choice')) closePop(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop) { e.stopPropagation(); closePop(); } }, true);
window.addEventListener('resize', closePop);
document.addEventListener('scroll', (e) => { if (pop && !pop.contains(e.target)) closePop(); }, true);

/** Turn segments inside root into choice-list buttons. */
export function enhanceChoices(root) {
    root?.querySelectorAll('.nlui-seg:not(.nlui-choice-src)').forEach((seg) => {
        if (!seg.dataset.for && !seg.hasAttribute('data-lang') && !seg.dataset.choice) return; // only settings with options
        seg.classList.add('nlui-choice-src');
        const key = seg.dataset.for || seg.dataset.choice || 'lang';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nlui-choice';
        btn.dataset.for = key;
        btn.innerHTML = '<span></span><i class="fa-solid fa-chevron-down"></i>';
        seg.after(btn);
        const label = () => { btn.querySelector('span').textContent = seg.querySelector('[data-v].on')?.textContent.trim() || '—'; };
        label();
        new MutationObserver(label).observe(seg, { subtree: true, attributes: true, attributeFilter: ['class'] });
        btn.addEventListener('click', (e) => { e.stopPropagation(); openPop(btn, seg); });
    });
}
