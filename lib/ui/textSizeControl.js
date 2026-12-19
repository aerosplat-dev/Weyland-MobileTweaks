import { parseTypedSize } from '../textSize.js';
const MOONLIT_NOTE = 'Moonlit Echoes is on, so message text will not follow this size until it is turned off.';

function el(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/**
 * Hides core's Font Scale block and puts "Text size (this device)" in its place.
 * @returns {{ setValue(px: number): void, setMoonlitActive(active: boolean): void, destroy(): void }|null}
 */
export function mountTextSizeControl({ doc, deviceLabel, value, min, max, onChange, onReset, moonlitActive }) {
    const fontScaleBlock = doc.getElementById('font_scale')?.closest('.flex-container');
    if (!fontScaleBlock) return null;
    doc.getElementById('wtm-text-size-block')?.remove();

    const block = el(doc, 'div', fontScaleBlock.className);
    block.id = 'wtm-text-size-block';
    const title = el(doc, 'small');
    title.append(el(doc, 'span', '', 'Text size (this device)'));

    const range = el(doc, 'input', 'neo-range-slider');
    Object.assign(range, { type: 'range', id: 'wtm-text-size', min: String(min), max: String(max), step: '1' });
    const counter = el(doc, 'input', 'neo-range-input');
    Object.assign(counter, { type: 'number', id: 'wtm-text-size-counter', min: String(min), max: String(max), step: '1' });

    const meta = el(doc, 'small', 'wtm-text-size-meta');
    const reset = el(doc, 'a', 'wtm-text-size-reset', 'Reset to default');
    reset.id = 'wtm-text-size-reset';
    reset.href = '#';
    meta.append(el(doc, 'span', '', `Detected: ${deviceLabel}. `), reset);

    const note = el(doc, 'small', 'wtm-text-size-moonlit', MOONLIT_NOTE);
    note.id = 'wtm-text-size-moonlit';

    const setValue = (px) => {
        range.value = String(px);
        counter.value = String(px);
    };
    const setMoonlitActive = (active) => {
        note.hidden = !active;
    };

    range.addEventListener('input', () => {
        counter.value = range.value;
        onChange(Number(range.value));
    });
    counter.addEventListener('change', () => {
        const px = parseTypedSize(counter.value);
        // An emptied or garbled box goes back to the current size rather than becoming the minimum.
        if (px === null) counter.value = range.value;
        else onChange(px);
    });
    reset.addEventListener('click', (event) => {
        event.preventDefault();
        onReset();
    });

    block.append(title, range, counter, meta, note);
    fontScaleBlock.after(block);
    fontScaleBlock.classList.add('wtm-hidden');
    setValue(value);
    setMoonlitActive(moonlitActive);

    return {
        setValue,
        setMoonlitActive,
        destroy() {
            block.remove();
            fontScaleBlock.classList.remove('wtm-hidden');
        },
    };
}
