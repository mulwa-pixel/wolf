import test from "node:test"; import assert from "node:assert/strict";
import { ema, rsi, donchian, pivots, macd } from "../src/indicators.js";
import { metrics } from "../src/metrics.js";
test("EMA of a constant series is that constant", () => { const e = ema(Array(30).fill(5), 10); assert.equal(e[29], 5); assert.ok(Number.isNaN(e[8])); });
test("RSI of a steadily rising series is ~100", () => { const r = rsi(Array.from({ length: 40 }, (_, i) => i + 1)); assert.ok(r[39] > 99.99); });
test("Donchian ignores the current candle (no look-ahead)", () => { const c = Array.from({ length: 25 }, (_, i) => ({ high: i === 24 ? 100 : 10, low: 1 })); assert.equal(donchian(c, 20).up[24], 10); });
test("A swing high is only confirmed K candles later", () => { const c = [1, 2, 3, 9, 3, 2, 1].map(h => ({ high: h, low: h - 0.5 })); const p = pivots(c, 3); assert.equal(p.hi[0].i, 3); assert.equal(p.hi[0].conf, 6); });
test("MACD histogram equals line minus signal", () => { const m = macd(Array.from({ length: 60 }, (_, i) => Math.sin(i / 5) * 10 + 100)); assert.ok(Math.abs(m.h[59] - (m.m[59] - m.s[59])) < 1e-9); });
test("Metrics: 2 wins, 1 loss at 0.85 payout", () => { const m = metrics([true, true, false], 0.85); assert.equal(m.n, 3); assert.ok(Math.abs(m.net - 0.7) < 1e-9); assert.ok(Math.abs(m.pf - 1.7) < 1e-9); assert.equal(m.dd, 1); });
