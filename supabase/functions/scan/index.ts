// Every 5 min: scan watchlist, apply risk limits + pause switch, store paper signals, alert Telegram.
import { fetchAll } from "./data.js";
import { prepare, evaluate, CFG } from "./strategy.js";
const E = Deno.env, BASE = E.get("SUPABASE_URL")!, K = E.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json" };
const rest = (p: string, o: any = {}) => fetch(`${BASE}/rest/v1/${p}`, { ...o, headers: { ...H, ...(o.headers || {}) } }).then(r => r.json());
const tg = (text: string) => fetch(`https://api.telegram.org/bot${E.get("TG_TOKEN")}/sendMessage`, { method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: E.get("TG_CHAT"), text }) });

Deno.serve(async (req) => {
  if (new URL(req.url).searchParams.get("test")) {
    if (!E.get("TG_TOKEN") || !E.get("TG_CHAT")) return new Response("TG_TOKEN or TG_CHAT secret is missing", { status: 500 });
    return new Response("Telegram says: " + await (await tg("Test alert: your V3 cloud scanner can reach Telegram.")).text()); }
  const ctl = await rest("controls?key=eq.paused");
  if (Array.isArray(ctl) && ctl[0]?.value === "1") return new Response(JSON.stringify({ ok: true, paused: true }));
  const out: any[] = [];
  for (const SYMBOL of (E.get("SCAN_SYMBOLS") || "1HZ75V").split(",")) {
    try {
      const P = prepare(await fetchAll(SYMBOL)), c = P.M5.c, i = c.length - 1, r = evaluate(P, i);
      if (r && r.signal) {
        const day0 = Math.floor(c[i].time / 86400) * 86400;
        const today = await rest(`signals?symbol=eq.${SYMBOL}&t=gte.${day0}`);
        if (!Array.isArray(today)) throw new Error("Database error: " + JSON.stringify(today));
        const blocked = today.filter((x: any) => x.res !== "SKIP").length >= CFG.maxTrades || today.filter((x: any) => x.res === "L").length >= CFG.maxLoss;
        const rows = await rest("signals?on_conflict=symbol,t", { method: "POST",
          headers: { Prefer: "return=representation,resolution=ignore-duplicates" },
          body: JSON.stringify({ symbol: SYMBOL, t: c[i].time, dir: r.dir, entry: c[i].close, res: blocked ? "SKIP" : null }) });
        if (Array.isArray(rows) && rows.length) await tg(blocked
          ? `Signal SKIPPED by daily risk limits: ${r.dir > 0 ? "RISE" : "FALL"} ${SYMBOL} @ ${c[i].close}`
          : `${r.dir > 0 ? "RISE" : "FALL"} signal ${SYMBOL} @ ${c[i].close}. Check payout/expiry, then trade (demo).`);
        out.push({ symbol: SYMBOL, signal: true, blocked });
      } else out.push({ symbol: SYMBOL, signal: false });
      const open = await rest(`signals?res=is.null&symbol=eq.${SYMBOL}`);
      if (Array.isArray(open)) for (const x of open) { const k = c.findIndex((q: any) => q.time === +x.t);
        if (k >= 0 && k + CFG.exp < c.length) { const o = c[k + CFG.exp].close, win = x.dir > 0 ? o > +x.entry : o < +x.entry;
          await rest(`signals?id=eq.${x.id}`, { method: "PATCH", body: JSON.stringify({ res: win ? "W" : "L" }) }); } }
    } catch (e) { out.push({ symbol: SYMBOL, error: String(e) }); }
  }
  return new Response(JSON.stringify({ ok: true, out }));
});
