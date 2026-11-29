export const ema = (v, p) => { const k = 2 / (p + 1); let e;
  return v.map((x, i) => { e = i ? x * k + e * (1 - k) : x; return i >= p - 1 ? e : NaN; }); };

export function rsi(v, p = 14) {
  const o = Array(v.length).fill(NaN); if (v.length <= p) return o;
  let g = 0, l = 0;
  for (let i = 1; i <= p; i++) { const d = v[i] - v[i - 1]; d >= 0 ? g += d : l -= d; }
  g /= p; l /= p; o[p] = 100 - 100 / (1 + (l ? g / l : 1e9));
  for (let i = p + 1; i < v.length; i++) { const d = v[i] - v[i - 1];
    g = (g * (p - 1) + Math.max(d, 0)) / p; l = (l * (p - 1) + Math.max(-d, 0)) / p;
    o[i] = 100 - 100 / (1 + (l ? g / l : 1e9)); }
  return o;
}
const tr = (c, i) => Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close));

export function atr(c, p = 14) {
  const o = Array(c.length).fill(NaN); let a = 0;
  for (let i = 1; i < c.length; i++) {
    if (i <= p) { a += tr(c, i); if (i === p) { a /= p; o[i] = a; } }
    else { a = (a * (p - 1) + tr(c, i)) / p; o[i] = a; } }
  return o;
}
export function adx(c, p = 14) {
  const n = c.length, o = Array(n).fill(NaN), dx = []; let T = 0, P = 0, M = 0, a = 0;
  for (let i = 1; i < n; i++) {
    const up = c[i].high - c[i - 1].high, dn = c[i - 1].low - c[i].low;
    const pd = up > dn && up > 0 ? up : 0, md = dn > up && dn > 0 ? dn : 0, t = tr(c, i);
    if (i <= p) { T += t; P += pd; M += md; } else { T += t - T / p; P += pd - P / p; M += md - M / p; }
    if (i >= p) { const pi = 100 * P / T, mi = 100 * M / T; dx[i] = 100 * Math.abs(pi - mi) / ((pi + mi) || 1);
      if (i === 2 * p - 1) { a = dx.slice(p, 2 * p).reduce((x, y) => x + y, 0) / p; o[i] = a; }
      else if (i > 2 * p - 1) { a = (a * (p - 1) + dx[i]) / p; o[i] = a; } }
  }
  return o;
}
// Confirmed swing points: a pivot at i is only known (confirmed) K candles later.
export function pivots(c, K) {
  const hi = [], lo = [];
  for (let i = K; i < c.length - K; i++) {
    let h = true, l = true;
    for (let x = 1; x <= K; x++) {
      if (!(c[i].high > c[i - x].high && c[i].high > c[i + x].high)) h = false;
      if (!(c[i].low < c[i - x].low && c[i].low < c[i + x].low)) l = false; }
    if (h) hi.push({ i, conf: i + K, p: c[i].high });
    if (l) lo.push({ i, conf: i + K, p: c[i].low });
  }
  return { hi, lo };
}
