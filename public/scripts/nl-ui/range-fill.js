// Sliders: the part of the track up to the handle is filled with the accent. CSS can't read a range's value,
// so each slider carries it as --nlui-fill (0–100%), refreshed on input and after values are set from code.
export const fill = (el) => {
    const min = el.min === '' ? 0 : Number(el.min);
    const max = el.max === '' ? 100 : Number(el.max);
    const p = max > min ? ((Number(el.value) - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--nlui-fill', `${Math.min(100, Math.max(0, p))}%`);
};
const fillAll = () => document.querySelectorAll('input[type="range"]').forEach(fill);

export function initRangeFill() {
    const onInput = (e) => { if (e.target instanceof HTMLInputElement && e.target.type === 'range') fill(e.target); };
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onInput, true);
    // Values set from code (presets, panels being built, a character opened): refresh shortly after
    let timer = null;
    const later = () => { clearTimeout(timer); timer = setTimeout(fillAll, 150); };
    document.addEventListener('click', later, true);
    const { eventSource, event_types } = SillyTavern.getContext();
    for (const ev of [event_types.APP_READY, event_types.SETTINGS_LOADED_AFTER, event_types.OAI_PRESET_CHANGED_AFTER,
        event_types.PRESET_CHANGED, event_types.CHAT_CHANGED, event_types.CHARACTER_PAGE_LOADED]) {
        if (ev) eventSource.on(ev, later);
    }
    fillAll();
}
