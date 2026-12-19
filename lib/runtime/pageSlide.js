export const OWN_UI_SELECTOR = '#sheld, #top-settings-holder, #left-nav-panel, #right-nav-panel, .drawer-content, .popup, dialog, #movingDivs';

/**
 * Where the keyboard overlays the page (iOS), WebKit slides the whole page up to show the focused
 * field. While focus is in SillyTavern's own UI, size the app to the visible height instead (CSS on
 * body.wtm-kb-overlay) and undo the slide. Focus inside another extension's overlay (WeyPhone's
 * portal sits outside <body>) is left alone, so its own layout keeps working the way it does today.
 */
export function createPageSlideGuard({ win, doc, tracker }) {
    const controller = new AbortController();
    const signal = controller.signal;
    const body = doc.body;
    let active = false;

    function isForeign(el) {
        return !body.contains(el) || Boolean(el.closest('[id^="wp-"]'));
    }

    function shouldBeActive() {
        const el = doc.activeElement;
        if (!el || el === body || tracker.state().kind !== 'overlay') return false;
        if (isForeign(el)) return false;
        return Boolean(el.closest(OWN_UI_SELECTOR));
    }

    function unslide() {
        if (!active) return;
        // WebKit's slide shows up as a window scroll and/or a panned visual viewport.
        if (win.scrollY || win.scrollX || win.visualViewport?.offsetTop) win.scrollTo(0, 0);
    }

    function update() {
        const next = shouldBeActive();
        if (next === active) {
            unslide();
            return;
        }
        active = next;
        body.classList.toggle('wtm-kb-overlay', active);
        unslide();
    }

    win.visualViewport?.addEventListener('scroll', unslide, { signal });
    win.addEventListener('scroll', unslide, { signal });
    doc.addEventListener('focusin', update, { signal });
    doc.addEventListener('focusout', () => win.requestAnimationFrame(update), { signal });
    const unsubscribe = tracker.onChange(update);
    update();

    return {
        destroy() {
            controller.abort();
            unsubscribe();
            active = false;
            body.classList.remove('wtm-kb-overlay');
        },
    };
}
