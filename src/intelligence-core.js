// Pure helpers shared by WOLF forward testing and strategy replay.
export const contractBaseline = (side, barrier) => side === "over" ? (9 - barrier) / 10 : barrier / 10;
export const contractWins = (digit, side, barrier) => side === "over" ? digit > barrier : digit < barrier;
export function smoothedProbability(digits, side, barrier, priorStrength = 40) {
  if (!Array.isArray(digits) || !["over", "under"].includes(side) || !Number.isInteger(barrier) || barrier < 0 || barrier > 9) throw new TypeError("Invalid forecast inputs");
  const prior = contractBaseline(side, barrier);
  if (prior <= 0 || prior >= 1) return NaN;
  const hits = digits.reduce((n, d) => n + (contractWins(d, side, barrier) ? 1 : 0), 0);
  return (hits + prior * priorStrength) / (digits.length + priorStrength);
}
export function scoreForecasts(rows) {
  const valid = rows.filter(x => (x.outcome === 0 || x.outcome === 1) && Number.isFinite(x.probability) && Number.isFinite(x.baseline));
  if (!valid.length) return { count: 0, brier: NaN, baselineBrier: NaN, hitRate: NaN };
  const brier = valid.reduce((s, x) => s + (x.probability - x.outcome) ** 2, 0) / valid.length;
  const baselineBrier = valid.reduce((s, x) => s + (x.baseline - x.outcome) ** 2, 0) / valid.length;
  return { count: valid.length, brier, baselineBrier, hitRate: valid.reduce((s, x) => s + x.outcome, 0) / valid.length };
}
export function riskGate({ pnl, trades, lossStreak, dailyLoss, maxTrades, maxStreak, enabled = true }) {
  const reasons = [];
  if (enabled && pnl <= -Math.abs(dailyLoss)) reasons.push("daily loss limit reached");
  if (enabled && trades >= maxTrades) reasons.push("daily trade limit reached");
  if (enabled && lossStreak >= maxStreak) reasons.push("consecutive loss limit reached");
  return { allowed: reasons.length === 0, reasons };
}
