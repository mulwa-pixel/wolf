// Browser data layer: every request goes through the single shared Deriv connection (see deriv.js).
// (The cloud function uses data-once.js, a copy that opens its own short-lived connection.)
import { request } from "./deriv.js";
const REQ = [[60, 5000], [300, 5000], [900, 3000], [3600, 1000]]; // [granularity seconds, candles]
const norm = c => c.map(x => ({ time: x.epoch, open: +x.open, high: +x.high, low: +x.low, close: +x.close }));

export async function fetchAll(symbol = "1HZ75V", req = REQ, tries = 3) {
  let err;
  for (let a = 0; a < tries; a++) {
    try { const out = {};
      for (const [g, n] of req) { const m = await request({ ticks_history: symbol, adjust_start_time: 1, count: n, end: "latest", style: "candles", granularity: g }); out[g] = norm(m.candles).slice(0, -1); } // closed candles only
      return out;
    } catch (e) { err = e; await new Promise(r => setTimeout(r, 1500 * (a + 1))); }
  }
  throw err;
}
// Deep history: pages backwards 5000 candles at a time.
export async function fetchDeep(symbol, days, grans, onProg) {
  const out = {};
  for (const g of grans) {
    const need = Math.ceil(days * 86400 / g); let all = [], end = "latest";
    while (all.length < need) {
      const m = await request({ ticks_history: symbol, end, count: Math.min(5000, need - all.length), style: "candles", granularity: g }, 60000);
      let page = norm(m.candles); if (end === "latest") page = page.slice(0, -1);
      if (!page.length) break; all = page.concat(all); end = page[0].time - 1; onProg && onProg(g, all.length, need);
    }
    out[g] = all;
  }
  return out;
}
