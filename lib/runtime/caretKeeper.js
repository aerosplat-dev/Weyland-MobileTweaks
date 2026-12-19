import { REVEAL_MARGIN_PX, revealDelta } from '../scrollMath.js';

const TEXT_INPUT = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=color]):not([type=file])';
const EDITABLE = `${TEXT_INPUT}, textarea, select, [contenteditable=""], [contenteditable="true"]`;
const MIRRORED = ['boxSizing', 'width', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
    'textTransform', 'wordSpacing', 'textIndent', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle'];

/**
 * Keeps the line being typed on above the keyboard, with the smallest scroll of the nearest scrollable
 * ancestor, and no scroll at all when it is already visible.
 */
export function createCaretKeeper({ win, doc, tracker, isHolding }) {
    const controller = new AbortController();
    const signal = controller.signal;
    const chat = doc.getElementById('chat');
    const timers = new Set();
    let mirror = null;

    /** The caret line of a textarea, in viewport coordinates, measured with a hidden copy of it. */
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
        mirror.style.width = `${rect.width}px`;
        mirror.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
        const marker = doc.createElement('span');
        marker.textContent = '\u200b';
        mirror.append(marker);
        const top = rect.top + parseFloat(cs.borderTopWidth) + marker.offsetTop - el.scrollTop;
        const lineHeight = marker.offsetHeight || parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
        // A caret scrolled out of the textarea's own box is the textarea's job (the browser does it).
        const lineTop = Math.max(rect.top, Math.min(top, rect.bottom - lineHeight));
        return { top: lineTop, bottom: lineTop + lineHeight };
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

    function reveal(el) {
        if (!el?.matches?.(EDITABLE) || !el.isConnected) return;
        const state = tracker.state();
        if (!state.open || isHolding()) return;
        const scroller = nearestScroller(el);
        if (!scroller) return;
        // Visible means inside both the visual viewport and the scroller's own box (a menu that
        // stops above the input bar hides whatever is below its bottom edge).
        const box = scroller.getBoundingClientRect();
        const boxTop = box.top + scroller.clientTop;
        const r = targetRect(el);
        const delta = revealDelta({
            top: r.top,
            bottom: r.bottom,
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

    const outsideChat = (el) => !chat || !chat.contains(el);

    doc.addEventListener('focusin', (event) => {
        if (outsideChat(event.target)) afterKeyboard(event.target);
    }, { signal });
    doc.addEventListener('input', (event) => soon(event.target), { signal });

    let wasOpen = tracker.state().open;
    const unsubscribe = tracker.onChange((state) => {
        if (state.open && !wasOpen && outsideChat(doc.activeElement)) afterKeyboard(doc.activeElement);
        wasOpen = state.open;
    });

    return {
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
