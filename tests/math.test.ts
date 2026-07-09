import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp, expectedValue, kellySizeUsd, roundToTick } from '../src/utils/math.ts';

test('clamp', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-1, 0, 1), 0);
});

test('roundToTick', () => {
  assert.equal(roundToTick(0.333, 0.01), 0.33);
});

test('kelly positive edge sizes > 0', () => {
  const s = kellySizeUsd({
    bankroll: 100,
    winProb: 0.7,
    price: 0.55,
    kellyFraction: 0.25,
    maxUsd: 20,
  });
  assert.ok(s > 0);
  assert.ok(s <= 20);
});

test('EV positive when model > price', () => {
  const ev = expectedValue({ modelProb: 0.7, price: 0.6, feeBps: 0, gasUsd: 0, sizeUsd: 10 });
  assert.ok(ev > 0);
});
