// ONE live tick hub for the whole app. Deriv rejects a second subscription to the same symbol on one connection,
// so every part of the UI (dashboard, market picker, digits, watch) listens here instead of subscribing itself.
import { subscribe, request } from "./deriv.js";
import { resolveDecimals } from "./digit-engine.js";

const KEEP = 240;
export const feed = { data: {}, symbols: [], lastTick: 0 };
const listeners = new Set(); let unsubs = [];

const blank = () => ({ price: null, prev: null, open: null, ticks: [], dec: null, hi: null, lo: null, n: 0, at: 0, dir: 0 });
export const get = s => feed.data[s] || (feed.data[s] = blank());

/** fn(symbol, state) is called on every tick of every market. Returns an unsubscribe function. */
export const onTick = fn => { listeners.add(fn); return () => listeners.delete(fn); };

export function setSymbols(list) {
  unsubs.forEach(u => u()); unsubs = []; feed.symbols = list.map(([s, n]) => [s, n]); dispatchEvent(new Event("wolf:markets")); const token = ++gen; backfill(feed.symbols, token);
  for (const [s] of feed.symbols) {
    get(s);
    unsubs.push(subscribe({ ticks: s, subscribe: 1 }, m => {
      if (m.msg_type !== "tick" || !m.tick) return;
      const t = m.tick, k = t.symbol || t.underlying_symbol || s, q = +t.quote, e = +t.epoch || Math.floor(Date.now() / 1000);
      if (!Number.isFinite(q)) return;
      const d = get(k); d.prev = d.price; d.price = q; if (d.open === null) d.open = q; d.dir = d.prev === null ? 0 : Math.sign(q - d.prev);
      d.hi = d.hi === null ? q : Math.max(d.hi, q); d.lo = d.lo === null ? q : Math.min(d.lo, q); d.n++; d.at = Date.now();
      d.ticks.push({ p: q, e }); if (d.ticks.length > KEEP) d.ticks.shift();
      d.dec = resolveDecimals(t.pip_size ?? d.dec, d.ticks.slice(-60).map(x => x.p)); feed.lastTick = d.at;
      listeners.forEach(f => { try { f(k, d); } catch (err) { console.error(err); } });
    }));
  }
}
/** Pre-fill each market with its last ~240 ticks (3 at a time) so sparklines and the scanner are populated at once. */
async function backfill(list, token) {
  const q = [...list]; const worker = async () => { while (q.length && token === gen) { const [s] = q.shift();
    try { const m = await request({ ticks_history: s, end: "latest", count: KEEP, style: "ticks" }, 30000); if (token !== gen) return; const h = m.history || {}, d = get(s), P = h.prices || [], T = h.times || [];
      const hist = P.map((p, i) => ({ p: +p, e: +T[i] })).filter(t => Number.isFinite(t.p)), first = d.ticks[0]?.e ?? Infinity;
      d.ticks = hist.filter(t => t.e < first).concat(d.ticks).slice(-KEEP); if (m.pip_size != null) d.dec = resolveDecimals(m.pip_size, P.slice(-60));
      if (d.price === null && d.ticks.length) { d.price = d.ticks.at(-1).p; d.open = d.ticks[0].p; }
      listeners.forEach(f => { try { f(s, d); } catch {} }); } catch {} } };
  await Promise.all([worker(), worker(), worker()]);
}
let gen = 0;
export const changePct = d => (d && d.price !== null && d.open ? (d.price - d.open) / d.open * 100 : 0);
export const fmt = (d, p = d?.price) => (p == null ? "…" : p.toFixed(d?.dec ?? 2));
export const lastDigit = d => (d && d.price !== null ? Number(d.price.toFixed(d.dec ?? 2).slice(-1)) : null);
/** ticks per second over the recent window */
export const rate = d => { const t = d?.ticks; if (!t || t.length < 4) return 0; const a = t.slice(-12), span = a.at(-1).e - a[0].e; return span > 0 ? (a.length - 1) / span : 0; };

// ---- favourites (starred markets sort first everywhere) ----
let favs = []; try { favs = JSON.parse(localStorage.getItem("fav")) || []; } catch {}
export const isFav = s => favs.includes(s);
export function toggleFav(s) { favs = isFav(s) ? favs.filter(x => x !== s) : [...favs, s]; try { localStorage.setItem("fav", JSON.stringify(favs)); } catch {} dispatchEvent(new Event("wolf:favs")); }
export const sortedSymbols = () => [...feed.symbols].sort((a, b) => isFav(b[0]) - isFav(a[0]));
