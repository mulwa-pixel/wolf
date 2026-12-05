// The Hound: sniffs every volatility index and reports which ones fit a strategy right now.
import { fetchAll } from "./data.js";
import { prepare, evaluate } from "./strategy.js";
import { prepare2, STRATS } from "./strategies2.js";
export const ALL = [["R_10", "Vol 10"], ["R_25", "Vol 25"], ["R_50", "Vol 50"], ["R_75", "Vol 75"], ["R_100", "Vol 100"],
  ["1HZ10V", "Vol 10 (1s)"], ["1HZ15V", "Vol 15 (1s)"], ["1HZ25V", "Vol 25 (1s)"], ["1HZ30V", "Vol 30 (1s)"], ["1HZ50V", "Vol 50 (1s)"],
  ["1HZ75V", "Vol 75 (1s)"], ["1HZ90V", "Vol 90 (1s)"], ["1HZ100V", "Vol 100 (1s)"], ["1HZ150V", "Vol 150 (1s)"], ["1HZ250V", "Vol 250 (1s)"]];
export const TOT = { V3: 8, S1: 8, S2A: 6, S2B: 6 };
const REQ = [[60, 600], [300, 800], [900, 400], [3600, 250]];
export async function check(sym) {
  const D = await fetchAll(sym, REQ, 2), P = prepare(D), P2 = prepare2(D), c = P.M5.c, m = P2.M1.c;
  const res = { V3: evaluate(P, c.length - 1) }, t = { V3: c[c.length - 1].time };
  for (const s of Object.keys(STRATS)) { res[s] = STRATS[s].evaluate(P2, m.length - 1); t[s] = m[m.length - 1].time; }
  return { res, t };
}
