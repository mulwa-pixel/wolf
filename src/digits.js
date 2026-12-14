// Digits: live last-digit analysis (is it random?), a rule engine, and demo trading of digit contracts (Over/Under, Even/Odd) through the Supabase "digits" function.
import { request, subscribe } from "./deriv.js";
import { callFn } from "./cloud.js";
import { addSection } from "./ui.js";
const s = addSection("g", "Digits", `<div class="card"><h3>Digits (demo)</h3>
 <div class="row"><span>Contract</span><select id="dkind"><option value="OU">Over / Under</option><option value="EO">Even / Odd</option></select></div>
 <div class="row"><span>Rule</span><select id="dmode"><option value="rev">Reversion: bet against a run</option><option value="mom">Momentum: bet with a run</option></select></div>
 <div class="row"><span>Run length K / barrier</span><span><input id="dk" type="number" value="3" min="1" max="10" style="width:56px"> <input id="db" type="number" value="4" min="0" max="8" style="width:56px"></span></div>
 <div class="row"><span>Stake / max trades / loss cap</span><span><input id="dstk" type="number" value="1" min="1" max="2" style="width:50px"> <input id="dmax" type="number" value="20" style="width:56px"> <input id="dcap" type="number" value="5" style="width:50px"></span></div>
 <button id="dauto" class="pri">Start auto-trading (demo)</button> <span id="dnote" class="m"></span></div>
 <div class="card"><h3>Live digits</h3><div id="dchips"></div><div id="dsig" class="row"></div><div id="dstat"></div></div>
 <div class="card"><h3>Frequency (last 2,000 ticks)</h3><div id="dbars"></div></div>
 <div class="card"><h3>Session</h3><div id="dpl" class="row"></div><div id="dlog"></div></div>`);
if (s) { try { init(); } catch (e) { s.insertAdjacentHTML("afterbegin", `<p class="n">Digits error: ${e.message}</p>`); console.error(e); } }
function init() {
  const NOEL = new Proxy({}, { get: (t, k) => k === "value" ? "" : k === "checked" ? false : () => NOEL, set: () => true });
  const $ = id => document.getElementById(id) || (console.warn("Digits: missing #" + id), NOEL), tr = []; let digs = [], unsub = null, sym = null, pip = 2, run = false, busy = false, lastT = 0; const sess = { n: 0, pl: 0 };
  const dig = p => +Number(p).toFixed(pip).slice(-1), K = () => +$("dk").value || 3, B = () => +$("db").value || 0;
  function ruleAt(a, i) { const k = K(), b = B(), last = a.slice(i - k, i); if (i < k) return null; const rev = $("dmode").value === "rev";
    if ($("dkind").value === "EO") { const ev = last.every(x => x % 2 === 0), od = last.every(x => x % 2 === 1); if (!ev && !od) return null; const even = rev ? od : ev;
      return { type: even ? "DIGITEVEN" : "DIGITODD", label: even ? "EVEN" : "ODD", p: 0.5, win: x => (x % 2 === 0) === even }; }
    const lo = last.every(x => x <= b), hi = last.every(x => x > b); if (!lo && !hi) return null; const over = rev ? lo : hi;
    return over ? { type: "DIGITOVER", barrier: b, label: "OVER " + b, p: (9 - b) / 10, win: x => x > b } : { type: "DIGITUNDER", barrier: b + 1, label: "UNDER " + (b + 1), p: (b + 1) / 10, win: x => x <= b }; }
  async function load() { sym = $("sym").value; unsub && unsub(); digs = [];
    try { const m = await request({ ticks_history: sym, end: "latest", count: 2000, style: "ticks" }, 60000); pip = m.pip_size ?? 2; digs = m.history.prices.map(dig); } catch (_) {}
    unsub = subscribe({ ticks: sym, subscribe: 1 }, t => { if (t.msg_type !== "tick") return; digs.push(dig(t.tick.quote)); if (digs.length > 3000) digs.shift(); tick(); }); render(); }
  function render() {
    const n = digs.length, cnt = Array(10).fill(0); digs.slice(-2000).forEach(x => cnt[x]++); const m = Math.min(n, 2000) || 1, chi = cnt.reduce((a, c) => a + (c - m / 10) ** 2 / (m / 10), 0), mx = Math.max(...cnt), mn = Math.min(...cnt), b = B();
    $("dchips").innerHTML = digs.slice(-24).map(x => `<span class="dchip ${x > b ? "hi" : "lo"}">${x}</span>`).join("");
    const sg = ruleAt(digs, n); $("dsig").innerHTML = `<span>Rule signal now</span><b class="${sg ? "y" : "m"}">${sg ? sg.label : "waiting"}</b>`;
    let bets = 0, hits = 0, exp = 0, vr = 0; for (let i = K(); i < n; i++) { const r = ruleAt(digs, i); if (!r) continue; bets++; hits += r.win(digs[i]); exp += r.p; vr += r.p * (1 - r.p); }
    const z = vr ? (hits - exp) / Math.sqrt(vr) : 0;
    $("dstat").innerHTML = `<div class="row"><span>Randomness (chi-square, 9 df)</span><span class="${chi < 16.92 ? "y" : "n"}">${chi.toFixed(1)} ${chi < 16.92 ? "consistent with random" : "unusual"}</span></div>`
      + `<div class="row"><span>Rule on history: bets / hit / chance</span><span>${bets} / ${bets ? (100 * hits / bets).toFixed(1) : "-"}% / ${bets ? (100 * exp / bets).toFixed(1) : "-"}%</span></div>`
      + `<div class="row"><span>z-score (beyond ±2 = unusual)</span><span class="${Math.abs(z) > 2 ? "n" : "y"}">${z.toFixed(2)}</span></div>`;
    $("dbars").innerHTML = cnt.map((c, i) => `<div class="dbar ${c === mx ? "top" : c === mn ? "bot" : ""}"><span>${i}</span><i style="width:${(c / m) * 800}%"></i><span>${(100 * c / m).toFixed(1)}% (${((c / m - 0.1) * 100).toFixed(1)})</span></div>`).join("");
    $("dpl").innerHTML = `<span>Trades ${sess.n} · session P/L</span><b class="${sess.pl >= 0 ? "y" : "n"}">${sess.pl >= 0 ? "+" : ""}${sess.pl.toFixed(2)}</b>`;
    $("dlog").innerHTML = tr.slice(0, 12).map(t => `<div class="row"><span>#${t.id} ${t.label} $${t.stake}</span><span class="${t.profit == null ? "m" : t.profit >= 0 ? "y" : "n"}">${t.profit == null ? "open" : (t.profit >= 0 ? "+" : "") + t.profit.toFixed(2)}</span></div>`).join("") || '<p class="m">No digit trades yet.</p>';
  }
  async function settle(t, k = 0) { try { const r = await callFn("digits", { mode: "status", contract_id: t.id }); if (r.sold) { t.profit = +r.profit; sess.pl += t.profit; render(); return; } } catch (_) {} if (k < 8) setTimeout(() => settle(t, k + 1), 2500); }
  async function place(sg) { busy = true; lastT = Date.now();
    try { const r = await callFn("digits", { mode: "buy", symbol: sym, type: sg.type, barrier: sg.barrier, stake: +$("dstk").value || 1 }); const t = { id: r.contract_id, label: sg.label, stake: r.stake, profit: null };
      tr.unshift(t); sess.n++; setTimeout(() => settle(t), 3500); } catch (e) { $("dnote").textContent = e.message; if (/limit|log|owner/i.test(e.message)) stop(); } finally { busy = false; } }
  function stop() { run = false; $("dauto").textContent = "Start auto-trading (demo)"; }
  function tick() { render(); if (!run || busy || Date.now() - lastT < 4000) return;
    if (sess.n >= (+$("dmax").value || 20) || sess.pl <= -(+$("dcap").value || 5)) { $("dnote").textContent = "Stopped: session limit reached."; stop(); return; }
    const sg = ruleAt(digs, digs.length); if (sg) place(sg); }
  $("dauto").onclick = () => { if (run) return stop(); run = true; sess.n = 0; sess.pl = 0; $("dnote").textContent = ""; $("dauto").textContent = "Stop auto-trading"; };
  ["dkind", "dmode", "dk", "db"].forEach(id => $(id).addEventListener("change", render)); $("sym").addEventListener("change", load); load().catch(e => { $("dnote").textContent = "Load failed: " + e.message; });
}
