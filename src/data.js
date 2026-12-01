// Deriv public market-data gateway (no login needed for charts). Sequential requests + automatic retries.
const URL = "wss://api.derivws.com/trading/v1/options/ws/public";
const REQ = [[60, 5000], [300, 5000], [900, 3000], [3600, 1000]]; // [granularity seconds, candles]

function once(symbol, req) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL), out = {}, q = [...req];
    const timer = setTimeout(() => { ws.close(); reject(new Error("timed out")); }, 30000);
    const next = () => { const [g, n] = q.shift(); ws.send(JSON.stringify({ ticks_history: symbol, adjust_start_time: 1, count: n,
      end: "latest", style: "candles", granularity: g, req_id: g })); };
    ws.onopen = next;
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.error) { clearTimeout(timer); ws.close(); return reject(new Error(m.error.message)); }
      if (m.msg_type === "candles") {
        out[m.echo_req.req_id] = m.candles.map(x => ({ time: x.epoch, open: +x.open, high: +x.high, low: +x.low, close: +x.close })).slice(0, -1); // closed candles only
        if (q.length) next(); else { clearTimeout(timer); ws.close(); resolve(out); } } };
    ws.onerror = () => { clearTimeout(timer); reject(new Error("connection failed")); };
  });
}
export async function fetchAll(symbol = "1HZ75V", req = REQ, tries = 3) {
  let err;
  for (let a = 0; a < tries; a++) {
    try { return await once(symbol, req); } catch (e) { err = e; await new Promise(r => setTimeout(r, 1500 * (a + 1))); }
  }
  throw err;
}
