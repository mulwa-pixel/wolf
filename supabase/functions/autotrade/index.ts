// SERVER-TO-SERVER ONLY (needs x-cron-secret). Places DEMO Rise/Fall contracts for signals found by the scanner.
// Secrets: DERIV_PAT, DERIV_APP_ID, DERIV_DEMO_ACCOUNT_ID, CRON_SECRET  (optional: AUTO_STAKE=1, MAX_STAKE=5, MAX_AUTO_TRADES=5)
const E = Deno.env, BASE = E.get("SUPABASE_URL")!, K = E.get("SUPABASE_SERVICE_ROLE_KEY")!, API = "https://api.derivws.com/trading/v1/options";
const J = (o: any, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const db = (p: string, o: any = {}) => fetch(`${BASE}/rest/v1/${p}`, { ...o, headers: { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json", ...(o.headers || {}) } })
  .then(async r => { const t = await r.text(); try { return t ? JSON.parse(t) : []; } catch { return t; } });
async function demoSocket() {
  const r = await fetch(`${API}/accounts/${E.get("DERIV_DEMO_ACCOUNT_ID")}/otp`, { method: "POST", headers: { Authorization: "Bearer " + E.get("DERIV_PAT"), "Deriv-App-ID": E.get("DERIV_APP_ID") || "", "Content-Type": "application/json" } });
  const txt = await r.text(); let j: any; try { j = JSON.parse(txt); } catch { throw new Error("Deriv said: " + txt.slice(0, 120)); }
  const d = j.data || j, otp = d.otp || (d.url ? new URL(d.url).searchParams.get("otp") : null);
  if (!otp && !d.url) throw new Error("No OTP in reply: " + JSON.stringify(j).replace(/"otp":"[^"]+"/g, '"otp":"..."').slice(0, 200));
  if (d.url && d.url.includes("/ws/real")) throw new Error("DERIV_DEMO_ACCOUNT_ID is a REAL account - blocked");
  const ws = new WebSocket(d.url && d.url.includes("/ws/demo") ? d.url : `wss://api.derivws.com/trading/v1/options/ws/demo?otp=${otp}`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("demo socket failed")); });
  return ws;
}
const ask = (ws: WebSocket, msg: any, want: string) => new Promise<any>((res, rej) => {
  const t = setTimeout(() => rej(new Error("timed out waiting for " + want)), 20000);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.error) { clearTimeout(t); rej(new Error(m.error.message)); } else if (m.msg_type === want) { clearTimeout(t); res(m); } };
  ws.send(JSON.stringify(msg)); });
async function manage() {
  const open = await db("signals?contract_id=not.is.null&profit=is.null");
  const todo = Array.isArray(open) ? open.filter((x: any) => x.take_profit !== null || x.stop_loss !== null) : [];
  if (!todo.length) return { ok: true, managed: 0 };
  const ws = await demoSocket(), end = Date.now() + 50000;
  const say = (t: string) => fetch(`https://api.telegram.org/bot${E.get("TG_TOKEN")}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: E.get("TG_CHAT"), text: t }) });
  try {
    while (Date.now() < end && todo.length) {
      for (const x of [...todo]) { try {
        const o = (await ask(ws, { proposal_open_contract: 1, contract_id: Number(x.contract_id) }, "proposal_open_contract")).proposal_open_contract || {}, pr = +o.profit; let why = "";
        if (o.is_sold) why = "expired";
        else if (o.is_valid_to_sell !== 0 && x.take_profit !== null && pr >= +x.take_profit) why = "take profit";
        else if (o.is_valid_to_sell !== 0 && x.stop_loss !== null && pr <= -Math.abs(+x.stop_loss)) why = "stop loss";
        if (!why) continue;
        let fin = pr;
        if (!o.is_sold) { await ask(ws, { sell: Number(x.contract_id), price: 0 }, "sell");
          fin = +((await ask(ws, { proposal_open_contract: 1, contract_id: Number(x.contract_id) }, "proposal_open_contract")).proposal_open_contract || {}).profit; }
        await db(`signals?id=eq.${x.id}`, { method: "PATCH", body: JSON.stringify({ profit: fin, exit_reason: why }) });
        todo.splice(todo.indexOf(x), 1);
        await say(`CLOSED (${why}): ${x.strategy} ${x.dir > 0 ? "RISE" : "FALL"} ${x.symbol} ${fin >= 0 ? "+" : ""}${fin.toFixed(2)}`);
      } catch (_) {} }
      await new Promise(r => setTimeout(r, 2000));
    }
  } finally { try { ws.close(); } catch (_) {} }
  return { ok: true };
}
Deno.serve(async (req) => {
  if (!E.get("CRON_SECRET") || req.headers.get("x-cron-secret") !== E.get("CRON_SECRET")) return J({ error: "forbidden" }, 403);
  const b = await req.json(); let ws: WebSocket | null = null;
  try {
    if (b.mode === "manage") return J(await manage());
    if (b.mode === "status") { ws = await demoSocket();
      const o = (await ask(ws, { proposal_open_contract: 1, contract_id: Number(b.contract_id) }, "proposal_open_contract")).proposal_open_contract || {};
      return J({ sold: !!o.is_sold, profit: o.profit }); }
    // ---- risk rules, enforced here, where the trade happens ----
    const ctl = await db("controls?key=eq.auto_strategies"), allowed = String((Array.isArray(ctl) && ctl[0]?.value) || "").split(",").filter(Boolean);
    if (!b.bot && !allowed.includes(b.strategy)) return J({ skipped: "auto-trade is OFF for " + b.strategy });
    const stake = Math.min(b.bot ? +b.bot.stake : +(E.get("AUTO_STAKE") || 1), +(E.get("MAX_STAKE") || 5)), day0 = Math.floor(Date.now() / 86400000) * 86400;
    const today = await db(`signals?contract_id=not.is.null&t=gte.${day0}&order=t.asc`);
    if (!Array.isArray(today)) return J({ error: "Database error: " + JSON.stringify(today) }, 500);
    const num = (k: string, d: number) => +(E.get(k) || d), isDone = (x: any) => x.profit !== null && x.profit !== undefined, nowS = Date.now() / 1000;
    const done = today.filter(isDone), mine = today.filter((x: any) => b.bot ? +x.bot_id === +b.bot.id : x.strategy === b.strategy), mineDone = mine.filter(isDone);
    const openNow = today.filter((x: any) => !isDone(x) && nowS - +x.t < 1800); // unsettled 30+ min no longer counts
    if (openNow.length >= num("MAX_OPEN", 8)) return J({ skipped: openNow.length + " demo contracts already open (limit " + num("MAX_OPEN", 8) + ")" });
    if (b.bot && openNow.filter((x: any) => +x.bot_id === +b.bot.id).length >= num("MAX_OPEN_PER_BOT", 1)) return J({ skipped: "robot #" + b.bot.id + " already has an open contract" });
    if (mine.length >= num("MAX_PER_STRATEGY", b.bot ? 30 : 5)) return J({ skipped: b.strategy + " reached its daily trade limit" });
    const streak = num("LOSS_STREAK", 3), lastN = mineDone.slice(-streak);
    if (lastN.length >= streak && lastN.every((x: any) => +x.profit < 0)) return J({ skipped: b.strategy + " stopped after " + streak + " losses in a row" });
    if (mineDone.reduce((a: number, x: any) => a + +x.profit, 0) <= -num("STRAT_LOSS_CAP", 3) * stake) return J({ skipped: b.strategy + " daily loss cap reached" });
    if (done.reduce((a: number, x: any) => a + +x.profit, 0) <= -num("GLOBAL_LOSS_CAP", 10) * stake) return J({ skipped: "global daily loss cap reached (all strategies)" });
    ws = await demoSocket();
    const type = b.dir > 0 ? "CALL" : "PUT", secs = Math.round((+b.minutes || 10) * 60), unit = secs % 60 === 0 ? "m" : "s";
    const p = await ask(ws, { proposal: 1, amount: stake, basis: "stake", contract_type: type, currency: "USD", duration: unit === "m" ? secs / 60 : secs, duration_unit: unit, underlying_symbol: b.symbol }, "proposal");
    const buy = await ask(ws, { buy: p.proposal.id, price: p.proposal.ask_price }, "buy");
    return J({ ok: true, contract_id: buy.buy.contract_id, stake, type });
  } catch (e) { return J({ error: String((e as Error).message || e) }, 500); } finally { try { ws?.close(); } catch (_) {} }
});
