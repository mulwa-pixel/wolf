// Browser -> Telegram without any token in the browser. Only the logged-in OWNER may send.
const E = Deno.env, BASE = E.get("SUPABASE_URL")!, K = E.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const u = await (await fetch(`${BASE}/auth/v1/user`, { headers: { apikey: K, Authorization: req.headers.get("authorization") || "" } })).json();
  if (!u.id) return new Response("not logged in", { status: 401, headers: cors });
  const o = await (await fetch(`${BASE}/rest/v1/app_owner?uid=eq.${u.id}`, { headers: { apikey: K, Authorization: "Bearer " + K } })).json();
  if (!Array.isArray(o)) return new Response("Database error: " + JSON.stringify(o), { status: 500, headers: cors });
  if (!o.length) return new Response("not the owner (no row in app_owner for this login)", { status: 403, headers: cors });
  const { text } = await req.json();
  const r = await fetch(`https://api.telegram.org/bot${E.get("TG_TOKEN")}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: E.get("TG_CHAT"), text: String(text).slice(0, 500) }) });
  return new Response(r.ok ? "sent" : "Telegram error " + r.status + ": " + (await r.text()).slice(0, 120), { headers: cors });
});
