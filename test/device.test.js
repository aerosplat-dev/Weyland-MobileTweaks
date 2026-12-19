import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyDevice, TABLET_MIN_SHORT_SIDE } from '../lib/device.js';

const c = (coarsePointer, screenWidth, screenHeight) => classifyDevice({ coarsePointer, screenWidth, screenHeight });

test('threshold is 600', () => assert.equal(TABLET_MIN_SHORT_SIDE, 600));
test('phone portrait', () => assert.equal(c(true, 390, 844), 'phone'));
test('rotation keeps the type', () => assert.equal(c(true, 844, 390), 'phone'));
test('tablet', () => assert.equal(c(true, 820, 1180), 'tablet'));
test('just under the threshold is a phone', () => assert.equal(c(true, 599, 900), 'phone'));
test('at the threshold is a tablet', () => assert.equal(c(true, 600, 900), 'tablet'));
test('fine pointer is desktop', () => assert.equal(c(false, 1440, 900), 'desktop'));
test('fine pointer on a small screen is still desktop', () => assert.equal(c(false, 390, 844), 'desktop'));
