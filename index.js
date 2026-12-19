import { MODULE_NAME, FEATURES, getSettings } from './lib/settings.js';
import { classifyDevice } from './lib/device.js';
import { mountSettingsPanel } from './lib/ui/settingsPanel.js';

const LOG_PREFIX = `[${MODULE_NAME}]`;
const { extensionSettings, saveSettingsDebounced } = SillyTavern.getContext();
const settings = getSettings(extensionSettings);

function logError(what, error) {
    console.error(`${LOG_PREFIX} ${what} failed.`, error);
}

/** Runtime parts of each feature. Filled in by later tasks; CSS-only features need no entry. */
const features = {};
const running = new Set();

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
    for (const f of FEATURES) setFeature(f.key, settings.features[f.key]);
    try {
        mountSettingsPanel({ doc: document, settings, onToggle });
    } catch (error) {
        logError('Building the settings panel', error);
    }
}

init();
