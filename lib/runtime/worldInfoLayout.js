import { ACTIVATION_BAR_TEXT, activeItemsLabel } from '../worldInfo.js';

/**
 * Compact World Info menu: the "Active World(s)" picker moves into the title row (CSS orders it between
 * the title and anything after it, such as World Info Monitor's button, and gives it its own line when
 * the row is too narrow), and the global activation settings' expand bar says ACTIVATION_BAR_TEXT.
 * Core finds the picker by id, so moving it keeps core's handlers; destroy() puts everything back.
 *
 * Phones and tablets get the browser's own picker, which writes "4 Items" (or the names) itself and
 * cannot be relabelled; the extension lays an "Active Items: 4" label over it and hides the browser's
 * text. Taps go through the label to the real picker.
 */
export function createWorldInfoLayout({ win, doc }) {
    const cleanups = [];
    const picker = doc.getElementById('WIMultiSelector');
    const row = doc.getElementById('WI_panel_pin_div')?.parentElement;
    if (picker && row && picker.parentElement !== row) {
        const home = { parent: picker.parentElement, next: picker.nextElementSibling };
        row.append(picker);
        cleanups.push(() => {
            if (picker.parentElement !== row) return;
            if (home.next && home.next.parentElement === home.parent) home.parent.insertBefore(picker, home.next);
            else home.parent.prepend(picker);
        });
    }

    const select = doc.getElementById('world_info');
    const native = select && !select.classList.contains('select2-hidden-accessible');
    if (native && select.parentElement) {
        const label = doc.createElement('span');
        label.className = 'wtm-wi-count';
        label.setAttribute('aria-hidden', 'true');
        const update = () => {
            const text = activeItemsLabel(select.selectedOptions.length);
            if (label.textContent !== text) label.textContent = text;
        };
        update();
        select.classList.add('wtm-wi-native');
        select.after(label);
        // Core re-fills the options and announces changes through jQuery, which native listeners miss.
        const observer = new win.MutationObserver(update);
        observer.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['selected'] });
        select.addEventListener('change', update);
        select.addEventListener('input', update);
        win.jQuery?.(select).on('change.wtmCount', update);
        cleanups.push(() => {
            observer.disconnect();
            select.removeEventListener('change', update);
            select.removeEventListener('input', update);
            win.jQuery?.(select).off('change.wtmCount');
            select.classList.remove('wtm-wi-native');
            label.remove();
        });
    }

    const bar = doc.querySelector('#wiTopBlock > .range-block:has(> .inline-drawer) > .inline-drawer > .inline-drawer-header > b');
    if (bar) {
        const span = doc.createElement('span');
        span.className = 'wtm-wi-acttitle';
        span.textContent = ACTIVATION_BAR_TEXT;
        bar.append(span);
        cleanups.push(() => span.remove());
    }

    return {
        destroy() {
            for (const undo of cleanups.reverse()) undo();
        },
    };
}
