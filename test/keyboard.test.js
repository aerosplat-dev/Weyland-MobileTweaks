import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyboardState, KEYBOARD_MIN_PX } from '../lib/keyboard.js';

const k = (baselineHeight, layoutHeight, visualHeight, scale) => keyboardState({ baselineHeight, layoutHeight, visualHeight, scale });

test('threshold is 120px', () => assert.equal(KEYBOARD_MIN_PX, 120));
test('overlay when visual shrinks and layout does not', () => assert.deepEqual(k(844, 844, 500, 1), { open: true, kind: 'overlay' }));
test('resize when layout shrinks', () => assert.deepEqual(k(844, 480, 480, 1), { open: true, kind: 'resize' }));
test('closed under the threshold', () => assert.deepEqual(k(844, 844, 760, 1), { open: false, kind: null }));
test('keyboardState ignores pinch zoom', () => assert.deepEqual(k(844, 844, 400, 2), { open: false, kind: null }));
test('browser toolbar change is not a keyboard', () => assert.deepEqual(k(844, 790, 790, 1), { open: false, kind: null }));
test('overlay wins when both shrank', () => assert.deepEqual(k(844, 700, 400, 1), { open: true, kind: 'overlay' }));
