export const KEYBOARD_MIN_PX = 120;

/**
 * Whether an on-screen keyboard is open, from viewport heights.
 * overlay: the layout kept its height and only the visual viewport shrank (iOS).
 * resize: the layout itself shrank from its baseline (Android with interactive-widget=resizes-content).
 * A pinch zoom also shrinks the visual viewport, so any scale other than 1 means closed.
 * @returns {{ open: boolean, kind: 'overlay'|'resize'|null }}
 */
export function keyboardState({ baselineHeight, layoutHeight, visualHeight, scale }) {
    if (Math.abs(scale - 1) > 0.01) return { open: false, kind: null };
    if (layoutHeight - visualHeight >= KEYBOARD_MIN_PX) return { open: true, kind: 'overlay' };
    if (baselineHeight - layoutHeight >= KEYBOARD_MIN_PX) return { open: true, kind: 'resize' };
    return { open: false, kind: null };
}
