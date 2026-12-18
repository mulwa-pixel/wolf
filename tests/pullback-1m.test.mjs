import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePullback1m, payoutGate } from '../src/pullback-1m.js';

test('1M pullback engine refuses insufficient history', () => {
  const r = evaluatePullback1m([]);
  assert.equal(r.ready, false);
  assert.equal(r.signal, false);
});
test('1M pullback engine returns a complete checklist for sufficient candles', () => {
  const candles = [];
  let price = 100;
  for (let i = 0; i < 100; i++) {
    const open = price;
    price += i < 65 ? 0.12 : i < 80 ? -0.05 : 0.1;
    candles.push({ time: 1700000000 + i * 60, open, close: price, high: Math.max(open, price) + 0.08, low: Math.min(open, price) - 0.08 });
  }
  const r = evaluatePullback1m(candles);
  assert.equal(r.ready, true);
  assert.equal(r.checks.length, 6);
  assert.equal(typeof r.signal, 'boolean');
});
test('payout gate computes the net-payout break-even threshold', () => {
  assert.ok(Math.abs(payoutGate(0.86).breakeven - 1 / 1.86) < 1e-12);
  assert.equal(payoutGate(0).valid, false);
});
