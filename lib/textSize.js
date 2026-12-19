export const TEXT_SIZE_MIN = 10;
export const TEXT_SIZE_MAX = 24;
export const DEFAULT_TEXT_SIZE = Object.freeze({ desktop: 15, tablet: 14, phone: 15 });
export const STORAGE_KEY = 'wtm:textSize';

/** A stored value if it is a whole number of pixels within the limits, otherwise null. */
export function parseStoredSize(raw) {
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
    const px = Number(raw);
    return px >= TEXT_SIZE_MIN && px <= TEXT_SIZE_MAX ? px : null;
}

/** A number typed into the size box, or null when the box is empty or not a number (keep the current size). */
export function parseTypedSize(raw) {
    if (typeof raw !== 'string' || raw.trim() === '') return null;
    const px = Number(raw.trim());
    return Number.isFinite(px) ? px : null;
}

/** This device's text size: the stored value, or the default for its device type. */
export function readTextSize(storage, device) {
    const fallback = DEFAULT_TEXT_SIZE[device] ?? DEFAULT_TEXT_SIZE.desktop;
    try {
        return parseStoredSize(storage.getItem(STORAGE_KEY)) ?? fallback;
    } catch {
        return fallback;
    }
}

/** Stores a size, rounded and clamped to the limits, and returns what was stored. */
export function writeTextSize(storage, px) {
    const value = Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, Math.round(Number(px) || 0)));
    try {
        storage.setItem(STORAGE_KEY, String(value));
    } catch {
        // Storage can be unavailable (private browsing); the size still applies for this visit.
    }
    return value;
}

export function clearTextSize(storage) {
    try {
        storage.removeItem(STORAGE_KEY);
    } catch {
        // Nothing stored to remove.
    }
}
