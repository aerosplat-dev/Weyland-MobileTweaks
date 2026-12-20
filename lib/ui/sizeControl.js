import { parseTyped } from '../deviceSetting.js';

function el(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/**
 * A per-device slider in User Settings, built like core's own range blocks: a title, a slider, a
 * number box and a "Detected: <device>. Reset to default" line. Ids: `<id>-block`, `<id>`,
 * `<id>-counter`, `<id>-reset`. `place(block)` puts it in the page.
 * @returns {{ block: HTMLElement, setValue(value: number): void, destroy(): void }}
 */
export function mountSizeControl({ doc, id, title, className, deviceLabel, value, min, max, step = 1, place, onChange, onReset }) {
    doc.getElementById(`${id}-block`)?.remove();

    const block = el(doc, 'div', className);
    block.id = `${id}-block`;
    const heading = el(doc, 'small');
    heading.append(el(doc, 'span', '', title));

    const range = el(doc, 'input', 'neo-range-slider');
    Object.assign(range, { type: 'range', id, min: String(min), max: String(max), step: String(step) });
    const counter = el(doc, 'input', 'neo-range-input');
    Object.assign(counter, { type: 'number', id: `${id}-counter`, min: String(min), max: String(max), step: String(step) });

    const meta = el(doc, 'small', 'wtm-size-meta');
    const reset = el(doc, 'a', 'wtm-size-reset', 'Reset to default');
    reset.id = `${id}-reset`;
    reset.href = '#';
    meta.append(el(doc, 'span', '', `Detected: ${deviceLabel}. `), reset);

    const setValue = (v) => {
        range.value = String(v);
        counter.value = String(v);
    };

    range.addEventListener('input', () => {
        counter.value = range.value;
        onChange(Number(range.value));
    });
    counter.addEventListener('change', () => {
        const typed = parseTyped(counter.value);
        // An emptied or garbled box goes back to the current value rather than becoming the minimum.
        if (typed === null) counter.value = range.value;
        else onChange(typed);
    });
    reset.addEventListener('click', (event) => {
        event.preventDefault();
        onReset();
    });

    const row = el(doc, 'div', 'flex-container alignItemsCenter wtm-size-row');
    row.append(range, counter);
    block.append(heading, row, meta);
    place(block);
    setValue(value);

    return { block, setValue, destroy: () => block.remove() };
}
