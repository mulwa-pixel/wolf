// DEMO digit contracts (Over/Under, Even/Odd), 1 tick. Owner-only. Secrets: DERIV_PAT, DERIV_APP_ID, DERIV_DEMO_ACCOUNT_ID (optional MAX_DIGIT_STAKE=2, MAX_DIGIT_TRADES=300 per day)
const E = Deno.env, BASE = E.get("SUPABASE_URL")!, K = E.get("SUPABASE_SERVICE_ROLE_KEY")!, API = "https://api.derivws.com/trading/v1/options";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const J = (o: any, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const db = (p: string, o: any = {}) => fetch(`${BASE}/rest/v1/${p}`, { ...o, headers: { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json", ...(o.headers || {}) } })
  .then(async r => { const t = await r.text(); try { return t ? JSON.parse(t) : []; } catch { return t; } });
async function ownerError(req: Request) {
  const u = await (await fetch(`${BASE}/auth/v1/user`, { headers: { apikey: K, Authorization: req.headers.get("authorization") || "" } })).json(); if (!u.id) return "not logged in";
  const o = await db(`app_owner?uid=eq.${u.id}`); if (!Array.isArray(o)) return "Database error: " + JSON.stringify(o); return o.length ? "" : "not the owner"; }
async function demoSocket() {
  const r = await fetch(`${API}/accounts/${E.get("DERIV_DEMO_ACCOUNT_ID")}/otp`, { method: "POST", headers: { Authorization: "Bearer " + E.get("DERIV_PAT"), "Deriv-App-ID": E.get("DERIV_APP_ID") || "", "Content-Type": "application/json" } });
  const txt = await r.text(); let j: any; try { j = JSON.parse(txt); } catch { throw new Error("Deriv said: " + txt.slice(0, 120)); }
  const d = j.data || j, otp = d.otp || (d.url ? new URL(d.url).searchParams.get("otp") : null); if (!otp && !d.url) throw new Error("No OTP in reply");
  if (d.url && d.url.includes("/ws/real")) throw new Error("DERIV_DEMO_ACCOUNT_ID is a REAL account - blocked");
  const ws = new WebSocket(d.url && d.url.includes("/ws/demo") ? d.url : `wss://api.derivws.com/trading/v1/options/ws/demo?otp=${otp}`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("demo socket failed")); }); return ws; }
const ask = (ws: WebSocket, msg: any, want: string) => new Promise<any>((res, rej) => { const t = setTimeout(() => rej(new Error("timed out waiting for " + want)), 20000);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.error) { clearTimeout(t); rej(new Error(m.error.message)); } else if (m.msg_type === want) { clearTimeout(t); res(m); } }; ws.send(JSON.stringify(msg)); });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const bad = await ownerError(req); if (bad) return J({ error: bad }, 403);
  const b = await req.json(); let ws: WebSocket | null = null;
  try {
    if (b.mode === "status") { ws = await demoSocket(); const o = (await ask(ws, { proposal_open_contract: 1, contract_id: Number(b.contract_id) }, "proposal_open_contract")).proposal_open_contract || {}; return J({ sold: !!o.is_sold, profit: o.profit }); }
    const type = ["DIGITOVER", "DIGITUNDER", "DIGITEVEN", "DIGITODD"].includes(b.type) ? b.type : ""; if (!type) return J({ error: "bad contract type" }, 400);
    const stake = Math.min(+b.stake || 1, +(E.get("MAX_DIGIT_STAKE") || 2)), d0 = new Date(); d0.setUTCHours(0, 0, 0, 0);
    const today = await db(`demo_trades?type=like.DIGIT*&at=gte.${d0.toISOString()}`);
    if (Array.isArray(today) && today.length >= +(E.get("MAX_DIGIT_TRADES") || 300)) return J({ error: "Daily digit trade limit reached" }, 429);
    ws = await demoSocket();
    const prop: any = { proposal: 1, amount: stake, basis: "stake", contract_type: type, currency: "USD", duration: 1, duration_unit: "t", underlying_symbol: b.symbol };
    if (type === "DIGITOVER" || type === "DIGITUNDER") prop.barrier = String(Math.max(0, Math.min(9, Math.round(+b.barrier))));
    const p = await ask(ws, prop, "proposal"), buy = await ask(ws, { buy: p.proposal.id, price: p.proposal.ask_price }, "buy");
    await db("demo_trades", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ symbol: b.symbol, type, stake, contract_id: String(buy.buy.contract_id) }) });
    return J({ ok: true, contract_id: buy.buy.contract_id, stake });
  } catch (e) { return J({ error: String((e as Error).message || e) }, 500); } finally { try { ws?.close(); } catch (_) {} }
});
