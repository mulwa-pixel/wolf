/**
 * Digit Strategy Desk v2 – pure maths for Over/Under, Even/Odd, Matches/Differs.
 * Select a digit/barrier (or auto-scan all); get observed rates, Wilson CI,
 * stability, smoothed probability, optional EV vs live payout, confidence 0–100,
 * and a ranked recommendation. Describes the sample — candidate only when
 * numbers clear theory + payout margin on a large enough sample.
 */
import { gapStats, runStats, digitCounts } from "./digit-engine.js";

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function wilson(h, n, z = 1.959963984540054) {
  if (!n) return { low: 0, high: 1 };
  const p = h / n, z2 = z * z, d = 1 + z2 / n;
  const c = (p + z2 / (2 * n)) / d;
  const w = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / d;
  return { low: Math.max(0, c - w), high: Math.min(1, c + w) };
}

function post(h, n, p0, strength = 40) {
  return (h + p0 * strength) / (n + strength);
}

function countHits(digits, pred) {
  let h = 0;
  for (const d of digits) if (pred(d)) h++;
  return { h, n: digits.length, rate: digits.length ? h / digits.length : NaN };
}

function stabilityScore(longRate, medRate, shortRate) {
  if (![longRate, medRate, shortRate].every(Number.isFinite)) return 0;
  const drift = (Math.abs(longRate - medRate) + Math.abs(longRate - shortRate)) / 2;
  return clamp(1 - drift / 0.15, 0, 1);
}

function confFromParts({ n, ciClears, stability, brierOk, evOk, zAbs, recentAlign }) {
  let c = 0;
  if (n >= 1000) c += 22;
  else if (n >= 500) c += 18;
  else if (n >= 250) c += 10;
  else if (n >= 100) c += 5;
  if (ciClears) c += 22;
  c += Math.round(stability * 18);
  if (brierOk) c += 14;
  if (evOk) c += 14;
  if (zAbs >= 2.8) c += 6;
  else if (zAbs >= 2.0) c += 3;
  if (recentAlign) c += 4;
  return clamp(c, 0, 100);
}

function analyseBinary(digits, { label, theory, pred, contractType, barrier, payoutProfit = null, window = 5000 }) {
  const ds = digits.slice(-window);
  const n = ds.length;
  const long = countHits(ds, pred);
  const med = countHits(ds.slice(-Math.min(300, n)), pred);
  const short = countHits(ds.slice(-Math.min(100, n)), pred);
  const estimate =
    0.5 * post(long.h, n, theory) +
    0.3 * post(short.h, short.n, theory) +
    0.2 * post(med.h, med.n, theory);
  const ci = wilson(long.h, n);
  const stab = stabilityScore(long.rate, med.rate, short.rate);
  const se = Math.sqrt((theory * (1 - theory)) / Math.max(n, 1));
  const z = se > 0 ? (long.rate - theory) / se : 0;

  let bs = 0, bn = 0;
  const start = Math.min(100, Math.max(30, Math.floor(n * 0.15)));
  for (let i = start; i < n; i++) {
    const c = countHits(ds.slice(0, i), pred);
    const p = post(c.h, c.n, theory);
    const y = pred(ds[i]) ? 1 : 0;
    bs += (p - y) ** 2;
    bn++;
  }
  const brier = bn ? bs / bn : NaN;
  const baselineBrier = theory * (1 - theory);
  const brierOk = bn >= 150 && Number.isFinite(brier) && brier < baselineBrier;

  const pay = Number(payoutProfit);
  const hasPay = payoutProfit !== null && payoutProfit !== "" && Number.isFinite(pay) && pay > 0;
  const breakEven = hasPay ? 1 / (1 + pay) : null;
  const ev = hasPay ? estimate * pay - (1 - estimate) : null;
  const ciClears = ci.low > theory;
  const evOk = hasPay && ev > 0;
  const recentAlign = Number.isFinite(short.rate) && short.rate >= long.rate - 0.02;

  const reasons = [];
  if (n < 500) reasons.push("Collect at least 500 ticks for a stable read.");
  if (!ciClears) reasons.push("95% CI does not clear theoretical baseline.");
  if (stab < 0.85) reasons.push("Rates drift across short / medium / long windows.");
  if (!brierOk && bn >= 150) reasons.push("Out-of-sample Brier has not beaten the naïve baseline.");
  if (!hasPay) reasons.push("Enter live net profit per 1-unit stake to compute EV.");
  else if (!evOk) reasons.push("Estimated probability does not clear payout break-even.");
  if (!recentAlign && n >= 100) reasons.push("Recent 100-tick rate is weaker than the long sample.");

  const confidence = confFromParts({
    n, ciClears, stability: stab, brierOk, evOk, zAbs: Math.abs(z), recentAlign,
  });

  const candidate =
    n >= 500 &&
    ciClears &&
    stab >= 0.9 &&
    brierOk &&
    hasPay &&
    evOk &&
    confidence >= 70;

  return {
    label,
    theory,
    sampleSize: n,
    observed: long.rate,
    recent: short.rate,
    medium: med.rate,
    estimate,
    ci,
    z,
    stability: stab,
    brier,
    baselineBrier,
    breakEven,
    expectedValue: ev,
    hasPayout: hasPay,
    confidence,
    status: candidate ? "candidate" : confidence >= 55 ? "watch" : "no-edge",
    reasons,
    contractType,
    barrier: barrier ?? null,
  };
}

export function analyseOverUnder(digits, barrier, payout = {}) {
  const b = Math.max(0, Math.min(8, Math.round(Number(barrier) || 0)));
  const over = analyseBinary(digits, {
    label: `OVER ${b}`,
    theory: (9 - b) / 10,
    pred: (d) => d > b,
    contractType: "DIGITOVER",
    barrier: b,
    payoutProfit: payout.over ?? null,
  });
  const underBarrier = b + 1;
  const under = analyseBinary(digits, {
    label: `UNDER ${underBarrier}`,
    theory: underBarrier / 10,
    pred: (d) => d < underBarrier,
    contractType: "DIGITUNDER",
    barrier: underBarrier,
    payoutProfit: payout.under ?? null,
  });
  return { barrier: b, over, under };
}

export function analyseEvenOdd(digits, payout = {}) {
  const even = analyseBinary(digits, {
    label: "EVEN",
    theory: 0.5,
    pred: (d) => d % 2 === 0,
    contractType: "DIGITEVEN",
    barrier: null,
    payoutProfit: payout.even ?? null,
  });
  const odd = analyseBinary(digits, {
    label: "ODD",
    theory: 0.5,
    pred: (d) => d % 2 === 1,
    contractType: "DIGITODD",
    barrier: null,
    payoutProfit: payout.odd ?? null,
  });
  return { even, odd };
}

export function analyseMatchesDiffers(digits, digit, payout = {}) {
  const d = Math.max(0, Math.min(9, Math.round(Number(digit) || 0)));
  const matches = analyseBinary(digits, {
    label: `MATCHES ${d}`,
    theory: 0.1,
    pred: (x) => x === d,
    contractType: "DIGITMATCH",
    barrier: d,
    payoutProfit: payout.matches ?? null,
  });
  const differs = analyseBinary(digits, {
    label: `DIFFERS ${d}`,
    theory: 0.9,
    pred: (x) => x !== d,
    contractType: "DIGITDIFF",
    barrier: d,
    payoutProfit: payout.differs ?? null,
  });
  const gaps = gapStats(digits);
  const gap = gaps[d] || { since: digits.length, avg: NaN, max: 0 };
  return { digit: d, matches, differs, gap };
}

export function scanAllOverUnder(digits, payout = {}) {
  const rows = [];
  for (let b = 0; b <= 8; b++) {
    const r = analyseOverUnder(digits, b, payout);
    rows.push(r.over, r.under);
  }
  return rows.sort((a, b) => {
    const ea = a.expectedValue ?? -1e9;
    const eb = b.expectedValue ?? -1e9;
    if (a.status !== b.status) {
      const rank = { candidate: 2, watch: 1, "no-edge": 0 };
      return (rank[b.status] || 0) - (rank[a.status] || 0);
    }
    if (ea !== eb) return eb - ea;
    return b.confidence - a.confidence;
  });
}

export function strategyDesk(digits, {
  family = "ou",
  digitOrBarrier = 5,
  payout = {},
  runK = 3,
} = {}) {
  if (!Array.isArray(digits) || digits.some((d) => !Number.isInteger(d) || d < 0 || d > 9)) {
    throw new TypeError("digits must be integers 0–9");
  }

  const n = digits.length;
  let cards = [];
  let title = "";
  let context = {};

  if (family === "scan") {
    cards = scanAllOverUnder(digits, payout).slice(0, 6);
    title = "Auto-scan · all Over/Under barriers";
    context = { family: "scan" };
  } else if (family === "ou") {
    const r = analyseOverUnder(digits, digitOrBarrier, payout);
    cards = [r.over, r.under];
    title = `Over / Under · barrier ${r.barrier}`;
    context = { barrier: r.barrier, family: "ou" };
  } else if (family === "eo") {
    const r = analyseEvenOdd(digits, payout);
    cards = [r.even, r.odd];
    title = "Even / Odd";
    context = { family: "eo" };
  } else {
    const r = analyseMatchesDiffers(digits, digitOrBarrier, payout);
    cards = [r.matches, r.differs];
    title = `Matches / Differs · digit ${r.digit}`;
    context = { digit: r.digit, gap: r.gap, family: "md" };
  }

  let runInfo = null;
  if (family === "ou" || family === "scan") {
    const b = family === "ou" ? context.barrier : 4;
    const runs = runStats(digits, (d) => d > b);
    runInfo = {
      zone: family === "ou" ? `OVER ${b} zone` : "high zone (vs 4)",
      currentLength: runs.current.length,
      currentValue: runs.current.value,
      longest: runs.longest,
      z: runs.z,
    };
  } else if (family === "eo") {
    const runs = runStats(digits, (d) => d % 2 === 0);
    runInfo = {
      zone: "EVEN",
      currentLength: runs.current.length,
      currentValue: runs.current.value,
      longest: runs.longest,
      z: runs.z,
    };
  }

  const ranked = [...cards].sort((a, b) => {
    const rank = { candidate: 2, watch: 1, "no-edge": 0 };
    const ra = rank[a.status] || 0, rb = rank[b.status] || 0;
    if (ra !== rb) return rb - ra;
    const ea = a.expectedValue ?? -1e9, eb = b.expectedValue ?? -1e9;
    if (ea !== eb) return eb - ea;
    return b.confidence - a.confidence;
  });

  const best = ranked[0];
  let headline = "No edge in this sample";
  let tone = "neutral";
  let prediction = null;

  function pct(x, d = 1) {
    return Number.isFinite(x) ? (x * 100).toFixed(d) + "%" : "–";
  }

  if (best?.status === "candidate") {
    headline = `CANDIDATE · ${best.label}`;
    tone = "good";
    prediction = {
      side: best.label,
      confidence: best.confidence,
      estimate: best.estimate,
      theory: best.theory,
      ev: best.expectedValue,
      contractType: best.contractType,
      barrier: best.barrier,
      message: `${best.label} looks favoured (${pct(best.estimate)} vs theory ${pct(best.theory, 0)}, conf ${best.confidence}). Edge only if payout stays above break-even.`,
    };
  } else if (best?.status === "watch" && best.confidence >= 55) {
    headline = `WATCH · ${best.label}`;
    tone = "warn";
    prediction = {
      side: best.label,
      confidence: best.confidence,
      estimate: best.estimate,
      theory: best.theory,
      ev: best.expectedValue,
      contractType: best.contractType,
      barrier: best.barrier,
      message: `${best.label} is interesting but not yet a candidate. Need more ticks, stability, or a better payout.`,
    };
  }

  const counts = digitCounts(digits);
  const selected = family === "md" ? context.digit : family === "ou" ? context.barrier : null;
  let digitShare = null;
  if (selected != null && n) {
    const c = counts[selected] || 0;
    const se = Math.sqrt((0.1 * 0.9) / n);
    digitShare = {
      digit: selected,
      share: c / n,
      theory: 0.1,
      z: se > 0 ? (c / n - 0.1) / se : 0,
      count: c,
    };
  }

  return {
    title,
    headline,
    tone,
    sampleSize: n,
    cards,
    ranked,
    best,
    prediction,
    runInfo,
    digitShare,
    context,
    runK,
    disclaimer:
      "Digits on synthetic indices are designed near-uniform. Any temporary deviation can reverse. Edge must clear Deriv’s payout margin. Treat this as a diagnostic, not a guarantee.",
  };
}

export function fmtPct(x, d = 1) {
  return Number.isFinite(x) ? (x * 100).toFixed(d) + "%" : "–";
}
export function fmtZ(z) {
  return Number.isFinite(z) ? (z >= 0 ? "+" : "") + z.toFixed(2) : "–";
}
export function fmtEV(ev) {
  if (!Number.isFinite(ev)) return "–";
  return (ev >= 0 ? "+" : "") + ev.toFixed(3);
}
