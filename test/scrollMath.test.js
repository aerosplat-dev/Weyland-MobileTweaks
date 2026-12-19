import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AT_BOTTOM_EPS, REVEAL_MARGIN_PX, captureAnchor, anchorScrollTop, holdScrollTop, revealDelta } from '../lib/scrollMath.js';

const items = [{ id: '0', top: 0 }, { id: '1', top: 300 }, { id: '2', top: 600 }, { id: '3', top: 900 }];
const tops = { 0: 0, 1: 300, 2: 600, 3: 900 };

test('at-bottom tolerance is 2px', () => assert.equal(AT_BOTTOM_EPS, 2));

test('captureAnchor at bottom', () => {
    assert.deepEqual(captureAnchor({ scrollTop: 900, clientHeight: 100, scrollHeight: 1001, items }), { atBottom: true });
});

test('captureAnchor picks the message at the bottom edge', () => {
    assert.deepEqual(captureAnchor({ scrollTop: 400, clientHeight: 300, scrollHeight: 1200, items }), { atBottom: false, id: '2', offset: 100 });
});

test('captureAnchor with no messages above the bottom edge falls back to at-bottom', () => {
    assert.deepEqual(captureAnchor({ scrollTop: 0, clientHeight: 100, scrollHeight: 1200, items: [] }), { atBottom: true });
});

test('anchorScrollTop restores the same bottom-edge message after a shrink', () => {
    const r = anchorScrollTop({ atBottom: false, id: '2', offset: 100 }, { clientHeight: 150, scrollHeight: 1200, topOf: id => tops[id] ?? null });
    assert.equal(r, 550);
});

test('anchorScrollTop keeps the bottom when content grows', () => {
    assert.equal(anchorScrollTop({ atBottom: true }, { clientHeight: 100, scrollHeight: 1500, topOf: () => null }), 1400);
});

test('anchorScrollTop clamps', () => {
    assert.equal(anchorScrollTop({ atBottom: false, id: '0', offset: 10 }, { clientHeight: 300, scrollHeight: 1200, topOf: id => tops[id] }), 0);
    assert.equal(anchorScrollTop({ atBottom: false, id: '3', offset: 900 }, { clientHeight: 100, scrollHeight: 1200, topOf: id => tops[id] }), 1100);
});

test('anchorScrollTop returns null for a removed message', () => {
    assert.equal(anchorScrollTop({ atBottom: false, id: '9', offset: 10 }, { clientHeight: 100, scrollHeight: 1200, topOf: () => null }), null);
});

test('holdScrollTop keeps the item at its screen offset', () => {
    assert.equal(holdScrollTop({ itemTop: 2000, screenOffset: 120, clientHeight: 400, scrollHeight: 5000 }), 1880);
});

test('holdScrollTop clamps', () => {
    assert.equal(holdScrollTop({ itemTop: 50, screenOffset: 120, clientHeight: 400, scrollHeight: 5000 }), 0);
    assert.equal(holdScrollTop({ itemTop: 4900, screenOffset: 0, clientHeight: 400, scrollHeight: 5000 }), 4600);
});

const view = { viewTop: 0, viewBottom: 480, margin: 24 };

test('margin is 24px', () => assert.equal(REVEAL_MARGIN_PX, 24));
test('revealDelta is 0 when visible', () => assert.equal(revealDelta({ top: 100, bottom: 124, ...view }), 0));
test('revealDelta is 0 exactly at the margins', () => assert.equal(revealDelta({ top: 24, bottom: 456, ...view }), 0));
test('revealDelta scrolls up for a target under the keyboard', () => assert.equal(revealDelta({ top: 700, bottom: 724, ...view }), 268));
test('revealDelta scrolls down for a target above', () => assert.equal(revealDelta({ top: -50, bottom: -26, ...view }), -74));
test('revealDelta aligns the bottom of a tall target', () => assert.equal(revealDelta({ top: 0, bottom: 900, ...view }), 444));
test('revealDelta respects a view that starts lower (panned visual viewport)', () => assert.equal(revealDelta({ top: 150, bottom: 174, viewTop: 200, viewBottom: 680, margin: 24 }), -74));
