import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thinkingLabel } from '../lib/thinking.js';

test('thinkingLabel offers to show, with the duration and the model', () => {
    assert.equal(thinkingLabel({ open: false, duration: 'Thought for 12 seconds', model: 'openai - claude-sonnet-5' }), 'Show thinking (Thought for 12 seconds). openai - claude-sonnet-5');
});
test('thinkingLabel offers to hide when open', () => {
    assert.equal(thinkingLabel({ open: true, duration: 'Thought for 12 seconds', model: 'openai - claude-sonnet-5' }), 'Hide thinking. openai - claude-sonnet-5');
});
test('thinkingLabel without duration or model', () => {
    assert.equal(thinkingLabel({ open: false, duration: '', model: '' }), 'Show thinking');
    assert.equal(thinkingLabel({ open: false, duration: '  Thinking...  ', model: undefined }), 'Show thinking (Thinking...)');
});
