// DEMO trading on the server. Your Deriv token lives in Supabase secrets, never in the browser.
// Secrets: DERIV_PAT, DERIV_APP_ID, DERIV_DEMO_ACCOUNT_ID  (optional: MAX_STAKE, MAX_TRADES)
const E = Deno.env, BASE = E.get("SUPABASE_URL")!, K = E.get("SUPABASE_SERVICE_ROLE_KEY")!, API = "https://api.derivws.com/trading/v1/options";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const J = (o: any, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const db = (p: string, o: any = {}) => fetch(`${BASE}/rest/v1/${p}`, { ...o, headers: { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json", ...(o.headers || {}) } })
  .then(async r => { const t = await r.text(); try { return t ? JSON.parse(t) : []; } catch { return t; } });
async function ownerError(req: Request) {
  const u = await (await fetch(`${BASE}/auth/v1/user`, { headers: { apikey: K, Authorization: req.headers.get("authorization") || "" } })).json();
  if (!u.id) return "not logged in";
  const o = await db(`app_owner?uid=eq.${u.id}`);
  if (!Array.isArray(o)) return "Database error: " + JSON.stringify(o);
  return o.length ? "" : "not the owner";
}
const AH = () => ({ Authorization: "Bearer " + E.get("DERIV_PAT"), "Deriv-App-ID": E.get("DERIV_APP_ID") || "", "Content-Type": "application/json" });
async function accounts() { // GET /trading/v1/options/accounts
  const r = await fetch(`${API}/accounts`, { headers: AH() }), j = await r.json();
  if (!r.ok) throw new Error("Accounts: " + JSON.stringify(j).slice(0, 250));
  return (j.data || []).map((a: any) => ({ account_id: a.account_id, account_type: a.account_type, balance: a.balance, currency: a.currency, status: a.status })); }
async function demoId() { // demo only: the chosen account must be of type "demo"
  const list = await accounts(), want = E.get("DERIV_DEMO_ACCOUNT_ID");
  const a = want ? list.find((x: any) => x.account_id === want) : list.find((x: any) => x.account_type === "demo" && x.status === "active");
  if (!a) throw new Error("No matching demo account found for this token");
  if (a.account_type !== "demo") throw new Error("That account is not a demo account - blocked");
  return a.account_id; }
async function demoSocket() {
  const r = await fetch(`${API}/accounts/${await demoId()}/otp`, { method: "POST", headers: AH() });
  const txt = await r.text(); let j: any;
  try { j = JSON.parse(txt); } catch { throw new Error(`Deriv replied (HTTP ${r.status}): ${txt.slice(0, 200)} - check DERIV_APP_ID and DERIV_PAT`); }
  const d = j.data || j;
  const otp = d.otp || (d.url ? new URL(d.url).searchParams.get("otp") : null);
  if (!otp && !d.url) throw new Error("No OTP in reply: " + JSON.stringify(j).replace(/"otp":"[^"]+"/g, '"otp":"..."').slice(0, 300));
  // Always the DEMO gateway, whatever URL came back: a real account's OTP is refused there.
  // Deriv template: connect to the URL from the OTP reply (fresh OTP each time, valid 120 s, single use). Demo only:
  const url = d.url && d.url.includes("/ws/demo") ? d.url : `wss://api.derivws.com/trading/v1/options/ws/demo?otp=${otp}`;
  if (d.url && d.url.includes("/ws/real")) throw new Error("DERIV_DEMO_ACCOUNT_ID is a REAL account - blocked");
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("demo socket failed - is DERIV_DEMO_ACCOUNT_ID a demo account?")); });
  return ws;
}
const ask = (ws: WebSocket, msg: any, want: string) => new Promise<any>((res, rej) => {
  const t = setTimeout(() => rej(new Error("timed out waiting for " + want)), 20000);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.error) { clearTimeout(t); rej(new Error(m.error.message)); } else if (m.msg_type === want) { clearTimeout(t); res(m); } };
  ws.send(JSON.stringify(msg)); });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const bad = await ownerError(req); if (bad) return J({ error: bad }, 403);
  const b = await req.json(); let ws: WebSocket | null = null;
  try {
    if (b.mode === "accounts") return J({ accounts: await accounts() });
    if (b.mode !== "status" && b.mode !== "ping") { // risk limits are enforced here, server-side
      const d0 = new Date(); d0.setUTCHours(0, 0, 0, 0);
      const today = await db(`demo_trades?at=gte.${d0.toISOString()}`);
      if (Array.isArray(today) && today.length >= +(E.get("MAX_TRADES") || 5)) return J({ error: "Daily demo trade limit reached" }, 429); }
    ws = await demoSocket();
    if (b.mode === "ping") return J({ ok: true, note: "Demo socket opened" });
    if (b.mode === "status") { const o = (await ask(ws, { proposal_open_contract: 1, contract_id: b.contract_id }, "proposal_open_contract")).proposal_open_contract || {};
      return J({ sold: !!o.is_sold, profit: o.profit, status: o.status }); }
    const stake = Math.min(+b.stake || 1, +(E.get("MAX_STAKE") || 5)), type = b.type === "PUT" ? "PUT" : "CALL";
    const secs = Math.round((+b.minutes || 10) * 60), unit = secs % 60 === 0 ? "m" : "s", dur = unit === "m" ? secs / 60 : secs; // whole minutes, or seconds (e.g. 0.35 min = 21 s)
    const p = await ask(ws, { proposal: 1, amount: stake, basis: "stake", contract_type: type, currency: b.currency || "USD", duration: dur, duration_unit: unit, underlying_symbol: b.symbol }, "proposal");
    const buy = await ask(ws, { buy: p.proposal.id, price: p.proposal.ask_price }, "buy");
    await db("demo_trades", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ symbol: b.symbol, type, stake, contract_id: String(buy.buy.contract_id) }) });
    return J({ ok: true, contract_id: buy.buy.contract_id, type, stake });
  } catch (e) { return J({ error: String((e as Error).message || e) }, 500); } finally { try { ws?.close(); } catch (_) {} }
});
