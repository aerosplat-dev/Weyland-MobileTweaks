import { deviceSetting, parseTyped } from './deviceSetting.js';

export const TEXT_SIZE_MIN = 10;
export const TEXT_SIZE_MAX = 24;
export const DEFAULT_TEXT_SIZE = Object.freeze({ desktop: 15, tablet: 14, phone: 15 });
export const STORAGE_KEY = 'wtm:textSize';

const setting = deviceSetting({ key: STORAGE_KEY, min: TEXT_SIZE_MIN, max: TEXT_SIZE_MAX, defaults: DEFAULT_TEXT_SIZE });

/** A stored value if it is a whole number of pixels within the limits, otherwise null. */
export const parseStoredSize = setting.parse;
/** A number typed into the size box, or null when the box is empty or not a number (keep the current size). */
export const parseTypedSize = parseTyped;
/** This device's text size: the stored value, or the default for its device type. */
export const readTextSize = setting.read;
/** Stores a size, rounded and clamped to the limits, and returns what was stored. */
export const writeTextSize = setting.write;
export const clearTextSize = setting.clear;
