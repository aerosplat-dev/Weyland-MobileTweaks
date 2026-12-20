import { fitTopBar } from '../topBarSize.js';

const MEASURING = 'wtm-topbar-measuring';
const PAD = '--wtm-topbar-pad';
const FIT = '--wtm-topbar-fit';

/**
 * Keeps the top bar's buttons on screen when a larger top bar size makes the row wider than the
 * screen (the full layout on a phone has nine): the gaps narrow first, then the icons shrink. Writes
 * --wtm-topbar-pad and --wtm-topbar-fit on <html> only while the row would not fit otherwise.
 * Refits when the row or any of its buttons changes size (rotation, layout switch, buttons shown or
 * hidden, a new size).
 */
export function createTopBarFit({ win, doc }) {
    const holder = doc.getElementById('top-settings-holder');
    if (!holder) return { refresh() {}, destroy() {} };
    const root = doc.documentElement;
    let frame = 0;

    function measure() {
        let used = 0;
        let pads = 0;
        let count = 0;
        for (const item of holder.children) {
            if (!item.getClientRects().length) continue;
            const style = win.getComputedStyle(item);
            used += item.getBoundingClientRect().width + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
            pads += parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
            count += 1;
        }
        return { used, avail: holder.clientWidth, pads, count };
    }

    function fit() {
        frame = 0;
        // Core animates icon size changes; measure the sizes themselves, not a step of the animation.
        root.classList.add(MEASURING);
        try {
            root.style.removeProperty(PAD);
            root.style.removeProperty(FIT);
            const result = fitTopBar(measure());
            if (result.pad !== null) root.style.setProperty(PAD, `${result.pad}px`);
            let factor = result.fit;
            // Icon boxes have a little fixed padding, so a factor on the font size can fall a pixel or
            // two short; correct from what was measured.
            for (let pass = 0; factor !== null && pass < 3; pass++) {
                root.style.setProperty(FIT, String(factor));
                const m = measure();
                if (m.used <= m.avail) break;
                factor *= (m.avail - 1) / m.used;
            }
            win.getComputedStyle(holder).width; // settle styles before animations come back
        } finally {
            root.classList.remove(MEASURING);
        }
    }

    const refresh = () => {
        if (!frame) frame = win.requestAnimationFrame(fit);
    };

    const sizes = new win.ResizeObserver(refresh);
    const watchItems = () => {
        sizes.disconnect();
        sizes.observe(holder);
        for (const item of holder.children) sizes.observe(item);
    };
    const items = new win.MutationObserver(() => {
        watchItems();
        refresh();
    });
    items.observe(holder, { childList: true });
    watchItems();
    refresh();

    return {
        refresh,
        destroy() {
            if (frame) win.cancelAnimationFrame(frame);
            frame = 0;
            sizes.disconnect();
            items.disconnect();
            root.style.removeProperty(PAD);
            root.style.removeProperty(FIT);
        },
    };
}
