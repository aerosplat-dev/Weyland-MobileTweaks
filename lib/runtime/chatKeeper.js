import { captureAnchor, anchorScrollTop } from '../scrollMath.js';

/**
 * After a resize, other handlers (core's own #chat observer) may still shift the view; keep restoring
 * for this many animation frames. Counted in frames, not time: a large chat can take longer than any
 * fixed delay to lay out after a resize.
 */
export const SETTLE_FRAMES = 3;

/**
 * Keeps the user's place in #chat when it changes size (keyboard opening or closing). While a field
 * inside the chat has focus (a message being edited), the place to keep is that field's caret line
 * instead, so resizes go to `revealCaretIn`, the caret keeper's one rule for every field (spec 5.3).
 */
export function createChatKeeper({ win, doc, chat, revealCaretIn = () => false }) {
    const controller = new AbortController();
    const signal = controller.signal;
    let anchor = null;
    let capturePending = false;
    let settleFrames = 0;
    let lastSize = [chat.clientWidth, chat.clientHeight];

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

    function restoreAnchor() {
        if (!anchor) return;
        const target = anchorScrollTop(anchor, { clientHeight: chat.clientHeight, scrollHeight: chat.scrollHeight, topOf });
        if (target !== null && Math.abs(chat.scrollTop - target) > 1) chat.scrollTop = target;
    }

    /** Puts the view back after a resize: the caret of a field being edited, or the reading place. */
    function keepPlace() {
        if (!revealCaretIn(chat)) restoreAnchor();
    }

    function settleStep() {
        if (settleFrames <= 0) return;
        keepPlace();
        settleFrames -= 1;
        if (settleFrames > 0) win.requestAnimationFrame(settleStep);
        else capture();
    }

    chat.addEventListener('scroll', () => {
        if (settleFrames > 0) {
            keepPlace();
            return;
        }
        if (capturePending) return;
        capturePending = true;
        win.requestAnimationFrame(() => {
            capturePending = false;
            capture();
        });
    }, { passive: true, signal });

    // Core's own #chat observer (RossAscends-mods) shifts scrollTop by the height change. Observers
    // run in creation order and this one can run first, so core's shift may land after keepPlace;
    // the scroll event it fires during the settle frames puts the place back.
    const resizeObserver = new win.ResizeObserver(() => {
        const size = [chat.clientWidth, chat.clientHeight];
        if (size[0] === lastSize[0] && size[1] === lastSize[1]) return;
        lastSize = size;
        // Core's observer may run before or after this one; whichever is last, the next frames
        // (and any scroll event meanwhile) put the place back.
        const settling = settleFrames > 0;
        settleFrames = SETTLE_FRAMES;
        keepPlace();
        if (!settling) win.requestAnimationFrame(settleStep);
    });
    resizeObserver.observe(chat);

    // New content (another chat, the home screen, a new message): read the place again at once, so a
    // place from what was there before is not carried over. The size it comes with is the new normal,
    // not a resize to undo (the home screen hides the input in Streamlined UI, and #chat grows with it
    // in the same frame).
    const contentWatch = new win.MutationObserver(() => {
        settleFrames = 0;
        lastSize = [chat.clientWidth, chat.clientHeight];
        capture();
    });
    contentWatch.observe(chat, { childList: true });

    // A deliberate scroll by the user ends any settling: they are moving on.
    const userScrolled = () => {
        settleFrames = 0;
    };
    chat.addEventListener('touchstart', userScrolled, { passive: true, signal });
    chat.addEventListener('wheel', userScrolled, { passive: true, signal });

    capture();

    return {
        destroy() {
            controller.abort();
            resizeObserver.disconnect();
            contentWatch.disconnect();
            settleFrames = 0;
        },
    };
}
