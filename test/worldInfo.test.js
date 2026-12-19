import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeItemsLabel, ACTIVATION_BAR_TEXT } from '../lib/worldInfo.js';

test('activeItemsLabel counts the selected worlds', () => {
    assert.equal(activeItemsLabel(4), 'Active Items: 4');
    assert.equal(activeItemsLabel(0), 'Active Items: 0');
});
test('activeItemsLabel treats a bad count as zero', () => {
    assert.equal(activeItemsLabel(undefined), 'Active Items: 0');
    assert.equal(activeItemsLabel(-1), 'Active Items: 0');
});
test('the activation bar text is the operator\'s short title', () => {
    assert.equal(ACTIVATION_BAR_TEXT, 'Global Activation Options');
});
