import { ema, rsi, atr } from './indicators.js';

const green = c => c.close > c.open;
const red = c => c.close < c.open;

// Closed-candle 1M continuation after a pullback. This is a rule checklist, not a probability.
export function evaluatePullback1m(candles, cfg = {}) {
  const { touchWindow = 8, touchAtr = 0.35, minBars = 40 } = cfg;
  if (!Array.isArray(candles) || candles.length < minBars) return { ready: false, signal: false, direction: 0, checks: [], reason: 'Need at least 40 closed 1-minute candles.' };
  const close = candles.map(x => x.close), e9 = ema(close, 9), e21 = ema(close, 21), R = rsi(close, 14), A = atr(candles, 14);
  const i = candles.length - 1, p = candles[i], prev = candles[i - 1];
  const up = e9[i] > e21[i] && e9[i] > e9[i - 3] && e21[i] > e21[i - 3];
  const down = e9[i] < e21[i] && e9[i] < e9[i - 3] && e21[i] < e21[i - 3];
  const direction = up ? 1 : down ? -1 : 0;
  const checks = [];
  const add = (label, ok, value = '') => checks.push({ label, ok, value });
  add('EMA 9 / EMA 21 trend alignment', direction !== 0, direction > 0 ? 'Bullish' : direction < 0 ? 'Bearish' : 'Mixed / flat');
  if (!direction) return { ready: true, signal: false, direction, checks, reason: 'No clean 1-minute trend. Stand aside.' };
  let pullbackAt = -1;
  for (let k = Math.max(22, i - touchWindow); k < i; k++) {
    const tol = (A[k] || 0) * touchAtr;
    const touched = direction > 0 ? candles[k].low <= e9[k] + tol || candles[k].low <= e21[k] + tol
                                  : candles[k].high >= e9[k] - tol || candles[k].high >= e21[k] - tol;
    const held = direction > 0 ? candles[k].close >= e21[k] - tol : candles[k].close <= e21[k] + tol;
    if (touched && held) { pullbackAt = k; break; }
  }
  add('Recent pullback into EMA 9/21 area', pullbackAt >= 0, pullbackAt >= 0 ? `${i - pullbackAt} candle(s) ago` : 'No qualifying retracement');
  const rsiOk = direction > 0 ? R[i] >= 55 && R[i] <= 68 : R[i] >= 32 && R[i] <= 45;
  add('RSI confirmation zone', rsiOk, Number.isFinite(R[i]) ? R[i].toFixed(1) : '—');
  const rejection = direction > 0 ? green(p) && p.close > e9[i] && p.close > prev.high
                                  : red(p) && p.close < e9[i] && p.close < prev.low;
  add('Rejection + close beyond prior candle', rejection, rejection ? 'Confirmed on closed candle' : 'Waiting for close');
  const notChasing = Math.abs(p.close - e9[i]) <= 1.25 * A[i] && Math.abs(p.close - p.open) <= 1.5 * A[i];
  add('Anti-chase filter', notChasing, notChasing ? 'Within ATR limits' : 'Extended candle / price');
  const pullbackIntact = pullbackAt >= 0 && (direction > 0 ? p.close > e21[i] : p.close < e21[i]);
  add('Trend structure remains intact', pullbackIntact, pullbackIntact ? 'Yes' : 'No');
  const signal = checks.every(x => x.ok);
  return { ready: true, signal, direction, checks, rsi: R[i], ema9: e9[i], ema21: e21[i], atr: A[i], candleTime: p.time,
    reason: signal ? 'Setup confirmed on the latest closed 1M candle.' : 'Conditions incomplete. NO TRADE.' };
}

export function payoutGate(netPayout) {
  const p = Number(netPayout);
  if (!Number.isFinite(p) || p <= 0) return { valid: false, breakeven: null, note: 'Enter the quoted net payout per 1 stake.' };
  return { valid: true, breakeven: 1 / (1 + p), note: 'Break-even only; does not establish a strategy edge.' };
}
