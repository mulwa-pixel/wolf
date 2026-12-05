import { ema, rsi, atr, adx, pivots } from "./indicators.js";

// Every number below comes from the V3 document, except the ones marked (mine).
export const CFG = { K: 3, room: 2 /*(mine) min room = 2×ATR(15M)*/, zoneW: 0.25 /*(mine) zone half-width ×ATR*/,
  exp: 2 /*10 min = 2 five-minute candles*/, maxTrades: 2, maxLoss: 2, touchATR: 0.5, win: 6,
  adxMin: 25, bodyATR: 2, distATR: 1.5 };

const cl = c => c.map(x => x.close);
export function prepare(d) {
  const m5 = d[300], m15 = d[900], h1 = d[3600];
  const H1 = { c: h1, e50: ema(cl(h1), 50), e100: ema(cl(h1), 100), atr: atr(h1), piv: pivots(h1, CFG.K) };
  const M15 = { c: m15, e20: ema(cl(m15), 20), e50: ema(cl(m15), 50), adx: adx(m15), atr: atr(m15), piv: pivots(m15, CFG.K) };
  const M5 = { c: m5, e10: ema(cl(m5), 10), e20: ema(cl(m5), 20), rsi: rsi(cl(m5)), atr: atr(m5) };
  const i15 = [], i1 = []; let a = -1, b = -1;   // last HTF candle already CLOSED at each 5M close
  for (let i = 0; i < m5.length; i++) { const t = m5[i].time + 300;
    while (a + 1 < m15.length && m15[a + 1].time + 900 <= t) a++;
    while (b + 1 < h1.length && h1[b + 1].time + 3600 <= t) b++;
    i15.push(a); i1.push(b); }
  return { M5, M15, H1, i15, i1 };
}
const recent = (arr, j, n) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].conf <= j) lo = m + 1; else hi = m; } return arr.slice(Math.max(0, lo - n), lo).reverse(); };
const green = x => x.close > x.open, red = x => x.close < x.open;

export function evaluate(P, i) {
  const { M5, M15, H1 } = P, c = M5.c, j1 = P.i1[i], j = P.i15[i];
  if (j1 < 110 || j < 60 || i < 60) return null;
  const checks = [], add = (label, ok, val = "") => checks.push({ label, ok, val });
  const up = H1.e50[j1] > H1.e100[j1] && H1.e50[j1] > H1.e50[j1 - 3];
  const dn = H1.e50[j1] < H1.e100[j1] && H1.e50[j1] < H1.e50[j1 - 3];
  const hs = recent(H1.piv.hi, j1, 2), ls = recent(H1.piv.lo, j1, 2), two = hs.length > 1 && ls.length > 1;
  const dir = up && two && hs[0].p > hs[1].p && ls[0].p > ls[1].p ? 1
    : dn && two && hs[0].p < hs[1].p && ls[0].p < ls[1].p ? -1 : 0;
  add("1  1H trend (EMA50/100 + HH/HL or LL/LH)", dir !== 0, dir > 0 ? "Bullish" : dir < 0 ? "Bearish" : "None");
  if (!dir) return { dir, checks, signal: false };

  const zs = [], addZ = (arr, a) => arr.forEach(p => zs.push({ lo: p.p - CFG.zoneW * a, hi: p.p + CFG.zoneW * a }));
  addZ([...recent(H1.piv.hi, j1, 10), ...recent(H1.piv.lo, j1, 10)], H1.atr[j1]);
  addZ([...recent(M15.piv.hi, j, 10), ...recent(M15.piv.lo, j, 10)], M15.atr[j]);
  const px = c[i].close, a15 = M15.atr[j];
  const gap = dir > 0 ? Math.min(...zs.filter(z => z.lo > px).map(z => z.lo - px))
                      : Math.min(...zs.filter(z => z.hi < px).map(z => px - z.hi));
  add("2  Room to next opposing zone", gap >= CFG.room * a15, isFinite(gap) ? gap.toFixed(1) : "open");
  const aligned = dir > 0 ? M15.e20[j] > M15.e50[j] : M15.e20[j] < M15.e50[j];
  add("3  15M EMA20/50 agree + ADX≥25", aligned && M15.adx[j] >= CFG.adxMin, "ADX " + M15.adx[j].toFixed(1));
  const pv = recent(dir > 0 ? M15.piv.lo : M15.piv.hi, j, 1)[0]; let intact = !!pv;
  if (pv) for (let x = pv.i + 1; x <= j; x++) if (dir > 0 ? M15.c[x].close < pv.p : M15.c[x].close > pv.p) intact = false;
  add("4  15M protecting swing intact", intact, pv ? pv.p.toFixed(1) : "");

  const raw = x => dir > 0 ? green(c[x]) && c[x].close > c[x - 1].high : red(c[x]) && c[x].close < c[x - 1].low;
  let best = null, anyEma = false;
  for (let k = i - CFG.win; k < i; k++) {
    const tol = CFG.touchATR * M5.atr[k], r = M5.rsi[k];
    const touch = dir > 0 ? c[k].low <= M5.e20[k] + tol : c[k].high >= M5.e20[k] - tol;
    const rOk = dir > 0 ? r <= 50 && r >= 30 : r >= 50 && r <= 70;
    let path = true;
    for (let x = k; x < i; x++) if (dir > 0 ? M5.rsi[x] < 30 : M5.rsi[x] > 70) path = false;
    for (let x = k + 1; x < i; x++) if (raw(x)) path = false;   // trigger must be the FIRST one
    if (touch && rOk && path) { anyEma = true;
      if (best === null && zs.some(z => c[k].low <= z.hi && c[k].high >= z.lo)) best = k; }
  }
  add("5  Touch at a support/resistance zone", best !== null, best !== null ? (i - best) + " candles ago" : "");
  add("6  5M pullback: EMA20 tolerance + RSI limits", anyEma);
  add("7  5M trigger candle (first, within 6)", raw(i));
  const body = Math.abs(c[i].close - c[i].open), dist = Math.abs(c[i].close - M5.e20[i]), a5 = M5.atr[i];
  add("8  Anti-chase: body≤2 ATR, close≤1.5 ATR from EMA20", body <= CFG.bodyATR * a5 && dist <= CFG.distATR * a5);
  add("9  Payout, expiry, session limits (you check)", null, "manual");
  return { dir, checks, signal: checks.slice(0, 8).every(x => x.ok) };
}

export function backtest(P, payout) {
  const c = P.M5.c, n = c.length, tr = []; let busy = 0, day = -1, dt = 0, dl = 0;
  for (let i = 120; i < n; i++) {
    const d = Math.floor((c[i].time + 300) / 86400); if (d !== day) { day = d; dt = 0; dl = 0; }
    if (i < busy || dt >= CFG.maxTrades || dl >= CFG.maxLoss) continue;
    const r = evaluate(P, i); if (!r || !r.signal) continue;
    const o = i + CFG.exp; busy = o; dt++;
    if (o >= n) { tr.push({ i, dir: r.dir, time: c[i].time, pending: true }); continue; }
    const win = r.dir > 0 ? c[o].close > c[i].close : c[o].close < c[i].close;
    if (!win) dl++; tr.push({ i, dir: r.dir, time: c[i].time, win });
  }
  const done = tr.filter(t => !t.pending), w = done.filter(t => t.win).length, N = done.length;
  let streak = 0, mx = 0; done.forEach(t => { streak = t.win ? 0 : streak + 1; mx = Math.max(mx, streak); });
  const wr = N ? w / N : 0;
  return { tr, N, w, wr, be: 1 / (1 + payout), exp: wr * payout - (1 - wr), net: w * payout - (N - w), mx };
}
