export const AT_BOTTOM_EPS = 2;

const clamp = (value, max) => Math.min(Math.max(0, value), Math.max(0, max));

/**
 * What to keep in place when the chat changes size: the very bottom, or the message at the bottom
 * edge and how far into it the edge was, or the scroll position itself: at the very top (the home
 * screen, or a chat scrolled all the way up), or with no message at the edge. Item tops are in content coordinates, ascending.
 */
export function captureAnchor({ scrollTop, clientHeight, scrollHeight, items }) {
    if (scrollHeight - scrollTop - clientHeight <= AT_BOTTOM_EPS) return { atBottom: true };
    if (scrollTop <= AT_BOTTOM_EPS) return { atBottom: false, scrollTop: 0 };
    const edge = scrollTop + clientHeight;
    let item = null;
    for (const candidate of items) {
        if (candidate.top < edge) item = candidate;
        else break;
    }
    if (!item) return { atBottom: false, scrollTop };
    return { atBottom: false, id: item.id, offset: edge - item.top };
}

/** The scrollTop that puts the anchor back at the bottom edge, or null if its message is gone. */
export function anchorScrollTop(anchor, { clientHeight, scrollHeight, topOf }) {
    const max = scrollHeight - clientHeight;
    if (anchor.atBottom) return clamp(max, max);
    if (anchor.scrollTop !== undefined) return clamp(anchor.scrollTop, max);
    const top = topOf(anchor.id);
    if (top === null || top === undefined) return null;
    return clamp(top + anchor.offset - clientHeight, max);
}

export const REVEAL_MARGIN_PX = 24;

/**
 * How far to scroll content up (positive) or down (negative) so a target sits inside the visible
 * area with `margin` px to spare. A target taller than the view gets its bottom aligned.
 */
export function revealDelta({ top, bottom, viewTop, viewBottom, margin }) {
    const low = viewTop + margin;
    const high = viewBottom - margin;
    if (bottom > high) return bottom - high;
    if (top < low) return top - low;
    return 0;
}

/**
 * Like revealDelta for a caret inside a field, then: if the field's top would sit above the view,
 * pull the field down as far as the room under the caret allows, so the caret stays `margin` above
 * the view's bottom and as much of the field as possible stays on screen.
 */
export function placeFieldDelta({ fieldTop, caretTop, caretBottom, viewTop, viewBottom, margin }) {
    let delta = revealDelta({ top: caretTop, bottom: caretBottom, viewTop, viewBottom, margin });
    const hiddenAbove = viewTop - (fieldTop - delta);
    const roomBelow = (viewBottom - margin) - (caretBottom - delta);
    if (hiddenAbove > 0 && roomBelow > 0) delta -= Math.min(hiddenAbove, roomBelow);
    return delta;
}
