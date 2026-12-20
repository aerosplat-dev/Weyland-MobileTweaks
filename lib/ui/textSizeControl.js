import { mountSizeControl } from './sizeControl.js';

/** Core's Font Scale block in User Settings, or null before the settings panel exists. */
export const fontScaleBlockOf = (doc) => doc.getElementById('font_scale')?.closest('.flex-container') ?? null;

/**
 * Hides core's Font Scale block and puts "Text size (this device)" in its place.
 * @returns {{ setValue(px: number): void, destroy(): void }|null}
 */
export function mountTextSizeControl({ doc, deviceLabel, value, min, max, onChange, onReset }) {
    const fontScaleBlock = fontScaleBlockOf(doc);
    if (!fontScaleBlock) return null;
    const control = mountSizeControl({
        doc, id: 'wtm-text-size', title: 'Text size (this device)', className: fontScaleBlock.className,
        deviceLabel, value, min, max, onChange, onReset,
        place: (block) => fontScaleBlock.after(block),
    });
    fontScaleBlock.classList.add('wtm-hidden');
    return {
        setValue: control.setValue,
        destroy() {
            control.destroy();
            fontScaleBlock.classList.remove('wtm-hidden');
        },
    };
}

/**
 * "Top bar size (this device)", in percent, right after the text size control (or after core's
 * Font Scale block when text size is off, which keeps it after text size if that comes back on).
 * @returns {{ setValue(percent: number): void, destroy(): void }|null}
 */
export function mountTopBarSizeControl({ doc, deviceLabel, value, min, max, step, onChange, onReset }) {
    const fontScaleBlock = fontScaleBlockOf(doc);
    if (!fontScaleBlock) return null;
    const anchor = doc.getElementById('wtm-text-size-block') ?? fontScaleBlock;
    return mountSizeControl({
        doc, id: 'wtm-topbar-size', title: 'Top bar size, % (this device)', className: fontScaleBlock.className,
        deviceLabel, value, min, max, step, onChange, onReset,
        place: (block) => anchor.after(block),
    });
}
