/** Text inside the global activation settings' expand bar (Compact World Info menu). */
export const ACTIVATION_BAR_TEXT = 'Global Activation Options';

/** The label shown over the Active World(s) picker: how many worlds are selected. */
export function activeItemsLabel(count) {
    const n = Number.isInteger(count) && count > 0 ? count : 0;
    return `Active Items: ${n}`;
}
