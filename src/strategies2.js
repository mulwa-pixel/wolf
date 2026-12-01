// Playbook strategies: S1 = EMA10/20 + RSI + MACD (1H/5M/1M, 3 min). S2 = Donchian20 + EMA20/50 (15M/5M/1M, 1 or 2 min).
import { ema, rsi, atr, macd, donchian, pivots } from "./indicators.js";
const cl = c => c.map(x => x.close);
const mk = c => ({ c, e10: ema(cl(c), 10), e20: ema(cl(c), 20), e50: ema(cl(c), 50), rsi: rsi(cl(c)), mc: macd(cl(c)), atr: atr(c), dn: donchian(c, 20) });
function idxMap(m1, c, tf) { const o = []; let a = -1;
  for (let i = 0; i < m1.length; i++) { const t = m1[i].time + 60; while (a + 1 < c.length && c[a + 1].time + tf <= t) a++; o.push(a); } return o; }
export function prepare2(d) {
  const m1 = d[60], m5 = d[300], m15 = d[900], h1 = d[3600];
  return { M1: { ...mk(m1), piv: pivots(m1, 2) }, M5: mk(m5), M15: mk(m15), H1: mk(h1),
    i5: idxMap(m1, m5, 300), i15: idxMap(m1, m15, 900), i1h: idxMap(m1, h1, 3600) };
}
const recent = (arr, j, n) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].conf <= j) lo = m + 1; else hi = m; } return arr.slice(Math.max(0, lo - n), lo).reverse(); };

// 1M trigger: higher low (or lower high) + FIRST completed candle closing beyond the previous minor swing; no chasing
function trigger(P, i, j5, dir, add) {
  const { c, piv, atr: a1 } = P.M1, H = recent(piv.hi, i, 2), L = recent(piv.lo, i, 2);
  if (H.length < 2 || L.length < 2) { add("1M higher low / lower high", false); add("1M close beyond minor swing (first)", false); add("Not chasing", false); return; }
  const struct = dir > 0 ? L[0].p > L[1].p : H[0].p < H[1].p;
  const lvl = dir > 0 ? H[0].p : L[0].p, x = c[i], p = c[i - 1];
  const brk = dir > 0 ? x.close > lvl && x.close > x.open && p.close <= lvl : x.close < lvl && x.close < x.open && p.close >= lvl;
  add("1M " + (dir > 0 ? "higher low" : "lower high"), struct);
  add("1M close beyond minor swing (first)", brk, lvl.toFixed(2));
  add("Not chasing (body/EMA distance)", Math.abs(x.close - x.open) <= 2 * a1[i] && Math.abs(x.close - P.M5.e10[j5]) <= 2.5 * P.M5.atr[j5]);
}
const done = checks => checks.every(x => x.ok);

function s1(P, i) {
  const j1 = P.i1h[i], j5 = P.i5[i]; if (j1 < 60 || j5 < 60 || i < 30) return null;
  const H = P.H1, M = P.M5, c5 = M.c, checks = [], add = (label, ok, val = "") => checks.push({ label, ok, val });
  const bull = H.e10[j1] > H.e20[j1] && H.e10[j1] > H.e10[j1 - 1] && H.e20[j1] > H.e20[j1 - 1] && H.rsi[j1] > 50 && H.mc.m[j1] > H.mc.s[j1];
  const bear = H.e10[j1] < H.e20[j1] && H.e10[j1] < H.e10[j1 - 1] && H.e20[j1] < H.e20[j1 - 1] && H.rsi[j1] < 50 && H.mc.m[j1] < H.mc.s[j1];
  const dir = bull ? 1 : bear ? -1 : 0;
  add("A  1H bias: EMA10/20 + RSI50 + MACD agree", dir !== 0, dir > 0 ? "Bullish" : dir < 0 ? "Bearish" : "Stand aside");
  if (!dir) return { dir, checks, signal: false };
  const top = Math.max(M.e10[j5], M.e20[j5]), bot = Math.min(M.e10[j5], M.e20[j5]); let pull = false;
  for (let k = j5 - 2; k <= j5; k++) if (dir > 0 ? c5[k].low <= top && c5[k].close >= bot : c5[k].high >= bot && c5[k].close <= top) pull = true;
  add("B1 5M pullback into EMA10/20 area", pull);
  add("B2 5M RSI holds/reclaims 50", dir > 0 ? M.rsi[j5] >= 50 : M.rsi[j5] <= 50, M.rsi[j5].toFixed(1));
  add("B3 5M MACD momentum recovering", dir > 0 ? M.mc.h[j5] > M.mc.h[j5 - 1] : M.mc.h[j5] < M.mc.h[j5 - 1]);
  add("B4 5M rejection candle", dir > 0 ? c5[j5].close > c5[j5].open : c5[j5].close < c5[j5].open);
  trigger(P, i, j5, dir, add);
  return { dir, checks, signal: done(checks) };
}
function s2(P, i) {
  const j15 = P.i15[i], j5 = P.i5[i]; if (j15 < 60 || j5 < 40 || i < 30) return null;
  const A = P.M15, M = P.M5, c5 = M.c, checks = [], add = (label, ok, val = "") => checks.push({ label, ok, val });
  const dir = A.e20[j15] > A.e50[j15] && A.e20[j15] > A.e20[j15 - 1] ? 1 : A.e20[j15] < A.e50[j15] && A.e20[j15] < A.e20[j15 - 1] ? -1 : 0;
  add("A  15M EMA20/50 direction", dir !== 0, dir > 0 ? "Bullish" : dir < 0 ? "Bearish" : "Stand aside");
  if (!dir) return { dir, checks, signal: false };
  let brk = false, retest = false;
  for (let b = j5 - 8; b < j5 && !retest; b++) {
    const lv = dir > 0 ? M.dn.up[b] : M.dn.lo[b]; if (isNaN(lv)) continue;
    if (!(dir > 0 ? c5[b].close > lv : c5[b].close < lv)) continue; brk = true;
    let fail = false, hold = false;
    for (let x = b + 1; x <= j5; x++) { if (dir > 0 ? c5[x].close < lv : c5[x].close > lv) fail = true;
      if (dir > 0 ? c5[x].low <= lv && c5[x].close > lv : c5[x].high >= lv && c5[x].close < lv) hold = true; }
    if (hold && !fail) retest = true;
  }
  add("B1 5M close beyond PRIOR Donchian(20) edge", brk);
  add("B2 retest holds, no fall back into range", retest);
  trigger(P, i, j5, dir, add);
  return { dir, checks, signal: done(checks) };
}
export const STRATS = { S1: { evaluate: s1, dur: 3 }, S2A: { evaluate: s2, dur: 1 }, S2B: { evaluate: s2, dur: 2 } };

// Playbook limits: 1 open contract, max 5 trades/day, stop after 2 losses in a row, stop at -3 stakes for the day
export function backtest2(P, S, payout) {
  const c = P.M1.c, n = c.length, tr = []; let busy = 0, day = -1, dt = 0, cl2 = 0, pl = 0;
  for (let i = 120; i < n; i++) {
    const d = Math.floor((c[i].time + 60) / 86400); if (d !== day) { day = d; dt = 0; cl2 = 0; pl = 0; }
    if (i < busy || dt >= 5 || cl2 >= 2 || pl <= -3) continue;
    const r = S.evaluate(P, i); if (!r || !r.signal) continue;
    const o = i + S.dur; busy = o; dt++;
    if (o >= n) { tr.push({ i, dir: r.dir, time: c[i].time, pending: true }); continue; }
    const win = r.dir > 0 ? c[o].close > c[i].close : c[o].close < c[i].close;
    win ? (cl2 = 0, pl += payout) : (cl2++, pl -= 1); tr.push({ i, dir: r.dir, time: c[i].time, win });
  }
  const dn = tr.filter(t => !t.pending), w = dn.filter(t => t.win).length, N = dn.length; let s = 0, mx = 0;
  dn.forEach(t => { s = t.win ? 0 : s + 1; mx = Math.max(mx, s); }); const wr = N ? w / N : 0;
  return { tr, N, w, wr, be: 1 / (1 + payout), exp: wr * payout - (1 - wr), net: w * payout - (N - w), mx };
}
