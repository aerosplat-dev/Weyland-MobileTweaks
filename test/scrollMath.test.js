import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AT_BOTTOM_EPS, REVEAL_MARGIN_PX, captureAnchor, anchorScrollTop, revealDelta, placeFieldDelta } from '../lib/scrollMath.js';

const items = [{ id: '0', top: 0 }, { id: '1', top: 300 }, { id: '2', top: 600 }, { id: '3', top: 900 }];
const tops = { 0: 0, 1: 300, 2: 600, 3: 900 };

test('at-bottom tolerance is 2px', () => assert.equal(AT_BOTTOM_EPS, 2));

test('captureAnchor at bottom', () => {
    assert.deepEqual(captureAnchor({ scrollTop: 900, clientHeight: 100, scrollHeight: 1001, items }), { atBottom: true });
});

test('captureAnchor picks the message at the bottom edge', () => {
    assert.deepEqual(captureAnchor({ scrollTop: 400, clientHeight: 300, scrollHeight: 1200, items }), { atBottom: false, id: '2', offset: 100 });
});

test('captureAnchor with no messages above the bottom edge keeps the scroll position (home screen)', () => {
    assert.deepEqual(captureAnchor({ scrollTop: 0, clientHeight: 100, scrollHeight: 1200, items: [] }), { atBottom: false, scrollTop: 0 });
    assert.deepEqual(captureAnchor({ scrollTop: 40, clientHeight: 100, scrollHeight: 1200, items: [{ id: '0', top: 500 }] }), { atBottom: false, scrollTop: 40 });
});

test('captureAnchor at the very top keeps the top', () => {
    assert.deepEqual(captureAnchor({ scrollTop: 0, clientHeight: 300, scrollHeight: 1200, items }), { atBottom: false, scrollTop: 0 });
    assert.deepEqual(captureAnchor({ scrollTop: 2, clientHeight: 300, scrollHeight: 1200, items }), { atBottom: false, scrollTop: 0 });
    assert.deepEqual(captureAnchor({ scrollTop: 3, clientHeight: 300, scrollHeight: 1200, items }), { atBottom: false, id: '1', offset: 3 });
});

test('anchorScrollTop puts a kept scroll position back, within range', () => {
    assert.equal(anchorScrollTop({ atBottom: false, scrollTop: 0 }, { clientHeight: 100, scrollHeight: 1200, topOf: () => null }), 0);
    assert.equal(anchorScrollTop({ atBottom: false, scrollTop: 120 }, { clientHeight: 100, scrollHeight: 1200, topOf: () => null }), 120);
    assert.equal(anchorScrollTop({ atBottom: false, scrollTop: 5000 }, { clientHeight: 100, scrollHeight: 1200, topOf: () => null }), 1100);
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



const view = { viewTop: 0, viewBottom: 480, margin: 24 };

test('margin is 24px', () => assert.equal(REVEAL_MARGIN_PX, 24));
test('revealDelta is 0 when visible', () => assert.equal(revealDelta({ top: 100, bottom: 124, ...view }), 0));
test('revealDelta is 0 exactly at the margins', () => assert.equal(revealDelta({ top: 24, bottom: 456, ...view }), 0));
test('revealDelta scrolls up for a target under the keyboard', () => assert.equal(revealDelta({ top: 700, bottom: 724, ...view }), 268));
test('revealDelta scrolls down for a target above', () => assert.equal(revealDelta({ top: -50, bottom: -26, ...view }), -74));
test('revealDelta aligns the bottom of a tall target', () => assert.equal(revealDelta({ top: 0, bottom: 900, ...view }), 444));
test('revealDelta respects a view that starts lower (panned visual viewport)', () => assert.equal(revealDelta({ top: 150, bottom: 174, viewTop: 200, viewBottom: 680, margin: 24 }), -74));

const field = { viewTop: 35, viewBottom: 369, margin: 24 };
test('placeFieldDelta is 0 when the caret and the whole field are visible', () => {
    assert.equal(placeFieldDelta({ fieldTop: 100, caretTop: 200, caretBottom: 220, ...field }), 0);
});
test('placeFieldDelta pulls a field pushed off the top back down, caret staying above the keyboard', () => {
    // Core shifted the chat: caret above the view, field top far above. Caret ends at the bottom margin.
    assert.equal(placeFieldDelta({ fieldTop: -596, caretTop: -256, caretBottom: -236, ...field }), -581);
});
test('placeFieldDelta brings the whole field into view when it fits', () => {
    assert.equal(placeFieldDelta({ fieldTop: -100, caretTop: 60, caretBottom: 80, ...field }), -135);
});
test('placeFieldDelta keeps a caret under the keyboard revealed at the bottom margin', () => {
    assert.equal(placeFieldDelta({ fieldTop: 300, caretTop: 600, caretBottom: 620, ...field }), 275);
});
test('placeFieldDelta never scrolls the field top below the view top', () => {
    assert.equal(placeFieldDelta({ fieldTop: 20, caretTop: 50, caretBottom: 70, ...field }), -15);
});
