// Telegram commands: /status /signals /stats /pause /resume  (only from your own chat)
const E = Deno.env, BASE = E.get("SUPABASE_URL")!, K = E.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json" };
const rest = (p: string, o: any = {}) => fetch(`${BASE}/rest/v1/${p}`, { ...o, headers: { ...H, ...(o.headers || {}) } }).then(async r => { const t = await r.text(); try { return t ? JSON.parse(t) : []; } catch { return t; } });
const say = (text: string) => fetch(`https://api.telegram.org/bot${E.get("TG_TOKEN")}/sendMessage`, { method: "POST",
  headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: E.get("TG_CHAT"), text }) });
const setPause = (v: string) => rest("controls?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "paused", value: v }) });
Deno.serve(async (req) => {
  if (req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== E.get("TG_SECRET")) return new Response("no", { status: 401 });
  const m = (await req.json()).message;
  if (!m || String(m.chat.id) !== E.get("TG_CHAT")) return new Response("ok");
  const cmd = (m.text || "").split(" ")[0].split("@")[0];
  if (cmd === "/pause" || cmd === "/resume") { await setPause(cmd === "/pause" ? "1" : "0"); await say(cmd === "/pause" ? "Cloud alerts PAUSED." : "Cloud alerts RESUMED."); }
  else if (cmd === "/status") { const p = await rest("controls?key=eq.paused"), t = Math.floor(Date.now() / 86400000) * 86400;
    const d = await rest(`signals?t=gte.${t}`); await say(`Scanner: ${p[0]?.value === "1" ? "PAUSED" : "running"}\nToday: ${d.filter((x: any) => x.res !== "SKIP").length} signals, ${d.filter((x: any) => x.res === "L").length} losses`); }
  else if (cmd === "/signals") { const a = await rest("signals?order=t.desc&limit=5");
    await say(a.length ? a.map((x: any) => `${new Date(x.t * 1000).toISOString().slice(5, 16)} ${x.strategy} ${x.symbol} ${x.dir > 0 ? "Rise" : "Fall"} ${x.res || "open"}`).join("\n") : "No signals yet."); }
  else if (cmd === "/stats") { const a = (await rest("signals?order=t.desc&limit=200")).filter((x: any) => x.res === "W" || x.res === "L"), w = a.filter((x: any) => x.res === "W").length;
    await say(a.length ? `Last ${a.length} resolved: ${w} wins, ${a.length - w} losses, win rate ${(100 * w / a.length).toFixed(1)}%` : "No resolved signals yet."); }
  else if (cmd === "/auto") { const arg = ((m.text || "").split(" ")[1] || "").toUpperCase(), ok = ["V3", "S1", "S2A", "S2B"];
    if (arg) { const v = arg === "OFF" ? "" : arg === "ALL" ? ok.join(",") : arg.split(",").filter((x: string) => ok.includes(x)).join(",");
      await rest("controls?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "auto_strategies", value: v }) }); }
    const c = await rest("controls?key=eq.auto_strategies"); await say("Auto demo trading: " + ((Array.isArray(c) && c[0]?.value) || "OFF") + "\nUse /auto V3,S1 or /auto off"); }
  else if (cmd === "/report") { await fetch(BASE + "/functions/v1/report", { headers: { apikey: K, "x-cron-secret": E.get("CRON_SECRET") || "" } }); }
  else await say("Commands: /status /signals /stats /report /auto /pause /resume");
  return new Response("ok");
});
