import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXT_SIZE_MIN, TEXT_SIZE_MAX, DEFAULT_TEXT_SIZE, STORAGE_KEY, parseStoredSize, parseTypedSize, readTextSize, writeTextSize, clearTextSize } from '../lib/textSize.js';

function memoryStorage(initial = {}) {
    const data = { ...initial };
    return {
        data,
        getItem: k => (k in data ? data[k] : null),
        setItem: (k, v) => { data[k] = String(v); },
        removeItem: k => { delete data[k]; },
    };
}
const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };

test('limits, defaults and key match the plan', () => {
    assert.equal(TEXT_SIZE_MIN, 10);
    assert.equal(TEXT_SIZE_MAX, 24);
    assert.deepEqual(DEFAULT_TEXT_SIZE, { desktop: 15, tablet: 14, phone: 15 });
    assert.equal(STORAGE_KEY, 'wtm:textSize');
});

test('parseStoredSize rejects junk', () => {
    for (const raw of ['abc', '500', '14.5', '', null, '9', '25', ' ', '1e1']) assert.equal(parseStoredSize(raw), null, String(raw));
    assert.equal(parseStoredSize('10'), 10);
    assert.equal(parseStoredSize('24'), 24);
    assert.equal(parseStoredSize('14'), 14);
});

test('readTextSize falls back to the device default', () => {
    const s = memoryStorage();
    assert.equal(readTextSize(s, 'phone'), 15);
    assert.equal(readTextSize(s, 'tablet'), 14);
    assert.equal(readTextSize(s, 'desktop'), 15);
});

test('readTextSize returns a stored value', () => {
    assert.equal(readTextSize(memoryStorage({ 'wtm:textSize': '12' }), 'tablet'), 12);
});

test('readTextSize ignores a junk stored value', () => {
    assert.equal(readTextSize(memoryStorage({ 'wtm:textSize': '500' }), 'tablet'), 14);
});

test('readTextSize survives a throwing storage', () => {
    assert.equal(readTextSize(throwing, 'phone'), 15);
});

test('writeTextSize rounds and clamps', () => {
    const s = memoryStorage();
    assert.equal(writeTextSize(s, 13.6), 14);
    assert.equal(s.data['wtm:textSize'], '14');
    assert.equal(writeTextSize(s, 3), 10);
    assert.equal(s.data['wtm:textSize'], '10');
    assert.equal(writeTextSize(s, 99), 24);
    assert.equal(s.data['wtm:textSize'], '24');
});

test('writeTextSize survives a throwing storage', () => {
    assert.equal(writeTextSize(throwing, 12), 12);
});

test('clearTextSize removes the value and survives a throwing storage', () => {
    const s = memoryStorage({ 'wtm:textSize': '12' });
    clearTextSize(s);
    assert.equal(s.getItem('wtm:textSize'), null);
    assert.doesNotThrow(() => clearTextSize(throwing));
});

test('parseTypedSize ignores an empty or non-numeric box', () => {
    for (const raw of ['', ' ', 'abc', '-', '.', null, undefined]) assert.equal(parseTypedSize(raw), null, String(raw));
    assert.equal(parseTypedSize('18'), 18);
    assert.equal(parseTypedSize(' 16 '), 16);
    assert.equal(parseTypedSize('30'), 30); // out of range is clamped when written, not ignored
    assert.equal(parseTypedSize('14.6'), 14.6);
});
