// Weekly report to Telegram: per strategy and market, last 7 days. Scheduled Sundays; also /report in Telegram.
const E = Deno.env, BASE = E.get("SUPABASE_URL")!, K = E.get("SUPABASE_SERVICE_ROLE_KEY")!, PAY = 0.88;
const H = { apikey: K, Authorization: "Bearer " + K };
Deno.serve(async (req) => {
  const need = E.get("CRON_SECRET"); if (need && req.headers.get("x-cron-secret") !== need) return new Response("forbidden", { status: 403 });
  const since = Math.floor(Date.now() / 1000) - 7 * 86400;
  const a = await (await fetch(`${BASE}/rest/v1/signals?t=gte.${since}&limit=5000`, { headers: H })).json();
  if (!Array.isArray(a)) return new Response("Database error: " + JSON.stringify(a), { status: 500 });
  const g: Record<string, any> = {};
  for (const x of a) { const k = `${x.strategy} ${x.symbol}`; g[k] ??= { w: 0, l: 0, o: 0, s: 0 };
    if (x.res === "W") g[k].w++; else if (x.res === "L") g[k].l++; else if (x.res === "SKIP") g[k].s++; else g[k].o++; }
  const lines = Object.entries(g).map(([k, v]: any) => { const n = v.w + v.l, wr = n ? v.w / n : 0;
    return `${k}: ${n} resolved, ${v.w}W/${v.l}L (${(wr * 100).toFixed(0)}%), net ${(v.w * PAY - v.l).toFixed(2)} stakes` + (v.s ? `, ${v.s} skipped` : ""); });
  const text = "Weekly report (last 7 days)\n" + (lines.join("\n") || "No signals this week.") + `\nBreak-even at 0.88 payout: ${(100 / (1 + PAY)).toFixed(1)}%. Small samples prove nothing.`;
  await fetch(`https://api.telegram.org/bot${E.get("TG_TOKEN")}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: E.get("TG_CHAT"), text }) });
  return new Response("sent");
});
