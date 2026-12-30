// What is counted, and what the counter is told.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { counterUrl, imageUrl, isCounted } from '../../src/counter.js';

const counter = { code: 'demo', host: 'someone.github.io', path: '/course' };
test('counts only the published course, and only with a site code', () => {
  assert.equal(isCounted(counter.host, counter), true);
  for (const host of ['', 'localhost', 'other.github.io', `${counter.host}.example.com`]) assert.equal(isCounted(host, counter), false);
  assert.equal(isCounted(counter.host, { ...counter, code: '' }), false);
  assert.equal(isCounted(counter.host, null), false);
  assert.equal(counterUrl(null), null);
});
test('tells visits and events apart', () => {
  assert.equal(imageUrl(undefined, 7, counter), 'https://demo.goatcounter.com/count?p=%2Fcourse&rnd=7');
  assert.equal(imageUrl('chapter-finished/traits', 7, counter), 'https://demo.goatcounter.com/count?p=chapter-finished%2Ftraits&e=true&rnd=7');
});
