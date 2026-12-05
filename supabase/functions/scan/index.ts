// Every minute: V3 + playbook strategies (S1, S2A, S2B) on the watchlist. Risk limits, pause switch, paper log, Telegram.
import { fetchAll } from "./data.js";
import { prepare, evaluate, CFG } from "./strategy.js";
import { prepare2, STRATS } from "./strategies2.js";
const E = Deno.env, BASE = E.get("SUPABASE_URL")!, K = E.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json" };
const rest = (p: string, o: any = {}) => fetch(`${BASE}/rest/v1/${p}`, { ...o, headers: { ...H, ...(o.headers || {}) } }).then(async r => { const t = await r.text(); try { return t ? JSON.parse(t) : []; } catch { return t; } });
const tg = (text: string) => fetch(`https://api.telegram.org/bot${E.get("TG_TOKEN")}/sendMessage`, { method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: E.get("TG_CHAT"), text }) });
const PAY = 0.88, REQ = [[60, 600], [300, 800], [900, 400], [3600, 250]], EXP: Record<string, number> = { V3: 10, S1: 3, S2A: 1, S2B: 2 }, ACT: Record<string, number> = { V3: 300, S1: 180, S2A: 45, S2B: 90 };

// V3: your document's limits. Playbook strategies: 1 open contract, max 5 trades, stop after 2 losses in a row, stop at -3 stakes.
function limited(today: any[], s: string) {
  const t = today.filter(x => x.res !== "SKIP"), res = t.filter(x => x.res === "W" || x.res === "L");
  if (s === "V3") return t.length >= CFG.maxTrades || res.filter(x => x.res === "L").length >= CFG.maxLoss;
  let tail = 0; for (let k = res.length - 1; k >= 0 && res[k].res === "L"; k--) tail++;
  const pnl = res.reduce((a, x) => a + (x.res === "W" ? PAY : -1), 0);
  return t.length >= 5 || tail >= 2 || pnl <= -3 || res.length < t.length;
}
Deno.serve(async (req) => {
  const need = E.get("CRON_SECRET"); if (need && req.headers.get("x-cron-secret") !== need) return new Response("forbidden", { status: 403 });
  if (new URL(req.url).searchParams.get("test")) {
    if (!E.get("TG_TOKEN") || !E.get("TG_CHAT")) return new Response("TG_TOKEN or TG_CHAT secret is missing", { status: 500 });
    return new Response("Telegram says: " + await (await tg("Test alert: your cloud scanner can reach Telegram.")).text()); }
  const ctl = await rest("controls?key=eq.paused");
  if (Array.isArray(ctl) && ctl[0]?.value === "1") return new Response(JSON.stringify({ ok: true, paused: true }));
  const out: any[] = [];
  for (const SYMBOL of (E.get("SCAN_SYMBOLS") || "1HZ75V").split(",")) {
    try {
      const D = await fetchAll(SYMBOL, REQ), P = prepare(D), c = P.M5.c, P2 = prepare2(D), m1 = P2.M1.c;
      const handle = async (s: string, r: any, t: number, px: number) => {
        if (!r || !r.signal) return;
        const today = await rest(`signals?symbol=eq.${SYMBOL}&strategy=eq.${s}&t=gte.${Math.floor(t / 86400) * 86400}&order=t.asc`);
        if (!Array.isArray(today)) throw new Error("Database error: " + JSON.stringify(today));
        const blocked = limited(today.filter((x: any) => +x.t < t), s);
        const rows = await rest("signals?on_conflict=symbol,strategy,t", { method: "POST",
          headers: { Prefer: "return=representation,resolution=ignore-duplicates" },
          body: JSON.stringify({ symbol: SYMBOL, strategy: s, t, dir: r.dir, entry: px, res: blocked ? "SKIP" : null }) });
        if (Array.isArray(rows) && rows.length) { out.push({ symbol: SYMBOL, strategy: s, blocked });
          await tg(blocked ? `${s}: signal SKIPPED by risk limits (${r.dir > 0 ? "RISE" : "FALL"} ${SYMBOL} @ ${px})`
            : `${s}: ${r.dir > 0 ? "RISE" : "FALL"} signal ${SYMBOL} @ ${px}. Candle closed ${new Date((t + (s === "V3" ? 300 : 60)) * 1000).toISOString().slice(11, 19)} UTC. Act within ${ACT[s]}s or skip. Expiry ${EXP[s]} min.`); }
      };
      for (let k = 1; k >= 0; k--) { const i = c.length - 1 - k; await handle("V3", evaluate(P, i), c[i].time, c[i].close); }
      for (const s of Object.keys(STRATS)) for (let k = 2; k >= 0; k--) { const i = m1.length - 1 - k; await handle(s, STRATS[s].evaluate(P2, i), m1[i].time, m1[i].close); }
      const open = await rest(`signals?res=is.null&symbol=eq.${SYMBOL}`);
      if (Array.isArray(open)) for (const x of open) {
        const s = x.strategy || "V3", cc = s === "V3" ? c : m1, n = s === "V3" ? CFG.exp : STRATS[s].dur, k = cc.findIndex((q: any) => q.time === +x.t);
        if (k >= 0 && k + n < cc.length) { const o = cc[k + n].close, win = x.dir > 0 ? o > +x.entry : o < +x.entry;
          await rest(`signals?id=eq.${x.id}`, { method: "PATCH", body: JSON.stringify({ res: win ? "W" : "L" }) }); } }
    } catch (e) { out.push({ symbol: SYMBOL, error: String(e) }); }
  }
  await rest("controls?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "last_scan", value: new Date().toISOString() }) });
  return new Response(JSON.stringify({ ok: true, out }));
});
