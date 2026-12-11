// Supabase helpers: login (email+password), settings/journal sync, signal inbox. Uses plain REST, no extra library.
export const DEF = { u: "https://iaicsovyfydrhcdjpujd.supabase.co", k: "sb_publishable_2gossK8LxinqiNYGS1wudw_Z_zl9fxi" }; // publishable key is public by design
const hdr = t => ({ apikey: DEF.k, "Content-Type": "application/json", ...(t ? { Authorization: "Bearer " + t } : {}) });
let sess; try { sess = JSON.parse(localStorage.getItem("sess")); } catch { sess = null; }
export const user = () => sess && sess.user;
const save = () => { if (sess && !sess.expires_at) sess.expires_at = Date.now() / 1000 + sess.expires_in; localStorage.setItem("sess", JSON.stringify(sess)); };
async function auth(path, body) {
  const r = await fetch(`${DEF.u}/auth/v1/${path}`, { method: "POST", headers: hdr(), body: JSON.stringify(body) }), j = await r.json();
  if (!r.ok) throw new Error(j.msg || j.error_description || j.message || "auth failed"); return j;
}
export async function login(email, password, signup) {
  if (signup) { const s = await auth("signup", { email, password });
    if (!s.access_token) throw new Error("Account created. Confirm the email Supabase sent you, then press Log in."); sess = s; }
  else sess = await auth("token?grant_type=password", { email, password });
  save();
}
export function logout() { sess = null; localStorage.removeItem("sess"); }
async function token() {
  if (!sess) return null;
  if (sess.expires_at * 1000 - Date.now() < 60000) {
    try { sess = await auth("token?grant_type=refresh_token", { refresh_token: sess.refresh_token }); save(); } catch { logout(); return null; } }
  return sess.access_token;
}
const syncKey = k => ["cfg", "j3", "tz", "pay", "layout", "lay"].includes(k) || k.startsWith("sr_");
export async function push() {
  const t = await token(); if (!t) return;
  const rows = Object.keys(localStorage).filter(syncKey).map(k => ({ user_id: sess.user.id, key: k, value: JSON.parse(localStorage.getItem(k)), updated: new Date().toISOString() }));
  if (rows.length) await fetch(`${DEF.u}/rest/v1/user_data?on_conflict=user_id,key`, { method: "POST", headers: { ...hdr(t), Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
}
export async function pull() {
  const t = await token(); if (!t) return false;
  const a = await (await fetch(`${DEF.u}/rest/v1/user_data?select=key,value`, { headers: hdr(t) })).json();
  if (!Array.isArray(a)) return false; a.forEach(x => localStorage.setItem(x.key, JSON.stringify(x.value))); return a.length > 0;
}
export const signals = async (n = 20) => (await fetch(`${DEF.u}/rest/v1/signals?order=t.desc&limit=${n}`, { headers: { apikey: DEF.k } })).json();
export async function getPaused() { const a = await (await fetch(`${DEF.u}/rest/v1/controls?key=eq.paused`, { headers: { apikey: DEF.k } })).json(); return Array.isArray(a) && a[0]?.value === "1"; }
export async function setPaused(v) { const t = await token(); if (!t) throw new Error("Log in first");
  const r = await fetch(`${DEF.u}/rest/v1/controls?on_conflict=key`, { method: "POST", headers: { ...hdr(t), Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "paused", value: v ? "1" : "0" }) });
  if (!r.ok) throw new Error("Could not change the switch"); }
export async function setTag(id, tag) {
  const t = await token(); if (!t) throw new Error("Log in (Tools > Account) to tag signals");
  const r = await fetch(`${DEF.u}/rest/v1/signals?id=eq.${id}`, { method: "PATCH", headers: { ...hdr(t), Prefer: "return=minimal" }, body: JSON.stringify({ tag: tag || null }) });
  if (!r.ok) throw new Error("Could not save the tag"); }
export async function notify(text) {
  const t = await token(); if (!t) return "Log in first (Tools > Account)";
  try { const r = await fetch(`${DEF.u}/functions/v1/notify`, { method: "POST", headers: hdr(t), body: JSON.stringify({ text }) }); return await r.text(); } catch (e) { return "Error: " + e.message; }
}
export async function callFn(name, body) {
  const t = await token(); if (!t) throw new Error("Log in first (Tools > Account)");
  const r = await fetch(`${DEF.u}/functions/v1/${name}`, { method: "POST", headers: hdr(t), body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: "bad reply " + r.status })); if (j.error) throw new Error(j.error); return j;
}
export async function dbGet(path) { const t = await token(); return (await fetch(`${DEF.u}/rest/v1/${path}`, { headers: hdr(t) })).json(); }
export async function dbWrite(path, method, body) {
  const t = await token(); if (!t) throw new Error("Log in first (Tools > Account)");
  const r = await fetch(`${DEF.u}/rest/v1/${path}`, { method, headers: { ...hdr(t), Prefer: "return=minimal" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error("Save failed (" + r.status + "). Did you run PART A10?"); }
