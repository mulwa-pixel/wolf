import { createChart } from "lightweight-charts";
import { fetchAll, fetchDeep } from "./data.js";
import { initBot, trade } from "./bot.js";
import { signals, login, logout, user, push, pull, getPaused, setPaused } from "./cloud.js";
import { prepare2, backtest2, STRATS } from "./strategies2.js";
import { ALL, TOT, check } from "./hound.js";
import { donchian, macd } from "./indicators.js";
import { CFG, prepare, evaluate, backtest } from "./strategy.js";

const $ = id => document.getElementById(id);
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const sv = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const sym = () => $("sym").value;
$("sym").innerHTML = ALL.map(([s, n]) => `<option value="${s}">${n}</option>`).join(""); $("sym").value = "1HZ75V";
Object.assign(CFG, ls("cfg", {}));

const th = { autoSize: true, layout: { background: { color: "#0f1419" }, textColor: "#d1d4dc" },
  grid: { vertLines: { color: "#1c2530" }, horzLines: { color: "#1c2530" } },
  timeScale: { timeVisible: true, borderColor: "#33404f" }, rightPriceScale: { borderColor: "#33404f" } };
const main = createChart($("main"), th), rs = createChart($("rsi"), th);
const cs = main.addCandlestickSeries();
const l10 = main.addLineSeries({ color: "#f0b90b", lineWidth: 1, priceLineVisible: false });
const l20 = main.addLineSeries({ color: "#3b9cff", lineWidth: 2, priceLineVisible: false });
const dOpt = { color: "#ff9800", lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false };
const dU = main.addLineSeries(dOpt), dL = main.addLineSeries(dOpt);
const bO = { color: "#b57bff", lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, bU = main.addLineSeries(bO), bM = main.addLineSeries({ ...bO, lineStyle: 2 }), bL = main.addLineSeries(bO);
const mc = createChart($("macd"), th), mh = mc.addHistogramSeries({ priceLineVisible: false }),
  ml = mc.addLineSeries({ color: "#4da3ff", lineWidth: 1, priceLineVisible: false }), ms = mc.addLineSeries({ color: "#ff9800", lineWidth: 1, priceLineVisible: false });
function bands(c, p = 20, k = 2) { const cl = c.map(x => x.close), mid = [], up = [], lo = [];
  for (let i = 0; i < cl.length; i++) { if (i < p - 1) { mid.push(NaN); up.push(NaN); lo.push(NaN); continue; }
    const s = cl.slice(i - p + 1, i + 1), mu = s.reduce((a, b) => a + b, 0) / p, sd = Math.sqrt(s.reduce((a, b) => a + (b - mu) ** 2, 0) / p); mid.push(mu); up.push(mu + k * sd); lo.push(mu - k * sd); }
  return { mid, up, lo }; }
const rl = rs.addLineSeries({ color: "#e0e0e0", priceLineVisible: false });
[70, 50, 30].forEach(p => rl.createPriceLine({ price: p, color: "#556", lineStyle: 2, lineWidth: 1 }));
let busy = false, first = true, liveC = null, liveWs = null;
const sync = (a, b) => a.timeScale().subscribeVisibleLogicalRangeChange(r => {
  if (busy || !r) return; busy = true; b.timeScale().setVisibleLogicalRange(r); busy = false; });
sync(main, rs); sync(rs, main); sync(main, mc); sync(mc, main);
const line = (c, v) => c.map((x, i) => isNaN(v[i]) ? null : { time: x.time, value: v[i] }).filter(Boolean);

// ---- themes, overlay toggles, tabs ----
const THEMES = { mt5: { bg: "#1b1b1d", tx: "#c8c8c8", gr: "#262629" }, dark: { bg: "#0e1626", tx: "#c9d4e5", gr: "#162033" }, light: { bg: "#ffffff", tx: "#1f2937", gr: "#e5e7eb" }, terminal: { bg: "#07120d", tx: "#8dffc0", gr: "#0e1f17" } };
function applyTheme() { const n = $("theme").value; sv("theme", n); document.documentElement.dataset.theme = n; const T = THEMES[n];
  const o = { layout: { background: { color: T.bg }, textColor: T.tx }, grid: { vertLines: { color: T.gr }, horzLines: { color: T.gr } } }; main.applyOptions(o); rs.applyOptions(o); mc.applyOptions(o); }
$("theme").value = ls("theme", "mt5"); $("theme").onchange = applyTheme; applyTheme();
const tgl = ls("tgl", [true, false, false, true]), IDS = ["tE", "tD", "tB", "tM"]; IDS.forEach((id, i) => $(id).checked = !!tgl[i]);
const vis = () => { [l10, l20].forEach(s => s.applyOptions({ visible: $("tE").checked })); [dU, dL].forEach(s => s.applyOptions({ visible: $("tD").checked }));
  [bU, bM, bL].forEach(s => s.applyOptions({ visible: $("tB").checked })); $("macdc").hidden = !$("tM").checked; sv("tgl", IDS.map(id => $(id).checked)); };
IDS.forEach(id => $(id).onchange = vis); vis();
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => {
  document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("on", x === b));
  document.querySelectorAll(".tab").forEach(t => t.hidden = t.dataset.t !== b.dataset.t); });
// ---- timezone ----
$("tz").value = ls("tz", "Africa/Nairobi");
function applyTZ() {
  const z = $("tz").value; sv("tz", z);
  const f = (t, o) => new Intl.DateTimeFormat("en-GB", { timeZone: z, ...o }).format(new Date(t * 1000));
  const o = { localization: { timeFormatter: t => f(t, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) },
    timeScale: { tickMarkFormatter: t => f(t, { hour: "2-digit", minute: "2-digit" }) } };
  main.applyOptions(o); rs.applyOptions(o);
}
$("tz").onchange = applyTZ; applyTZ();

// ---- drawn support/resistance (click chart to add) ----
let lines = [];
const drawSR = () => { lines.forEach(l => cs.removePriceLine(l));
  lines = ls("sr_" + sym(), []).map(p => cs.createPriceLine({ price: p, color: "#ff9800", lineWidth: 1, axisLabelVisible: true, title: "S/R" })); };
main.subscribeClick(p => { if (!p.point) return; const pr = cs.coordinateToPrice(p.point.y); if (pr == null) return;
  sv("sr_" + sym(), [...ls("sr_" + sym(), []), +pr.toFixed(2)]); drawSR(); });
$("clr").onclick = () => { sv("sr_" + sym(), []); drawSR(); };

// ---- settings ----
const FIELDS = [["adxMin", "ADX minimum"], ["touchATR", "EMA touch ×ATR"], ["bodyATR", "Max body ×ATR"], ["distATR", "Max distance ×ATR"],
  ["room", "Room ×ATR(15M)"], ["zoneW", "Zone width ×ATR"], ["win", "Trigger window (candles)"], ["K", "Swing size (candles)"],
  ["maxTrades", "Trades per day"], ["maxLoss", "Loss stop per day"]];
$("sf").innerHTML = FIELDS.map(([k, l]) => `<div class="row"><span>${l}</span><input id="f_${k}" type="number" step="any" value="${CFG[k]}"></div>`).join("");
$("ap").onclick = () => { FIELDS.forEach(([k]) => CFG[k] = +$("f_" + k).value);
  sv("cfg", Object.fromEntries(FIELDS.map(([k]) => [k, CFG[k]]))); run(); };
$("rst").onclick = () => { localStorage.removeItem("cfg"); location.reload(); };

// ---- Telegram ----
$("tok").value = ls("tok", ""); $("chat").value = ls("chat", "");
$("tok").onchange = () => sv("tok", $("tok").value.trim()); $("chat").onchange = () => sv("chat", $("chat").value.trim());
async function tg(text) {
  const t = ls("tok", ""), c = ls("chat", ""); if (!t || !c) return;
  try { await fetch(`https://api.telegram.org/bot${t}/sendMessage`, { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: c, text }) }); } catch (_) {}
}
$("tgt").onclick = () => tg("Test alert from Deriv V3 Analyzer");

// ---- journal (saved in this browser) ----
let J = ls("j3", []);
function journal(r, c) {
  const i = c.length - 1;
  if (r && r.signal && !J.some(x => x.t === c[i].time && x.s === sym())) {
    J.push({ t: c[i].time, s: sym(), d: r.dir, e: c[i].close, res: null });
    if (ls("bauto", false)) { const day = Math.floor(c[i].time / 86400), td = J.filter(x => x.b && Math.floor(x.t / 86400) === day);
      if (td.length < CFG.maxTrades && td.filter(x => x.res === "L").length < CFG.maxLoss) { J[J.length - 1].b = true; trade(r.dir); } }
    tg(`${r.dir > 0 ? "RISE" : "FALL"} signal ${sym()} @ ${c[i].close}. Check payout/expiry/limits, then trade manually (demo).`);
  }
  J.forEach(x => { if (x.res || x.s !== sym()) return; const k = c.findIndex(q => q.time === x.t);
    if (k >= 0 && k + CFG.exp < c.length) { const o = c[k + CFG.exp].close; x.res = (x.d > 0 ? o > x.e : o < x.e) ? "W" : "L"; } });
  sv("j3", J);
  $("jr").innerHTML = J.slice(-10).reverse().map(x => `<div class="row"><span>${new Date(x.t * 1000).toISOString().slice(5, 16)} ${x.s} ${x.d > 0 ? "Rise" : "Fall"}</span><span>${x.res || "…"}</span></div>`).join("") || '<p class="m">No live signals yet. Keep the page open.</p>';
}
$("csv").onclick = () => { const t = "time_utc,symbol,direction,entry,result\n" + J.map(x =>
  [new Date(x.t * 1000).toISOString(), x.s, x.d > 0 ? "Rise" : "Fall", x.e, x.res || ""].join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([t], { type: "text/csv" })); a.download = "journal.csv"; a.click(); };

// ---- inbox (signals saved by the cloud scanner) ----
let seen = ls("seen", 0), lastT = 0, firstInbox = true;
async function cloud() {
  try { const a = await signals();
    if (!Array.isArray(a)) { $("cj").textContent = "Error: " + (a.message || "cannot read signals"); return; }
    lastT = a.length ? +a[0].t : 0; const n = a.filter(x => +x.t > seen).length;
    $("ib").textContent = n ? `(${n} new)` : "";
    $("cj").innerHTML = a.map(x => `<div class="row"><span>${+x.t > seen ? "● " : ""}${new Date(x.t * 1000).toISOString().slice(5, 16)} ${x.strategy || "V3"} ${x.symbol} ${x.dir > 0 ? "Rise" : "Fall"}</span><span class="badge ${x.res}">${x.res || "…"}</span></div>`).join("") || "No signals yet";
    if (!firstInbox && n && "Notification" in window && Notification.permission === "granted") new Notification("V3 signal", { body: `${a[0].symbol} ${a[0].dir > 0 ? "Rise" : "Fall"}` });
    firstInbox = false; perf(); pz(); mstats();
  } catch (e) { $("cj").textContent = "Error: " + e.message; }
}
async function perf() {
  try { const a = (await signals(500)).filter(x => (x.strategy || "V3") === $("strat").value && (x.res === "W" || x.res === "L")).sort((x, y) => x.t - y.t), pay = +ls("pay", 0.85);
    let bal = 0, peak = 0, dd = 0, st = 0, mxs = 0, w = 0; const pts = [0];
    a.forEach(x => { if (x.res === "W") { w++; bal += pay; st = 0; } else { bal -= 1; st++; mxs = Math.max(mxs, st); } peak = Math.max(peak, bal); dd = Math.max(dd, peak - bal); pts.push(bal); });
    const lo = Math.min(...pts), hi = Math.max(...pts), sx = i => i / (pts.length - 1 || 1) * 320, sy = v => 75 - (v - lo) / ((hi - lo) || 1) * 70;
    $("pf").innerHTML = `<svg viewBox="0 0 320 80" width="100%"><path d="${pts.map((v, i) => (i ? "L" : "M") + sx(i).toFixed(1) + "," + sy(v).toFixed(1)).join(" ")}" fill="none" stroke="#26a69a" stroke-width="2"/></svg>`
      + [["Resolved signals", a.length], ["Win rate", a.length ? (100 * w / a.length).toFixed(1) + "%" : "-"], ["Paper balance", bal.toFixed(2) + " stakes"], ["Max drawdown", dd.toFixed(2) + " stakes"], ["Longest loss streak", mxs]]
        .map(([k, v]) => `<div class="row"><span>${k}</span><span>${v}</span></div>`).join("");
  } catch (e) { $("pf").textContent = "Error: " + e.message; }
}
async function pz() { try { const p = await getPaused(); $("pzs").textContent = p ? "PAUSED" : "running"; $("pz").textContent = p ? "Resume cloud alerts" : "Pause cloud alerts"; $("pz").dataset.p = p ? "1" : "0"; } catch (_) {} }
$("pz").onclick = async () => { try { await setPaused($("pz").dataset.p !== "1"); } catch (e) { $("pzs").textContent = e.message; } pz(); };
$("mark").onclick = () => { seen = lastT; sv("seen", seen); cloud(); };
$("pop").onclick = () => "Notification" in window && Notification.requestPermission();
setInterval(cloud, 30000);

// ---- account + sync ----
const who = () => { $("acs").textContent = user() ? "Signed in: " + user().email : "Not signed in (data stays on this device)"; };
async function doAuth(signup) {
  try { await login($("em").value.trim(), $("pw").value, signup); const had = await pull(); if (!had) await push(); if (had) location.reload(); who(); }
  catch (e) { $("acs").textContent = e.message; }
}
$("lg").onclick = () => doAuth(false); $("su").onclick = () => doAuth(true);
$("lo").onclick = () => { logout(); who(); };
who(); setInterval(() => user() && push(), 60000);

// ---- market watch (live prices, several indices) ----
const WATCH = ALL;
const px = {}, p0 = {}; let wWs;
function drawWatch() {
  $("mw").innerHTML = WATCH.map(([s, n]) => { const p = px[s], d = p ? (p - p0[s]) / p0[s] * 100 : 0;
    return `<div class="row" data-s="${s}" style="cursor:pointer"><span>${n}</span><span class="${d >= 0 ? "y" : "n"}">${p ? p.toFixed(2) : "…"} ${d >= 0 ? "▲" : "▼"}${Math.abs(d).toFixed(2)}%</span></div>`; }).join("");
}
function watch() {
  const ws = wWs = new WebSocket("wss://api.derivws.com/trading/v1/options/ws/public");
  ws.onopen = () => WATCH.forEach(([s]) => ws.send(JSON.stringify({ ticks: s, subscribe: 1 })));
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.msg_type !== "tick") return;
    const t = m.tick, s = t.symbol || t.underlying_symbol; px[s] = +t.quote; if (!(s in p0)) p0[s] = +t.quote; drawWatch(); };
  ws.onclose = () => setTimeout(watch, 3000);
}
$("mw").onclick = e => { const r = e.target.closest("[data-s]"); if (r) { $("sym").value = r.dataset.s; $("sym").onchange(); } };
drawWatch(); watch();

// ---- internet awareness + installable app ----
addEventListener("online", () => run());
addEventListener("offline", () => { $("st").textContent = "offline – resumes when internet returns"; });
if ("serviceWorker" in navigator && import.meta.env.PROD) navigator.serviceWorker.register("/sw.js");

// ---- main run ----
let runBusy = false;
async function run() {
  if (runBusy) return; runBusy = true;
  $("st").textContent = "loading…";
  try {
    const D = await fetchAll(sym()), P = prepare(D), c = P.M5.c, S = $("strat").value, P2 = S === "V3" ? null : prepare2(D);
    cs.setData(c); if (liveC && liveC.time > c[c.length - 1].time) cs.update(liveC);
    l10.setData(line(c, P.M5.e10)); l20.setData(line(c, P.M5.e20)); const dn = donchian(c, 20); dU.setData(line(c, dn.up)); dL.setData(line(c, dn.lo));
    const bb = bands(c); bU.setData(line(c, bb.up)); bM.setData(line(c, bb.mid)); bL.setData(line(c, bb.lo));
    const mm = macd(c.map(x => x.close)); mh.setData(c.map((x, i) => ({ time: x.time, value: mm.h[i], color: mm.h[i] >= 0 ? "#2ebd85" : "#f6465d" }))); ml.setData(line(c, mm.m)); ms.setData(line(c, mm.s));
    const L = c.length - 1, adx = P.M15.adx[P.i15[L]], a5 = P.M5.atr, av = a5.slice(-100).reduce((x, y) => x + y, 0) / 100, vr = a5[L] / av;
    $("msx").innerHTML = [["Trend strength (ADX 15M)", isNaN(adx) ? "-" : adx.toFixed(1) + (adx >= 25 ? " Trending" : adx < 18 ? " Ranging" : " Mixed")],
      ["Volatility (ATR 5M vs avg)", vr.toFixed(2) + "x " + (vr > 1.3 ? "expanding" : vr < 0.8 ? "quiet" : "normal")], ["RSI 5M", P.M5.rsi[L].toFixed(1)]].map(([k, v]) => `<div class="row"><span>${k}</span><span>${v}</span></div>`).join(""); rl.setData(line(c, P.M5.rsi));
    const bt = S === "V3" ? backtest(P, +ls("pay", 0.85)) : backtest2(P2, STRATS[S], +ls("pay", 0.85));
    cs.setMarkers(bt.tr.map(t => ({ time: S === "V3" ? t.time : t.time - t.time % 300, position: t.dir > 0 ? "belowBar" : "aboveBar",
      shape: t.dir > 0 ? "arrowUp" : "arrowDown", text: t.pending ? "…" : t.win ? "W" : "L",
      color: t.pending ? "#aaa" : t.win ? "#26a69a" : "#ef5350" })));
    const r = S === "V3" ? evaluate(P, c.length - 1) : STRATS[S].evaluate(P2, P2.M1.c.length - 1); if (S === "V3") journal(r, c);
    $("chk").innerHTML = r ? r.checks.map(k => `<div class="row"><span>${k.label}</span>
      <span class="${k.ok === null ? "m" : k.ok ? "y" : "n"}">${k.ok === null ? "—" : k.ok ? "YES" : "NO"} ${k.val}</span></div>`).join("")
      + `<div class="row"><b>Signal now</b><b class="${r.signal ? "y" : "m"}">${r.signal ? (r.dir > 0 ? "RISE" : "FALL") : "none"}</b></div>` : "Not enough data";
    const f = x => (x * 100).toFixed(1) + "%";
    $("stats").innerHTML = `<div class="row"><span>Payout (net per 1)</span><input id="pay" type="number" step="0.01" value="${ls("pay", 0.85)}"></div>`
      + [["Trades", bt.N], ["Wins", bt.w], ["Win rate", f(bt.wr)], ["Break-even", f(bt.be)],
      ["Expectancy / trade", bt.exp.toFixed(3) + " stakes"], ["Net", bt.net.toFixed(2) + " stakes"], ["Max losing streak", bt.mx]]
      .map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join("")
      + `<p class="m">${S === "V3" ? "" : "1M history is only ~3.5 days, so expect very few trades. Journal/alerts are V3-only for now. "}Under ~100 trades proves nothing. Chart times: ${$("tz").value}.</p>`;
    $("pay").onchange = () => { sv("pay", +$("pay").value || 0.85); run(); };
    if (first) { first = false; main.timeScale().setVisibleLogicalRange({ from: c.length - 150, to: c.length + 5 }); }
    cloud(); $("st").textContent = "updated " + new Date().toLocaleTimeString();
  } catch (e) { $("st").textContent = "Error: " + e.message + " – retrying…"; setTimeout(run, 8000); } finally { runBusy = false; }
}

// ---- live forming candle; a new 5M candle triggers a full re-check ----
function live() {
  const ws = liveWs = new WebSocket("wss://api.derivws.com/trading/v1/options/ws/public");
  ws.onopen = () => ws.send(JSON.stringify({ ticks_history: sym(), end: "latest", count: 1, style: "candles", granularity: 300, subscribe: 1 }));
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.msg_type !== "ohlc") return;
    const o = m.ohlc, k = { time: +o.open_time, open: +o.open, high: +o.high, low: +o.low, close: +o.close };
    const nb = liveC && k.time !== liveC.time; liveC = k; try { cs.update(k); } catch (_) {} if (nb) run(); };
  ws.onclose = () => { if (ws === liveWs) setTimeout(live, 3000); };
}
$("sym").onchange = () => { liveWs && liveWs.close(); liveWs = null; liveC = null; first = true; drawSR(); run().then(live); };
initBot(sym); $("strat").value = ls("strat", "V3"); $("strat").onchange = () => { sv("strat", $("strat").value); run(); };
$("go").onclick = run; drawSR(); run().then(live); setInterval(run, 300000);

// ---- coming back to the tab: reconnect everything (browsers freeze sockets in background tabs) ----
document.addEventListener("visibilitychange", () => { if (document.hidden) return;
  wWs && wWs.close(); liveWs && liveWs.close(); run(); cloud(); });

// ---- the Hound ----
let hunting = false; const seenSig = new Set(), sleep = ms => new Promise(r => setTimeout(r, ms));
function alertHound(name, s, dir) {
  const msg = `Hound: ${s} ${dir > 0 ? "RISE" : "FALL"} on ${name}`;
  try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(); o.connect(a.destination); o.frequency.value = 880; o.start(); o.stop(a.currentTime + 0.25); } catch (_) {}
  if ("Notification" in window && Notification.permission === "granted") new Notification("Hound", { body: msg });
  tg(msg);
}
function renderHound(rows, bad) {
  rows.sort((a, b) => (b.sig - a.sig) || (b.ok / b.tot - a.ok / a.tot));
  $("hr").innerHTML = rows.slice(0, 14).map(r => `<div class="row" style="${r.sig ? "background:color-mix(in srgb,var(--up) 16%,transparent);" : ""}"><span>${r.sig ? "🔔 " : ""}${r.name} · ${r.s}</span>
    <span class="${r.sig ? "y" : "m"}">${r.sig ? (r.dir > 0 ? "RISE" : "FALL") : r.ok + "/" + r.tot + (r.dir ? (r.dir > 0 ? " ▲" : " ▼") : "")}</span></div>`).join("")
    + (bad.length ? `<p class="m">No data: ${bad.join(", ")}</p>` : "");
}
async function sweep() {
  const want = $("hs").value, rows = [], bad = [];
  for (const [sym, name] of ALL) {
    if (!hunting) return; $("hst").textContent = "Sniffing " + name + "…";
    try { const { res, t } = await check(sym);
      for (const s of Object.keys(res)) { const r = res[s]; if (!r || (want !== "ALL" && want !== s)) continue;
        rows.push({ name, s, dir: r.dir, sig: r.signal, ok: r.checks.filter(x => x.ok === true).length, tot: TOT[s] });
        if (r.signal && !seenSig.has(sym + s + t[s])) { seenSig.add(sym + s + t[s]); alertHound(name, s, r.dir); } }
    } catch (e) { bad.push(name); }
    renderHound(rows, bad); await sleep(300);
  }
}
$("hgo").onclick = async () => {
  if (hunting) { hunting = false; $("hgo").textContent = "Start hunting"; $("hst").textContent = "Resting"; return; }
  hunting = true; $("hgo").textContent = "Stop hunting";
  while (hunting) { await sweep(); for (let i = 60; i > 0 && hunting; i--) { $("hst").textContent = `Resting ${i}s, then sweeping again…`; await sleep(1000); } }
};

// ---- per-market stats from cloud signals ----
async function mstats() {
  try { const a = await signals(3000), pay = +ls("pay", 0.85), g = {};
    a.filter(x => x.res === "W" || x.res === "L").forEach(x => { const k = x.symbol + " · " + (x.strategy || "V3"); g[k] ??= { w: 0, l: 0 }; g[k][x.res === "W" ? "w" : "l"]++; });
    const rows = Object.entries(g).map(([k, v]) => ({ k, n: v.w + v.l, wr: v.w / (v.w + v.l) })).sort((p, q) => q.n - p.n);
    $("ms2").innerHTML = rows.map(r => `<div class="row"><span>${r.k}</span><span class="${r.n < 30 ? "m" : r.wr * (1 + pay) - 1 > 0 ? "y" : "n"}">${r.n} · ${(r.wr * 100).toFixed(0)}% · ${(r.wr * pay - (1 - r.wr)).toFixed(2)}${r.n < 30 ? " (too few)" : ""}</span></div>`).join("")
      + (rows.length ? `<p class="m">Columns: trades · win rate · expectancy per stake. Grey = under 30 trades, not meaningful. Break-even ${(100 / (1 + pay)).toFixed(1)}%.</p>` : "No resolved signals yet.");
  } catch (e) { $("ms2").textContent = "Error: " + e.message; }
}
// ---- deep backtest, week by week ----
$("dgo").onclick = async () => {
  const S = $("dst").value, days = +$("dd").value, pay = +ls("pay", 0.85), o = $("dr");
  try { o.textContent = "Downloading history…";
    const D = await fetchDeep(sym(), days, S === "V3" ? [300, 900, 3600] : [60, 300, 900, 3600], (g, n, t) => { o.textContent = `Downloading ${g / 60}m candles ${Math.min(100, Math.round(n / t * 100))}%…`; });
    o.textContent = "Testing the rules…"; await sleep(30);
    const bt = S === "V3" ? backtest(prepare(D), pay) : backtest2(prepare2(D), STRATS[S], pay), wk = {};
    bt.tr.filter(t => !t.pending).forEach(t => { const k = Math.floor(t.time / 604800); wk[k] ??= { n: 0, w: 0 }; wk[k].n++; if (t.win) wk[k].w++; });
    const f = x => (x * 100).toFixed(1) + "%";
    o.innerHTML = Object.entries(wk).map(([k, v]) => `<div class="row"><span>Week of ${new Date(k * 604800000).toISOString().slice(0, 10)}</span><span>${v.n} trades · ${f(v.w / v.n)}</span></div>`).join("")
      + `<div class="row"><b>Total ${sym()} ${S}</b><b>${bt.N} trades · ${f(bt.wr)}</b></div><div class="row"><span>Break-even / expectancy</span><span>${f(bt.be)} / ${bt.exp.toFixed(3)}</span></div><div class="row"><span>Longest losing streak</span><span>${bt.mx}</span></div>`
      + `<p class="m">${bt.N < 100 ? "Under 100 trades: not enough to judge. " : ""}This is a test on past data, not a promise.</p>`;
  } catch (e) { o.textContent = "Error: " + e.message; }
};
// ---- status bar ----
setInterval(() => { $("sb1").textContent = navigator.onLine ? "● Connected" : "○ Offline"; $("sb2").textContent = sym() + " · " + $("strat").value; $("clk").textContent = new Date().toISOString().slice(0, 19).replace("T", " ") + " UTC"; }, 1000);
