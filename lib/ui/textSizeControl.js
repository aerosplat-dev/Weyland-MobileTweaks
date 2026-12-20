import { mountSizeControl } from './sizeControl.js';
import { featureSwitchLabel } from './settingsPanel.js';

const NOTE_ID = 'wtm-font-scale-note';

/**
 * Leaves core's Font Scale in User Settings but disables it, with a note that this extension sets the
 * text size, while Text size per device is on.
 * @returns {{ restore(): void }}
 */
export function overrideFontScale(doc) {
    const inputs = ['font_scale', 'font_scale_counter'].map(id => doc.getElementById(id)).filter(Boolean);
    const block = inputs[0]?.closest('.flex-container');
    if (!block) return { restore() {} };
    doc.getElementById(NOTE_ID)?.remove();
    for (const input of inputs) input.disabled = true;
    block.classList.add('wtm-overridden');
    const note = doc.createElement('small');
    note.id = NOTE_ID;
    note.className = 'wtm-overridden-note';
    note.textContent = 'Overridden by Weyland Mobile Tweaks (Text size per device).';
    block.append(note);
    return {
        restore() {
            for (const input of inputs) input.disabled = false;
            block.classList.remove('wtm-overridden');
            note.remove();
        },
    };
}

/**
 * "Text size on this device" right under its switch in the extension's panel.
 * @returns {{ setValue(px: number): void, destroy(): void }|null}
 */
export function mountTextSizeControl({ doc, deviceLabel, value, min, max, onChange, onReset }) {
    const label = featureSwitchLabel(doc, 'textSize');
    if (!label) return null;
    return mountSizeControl({
        doc, id: 'wtm-text-size', title: 'Text size on this device (px)', className: 'wtm-size-block',
        deviceLabel, value, min, max, onChange, onReset,
        place: (block) => label.after(block),
    });
}

/**
 * "Top bar size on this device" right under its switch in the extension's panel.
 * @returns {{ setValue(percent: number): void, destroy(): void }|null}
 */
export function mountTopBarSizeControl({ doc, deviceLabel, value, min, max, step, onChange, onReset }) {
    const label = featureSwitchLabel(doc, 'topBarSize');
    if (!label) return null;
    return mountSizeControl({
        doc, id: 'wtm-topbar-size', title: 'Top bar size on this device (%)', className: 'wtm-size-block',
        deviceLabel, value, min, max, step, onChange, onReset,
        place: (block) => label.after(block),
    });
}
