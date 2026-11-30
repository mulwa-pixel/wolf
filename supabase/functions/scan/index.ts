// Runs every 5 min in the cloud: checks V3 on closed candles, stores new signals, sends Telegram.
import { fetchAll } from "./data.js";
import { prepare, evaluate, CFG } from "./strategy.js";
const SYMBOL = "1HZ75V";
async function tg(text: string) {
  return await fetch(`https://api.telegram.org/bot${Deno.env.get("TG_TOKEN")}/sendMessage`, { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: Deno.env.get("TG_CHAT"), text }) });
}
Deno.serve(async (req) => {
  if (new URL(req.url).searchParams.get("test")) {
    if (!Deno.env.get("TG_TOKEN") || !Deno.env.get("TG_CHAT")) return new Response("TG_TOKEN or TG_CHAT secret is missing", { status: 500 });
    const t = await tg("Test alert: your V3 cloud scanner can reach Telegram."); return new Response("Telegram says: " + await t.text()); }
  const U = Deno.env.get("SUPABASE_URL") + "/rest/v1/signals", K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const H = { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json" };
  const P = prepare(await fetchAll(SYMBOL)), c = P.M5.c, i = c.length - 1, r = evaluate(P, i);
  let sent = false;
  if (r && r.signal) {
    const res = await fetch(U + "?on_conflict=symbol,t", { method: "POST",
      headers: { ...H, Prefer: "return=representation,resolution=ignore-duplicates" },
      body: JSON.stringify({ symbol: SYMBOL, t: c[i].time, dir: r.dir, entry: c[i].close }) });
    const rows = await res.json();
    if (!Array.isArray(rows)) return new Response("Database error: " + JSON.stringify(rows), { status: 500 });
    if (Array.isArray(rows) && rows.length) { sent = true;
      await tg(`${r.dir > 0 ? "RISE" : "FALL"} signal ${SYMBOL} @ ${c[i].close}. Check payout/expiry/limits, then trade (demo).`); }
  }
  const open = await (await fetch(U + `?res=is.null&symbol=eq.${SYMBOL}`, { headers: H })).json();
  if (!Array.isArray(open)) return new Response("Database error: " + JSON.stringify(open), { status: 500 });
  for (const x of open) { const k = c.findIndex((q: any) => q.time === +x.t);
    if (k >= 0 && k + CFG.exp < c.length) { const o = c[k + CFG.exp].close, win = x.dir > 0 ? o > +x.entry : o < +x.entry;
      await fetch(U + `?id=eq.${x.id}`, { method: "PATCH", headers: H, body: JSON.stringify({ res: win ? "W" : "L" }) }); } }
  return new Response(JSON.stringify({ ok: true, signal: !!(r && r.signal), sent }));
});
