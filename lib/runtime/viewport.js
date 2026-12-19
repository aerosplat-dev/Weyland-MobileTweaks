import { keyboardState } from '../keyboard.js';

const EDITABLE = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=""], [contenteditable="true"]';

/**
 * Tracks the visible area and the on-screen keyboard.
 * Writes --wtm-vvh (visible height, only while the keyboard is open) / --wtm-vvtop (offset) on <html>, --wtm-formHeight (the input
 * area's height) on <html>, and toggles body.wtm-kb-open.
 */
export function createViewportTracker({ win, doc }) {
    const root = doc.documentElement;
    const body = doc.body;
    const vv = win.visualViewport;
    const subscribers = new Set();
    const controller = new AbortController();
    const signal = controller.signal;

    const orientation = () => win.screen.orientation?.type ?? (win.screen.width > win.screen.height ? 'landscape' : 'portrait');
    let orientationKey = orientation();
    let baseline = win.innerHeight;
    let state = { open: false, kind: null, visualHeight: win.innerHeight, visualTop: 0, layoutHeight: win.innerHeight };

    function update() {
        const now = orientation();
        if (now !== orientationKey) {
            orientationKey = now;
            baseline = win.innerHeight;
        }
        baseline = Math.max(baseline, win.innerHeight);
        const visualHeight = vv?.height ?? win.innerHeight;
        const visualTop = vv?.offsetTop ?? 0;
        // Only a focused text field can raise a keyboard; a desktop window being resized is not one.
        const editing = Boolean(doc.activeElement?.matches?.(EDITABLE));
        const k = editing
            ? keyboardState({ baselineHeight: baseline, layoutHeight: win.innerHeight, visualHeight, scale: vv?.scale ?? 1 })
            : { open: false, kind: null };
        state = { ...k, visualHeight, visualTop, layoutHeight: win.innerHeight };
        // Only with the keyboard open: a pinch zoom also shrinks the visual viewport, and menus must keep
        // their size then (without the variable, CSS falls back to 100dvh).
        if (k.open) root.style.setProperty('--wtm-vvh', `${visualHeight}px`);
        else root.style.removeProperty('--wtm-vvh');
        root.style.setProperty('--wtm-vvtop', `${visualTop}px`);
        body.classList.toggle('wtm-kb-open', k.open);
        for (const fn of subscribers) {
            try {
                fn(state);
            } catch (error) {
                console.error('[Weyland-MobileTweaks] Viewport subscriber failed.', error);
            }
        }
    }

    vv?.addEventListener('resize', update, { signal });
    vv?.addEventListener('scroll', update, { signal });
    win.addEventListener('resize', update, { signal });
    doc.addEventListener('focusin', update, { signal });
    doc.addEventListener('focusout', () => win.requestAnimationFrame(update), { signal });

    const form = doc.getElementById('form_sheld');
    const formObserver = form ? new win.ResizeObserver(() => {
        root.style.setProperty('--wtm-formHeight', `${form.getBoundingClientRect().height}px`);
    }) : null;
    if (form) formObserver.observe(form);

    update();

    return {
        state: () => state,
        onChange(fn) {
            subscribers.add(fn);
            return () => subscribers.delete(fn);
        },
        destroy() {
            controller.abort();
            formObserver?.disconnect();
            subscribers.clear();
            for (const name of ['--wtm-vvh', '--wtm-vvtop', '--wtm-formHeight']) root.style.removeProperty(name);
            body.classList.remove('wtm-kb-open');
        },
    };
}
