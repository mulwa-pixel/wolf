import test from "node:test"; import assert from "node:assert/strict";
const sockets = [], wait = ms => new Promise(r => setTimeout(r, ms));
globalThis.WebSocket = class { constructor() { this.readyState = 0; this.sent = []; sockets.push(this); setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 0); }
  send(x) { this.sent.push(JSON.parse(x)); } close() { this.readyState = 3; this.onclose && this.onclose(); } };
const { request, subscribe } = await import("../src/deriv.js");
test("a reply is matched to its request by req_id", async () => {
  const p = request({ ping: 1 }); await wait(5); const ws = sockets[0], sent = ws.sent[0];
  ws.onmessage({ data: JSON.stringify({ echo_req: { req_id: sent.req_id }, msg_type: "ping", pong: 1 }) }); assert.equal((await p).pong, 1);
});
test("subscriptions are re-sent on the new socket after a reconnect", async () => {
  const got = []; subscribe({ ticks: "R_10", subscribe: 1 }, m => got.push(m)); await wait(5);
  const first = sockets[sockets.length - 1]; first.close(); await wait(1200);
  const second = sockets[sockets.length - 1]; assert.notEqual(second, first); assert.ok(second.sent.some(s => s.ticks === "R_10"));
});
