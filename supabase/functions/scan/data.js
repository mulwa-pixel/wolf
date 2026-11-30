// Deriv public market-data gateway (no login needed for charts)
const URL = "wss://api.derivws.com/trading/v1/options/ws/public";
const REQ = [[60, 5000], [300, 5000], [900, 3000], [3600, 1000]]; // [granularity seconds, candles]

export function fetchAll(symbol = "1HZ75V", req = REQ) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL), out = {};
    const timer = setTimeout(() => { ws.close(); reject(new Error("timeout")); }, 20000);
    ws.onopen = () => req.forEach(([g, n]) => ws.send(JSON.stringify({
      ticks_history: symbol, adjust_start_time: 1, count: n, end: "latest",
      style: "candles", granularity: g, req_id: g })));
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.error) { clearTimeout(timer); ws.close(); return reject(new Error(m.error.message)); }
      if (m.msg_type === "candles") {
        const c = m.candles.map(x => ({ time: x.epoch, open: +x.open, high: +x.high, low: +x.low, close: +x.close }));
        out[m.echo_req.req_id] = c.slice(0, -1); // drop the still-forming candle: closed candles only
      }
      if (Object.keys(out).length === req.length) { clearTimeout(timer); ws.close(); resolve(out); }
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error("connection failed")); };
  });
}
