import { REVEAL_MARGIN_PX, revealDelta, placeFieldDelta } from '../scrollMath.js';

const TEXT_INPUT = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=color]):not([type=file])';
const EDITABLE = `${TEXT_INPUT}, textarea, select, [contenteditable=""], [contenteditable="true"]`;
const MIRRORED = ['boxSizing', 'width', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
    'textTransform', 'wordSpacing', 'textIndent', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle'];

/**
 * Keeps the line being typed on above the keyboard, with the smallest scroll of the nearest scrollable
 * ancestor, and no scroll at all when it is already visible. One rule for every field: menu and form
 * fields, and the edit box of a chat message (spec 5.3, 5.4).
 */
export function createCaretKeeper({ win, doc, tracker }) {
    const controller = new AbortController();
    const signal = controller.signal;
    const timers = new Set();
    let mirror = null;

    /**
     * The caret line of a textarea, in viewport coordinates, measured with a hidden copy of it. A
     * textarea that scrolls inside itself (core caps a message editor at 75% of the screen height, and
     * that cap shrinks with the keyboard) is first scrolled so the caret line is inside its own box.
     */
    function textareaCaret(el) {
        const rect = el.getBoundingClientRect();
        if (!mirror) {
            mirror = doc.createElement('div');
            mirror.className = 'wtm-caret-mirror';
            doc.body.append(mirror);
        }
        const cs = win.getComputedStyle(el);
        for (const prop of MIRRORED) mirror.style[prop] = cs[prop];
        Object.assign(mirror.style, {
            position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', height: 'auto',
            whiteSpace: 'pre-wrap', overflowWrap: 'break-word', wordWrap: 'break-word', overflow: 'hidden',
        });
        // Same wrapping width as the textarea's text area (its scrollbar, if any, excluded).
        mirror.style.boxSizing = 'content-box';
        mirror.style.width = `${Math.max(0, el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))}px`;
        mirror.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
        const marker = doc.createElement('span');
        marker.textContent = '\u200b';
        mirror.append(marker);
        // Caret line in the textarea's own scrolled content (padding box), then on screen.
        const caretTop = marker.offsetTop;
        const lineHeight = marker.offsetHeight || parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
        const inner = revealDelta({ top: caretTop, bottom: caretTop + lineHeight, viewTop: el.scrollTop, viewBottom: el.scrollTop + el.clientHeight, margin: 0 });
        if (inner) el.scrollTop += inner;
        const top = rect.top + parseFloat(cs.borderTopWidth) + caretTop - el.scrollTop;
        return { top, bottom: top + lineHeight };
    }

    function targetRect(el) {
        if (el instanceof win.HTMLTextAreaElement) return textareaCaret(el);
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
    }

    function nearestScroller(el) {
        for (let node = el.parentElement; node && node !== doc.body; node = node.parentElement) {
            const overflow = win.getComputedStyle(node).overflowY;
            if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node;
        }
        return null;
    }

    /** `force` skips the keyboard check: the field's scroller just changed size, so check anyway. */
    function reveal(el, force = false) {
        if (!el?.matches?.(EDITABLE) || !el.isConnected) return;
        const state = tracker.state();
        if (!state.open && !force) return;
        const scroller = nearestScroller(el);
        if (!scroller) return;
        // Visible means inside both the visual viewport and the scroller's own box (a menu that
        // stops above the input bar hides whatever is below its bottom edge).
        const box = scroller.getBoundingClientRect();
        const boxTop = box.top + scroller.clientTop;
        const r = targetRect(el);
        const delta = placeFieldDelta({
            fieldTop: el.getBoundingClientRect().top,
            caretTop: r.top,
            caretBottom: r.bottom,
            viewTop: Math.max(state.visualTop, boxTop),
            viewBottom: Math.min(state.visualTop + state.visualHeight, boxTop + scroller.clientHeight),
            margin: REVEAL_MARGIN_PX,
        });
        if (delta) scroller.scrollTop += delta;
    }

    function soon(el) {
        win.requestAnimationFrame(() => reveal(el));
    }

    function afterKeyboard(el) {
        // The keyboard animates in; check again once it has settled.
        for (const ms of [0, 150, 400]) {
            const id = win.setTimeout(() => {
                timers.delete(id);
                reveal(el);
            }, ms);
            timers.add(id);
        }
    }

    doc.addEventListener('focusin', (event) => afterKeyboard(event.target), { signal });
    doc.addEventListener('input', (event) => soon(event.target), { signal });

    let wasOpen = tracker.state().open;
    const unsubscribe = tracker.onChange((state) => {
        if (state.open && !wasOpen) afterKeyboard(doc.activeElement);
        wasOpen = state.open;
    });

    return {
        /** Reveals the focused field's caret if that field is inside `container`; true if it is. */
        revealIn(container) {
            const el = doc.activeElement;
            if (!el?.matches?.(EDITABLE) || !container.contains(el)) return false;
            reveal(el, true);
            return true;
        },
        destroy() {
            controller.abort();
            unsubscribe();
            for (const id of timers) win.clearTimeout(id);
            timers.clear();
            mirror?.remove();
            mirror = null;
        },
    };
}
