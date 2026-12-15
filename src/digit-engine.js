/**
 * Digit analysis engine. Pure functions (no DOM), unit-tested.
 * Everything here DESCRIBES a sample of past ticks. None of it predicts the next tick.
 * Deriv contract maths: Over b wins if d>b (p=(9-b)/10), Under b wins if d<b (p=b/10),
 * Even/Odd p=0.5, Matches d p=0.1, Differs d p=0.9.
 */

// ---------- extraction ----------
const decimalsOf = p => { const s = String(p); if (/e-/i.test(s)) return Number(s.split(/e-/i)[1]) + ((s.split(/e/i)[0].split(".")[1] || "").length); return (s.split(".")[1] || "").length; };

/** Work out how many decimals the market quotes. pipHint may be a count (2) or a pip size (0.01). */
export function resolveDecimals(pipHint, prices = []) {
  let d = null; const h = Number(pipHint);
  if (Number.isFinite(h) && h > 0) d = h >= 1 ? Math.round(h) : Math.round(-Math.log10(h));
  else if (h === 0 && pipHint !== null && pipHint !== undefined && pipHint !== "") d = 0;
  let inferred = 0; for (const p of prices.slice(0, 500)) inferred = Math.max(inferred, decimalsOf(p));
  return Math.min(10, Math.max(d ?? 0, inferred));
}

export function extractDigit(quote, pipSize) {
  const p = Number(pipSize);
  if (!Number.isFinite(p) || !Number.isInteger(p) || p < 0 || p > 10) throw new RangeError("pipSize must be an integer from 0 to 10");
  const q = Number(quote);
  if (!Number.isFinite(q)) throw new TypeError("quote must be a finite number");
  const digit = Number(q.toFixed(p).at(-1));
  if (!Number.isInteger(digit) || digit < 0 || digit > 9) throw new Error("Could not extract final decimal digit");
  return digit;
}

/** prices -> { digits, decimals }; non-finite prices are skipped. */
export function digitsFromPrices(prices, pipHint) {
  const decimals = resolveDecimals(pipHint, prices), digits = [];
  for (const p of prices) { const q = Number(p); if (Number.isFinite(q)) digits.push(Number(q.toFixed(decimals).at(-1))); }
  return { digits, decimals };
}

// ---------- special functions ----------
function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
/** Upper regularised incomplete gamma Q(a,x). */
function gammaQ(a, x) {
  if (x <= 0) return 1;
  if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 300; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-12) break; }
    return Math.max(0, 1 - sum * Math.exp(-x + a * Math.log(x) - lgamma(a))); }
  let b = x + 1 - a, c = 1 / 1e-30, d = 1 / b, h = d;
  for (let i = 1; i < 300; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30; c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break; }
  return Math.min(1, Math.exp(-x + a * Math.log(x) - lgamma(a)) * h);
}
export const chiSquarePValue = (stat, df) => (Number.isFinite(stat) && df > 0 ? gammaQ(df / 2, stat / 2) : NaN);
const erf = x => { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)); };
export const normalCdf = z => 0.5 * (1 + erf(z / Math.SQRT2));
export const twoSidedP = z => (Number.isFinite(z) ? 2 * (1 - normalCdf(Math.abs(z))) : NaN);
/** z threshold for 10 simultaneous per-digit tests at ~5% family-wise (Bonferroni). */
export const Z_DIGIT = 2.81;

// ---------- basics ----------
export function digitCounts(digits) {
  const counts = Array(10).fill(0);
  for (const d of digits) { if (!Number.isInteger(d) || d < 0 || d > 9) throw new RangeError("Digits must be integers from 0 to 9"); counts[d]++; }
  return counts;
}
export function chiSquareUniform(counts) {
  const n = counts.reduce((a, b) => a + b, 0);
  if (!n) return { statistic: NaN, df: 9, expected: 0, adequate: false, p: NaN };
  const expected = n / 10, statistic = counts.reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
  return { statistic, df: 9, expected, adequate: expected >= 5, p: chiSquarePValue(statistic, 9) };
}
export function lagOne(digits) {
  if (digits.length < 3) return NaN;
  const x = digits.slice(0, -1), y = digits.slice(1), mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length;
  let cov = 0, vx = 0, vy = 0; for (let i = 0; i < x.length; i++) { const a = x[i] - mx, b = y[i] - my; cov += a * b; vx += a * a; vy += b * b; }
  return vx && vy ? cov / Math.sqrt(vx * vy) : NaN;
}
/** Per-digit share, z-score against 10% and 95% band. */
export function digitStats(counts) {
  const n = counts.reduce((a, b) => a + b, 0), sd = n ? Math.sqrt(0.1 * 0.9 / n) : NaN;
  return counts.map((c, d) => { const f = n ? c / n : 0, z = n ? (f - 0.1) / sd : NaN; return { d, c, f, z, p: twoSidedP(z), flag: Math.abs(z) >= Z_DIGIT }; });
}

/** One proportion against theory: hits out of n with probability p. */
export function proportionTest(hits, n, p) {
  if (!n) return { n, hits, rate: NaN, p, z: NaN, pValue: NaN };
  const z = (hits - n * p) / Math.sqrt(n * p * (1 - p));
  return { n, hits, rate: hits / n, p, z, pValue: twoSidedP(z) };
}

// ---------- contracts ----------
export const winFn = (kind, b) => ({ over: d => d > b, under: d => d < b, even: d => d % 2 === 0, odd: d => d % 2 === 1, match: d => d === b, differ: d => d !== b })[kind];
export const probOf = (kind, b) => ({ over: (9 - b) / 10, under: b / 10, even: .5, odd: .5, match: .1, differ: .9 })[kind];

/** Over b (0-8) and Under b (1-9) tables for the sample. */
export function overUnderTable(digits) {
  const n = digits.length, out = [];
  for (let b = 0; b <= 9; b++) {
    const row = { b };
    if (b <= 8) { const h = digits.filter(d => d > b).length; row.over = proportionTest(h, n, (9 - b) / 10); }
    if (b >= 1) { const h = digits.filter(d => d < b).length; row.under = proportionTest(h, n, b / 10); }
    out.push(row);
  }
  return out;
}
export function parityStats(digits) {
  const n = digits.length, ev = digits.filter(d => d % 2 === 0).length, hi = digits.filter(d => d >= 5).length;
  return { even: proportionTest(ev, n, .5), odd: proportionTest(n - ev, n, .5), high: proportionTest(hi, n, .5), low: proportionTest(n - hi, n, .5) };
}

// ---------- sequence structure ----------
/** Current streak and run-length histogram of a boolean predicate. Hist index = run length (1..cap, last bucket = cap or more). */
export function runStats(digits, pred, cap = 10) {
  const hist = Array(cap + 1).fill(0); let runs = 0, cur = 0, curVal = null, longest = 0, switches = 0, prev = null;
  for (const d of digits) { const v = !!pred(d);
    if (prev !== null && v !== prev) switches++;
    if (v === curVal) cur++; else { if (curVal !== null) { hist[Math.min(cur, cap)]++; runs++; } curVal = v; cur = 1; }
    longest = Math.max(longest, cur); prev = v; }
  if (curVal !== null) { hist[Math.min(cur, cap)]++; runs++; }
  const n = digits.length, k = digits.filter(pred).length;
  // Wald-Wolfowitz runs test: too few runs = clustering, too many = alternation
  const n1 = k, n2 = n - k; let z = NaN;
  if (n1 && n2) { const mu = 2 * n1 * n2 / n + 1, vr = 2 * n1 * n2 * (2 * n1 * n2 - n) / (n * n * (n - 1)); z = vr > 0 ? (runs - mu) / Math.sqrt(vr) : NaN; }
  return { current: { value: curVal, length: cur }, hist, runs, longest, z, trueShare: n ? k / n : NaN };
}
/** Expected number of runs of exact length L for a two-state sequence, using P(state)=p. */
export function expectedRunHist(n, p, cap = 10) {
  const q = 1 - p, out = Array(cap + 1).fill(0), at = L => n * (p ** L * q * q + q ** L * p * p);
  for (let L = 1; L < cap; L++) out[L] = at(L);
  for (let L = cap; L <= 200; L++) out[cap] += at(L);
  return out;
}

/** digit -> next digit counts, with an independence test (needs expected cell count >= 5). */
export function transitionMatrix(digits) {
  const m = Array.from({ length: 10 }, () => Array(10).fill(0)), rows = Array(10).fill(0), cols = Array(10).fill(0);
  for (let i = 1; i < digits.length; i++) { m[digits[i - 1]][digits[i]]++; rows[digits[i - 1]]++; cols[digits[i]]++; }
  const N = digits.length - 1; let chi = 0, minExp = Infinity;
  const z = m.map((r, a) => r.map((c, b) => { const e = N ? rows[a] * cols[b] / N : 0; if (e > 0) { chi += (c - e) ** 2 / e; minExp = Math.min(minExp, e); }
    return e > 0 ? (c - e) / Math.sqrt(e * (1 - rows[a] / N) * (1 - cols[b] / N) || 1) : 0; }));
  return { m, rows, z, N, chi, df: 81, p: N ? chiSquarePValue(chi, 81) : NaN, adequate: minExp >= 5 };
}
/** Ticks since each digit last printed, plus its average and longest gap. */
export function gapStats(digits) {
  const n = digits.length, last = Array(10).fill(-1), sum = Array(10).fill(0), cnt = Array(10).fill(0), mx = Array(10).fill(0);
  digits.forEach((d, i) => { if (last[d] >= 0) { const g = i - last[d]; sum[d] += g; cnt[d]++; mx[d] = Math.max(mx[d], g); } last[d] = i; });
  return Array.from({ length: 10 }, (_, d) => ({ d, since: last[d] < 0 ? n : n - 1 - last[d], avg: cnt[d] ? sum[d] / cnt[d] : NaN, max: mx[d] }));
}
/** Rolling share of ticks satisfying pred over a window, sampled every `step`. */
export function rolling(digits, pred, win = 100, step = 10) {
  const out = []; let s = 0; const v = digits.map(d => (pred(d) ? 1 : 0));
  for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= win) s -= v[i - win]; if (i >= win - 1 && ((i - win + 1) % step === 0 || i === v.length - 1)) out.push({ i, v: s / win }); }
  return out;
}
/** Short window vs long window share per digit (is the recent mix drifting?). */
export function windowDrift(digits, short = 100) {
  const s = digits.slice(-short), l = digits.slice(0, -short);
  const cs = digitCounts(s), cl = digitCounts(l);
  return cs.map((c, d) => { const ps = s.length ? c / s.length : NaN, pl = l.length ? cl[d] / l.length : NaN, se = Math.sqrt(.1 * .9 * (1 / (s.length || 1) + 1 / (l.length || 1)));
    return { d, short: ps, long: pl, z: (ps - pl) / se }; });
}

// ---------- rule back-test ----------
/**
 * Rule: after `runLength` consecutive digits in the same "zone", bet WITH (momentum) or AGAINST (reversion) the zone.
 * kind 'ou' zone = low(<=barrier) / high(>barrier);  kind 'eo' zone = even / odd.
 * One event per uninterrupted qualifying run (no overlapping windows). Returns events, hit rate, z and a split into first 70% / last 30%.
 */
export function testRule(digits, { kind = "ou", runLength = 3, barrier = 4, mode = "reversion", edge = 0 } = {}) {
  if (!Number.isInteger(runLength) || runLength < 1 || runLength > 100) throw new RangeError("runLength must be 1–100");
  if (!Number.isInteger(barrier) || barrier < 0 || barrier > 8) throw new RangeError("barrier must be 0–8");
  if (!["reversion", "momentum"].includes(mode)) throw new TypeError("mode must be reversion or momentum");
  if (!["ou", "eo"].includes(kind)) throw new TypeError("kind must be ou or eo");
  const zoneOf = kind === "eo" ? d => (d % 2 ? "b" : "a") : d => (d > barrier ? "b" : "a"); // a = even / low, b = odd / high
  const events = []; let last = null;
  for (let i = runLength; i < digits.length; i++) {
    const z = zoneOf(digits[i - 1]); let all = true; for (let k = 1; k <= runLength; k++) if (zoneOf(digits[i - k]) !== z) { all = false; break; }
    if (!all) { last = null; continue; } if (z === last) continue; last = z;
    const betB = mode === "momentum" ? z === "b" : z === "a"; // bet on zone b?
    let p, win, label;
    if (kind === "eo") { p = .5; win = (digits[i] % 2 === 1) === betB; label = betB ? "ODD" : "EVEN"; }
    else if (betB) { p = (9 - barrier) / 10; win = digits[i] > barrier; label = "OVER " + barrier; }
    else { p = (barrier + 1) / 10; win = digits[i] <= barrier; label = "UNDER " + (barrier + 1); }
    events.push({ index: i, win, probability: p, label });
  }
  const sum = ev => { let w = 0, e = 0, v = 0; for (const x of ev) { w += +x.win; e += x.probability; v += x.probability * (1 - x.probability); }
    return { bets: ev.length, wins: w, hitRate: ev.length ? w / ev.length : NaN, expectedRate: ev.length ? e / ev.length : NaN, z: v > 0 ? (w - e) / Math.sqrt(v) : NaN }; };
  const split = Math.floor(digits.length * .7), a = events.filter(e => e.index < split), b = events.filter(e => e.index >= split);
  // profit curve in stakes with payout = fair * (1 - edge)
  let eq = 0; const curve = events.map(e => { eq += e.win ? (1 / e.probability) * (1 - edge) - 1 : -1; return eq; });
  const all = sum(events);
  return { ...all, events, inSample: sum(a), outSample: sum(b), curve, net: eq, breakEven: all.expectedRate ? all.expectedRate / (1 - edge) : NaN };
}
/** Back-compat wrapper for the earlier API. */
export function testOverUnderRule(digits, o = {}) { return testRule(digits, { kind: "ou", ...o }); }

// ---------- one-shot analysis + verdict ----------
export function analyseDigits(digits, { barrier = 4, short = 100 } = {}) {
  const counts = digitCounts(digits), n = digits.length, chi = chiSquareUniform(counts), stats = digitStats(counts);
  const max = Math.max(...counts), min = Math.min(...counts), last = digits.at(-1);
  return { n, counts, frequencies: counts.map(c => (n ? c / n : 0)), chiSquare: chi, stats, lag1: lagOne(digits), maxDigitCount: max, minDigitCount: min,
    hot: counts.indexOf(max), cold: counts.indexOf(min), last,
    overUnder: overUnderTable(digits), parity: parityStats(digits), gaps: gapStats(digits), drift: windowDrift(digits, Math.min(short, Math.floor(n / 3))),
    transitions: transitionMatrix(digits), runsEO: runStats(digits, d => d % 2 === 0), runsOU: runStats(digits, d => d > barrier) };
}

/** Plain-language verdict. Deliberately conservative: flags only what survives a multiple-testing correction. */
export function verdict(a) {
  const notes = []; let level = "random";
  if (a.n < 200) return { level: "thin", headline: "Not enough ticks yet", notes: ["Collect at least ~500 ticks before reading anything into the charts."] };
  const c = a.chiSquare;
  if (c.adequate && c.p < 0.01) { level = "anomaly"; notes.push(`Digit mix is unusual (chi-square p = ${c.p.toExponential(1)}).`); }
  else if (c.adequate && c.p < 0.05) { level = "watch"; notes.push(`Digit mix is borderline (chi-square p = ${c.p.toFixed(3)}). One in twenty random samples looks like this.`); }
  const flagged = a.stats.filter(s => s.flag); if (flagged.length) { if (level === "random") level = "watch"; notes.push(`Digit ${flagged.map(s => s.d).join(", ")} sits beyond the corrected 95% band (|z| ≥ ${Z_DIGIT}).`); }
  if (Number.isFinite(a.runsEO.z) && Math.abs(a.runsEO.z) > 3) { level = level === "random" ? "watch" : level; notes.push(`Even/odd sequence has ${a.runsEO.z < 0 ? "fewer" : "more"} runs than chance (z = ${a.runsEO.z.toFixed(1)}).`); }
  if (a.transitions.adequate && a.transitions.p < 0.01) { level = "anomaly"; notes.push(`Next digit depends on the previous one (transition p = ${a.transitions.p.toExponential(1)}).`); }
  if (Math.abs(a.lag1) > 3 / Math.sqrt(a.n)) { if (level === "random") level = "watch"; notes.push(`Lag-1 correlation ${a.lag1.toFixed(3)} is larger than noise (±${(3 / Math.sqrt(a.n)).toFixed(3)}).`); }
  if (level === "random") notes.push("No digit, parity, streak or transition pattern beats chance in this sample.");
  notes.push("Even a real bias must exceed Deriv's built-in payout margin before it pays, and past bias can vanish. Treat this as a diagnostic, not a signal.");
  return { level, headline: level === "random" ? "Looks random" : level === "watch" ? "Worth watching, not acting on" : "Statistically unusual sample", notes };
}
