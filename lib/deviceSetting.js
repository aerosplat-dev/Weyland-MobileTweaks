/**
 * A number kept per device in its browser's storage (not settings.json, which every device shares),
 * with a default for each device type. Stored values are whole numbers within the limits.
 */
export function deviceSetting({ key, min, max, step = 1, defaults }) {
    /** A stored value if it is a whole number within the limits, otherwise null. */
    function parse(raw) {
        if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
        const value = Number(raw);
        return value >= min && value <= max ? value : null;
    }

    /** This device's value: the stored one, or the default for its device type. */
    function read(storage, device) {
        const fallback = defaults[device] ?? defaults.desktop;
        try {
            return parse(storage.getItem(key)) ?? fallback;
        } catch {
            return fallback;
        }
    }

    /** Stores a value, snapped to the step and clamped to the limits, and returns what was stored. */
    function write(storage, raw) {
        const value = Math.min(max, Math.max(min, Math.round((Number(raw) || 0) / step) * step));
        try {
            storage.setItem(key, String(value));
        } catch {
            // Storage can be unavailable (private browsing); the value still applies for this visit.
        }
        return value;
    }

    function clear(storage) {
        try {
            storage.removeItem(key);
        } catch {
            // Nothing stored to remove.
        }
    }

    return { parse, read, write, clear };
}

/** A number typed into a size box, or null when the box is empty or not a number (keep the current value). */
export function parseTyped(raw) {
    if (typeof raw !== 'string' || raw.trim() === '') return null;
    const value = Number(raw.trim());
    return Number.isFinite(value) ? value : null;
}
