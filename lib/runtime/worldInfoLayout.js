/**
 * Compact World Info menu: the "Active World(s)" picker moves into the title row (CSS orders it between
 * the title and anything after it, such as World Info Monitor's button), and the global activation
 * settings' title goes inside its expand bar. Core finds the picker by id, so moving it keeps core's
 * handlers; stop() puts everything back where it was.
 */
const BAR_TITLE = 'wtm-wi-acttitle';

export function createWorldInfoLayout({ doc }) {
    const picker = doc.getElementById('WIMultiSelector');
    const row = doc.getElementById('WI_panel_pin_div')?.parentElement;
    let home = null;
    if (picker && row && picker.parentElement !== row) {
        home = { parent: picker.parentElement, next: picker.nextElementSibling };
        row.append(picker);
    }

    // The activation block is the other range-block in #wiTopBlock (the one with the expand bar).
    const block = doc.querySelector('#wiTopBlock > .range-block:has(> .inline-drawer)');
    const text = block?.querySelector(':scope > .range-block-title')?.textContent.trim();
    const bar = block?.querySelector(':scope > .inline-drawer > .inline-drawer-header > b');
    let added = null;
    if (bar && text) {
        added = doc.createElement('span');
        added.className = BAR_TITLE;
        added.textContent = text;
        bar.append(added);
    }

    return {
        destroy() {
            added?.remove();
            if (home && picker.parentElement === row) {
                if (home.next && home.next.parentElement === home.parent) home.parent.insertBefore(picker, home.next);
                else home.parent.prepend(picker);
            }
        },
    };
}
