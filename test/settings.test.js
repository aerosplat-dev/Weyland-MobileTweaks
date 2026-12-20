import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODULE_NAME, DISPLAY_NAME, FEATURES, defaultSettings, getSettings, featureClasses } from '../lib/settings.js';

test('MODULE_NAME and FEATURES match the spec', () => {
    assert.equal(MODULE_NAME, 'Weyland-MobileTweaks');
    assert.equal(DISPLAY_NAME, 'Weyland Mobile Tweaks');
    assert.deepEqual(FEATURES.map(f => [f.key, f.bodyClass]), [
        ['textSize', 'wtm-textsize'], ['keyboard', 'wtm-keyboard'], ['topBar', 'wtm-topbar'], ['topBarSize', 'wtm-topbarsize'],
        ['inputLayout', 'wtm-input'], ['hideScrollbars', 'wtm-noscrollbars'], ['menuFit', 'wtm-menufit'],
        ['noMenuAnimations', 'wtm-noanim'], ['hideNumberArrows', 'wtm-nospin'], ['messageBackground', 'wtm-mesbg'],
        ['messageMeta', 'wtm-mesmeta'], ['compactWorldInfo', 'wtm-wicompact'],
    ]);
    assert.deepEqual(FEATURES.map(f => f.label), [
        'Text size per device', 'Keyboard and scroll fixes', 'Centered top bar', 'Top bar size per device', 'Phone input layout',
        'Hide scrollbars on narrow screens', 'Menus fit the screen', 'No menu animations', 'Hide arrows in number fields',
        'Message backgrounds', 'Message number and tokens beside the name', 'Compact World Info menu',
    ]);
});

test('getSettings creates defaults', () => {
    const ext = {};
    const s = getSettings(ext);
    assert.equal(ext[MODULE_NAME], s);
    assert.notEqual(s, defaultSettings);
    assert.notEqual(s.features, defaultSettings.features);
    for (const f of FEATURES) assert.equal(s.features[f.key], true);
});

test('getSettings back-fills a missing feature', () => {
    const ext = { [MODULE_NAME]: { features: { topBar: false } } };
    const s = getSettings(ext);
    assert.equal(s.features.topBar, false);
    for (const f of FEATURES.filter(f => f.key !== 'topBar')) assert.equal(s.features[f.key], true);
});

test('getSettings repairs a missing features object', () => {
    const ext = { [MODULE_NAME]: {} };
    assert.equal(getSettings(ext).features.keyboard, true);
});

test('featureClasses maps exactly the enabled features', () => {
    const s = structuredClone(defaultSettings);
    s.features.topBar = false;
    s.features.menuFit = false;
    assert.deepEqual(featureClasses(s), ['wtm-textsize', 'wtm-keyboard', 'wtm-topbarsize', 'wtm-input', 'wtm-noscrollbars', 'wtm-noanim', 'wtm-nospin', 'wtm-mesbg', 'wtm-mesmeta', 'wtm-wicompact']);
});

test('getSettings back-fills a feature added after the user installed (on by default)', () => {
    const old = Object.fromEntries(FEATURES.filter(f => f.key !== 'messageBackground').map(f => [f.key, true]));
    const ext = { [MODULE_NAME]: { features: old } };
    assert.equal(getSettings(ext).features.messageBackground, true);
});
