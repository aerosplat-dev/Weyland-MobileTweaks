/** Storage key in extension_settings and log tag; matches the folder name, so it never changes. */
export const MODULE_NAME = 'Weyland-MobileTweaks';
/** The name people see (manifest display_name and the settings panel). */
export const DISPLAY_NAME = 'Weyland Mobile Tweaks';

/** One entry per switchable feature. The body class exists only while the feature is on. */
export const FEATURES = Object.freeze([
    { key: 'textSize', bodyClass: 'wtm-textsize', label: 'Text size per device' },
    { key: 'keyboard', bodyClass: 'wtm-keyboard', label: 'Keyboard and scroll fixes' },
    { key: 'topBar', bodyClass: 'wtm-topbar', label: 'Centered top bar' },
    { key: 'topBarSize', bodyClass: 'wtm-topbarsize', label: 'Top bar size per device' },
    { key: 'inputLayout', bodyClass: 'wtm-input', label: 'Phone input layout' },
    { key: 'hideScrollbars', bodyClass: 'wtm-noscrollbars', label: 'Hide scrollbars on narrow screens' },
    { key: 'menuFit', bodyClass: 'wtm-menufit', label: 'Menus fit the screen' },
    { key: 'noMenuAnimations', bodyClass: 'wtm-noanim', label: 'No menu animations' },
    { key: 'hideNumberArrows', bodyClass: 'wtm-nospin', label: 'Hide arrows in number fields' },
    { key: 'messageBackground', bodyClass: 'wtm-mesbg', label: 'Message backgrounds' },
    { key: 'messageMeta', bodyClass: 'wtm-mesmeta', label: 'Message number and tokens beside the name' },
    { key: 'compactWorldInfo', bodyClass: 'wtm-wicompact', label: 'Compact World Info menu' },
]);

export const defaultSettings = Object.freeze({
    features: Object.freeze(Object.fromEntries(FEATURES.map(f => [f.key, true]))),
});

/** The extension's settings object inside extension_settings, created and back-filled in place. */
export function getSettings(extensionSettings) {
    if (!extensionSettings[MODULE_NAME] || typeof extensionSettings[MODULE_NAME] !== 'object') {
        extensionSettings[MODULE_NAME] = structuredClone(defaultSettings);
    }
    const settings = extensionSettings[MODULE_NAME];
    if (!settings.features || typeof settings.features !== 'object') settings.features = {};
    for (const f of FEATURES) {
        if (typeof settings.features[f.key] !== 'boolean') settings.features[f.key] = defaultSettings.features[f.key];
    }
    return settings;
}

/** Body classes of the enabled features, in FEATURES order. */
export function featureClasses(settings) {
    return FEATURES.filter(f => settings.features[f.key]).map(f => f.bodyClass);
}
