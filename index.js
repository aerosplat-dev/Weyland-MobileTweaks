import { MODULE_NAME, FEATURES, getSettings } from './lib/settings.js';
import { classifyDevice } from './lib/device.js';
import { mountSettingsPanel } from './lib/ui/settingsPanel.js';
import { createViewportTracker } from './lib/runtime/viewport.js';
import { createChatKeeper } from './lib/runtime/chatKeeper.js';
import { createCaretKeeper } from './lib/runtime/caretKeeper.js';
import { createPageSlideGuard } from './lib/runtime/pageSlide.js';
import { createMessageMeta } from './lib/runtime/messageMeta.js';
import { createThinkingToggle } from './lib/runtime/thinkingToggle.js';
import { createWorldInfoLayout } from './lib/runtime/worldInfoLayout.js';
import { TEXT_SIZE_MIN, TEXT_SIZE_MAX, readTextSize, writeTextSize, clearTextSize } from './lib/textSize.js';
import { TOP_BAR_MIN, TOP_BAR_MAX, TOP_BAR_STEP, readTopBarSize, writeTopBarSize, clearTopBarSize, topBarVars } from './lib/topBarSize.js';
import { mountTextSizeControl, mountTopBarSizeControl, overrideFontScale } from './lib/ui/textSizeControl.js';
import { createTopBarFit } from './lib/runtime/topBarFit.js';
import { createScriptProgress } from './lib/runtime/scriptProgress.js';
import { createChatGutter } from './lib/runtime/chatGutter.js';

const LOG_PREFIX = `[${MODULE_NAME}]`;
const { extensionSettings, saveSettingsDebounced } = SillyTavern.getContext();
const settings = getSettings(extensionSettings);

function logError(what, error) {
    console.error(`${LOG_PREFIX} ${what} failed.`, error);
}

/** Runtime parts of each feature. CSS-only features need no entry. */
const features = {};
const running = new Set();

// One viewport tracker shared by every feature that needs it, alive while any of them is on.
let tracker = null;
let trackerUsers = 0;
function acquireTracker() {
    if (trackerUsers++ === 0) tracker = createViewportTracker({ win: window, doc: document });
    return tracker;
}
function releaseTracker() {
    if (trackerUsers === 0) return;
    if (--trackerUsers === 0) {
        tracker.destroy();
        tracker = null;
    }
}

features.menuFit = { start: acquireTracker, stop: releaseTracker };

// Text size per device. Set on <body>, not <html>: core resolves its bar and icon sizes from
// --mainFontSize on :root, so those keep their standard size while all text follows this one.
const DEVICE_LABELS = { phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' };
let textSizeControl = null;
let fontScaleOverride = null;

/** localStorage, or a stand-in that throws, when the browser refuses access to it. */
function deviceStorage() {
    try {
        return window.localStorage;
    } catch {
        const denied = () => { throw new Error('localStorage unavailable'); };
        return { getItem: denied, setItem: denied, removeItem: denied };
    }
}

function applyTextSize(px) {
    document.body.style.setProperty('--mainFontSize', `${px}px`, 'important');
    textSizeControl?.setValue(px);
}

features.textSize = {
    start() {
        const device = detectDevice();
        const html = document.documentElement.style;
        html.setProperty('-webkit-text-size-adjust', '100%');
        html.setProperty('text-size-adjust', '100%');
        fontScaleOverride = overrideFontScale(document);
        textSizeControl = mountTextSizeControl({
            doc: document,
            deviceLabel: DEVICE_LABELS[device],
            value: readTextSize(deviceStorage(), device),
            min: TEXT_SIZE_MIN,
            max: TEXT_SIZE_MAX,
            onChange: (px) => applyTextSize(writeTextSize(deviceStorage(), px)),
            onReset: () => {
                clearTextSize(deviceStorage());
                applyTextSize(readTextSize(deviceStorage(), detectDevice()));
            },
        });
        applyTextSize(readTextSize(deviceStorage(), device));
    },
    stop() {
        document.body.style.removeProperty('--mainFontSize');
        const html = document.documentElement.style;
        html.removeProperty('-webkit-text-size-adjust');
        html.removeProperty('text-size-adjust');
        textSizeControl?.destroy();
        textSizeControl = null;
        fontScaleOverride?.restore();
        fontScaleOverride = null;
    },
};

// Top bar size per device: core's two top bar variables, scaled, set on <html> where core defines
// them, so the bar, its icons and everything placed under the bar follow.
let topBarSizeControl = null;
let topBarFit = null;
function applyTopBarSize(percent) {
    for (const [name, value] of Object.entries(topBarVars(percent))) document.documentElement.style.setProperty(name, value);
    topBarSizeControl?.setValue(percent);
    topBarFit?.refresh();
}

features.topBarSize = {
    start() {
        const device = detectDevice();
        topBarSizeControl = mountTopBarSizeControl({
            doc: document,
            deviceLabel: DEVICE_LABELS[device],
            value: readTopBarSize(deviceStorage(), device),
            min: TOP_BAR_MIN,
            max: TOP_BAR_MAX,
            step: TOP_BAR_STEP,
            onChange: (percent) => applyTopBarSize(writeTopBarSize(deviceStorage(), percent)),
            onReset: () => {
                clearTopBarSize(deviceStorage());
                applyTopBarSize(readTopBarSize(deviceStorage(), detectDevice()));
            },
        });
        topBarFit = createTopBarFit({ win: window, doc: document });
        applyTopBarSize(readTopBarSize(deviceStorage(), device));
    },
    stop() {
        topBarFit?.destroy();
        topBarFit = null;
        for (const name of Object.keys(topBarVars(100))) document.documentElement.style.removeProperty(name);
        topBarSizeControl?.destroy();
        topBarSizeControl = null;
    },
};

// Keyboard and scroll fixes: the chat keeper (and, in later tasks, the caret keeper and page-slide guard).
let chatKeeper = null;
let caretKeeper = null;
let pageSlideGuard = null;
features.keyboard = {
    start() {
        const viewport = acquireTracker();
        const chat = document.getElementById('chat');
        caretKeeper = createCaretKeeper({ win: window, doc: document, tracker: viewport });
        if (chat) chatKeeper = createChatKeeper({ win: window, doc: document, chat, revealCaretIn: (el) => caretKeeper?.revealIn(el) ?? false });
        pageSlideGuard = createPageSlideGuard({ win: window, doc: document, tracker: viewport });
    },
    stop() {
        pageSlideGuard?.destroy();
        pageSlideGuard = null;
        caretKeeper?.destroy();
        caretKeeper = null;
        chatKeeper?.destroy();
        chatKeeper = null;
        releaseTracker();
    },
};

// Phone input layout: core's script progress becomes a straight bar along the input panel's top edge.
let scriptProgress = null;
features.inputLayout = {
    start() {
        scriptProgress = createScriptProgress({ win: window, doc: document });
    },
    stop() {
        scriptProgress?.destroy();
        scriptProgress = null;
    },
};

// Message backgrounds: a scrollbar that takes room is matched on the left of every message.
let chatGutter = null;
features.messageBackground = {
    start() {
        chatGutter = createChatGutter({ win: window, doc: document });
    },
    stop() {
        chatGutter?.destroy();
        chatGutter = null;
    },
};

// Message number and token count in a pill beside the name.
let messageMeta = null;
features.messageMeta = {
    start() {
        const chat = document.getElementById('chat');
        if (chat) messageMeta = createMessageMeta({ win: window, doc: document, chat });
    },
    stop() {
        messageMeta?.destroy();
        messageMeta = null;
    },
};
// Compact World Info menu: picker in the title row, activation title inside its bar.
let worldInfoLayout = null;
features.compactWorldInfo = {
    start() {
        worldInfoLayout = createWorldInfoLayout({ win: window, doc: document });
    },
    stop() {
        worldInfoLayout?.destroy();
        worldInfoLayout = null;
    },
};

// Always on (operator ruling, no switch): the model icon shows and hides the thinking. It needs core's
// Model Icons on, so they are switched on through core's own control and the option is hidden.
const THINK_CLASS = 'wtm-thinkicon';
/** Turns Model Icons on through core's own checkbox handler (it sets power_user, updates the body class, saves). */
function forceModelIcons() {
    const box = document.getElementById('messageModelIconEnabled');
    if (!box) return;
    if (box.checked && !document.body.classList.contains('no-modelIcons')) return;
    box.checked = true;
    box.dispatchEvent(new Event('input', { bubbles: true }));
}

function startThinkingToggle() {
    document.body.classList.add(THINK_CLASS);
    forceModelIcons();
    // Model Icons stay on whatever the theme says: applying a theme with them off runs core's
    // switchIcons(), which adds body.no-modelIcons; turn them straight back on. Core draws the icon only
    // while the setting is on, so this has to be the setting itself, not CSS.
    new MutationObserver(() => {
        if (document.body.classList.contains('no-modelIcons')) forceModelIcons();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const chat = document.getElementById('chat');
    if (chat) createThinkingToggle({ win: window, doc: document, chat });
}

function detectDevice() {
    return classifyDevice({
        coarsePointer: window.matchMedia('(pointer: coarse)').matches,
        screenWidth: window.screen.width,
        screenHeight: window.screen.height,
    });
}

function applyDeviceClass() {
    const device = detectDevice();
    for (const type of ['phone', 'tablet', 'desktop']) document.body.classList.toggle(`wtm-device-${type}`, type === device);
}

function setFeature(key, enabled) {
    const feature = FEATURES.find(f => f.key === key);
    if (!feature) return;
    document.body.classList.toggle(feature.bodyClass, enabled);
    const runtime = features[key];
    if (!runtime) return;
    try {
        if (enabled && !running.has(key)) {
            running.add(key);
            runtime.start();
        } else if (!enabled && running.has(key)) {
            running.delete(key);
            runtime.stop();
        }
    } catch (error) {
        logError(`${enabled ? 'Starting' : 'Stopping'} ${key}`, error);
    }
}

function onToggle(key, enabled) {
    settings.features[key] = enabled;
    saveSettingsDebounced();
    setFeature(key, enabled);
}

function init() {
    applyDeviceClass();
    window.screen.orientation?.addEventListener('change', applyDeviceClass);
    window.addEventListener('resize', applyDeviceClass);
    // The panel first: features with their own controls put them under their switch.
    try {
        mountSettingsPanel({ doc: document, settings, onToggle });
    } catch (error) {
        logError('Building the settings panel', error);
    }
    for (const f of FEATURES) setFeature(f.key, settings.features[f.key]);
    try {
        startThinkingToggle();
    } catch (error) {
        logError('Starting the thinking toggle', error);
    }
}

init();
