import { captureAnchor, anchorScrollTop, holdScrollTop } from '../scrollMath.js';

export const HOLD_MS = 1500;
/**
 * After a resize, other handlers (core's own #chat observer) may still shift the view; keep restoring
 * for this many animation frames. Counted in frames, not time: a large chat can take longer than any
 * fixed delay to lay out after a resize.
 */
export const SETTLE_FRAMES = 3;

/**
 * Keeps the user's place in #chat when it changes size (keyboard opening or closing), and holds a
 * message in place right after its edit button is tapped. Core opens the editor with the caret at
 * the end, the browser scrolls to that caret, and core's own resize handler keeps the bottom edge:
 * together they pushed the message being edited out of view (spec 5.3).
 */
export function createChatKeeper({ win, doc, chat, tracker }) {
    const controller = new AbortController();
    const signal = controller.signal;
    let anchor = null;
    let hold = null;
    let holdTimer = null;
    let capturePending = false;
    let settleFrames = 0;
    let lastSize = [chat.clientWidth, chat.clientHeight];
    const timers = new Set();

    const chatTop = () => chat.getBoundingClientRect().top;
    const contentTop = (el) => el.getBoundingClientRect().top - chatTop() + chat.scrollTop;
    const findMessage = (id) => chat.querySelector(`.mes[mesid="${win.CSS.escape(id)}"]`);
    const topOf = (id) => {
        const el = findMessage(id);
        return el ? contentTop(el) : null;
    };
    const items = () => [...chat.querySelectorAll('.mes[mesid]')].map(el => ({ id: el.getAttribute('mesid'), top: contentTop(el) }));

    function capture() {
        // The size changed but our resize handler has not run yet: keep the anchor from before.
        if (chat.clientHeight !== lastSize[1] || chat.clientWidth !== lastSize[0]) return;
        anchor = captureAnchor({ scrollTop: chat.scrollTop, clientHeight: chat.clientHeight, scrollHeight: chat.scrollHeight, items: items() });
    }

    const isHolding = () => Boolean(hold) && Date.now() < hold.until;

    function endHold() {
        hold = null;
        clearTimeout(holdTimer);
        capture();
    }

    function applyHold() {
        if (!hold) return;
        if (!isHolding()) {
            endHold();
            return;
        }
        const itemTop = topOf(hold.id);
        if (itemTop === null) {
            endHold();
            return;
        }
        const target = holdScrollTop({ itemTop, screenOffset: hold.screenOffset, clientHeight: chat.clientHeight, scrollHeight: chat.scrollHeight });
        if (Math.abs(chat.scrollTop - target) > 1) chat.scrollTop = target;
    }

    function restoreAnchor() {
        if (!anchor) return;
        const target = anchorScrollTop(anchor, { clientHeight: chat.clientHeight, scrollHeight: chat.scrollHeight, topOf });
        if (target !== null && Math.abs(chat.scrollTop - target) > 1) chat.scrollTop = target;
    }

    function settleStep() {
        if (settleFrames <= 0) return;
        if (!isHolding()) restoreAnchor();
        settleFrames -= 1;
        if (settleFrames > 0) win.requestAnimationFrame(settleStep);
        else capture();
    }

    function later(fn, ms) {
        const id = win.setTimeout(() => {
            timers.delete(id);
            fn();
        }, ms);
        timers.add(id);
    }

    function startHold(message) {
        hold = {
            id: message.getAttribute('mesid'),
            screenOffset: message.getBoundingClientRect().top - chatTop(),
            until: Date.now() + HOLD_MS,
        };
        clearTimeout(holdTimer);
        holdTimer = win.setTimeout(() => {
            if (hold && !isHolding()) endHold();
        }, HOLD_MS + 50);
        // Core opens the editor in this same click; the browser's caret scroll follows shortly after.
        win.requestAnimationFrame(applyHold);
        for (const ms of [0, 50, 150, 400, 800]) later(applyHold, ms);
    }

    chat.addEventListener('scroll', () => {
        if (isHolding()) {
            applyHold();
            return;
        }
        if (settleFrames > 0) {
            restoreAnchor();
            return;
        }
        if (capturePending) return;
        capturePending = true;
        win.requestAnimationFrame(() => {
            capturePending = false;
            if (!isHolding()) capture();
        });
    }, { passive: true, signal });

    // Created after core's own #chat observer, so this callback runs after core's adjustment.
    const resizeObserver = new win.ResizeObserver(() => {
        const size = [chat.clientWidth, chat.clientHeight];
        if (size[0] === lastSize[0] && size[1] === lastSize[1]) return;
        lastSize = size;
        if (isHolding()) {
            applyHold();
        } else {
            // Core's observer may run before or after this one; whichever is last, the next frames
            // (and any scroll event meanwhile) put the anchor back.
            const settling = settleFrames > 0;
            settleFrames = SETTLE_FRAMES;
            restoreAnchor();
            if (!settling) win.requestAnimationFrame(settleStep);
        }
    });
    resizeObserver.observe(chat);

    doc.addEventListener('click', (event) => {
        const button = event.target?.closest?.('.mes_edit');
        if (!button || !chat.contains(button)) return;
        const message = button.closest('.mes[mesid]');
        if (message) startHold(message);
    }, { capture: true, signal });

    // Any deliberate action by the user ends the hold: they are moving on.
    const userActed = () => {
        settleFrames = 0;
        if (hold) endHold();
    };
    doc.addEventListener('pointerdown', userActed, { capture: true, signal });
    chat.addEventListener('touchstart', userActed, { passive: true, signal });
    chat.addEventListener('wheel', userActed, { passive: true, signal });
    chat.addEventListener('keydown', userActed, { signal });
    chat.addEventListener('input', userActed, { signal });

    const unsubscribe = tracker?.onChange(() => {
        if (isHolding()) applyHold();
    });

    capture();

    return {
        isHolding,
        destroy() {
            controller.abort();
            resizeObserver.disconnect();
            unsubscribe?.();
            clearTimeout(holdTimer);
            for (const id of timers) win.clearTimeout(id);
            timers.clear();
            hold = null;
            settleFrames = 0;
        },
    };
}
