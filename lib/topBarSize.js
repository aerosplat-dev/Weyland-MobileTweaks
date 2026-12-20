import { deviceSetting } from './deviceSetting.js';

/** Top bar size per device, in percent of core's bar (height and icons together). */
export const TOP_BAR_MIN = 100;
export const TOP_BAR_MAX = 150;
export const TOP_BAR_STEP = 5;
export const DEFAULT_TOP_BAR = Object.freeze({ desktop: 100, tablet: 125, phone: 125 });
export const TOP_BAR_KEY = 'wtm:topBarSize';

const setting = deviceSetting({ key: TOP_BAR_KEY, min: TOP_BAR_MIN, max: TOP_BAR_MAX, step: TOP_BAR_STEP, defaults: DEFAULT_TOP_BAR });

export const parseStoredTopBar = setting.parse;
export const readTopBarSize = setting.read;
export const writeTopBarSize = setting.write;
export const clearTopBarSize = setting.clear;

/**
 * Core's top bar variables at a percent of their normal size. Core builds the bar's height from
 * these two (--topBarBlockSize = icon size + padding), and every panel, menu and page area that
 * sits under the bar reads that height, so they all follow.
 */
export function topBarVars(percent) {
    const scale = percent === 100 ? '' : ` * ${percent / 100}`;
    return {
        '--topBarIconSize': `calc(var(--mainFontSize) * 2${scale})`,
        '--topBarBlockPadding': `calc(var(--mainFontSize) / 3${scale})`,
    };
}

/**
 * How to fit a top bar row that is wider than its room: narrower gaps first (`pad`, px of padding
 * on each side of each button), then, once the gaps are gone, smaller icons (`fit`, a factor on the
 * icon size, a pixel short so rounding cannot tip it over). Nulls mean "as styled".
 * `used` is the buttons' total width, `pads` the padding inside it, `avail` the row's width.
 */
export function fitTopBar({ used, avail, pads, count }) {
    if (!count || avail <= 0 || used <= avail) return { pad: null, fit: null };
    const over = used - avail;
    if (over <= pads) return { pad: (pads - over) / (2 * count), fit: null };
    const icons = used - pads;
    return { pad: 0, fit: (avail - 1) / icons };
}
