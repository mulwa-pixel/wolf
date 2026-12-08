// ONE managed connection to Deriv's public market-data gateway, shared by charts, market watch, Hound and the Lab.
// Replies are matched by req_id, subscriptions survive reconnects, and reconnecting uses a bounded back-off.
const URL = "wss://api.derivws.com/trading/v1/options/ws/public";
let ws = null, open = null, rid = 0, tries = 0;
const pending = new Map(), subs = new Map();
export const state = { status: "closed", lastMsg: 0, reconnects: 0 };

function connect() {
  if (open) return open;
  open = new Promise((resolve, reject) => {
    const w = ws = new WebSocket(URL);
    w.onopen = () => { state.status = "open"; tries = 0; subs.forEach(s => w.send(JSON.stringify({ ...s.msg, req_id: s.id }))); resolve(w); }; // re-subscribe after any reconnect
    w.onmessage = e => {
      state.lastMsg = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; }
      const id = m.echo_req && m.echo_req.req_id, p = pending.get(id), s = subs.get(id);
      if (p) { pending.delete(id); clearTimeout(p.t); m.error ? p.rej(new Error(m.error.message)) : p.res(m); }
      else if (s) { if (m.subscription && m.subscription.id) s.sid = m.subscription.id; if (!m.error) s.cb(m); }
    };
    w.onclose = () => {
      if (ws !== w) return; state.status = "closed"; open = null;
      pending.forEach(p => { clearTimeout(p.t); p.rej(new Error("connection lost")); }); pending.clear();
      if (subs.size) setTimeout(() => { state.reconnects++; connect().catch(() => {}); }, Math.min(30000, 1000 * 2 ** tries++));
    };
    w.onerror = () => reject(new Error("connection failed"));
  });
  open.catch(() => { open = null; });
  return open;
}
export async function request(msg, timeout = 30000) {
  const w = await connect(), id = ++rid;
  return new Promise((res, rej) => {
    const t = setTimeout(() => { pending.delete(id); rej(new Error("timed out")); }, timeout);
    pending.set(id, { res, rej, t }); w.send(JSON.stringify({ ...msg, req_id: id }));
  });
}
export function subscribe(msg, cb) {
  const id = ++rid, sub = { msg, cb, id, sid: null }; subs.set(id, sub);
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ ...msg, req_id: id })); else connect().catch(() => {});
  return () => { subs.delete(id); if (sub.sid && ws && ws.readyState === 1) ws.send(JSON.stringify({ forget: sub.sid })); };
}
export const reconnect = () => { if (ws) ws.close(); else connect().catch(() => {}); };
