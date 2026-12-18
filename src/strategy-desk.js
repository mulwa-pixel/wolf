/**
 * Digit Strategy Desk – pure maths for Over/Under, Even/Odd, Matches/Differs.
 * Select a digit/barrier; get observed rates, Wilson CI, stability, smoothed
 * probability, optional EV against live payout, and a 0–100 confidence score.
 * Everything describes the sample. A "candidate" only appears when the numbers
 * clear theory + payout margin and the sample is large enough.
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

function confFromParts({ n, ciClears, stability, brierOk, evOk, zAbs }) {
  let c = 0;
  if (n >= 500) c += 20;
  else if (n >= 250) c += 12;
  else if (n >= 100) c += 6;
  if (ciClears) c += 25;
  c += Math.round(stability * 20);
  if (brierOk) c += 15;
  if (evOk) c += 15;
  if (zAbs >= 2.5) c += 5;
  return clamp(c, 0, 100);
}

function analyseBinary(digits, { label, theory, pred, payoutProfit = null, window = 5000 }) {
  const ds = digits.slice(-window);
  const n = ds.length;
  const long = countHits(ds, pred);
  const med = countHits(ds.slice(-Math.min(300, n)), pred);
  const short = countHits(ds.slice(-Math.min(100, n)), pred);
  const estimate = 0.5 * post(long.h, n, theory) + 0.3 * post(short.h, short.n, theory) + 0.2 * post(med.h, med.n, theory);
  const ci = wilson(long.h, n);
  const stab = stabilityScore(long.rate, med.rate, short.rate);
  const se = Math.sqrt((theory * (1 - theory)) / Math.max(n, 1));
  const z = se > 0 ? (long.rate - theory) / se : 0;

  // lightweight prequential Brier vs baseline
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

  const reasons = [];
  if (n < 500) reasons.push("Collect at least 500 ticks for a stable read.");
  if (!ciClears) reasons.push("95% CI does not clear theoretical baseline.");
  if (stab < 0.85) reasons.push("Rates drift across short / medium / long windows.");
  if (!brierOk && bn >= 150) reasons.push("Out-of-sample Brier has not beaten the naïve baseline.");
  if (!hasPay) reasons.push("Enter live net profit per 1-unit stake to compute EV.");
  else if (!evOk) reasons.push("Estimated probability does not clear payout break-even.");

  const confidence = confFromParts({
    n,
    ciClears,
    stability: stab,
    brierOk,
    evOk,
    zAbs: Math.abs(z),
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
  };
}

/** Over / Under for a chosen barrier (0–8 for Over, 1–9 for Under). */
export function analyseOverUnder(digits, barrier, payout = {}) {
  const b = Math.max(0, Math.min(8, Math.round(Number(barrier) || 0)));
  const over = analyseBinary(digits, {
    label: `OVER ${b}`,
    theory: (9 - b) / 10,
    pred: (d) => d > b,
    payoutProfit: payout.over ?? null,
  });
  const underBarrier = b + 1;
  const under = analyseBinary(digits, {
    label: `UNDER ${underBarrier}`,
    theory: underBarrier / 10,
    pred: (d) => d < underBarrier,
    payoutProfit: payout.under ?? null,
  });
  return { barrier: b, over, under };
}

/** Even / Odd. */
export function analyseEvenOdd(digits, payout = {}) {
  const even = analyseBinary(digits, {
    label: "EVEN",
    theory: 0.5,
    pred: (d) => d % 2 === 0,
    payoutProfit: payout.even ?? null,
  });
  const odd = analyseBinary(digits, {
    label: "ODD",
    theory: 0.5,
    pred: (d) => d % 2 === 1,
    payoutProfit: payout.odd ?? null,
  });
  return { even, odd };
}

/** Matches / Differs for a selected digit 0–9. */
export function analyseMatchesDiffers(digits, digit, payout = {}) {
  const d = Math.max(0, Math.min(9, Math.round(Number(digit) || 0)));
  const matches = analyseBinary(digits, {
    label: `MATCHES ${d}`,
    theory: 0.1,
    pred: (x) => x === d,
    payoutProfit: payout.matches ?? null,
  });
  const differs = analyseBinary(digits, {
    label: `DIFFERS ${d}`,
    theory: 0.9,
    pred: (x) => x !== d,
    payoutProfit: payout.differs ?? null,
  });
  const gaps = gapStats(digits);
  const gap = gaps[d] || { since: digits.length, avg: NaN, max: 0 };
  return { digit: d, matches, differs, gap };
}

/**
 * Full desk snapshot for the UI.
 * family: "ou" | "eo" | "md"
 * digitOrBarrier: the selected number (barrier for ou, digit for md)
 */
export function strategyDesk(digits, { family = "ou", digitOrBarrier = 5, payout = {}, runK = 3 } = {}) {
  if (!Array.isArray(digits) || digits.some((d) => !Number.isInteger(d) || d < 0 || d > 9)) {
    throw new TypeError("digits must be integers 0–9");
  }

  const n = digits.length;
  let cards = [];
  let title = "";
  let context = {};

  if (family === "ou") {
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

  // Live run context for the selected zone
  let runInfo = null;
  if (family === "ou") {
    const b = context.barrier;
    const runs = runStats(digits, (d) => d > b);
    runInfo = {
      zone: "OVER zone (high)",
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

  // Rank cards by confidence then EV
  const ranked = [...cards].sort((a, b) => {
    const ea = a.expectedValue ?? -Infinity;
    const eb = b.expectedValue ?? -Infinity;
    if (ea !== eb) return eb - ea;
    return b.confidence - a.confidence;
  });

  const best = ranked[0];
  let headline = "No edge in this sample";
  let tone = "neutral";
  if (best?.status === "candidate") {
    headline = `Candidate: ${best.label} · conf ${best.confidence}`;
    tone = "good";
  } else if (best?.status === "watch" && best.confidence >= 55) {
    headline = `Watch: ${best.label} · conf ${best.confidence}`;
    tone = "warn";
  }

  // Digit frequency snapshot for the selected digit
  const counts = digitCounts(digits);
  const selected = family === "md" ? context.digit : family === "ou" ? context.barrier : null;
  let digitShare = null;
  if (selected != null && n) {
    const c = counts[selected] || 0;
    const se = Math.sqrt(0.1 * 0.9 / n);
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
    runInfo,
    digitShare,
    context,
    runK,
    disclaimer:
      "Digits on synthetic indices are designed near-uniform. Any temporary deviation can reverse. Edge must clear Deriv’s payout margin. Treat this as a diagnostic, not a guarantee.",
  };
}

/** Format helpers for the UI */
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
