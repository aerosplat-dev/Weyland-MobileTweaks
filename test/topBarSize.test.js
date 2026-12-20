import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOP_BAR_MIN, TOP_BAR_MAX, TOP_BAR_STEP, DEFAULT_TOP_BAR, TOP_BAR_KEY, parseStoredTopBar, readTopBarSize, writeTopBarSize, clearTopBarSize, topBarVars, fitTopBar } from '../lib/topBarSize.js';

function memoryStorage(initial = {}) {
    const data = { ...initial };
    return { data, getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; } };
}
const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };

test('top bar size: limits, step, defaults and key', () => {
    assert.equal(TOP_BAR_MIN, 100);
    assert.equal(TOP_BAR_MAX, 150);
    assert.equal(TOP_BAR_STEP, 5);
    assert.deepEqual(DEFAULT_TOP_BAR, { desktop: 100, tablet: 125, phone: 125 });
    assert.equal(TOP_BAR_KEY, 'wtm:topBarSize');
});

test('parseStoredTopBar accepts whole percents in range only', () => {
    for (const raw of ['abc', '99', '151', '112.5', '', null, ' ', '1e2']) assert.equal(parseStoredTopBar(raw), null, String(raw));
    assert.equal(parseStoredTopBar('100'), 100);
    assert.equal(parseStoredTopBar('150'), 150);
    assert.equal(parseStoredTopBar('130'), 130);
});

test('readTopBarSize uses the stored value or the device default', () => {
    assert.equal(readTopBarSize(memoryStorage(), 'phone'), 125);
    assert.equal(readTopBarSize(memoryStorage(), 'tablet'), 125);
    assert.equal(readTopBarSize(memoryStorage(), 'desktop'), 100);
    assert.equal(readTopBarSize(memoryStorage(), 'unknown'), 100);
    assert.equal(readTopBarSize(memoryStorage({ 'wtm:topBarSize': '140' }), 'desktop'), 140);
    assert.equal(readTopBarSize(memoryStorage({ 'wtm:topBarSize': 'junk' }), 'phone'), 125);
    assert.equal(readTopBarSize(throwing, 'phone'), 125);
});

test('writeTopBarSize snaps to the step, clamps, stores and returns', () => {
    const s = memoryStorage();
    assert.equal(writeTopBarSize(s, 112), 110);
    assert.equal(s.data['wtm:topBarSize'], '110');
    assert.equal(writeTopBarSize(s, 113), 115);
    assert.equal(writeTopBarSize(s, 400), 150);
    assert.equal(writeTopBarSize(s, 20), 100);
    assert.equal(writeTopBarSize(s, 'x'), 100);
    assert.equal(writeTopBarSize(throwing, 130), 130);
});

test('clearTopBarSize removes the stored value', () => {
    const s = memoryStorage({ 'wtm:topBarSize': '140' });
    clearTopBarSize(s);
    assert.equal(s.data['wtm:topBarSize'], undefined);
    assert.doesNotThrow(() => clearTopBarSize(throwing));
});

test('topBarVars scales core\'s icon size and bar padding together', () => {
    assert.deepEqual(topBarVars(100), {
        '--topBarIconSize': 'calc(var(--mainFontSize) * 2)',
        '--topBarBlockPadding': 'calc(var(--mainFontSize) / 3)',
    });
    assert.deepEqual(topBarVars(125), {
        '--topBarIconSize': 'calc(var(--mainFontSize) * 2 * 1.25)',
        '--topBarBlockPadding': 'calc(var(--mainFontSize) / 3 * 1.25)',
    });
});

test('fitTopBar leaves a row that fits alone', () => {
    assert.deepEqual(fitTopBar({ used: 380, avail: 390, pads: 90, count: 9 }), { pad: null, fit: null });
    assert.deepEqual(fitTopBar({ used: 390, avail: 390, pads: 90, count: 9 }), { pad: null, fit: null });
});

test('fitTopBar narrows the gaps first', () => {
    // 30px too wide, 90px of padding over 18 sides: each side 5px -> 3.333px.
    const r = fitTopBar({ used: 420, avail: 390, pads: 90, count: 9 });
    assert.equal(r.fit, null);
    assert.ok(Math.abs(r.pad - 60 / 18) < 1e-9);
});

test('fitTopBar shrinks the icons once the gaps are gone', () => {
    // 330px of icons, 90px of padding, 300px room: no padding and icons at 300/330 (less a pixel of slack).
    const r = fitTopBar({ used: 420, avail: 300, pads: 90, count: 9 });
    assert.equal(r.pad, 0);
    assert.ok(r.fit < 300 / 330 && r.fit > 298 / 330);
});

test('fitTopBar ignores an empty or unmeasured row', () => {
    assert.deepEqual(fitTopBar({ used: 0, avail: 0, pads: 0, count: 0 }), { pad: null, fit: null });
    assert.deepEqual(fitTopBar({ used: 500, avail: 0, pads: 0, count: 9 }), { pad: null, fit: null });
});
