/**
 * WOLF Oracle – calibrated next-tick probability engine.
 * Pure functions (no DOM). Covers Over/Under, Even/Odd, Matches/Differs and Rise/Fall.
 *
 * How "confidence" is earned (and why it can stay low):
 *  1. Four online models forecast P(win on the next tick) using ONLY past ticks (walk-forward).
 *  2. The best model is picked on the first 60% of forecasts and tested on the unseen last 40%.
 *  3. The holdout log-loss gain over plain theory gives a p-value, corrected for how many
 *     contracts you could have looked at (so flipping through digits cannot manufacture an edge).
 *  4. A TRADE signal needs: enough ticks, corrected p < 0.05, positive EV at the payout,
 *     and a profitable holdout replay. Anything less is NO TRADE.
 * Synthetic-index digits are designed to be random, so on honest data NO TRADE is the normal answer.
 */
import { normalCdf } from "./digit-engine.js";

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const ASSUMED_RETURN = 0.95; // assumed Deriv payout = 95% of the fair payout, until you type the real one

export function wilson(h, n, z = 1.959963984540054) {
  if (!n) return { low: 0, high: 1 };
  const p = h / n, z2 = z * z, d = 1 + z2 / n, c = (p + z2 / (2 * n)) / d;
  const w = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / d;
  return { low: Math.max(0, c - w), high: Math.min(1, c + w) };
}

/** Observations: digits stay 0-9; prices become 0 = fall, 1 = rise, 2 = flat. */
export function obsFromPrices(prices) {
  const out = [];
  for (let i = 1; i < prices.length; i++) { const a = +prices[i - 1], b = +prices[i]; if (Number.isFinite(a) && Number.isFinite(b)) out.push(b > a ? 1 : b < a ? 0 : 2); }
  return out;
}

const tbl = (size, fn) => Array.from({ length: size }, (_, v) => (fn(v) ? 1 : 0));

/** Contract definitions for a family. win[] is indexed by the observation value. */
export function contractsFor(family, digit = 5, { tieRate = 0 } = {}) {
  const d = clamp(Math.round(+digit || 0), 0, 9);
  const mk = (id, label, win, p0) => ({ id, label, win, p0, family, size: win.length });
  if (family === "ou") {
    const out = [];
    if (d <= 8) out.push(mk("over" + d, `OVER ${d}`, tbl(10, v => v > d), (9 - d) / 10));
    if (d >= 1) out.push(mk("under" + d, `UNDER ${d}`, tbl(10, v => v < d), d / 10));
    return out;
  }
  if (family === "eo") return [mk("even", "EVEN", tbl(10, v => v % 2 === 0), .5), mk("odd", "ODD", tbl(10, v => v % 2 === 1), .5)];
  if (family === "md") return [mk("match" + d, `MATCHES ${d}`, tbl(10, v => v === d), .1), mk("diff" + d, `DIFFERS ${d}`, tbl(10, v => v !== d), .9)];
  if (family === "rf") { const p = (1 - clamp(tieRate, 0, .5)) / 2; return [mk("rise", "RISE", tbl(3, v => v === 1), p), mk("fall", "FALL", tbl(3, v => v === 0), p)]; }
  throw new RangeError("unknown family " + family);
}
export const familySize = family => (family === "ou" ? 18 : family === "md" ? 20 : 2);

export const MODELS = [
  { id: "freq", name: "Overall frequency" },
  { id: "recent", name: "Recent drift" },
  { id: "last", name: "After-last-tick memory" },
  { id: "run", name: "Streak memory" },
];

const S = 40;            // shrink strength toward theory
const ALPHA = 1 - Math.pow(0.5, 1 / 150); // recency half-life 150 ticks
const llp = (p, y) => { p = clamp(p, 1e-3, 1 - 1e-3); return y ? -Math.log(p) : -Math.log(1 - p); };
const RUNCAP = 8;

/** One pass of online forecasts. Returns per-model forecast arrays plus the live next-tick forecast. */
function walk(obs, win, p0, start) {
  const n = obs.length, M = MODELS.length;
  const pred = MODELS.map(() => new Float64Array(n).fill(NaN));
  let H = 0, N = 0, ew = p0;
  const cl = new Float64Array(win.length), cn = new Float64Array(win.length);
  const rl = new Float64Array(2 * RUNCAP), rn = new Float64Array(2 * RUNCAP);
  let prevV = -1, runS = -1, runL = 0;
  const forecast = () => {
    const rk = runS < 0 ? -1 : runS * RUNCAP + Math.min(runL, RUNCAP) - 1;
    const k = prevV;
    return [
      { p: (H + p0 * S) / (N + S), n: N },
      { p: ew, n: Math.round(2 / ALPHA - 1) },
      k >= 0 ? { p: (cl[k] + p0 * S) / (cn[k] + S), n: cn[k] } : { p: p0, n: 0 },
      rk >= 0 ? { p: (rl[rk] + p0 * S) / (rn[rk] + S), n: rn[rk] } : { p: p0, n: 0 },
    ];
  };
  for (let t = 0; t < n; t++) {
    const f = forecast(), v = obs[t], y = win[v];
    if (t >= start) for (let m = 0; m < M; m++) pred[m][t] = f[m].p;
    // update
    H += y; N++; ew += ALPHA * (y - ew);
    if (prevV >= 0) { cl[prevV] += y; cn[prevV]++; }
    if (runS >= 0) { const rk = runS * RUNCAP + Math.min(runL, RUNCAP) - 1; rl[rk] += y; rn[rk]++; }
    if (y === runS) runL++; else { runS = y; runL = 1; }
    prevV = v;
  }
  return { pred, next: forecast() };
}

const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const sd = (a, m = mean(a)) => Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1));

/**
 * Evaluate one contract on a sequence of observations.
 * payoutProfit: net profit per 1 stake (e.g. 0.88). null/blank -> assumed from theory.
 * tests: number of contracts the person could be choosing between (multiple-testing correction).
 */
export function evaluate(obs, contract, { payoutProfit = null, tests = 2, window = 5000 } = {}) {
  const ds = obs.slice(-window), n = ds.length, { win, p0 } = contract;
  const pay0 = Number(payoutProfit), hasPay = payoutProfit !== null && payoutProfit !== "" && Number.isFinite(pay0) && pay0 > 0;
  const pay = hasPay ? pay0 : ASSUMED_RETURN / p0 - 1, be = 1 / (1 + pay);
  const res = { id: contract.id, label: contract.label, family: contract.family, p0, n, payout: pay, payoutAssumed: !hasPay, breakEven: be, reasons: [] };
  if (p0 <= 0 || p0 >= 1) return { ...res, status: "invalid", reasons: ["No winning outcomes at this setting."] };
  const obsRate = n ? mean(ds.map(v => win[v])) : NaN;
  Object.assign(res, { observed: obsRate, recent: n ? mean(ds.slice(-100).map(v => win[v])) : NaN });
  if (n < 300) return { ...res, status: "collecting", pHat: p0, ci: wilson(p0 * n, n), ev: p0 * pay - (1 - p0), edgeReality: 0, pAdj: 1, reasons: [`Collecting data: ${n}/1000 ticks.`] };

  const start = Math.min(150, Math.floor(n * 0.15)), span = n - start, selEnd = start + Math.floor(span * 0.6);
  const { pred, next } = walk(ds, win, p0, start);
  const diffs = MODELS.map((_, m) => { const a = new Float64Array(n); for (let t = start; t < n; t++) a[t] = llp(p0, win[ds[t]]) - llp(pred[m][t], win[ds[t]]); return a; });
  const sel = diffs.map(a => mean(Array.from(a.subarray(start, selEnd))));
  let best = 0; for (let m = 1; m < MODELS.length; m++) if (sel[m] > sel[best] + 1e-9) best = m;
  const hold = Array.from(diffs[best].subarray(selEnd)), hm = mean(hold), hs = sd(hold, hm), hn = hold.length;
  const t = hs > 0 && hn > 1 ? hm / (hs / Math.sqrt(hn)) : 0;
  const pRaw = 1 - normalCdf(t), pAdj = Math.min(1, 1 - Math.pow(1 - pRaw, Math.max(1, tests)));
  // every model's holdout view (for the "model table")
  const table = MODELS.map((mm, m) => { const h = Array.from(diffs[m].subarray(selEnd)); const mu = mean(h), s = sd(h, mu); return { id: mm.id, name: mm.name, sel: sel[m], hold: mu, t: s > 0 ? mu / (s / Math.sqrt(h.length)) : 0, chosen: m === best }; });

  const pHat = clamp(next[best].p, .001, .999), nEff = Math.max(30, next[best].n), ci = wilson(pHat * nEff, nEff);
  const ev = pHat * pay - (1 - pHat);

  // replay: had you bet whenever the chosen model beat break-even, on the unseen holdout?
  let bets = 0, wins = 0;
  for (let i = selEnd; i < n; i++) if (pred[best][i] > be) { bets++; wins += win[ds[i]]; }
  const pl = wins * pay - (bets - wins), pci = wilson(wins, bets);
  const policy = { bets, wins, hitRate: bets ? wins / bets : NaN, pl, plPerBet: bets ? pl / bets : NaN, ci: pci };

  const edgeReal = pAdj < .05, evPos = ev > 0, enough = n >= 1000, replayOk = bets >= 30 && pl > 0;
  if (!enough) res.reasons.push(`Need 1,000+ ticks for a firm call (have ${n}).`);
  if (!edgeReal) res.reasons.push(`Out-of-sample gain over plain probability is not significant (corrected p ${pAdj < .001 ? "<0.001" : pAdj.toFixed(3)}).`);
  if (!evPos) res.reasons.push(`Win chance ${(pHat * 100).toFixed(1)}% is below the ${(be * 100).toFixed(1)}% needed to break even at this payout.`);
  if (edgeReal && evPos && !replayOk) res.reasons.push("Replay on unseen ticks did not make money.");
  const status = enough && edgeReal && evPos && replayOk ? "signal" : n >= 1000 && pRaw < .05 && evPos ? "watch" : "no-edge";
  if (status === "watch") res.reasons.unshift("Looks interesting before correction, but not after allowing for the other contracts you could pick: probably luck.");
  return { ...res, status, model: MODELS[best], pHat, ci, nEff, ev, test: { t, pRaw, pAdj, holdoutN: hn, lossGain: hm }, pAdj, edgeReality: clamp(1 - pAdj, 0, .999), policy, table, edge: pHat - p0 };
}

/** Analyse one family for the selected digit. Returns contracts ranked by expected value. */
export function oracle(digits, { family = "ou", digit = 5, prices = null, payouts = {}, tests } = {}) {
  let obs = digits, tie = 0;
  if (family === "rf") { obs = obsFromPrices(prices || []); tie = obs.length ? obs.filter(v => v === 2).length / obs.length : 0; }
  else if (!Array.isArray(digits) || digits.some(d => !Number.isInteger(d) || d < 0 || d > 9)) throw new TypeError("digits must be integers 0–9");
  const m = tests ?? familySize(family), contracts = contractsFor(family, digit, { tieRate: tie });
  const cards = contracts.map(c => ({ ...evaluate(obs, c, { payoutProfit: payouts[c.id] ?? null, tests: m }), contract: c }));
  const ranked = [...cards].sort((a, b) => (b.ev ?? -9) - (a.ev ?? -9));
  const best = ranked[0] || null;
  const order = { signal: 3, watch: 2, "no-edge": 1, collecting: 0, invalid: -1 };
  const top = [...cards].sort((a, b) => order[b.status] - order[a.status] || (b.ev ?? -9) - (a.ev ?? -9))[0] || null;
  return { family, digit, n: obs.length, tests: m, cards, ranked, best: top || best, obs };
}

/** Scan EVERY contract. The correction uses the full count, so the winner is judged fairly. */
export function scanAll(digits, prices = null, payouts = {}) {
  const all = [];
  for (const f of ["ou", "eo", "md"]) { const cs = f === "eo" ? [0] : [...Array(10).keys()]; for (const d of cs) for (const c of contractsFor(f, d)) all.push(c); }
  const rf = prices ? obsFromPrices(prices) : [], tie = rf.length ? rf.filter(v => v === 2).length / rf.length : 0;
  contractsFor("rf", 0, { tieRate: tie }).forEach(c => all.push(c));
  const m = all.length;
  const rows = all.map(c => ({ ...evaluate(c.family === "rf" ? rf : digits, c, { payoutProfit: payouts[c.id] ?? null, tests: m }), contract: c }));
  rows.sort((a, b) => (b.test?.t ?? -99) - (a.test?.t ?? -99));
  return { tests: m, rows, signals: rows.filter(r => r.status === "signal").length };
}

/** Virtual ledger: records what would have happened if the app's call had been followed every tick. */
export class Ledger {
  constructor() { this.reset(); }
  reset() { this.pending = null; this.bets = 0; this.wins = 0; this.pl = 0; this.be = null; this.log = []; }
  /** call = { label, win:[..], pay, breakEven } for the NEXT tick, or null to skip. */
  arm(call) { this.pending = call; }
  settle(v) {
    const c = this.pending; this.pending = null; if (!c || c.win[v] === undefined) return null;
    const w = c.win[v] === 1; this.bets++; if (w) this.wins++; this.pl += w ? c.pay : -1; this.be = c.breakEven;
    this.log.unshift({ label: c.label, win: w }); if (this.log.length > 30) this.log.pop(); return w;
  }
  stats() { const ci = wilson(this.wins, this.bets); return { bets: this.bets, wins: this.wins, hitRate: this.bets ? this.wins / this.bets : NaN, pl: this.pl, breakEven: this.be, ci, beaten: this.bets >= 100 && this.be != null && ci.low > this.be }; }
}

export const fmtPct = (x, d = 1) => (Number.isFinite(x) ? (x * 100).toFixed(d) + "%" : "–");
export const fmtEV = x => (Number.isFinite(x) ? (x >= 0 ? "+" : "") + (x * 100).toFixed(1) + "%" : "–");
