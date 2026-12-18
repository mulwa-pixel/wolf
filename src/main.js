import { createChart } from "lightweight-charts";
import "./app.css";
import { feed, setSymbols, onTick } from "./feed.js";
import "./digits.js";
import "./intelligence.js";
import "./dash.js";
import "./desk.js";
import "./dbot.js";
import "./layout.js";
import { fetchAll, fetchDeep } from "./data.js";
import { subscribe, request, state as dstate, reconnect } from "./deriv.js";
import { initBot, trade } from "./bot.js";
import { signals, login, logout, user, push, pull, getPaused, setPaused, setTag, DEF, notify } from "./cloud.js";
import { prepare2, backtest2, STRATS } from "./strategies2.js";
import { ALL, TOT, check } from "./hound.js";
import { metrics } from "./metrics.js";
import { ema, rsi, donchian, macd } from "./indicators.js";
import { CFG, prepare, evaluate, backtest } from "./strategy.js";
import { evaluatePullback1m, payoutGate } from "./pullback-1m.js";

const NOEL = new Proxy({}, { get: (t, k) => k === "classList" ? { toggle() {}, add() {} } : k === "style" || k === "dataset" ? {} : k === "checked" || k === "hidden" ? false : k === "value" ? "" : () => NOEL, set: () => true });
const $ = id => document.getElementById(id) || (console.warn("Missing page element #" + id), NOEL); // a missing element can no longer stop the whole app
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const sv = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const APP_VERSION = "WOLF 1.1", diag = { tick: 0, sbOk: null, sbMs: 0, scan: null, errs: [] };
const sym = () => $("sym").value;
$("sym").innerHTML = ALL.map(([s, n]) => `<option value="${s}">${n}</option>`).join(""); $("sym").value = "1HZ75V";
Object.assign(CFG, ls("cfg", {}));

const th = { autoSize: true, layout: { background: { color: "#0f1419" }, textColor: "#d1d4dc" },
  grid: { vertLines: { color: "#1c2530" }, horzLines: { color: "#1c2530" } },
  timeScale: { timeVisible: true, borderColor: "#33404f" }, rightPriceScale: { borderColor: "#33404f" } };
const main = createChart($("main"), th), rs = createChart($("rsi"), th);
const cs = main.addCandlestickSeries({ upColor: "#26A69A", downColor: "#EF5350", borderUpColor: "#26A69A", borderDownColor: "#EF5350", wickUpColor: "#26A69A", wickDownColor: "#EF5350" });
const l10 = main.addLineSeries({ color: "#f0b90b", lineWidth: 1, priceLineVisible: false });
const l20 = main.addLineSeries({ color: "#3b9cff", lineWidth: 2, priceLineVisible: false });
const dOpt = { color: "#ff9800", lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false };
const dU = main.addLineSeries(dOpt), dL = main.addLineSeries(dOpt);
const lnS = main.addLineSeries({ color: "#d6e2f2", lineWidth: 2, priceLineVisible: false }), arS = main.addAreaSeries({ lineColor: "#26A69A", topColor: "rgba(0,208,132,.3)", bottomColor: "rgba(0,208,132,0)", priceLineVisible: false });
const ik = c => ({ color: c, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }), iT = main.addLineSeries(ik("#ff5252")), iK = main.addLineSeries(ik("#4da3ff")), iA = main.addLineSeries(ik("#2ebd85")), iB = main.addLineSeries(ik("#f6465d"));
const stK = rs.addLineSeries({ color: "#ffd54f", lineWidth: 1, priceLineVisible: false, lastValueVisible: false }), stD = rs.addLineSeries({ color: "#ba68c8", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
const bO = { color: "#b57bff", lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, bU = main.addLineSeries(bO), bM = main.addLineSeries({ ...bO, lineStyle: 2 }), bL = main.addLineSeries(bO);
const mc = createChart($("macd"), th), mh = mc.addHistogramSeries({ priceLineVisible: false }),
  ml = mc.addLineSeries({ color: "#4da3ff", lineWidth: 1, priceLineVisible: false }), ms = mc.addLineSeries({ color: "#ff9800", lineWidth: 1, priceLineVisible: false });
function bands(c, p = 20, k = 2) { const cl = c.map(x => x.close), mid = [], up = [], lo = [];
  for (let i = 0; i < cl.length; i++) { if (i < p - 1) { mid.push(NaN); up.push(NaN); lo.push(NaN); continue; }
    const s = cl.slice(i - p + 1, i + 1), mu = s.reduce((a, b) => a + b, 0) / p, sd = Math.sqrt(s.reduce((a, b) => a + (b - mu) ** 2, 0) / p); mid.push(mu); up.push(mu + k * sd); lo.push(mu - k * sd); }
  return { mid, up, lo }; }
const rl = rs.addLineSeries({ color: "#e0e0e0", priceLineVisible: false });
[70, 50, 30].forEach(p => rl.createPriceLine({ price: p, color: "#556", lineStyle: 2, lineWidth: 1 }));
let busy = false, first = true, liveC = null, liveUnsub = null, lastLen = 0, needFit = true;
// The chart page is hidden until opened, so a range set while hidden is lost: re-apply "last ~150 candles" when it is first shown.
const fitRecent = () => { if (lastLen && document.body.dataset.page === "chart") { main.timeScale().setVisibleLogicalRange({ from: lastLen - 150, to: lastLen + 5 }); needFit = false; } else needFit = true; };
addEventListener("wolf:page", e => { if (e.detail === "chart" && needFit) requestAnimationFrame(() => requestAnimationFrame(fitRecent)); });
const sync = (a, b) => a.timeScale().subscribeVisibleLogicalRangeChange(r => {
  if (busy || !r) return; busy = true; b.timeScale().setVisibleLogicalRange(r); busy = false; });
sync(main, rs); sync(rs, main); sync(main, mc); sync(mc, main);
const line = (c, v) => c.map((x, i) => isNaN(v[i]) ? null : { time: x.time, value: v[i] }).filter(Boolean);

// ---- themes, overlay toggles, tabs ----
const THEMES = { wolf: { bg: "#101D2E", tx: "#d6e2f2", gr: "#16263b" }, mt5: { bg: "#161B22", tx: "#E6EDF3", gr: "#21262D" }, dark: { bg: "#0e1626", tx: "#c9d4e5", gr: "#162033" }, light: { bg: "#ffffff", tx: "#1f2937", gr: "#e5e7eb" }, terminal: { bg: "#07120d", tx: "#8dffc0", gr: "#0e1f17" } };
const mcharts = []; let themeOpts = {}; // every chart on screen follows the theme, including the 2/4-chart grid
function applyTheme() { const n = $("theme").value; sv("theme", n); document.documentElement.dataset.theme = n; const T = THEMES[n];
  const o = { layout: { background: { color: T.bg }, textColor: T.tx }, grid: { vertLines: { color: T.gr }, horzLines: { color: T.gr } } }; themeOpts = o; [main, rs, mc, ...mcharts].forEach(c => c.applyOptions(o)); }
$("theme").value = ls("theme", "wolf"); $("theme").onchange = applyTheme; applyTheme();
const tgl = ls("tgl", [true, false, false, true]), IDS = ["tE", "tD", "tB", "tM", "tI", "tS"]; IDS.forEach((id, i) => $(id).checked = !!tgl[i]);
const vis = () => { [l10, l20].forEach(s => s.applyOptions({ visible: $("tE").checked })); [dU, dL].forEach(s => s.applyOptions({ visible: $("tD").checked }));
  [bU, bM, bL].forEach(s => s.applyOptions({ visible: $("tB").checked })); $("macdc").hidden = !$("tM").checked;
  cs.applyOptions({ visible: $("ct").value === "c" }); lnS.applyOptions({ visible: $("ct").value === "l" }); arS.applyOptions({ visible: $("ct").value === "a" });
  [iT, iK, iA, iB].forEach(s => s.applyOptions({ visible: $("tI").checked })); [stK, stD].forEach(s => s.applyOptions({ visible: $("tS").checked })); sv("tgl", IDS.map(id => $(id).checked)); };
IDS.forEach(id => $(id).onchange = vis); vis();
$("tI").addEventListener("change", () => run()); // Ichimoku projects 26 candles ahead, so it is only loaded while switched on
// page and sub-tab navigation lives in layout.js
// ---- timezone ----
$("tz").value = ls("tz", "Africa/Nairobi");
function applyTZ() {
  const z = $("tz").value; sv("tz", z);
  const f = (t, o) => new Intl.DateTimeFormat("en-GB", { timeZone: z, ...o }).format(new Date(t * 1000));
  const o = { localization: { timeFormatter: t => f(t, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) },
    timeScale: { tickMarkFormatter: t => f(t, { hour: "2-digit", minute: "2-digit" }) } };
  main.applyOptions(o); rs.applyOptions(o); mc.applyOptions(o);
}
$("tz").onchange = applyTZ; applyTZ();

// ---- drawn support/resistance (click chart to add) ----
let lines = [];
const drawSR = () => { lines.forEach(l => cs.removePriceLine(l));
  lines = ls("sr_" + sym(), []).map(p => cs.createPriceLine({ price: p, color: "#ff9800", lineWidth: 1, axisLabelVisible: true, title: "S/R" })); };
let srOn = false; // tapping a chart only draws a line when the pen is switched on, so scrolling on a phone never drops stray lines
$("sr").onclick = () => { srOn = !srOn; $("sr").setAttribute("aria-pressed", srOn); $("sr").textContent = "✏️ Draw S/R: " + (srOn ? "on" : "off"); };
main.subscribeClick(p => { if (!srOn || !p.point) return; const pr = cs.coordinateToPrice(p.point.y); if (pr == null) return;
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

// ---- Telegram: sent by the Supabase "notify" function, no token in this browser ----
const tg = text => notify(text);
$("tgt").onclick = async () => { $("acs").textContent = "Telegram test: " + await notify("Test alert from WOLF"); };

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
const STALE = { V3: 300, S1: 180, S2A: 45, S2B: 90 }, TAGS = ["", "Followed rules", "Entered late", "Broke a rule", "App was wrong", "Skipped"]; // seconds a signal stays actionable
let inboxRows = []; const lastAtr = {};
function drawInbox() {
  $("cj").innerHTML = inboxRows.map(x => {
    const s = x.strategy || "V3", len = s === "V3" ? 300 : 60, age = Math.floor(Date.now() / 1000 - (+x.t + len)), fresh = !x.res && age <= STALE[s];
    const p = px[x.symbol], atr = lastAtr[x.symbol], d = p && +x.entry ? (p - +x.entry) * x.dir / (atr || 1) : null;
    const drift = fresh && d !== null ? `<span class="${atr && d > 0.5 ? "n" : "m"}">drift ${d >= 0 ? "+" : ""}${d.toFixed(2)}${atr ? " ATR" : " pts"}${atr && d > 0.5 ? " – LATE, skip" : ""}</span>` : "";
    const ag = age < 90 ? age + "s" : age < 5400 ? Math.round(age / 60) + "m" : Math.round(age / 3600) + "h";
    return `<div class="row" style="flex-wrap:wrap"><span>${+x.t > seen ? "● " : ""}${new Date(x.t * 1000).toISOString().slice(5, 16)} ${s} ${x.symbol} ${x.dir > 0 ? "Rise" : "Fall"}</span>
      <span><span class="${fresh ? "y" : "m"}">${x.res ? "" : fresh ? "FRESH " : "STALE "}${ag}</span> <span class="badge ${x.res}">${x.res || "…"}</span></span>
      <span style="width:100%;font-size:12px">${drift}<select class="tagsel" data-id="${x.id}" style="float:right;font-size:11px;padding:1px 4px">${TAGS.map(t => `<option ${t === (x.tag || "") ? "selected" : ""}>${t}</option>`).join("")}</select></span></div>`; }).join("") || "No signals yet";
}
$("cj").onchange = async e => { const sel = e.target.closest(".tagsel"); if (!sel) return;
  try { await setTag(sel.dataset.id, sel.value); const r = inboxRows.find(x => String(x.id) === sel.dataset.id); if (r) r.tag = sel.value; mstats(); } catch (err) { $("pzs").textContent = err.message; } };
setInterval(drawInbox, 5000);
let seen = ls("seen", 0), lastT = 0, firstInbox = true;
async function cloud() {
  try { const a = await signals();
    if (!Array.isArray(a)) { $("cj").textContent = "Error: " + (a.message || "cannot read signals"); return; }
    lastT = a.length ? +a[0].t : 0; const n = a.filter(x => +x.t > seen).length;
    $("ib").textContent = n ? `(${n} new)` : "";
    inboxRows = a; drawInbox();
    if (!firstInbox && n && "Notification" in window && Notification.permission === "granted") new Notification("V3 signal", { body: `${a[0].symbol} ${a[0].dir > 0 ? "Rise" : "Fall"}` });
    firstInbox = false; perf(); pz(); mstats();
  } catch (e) { $("cj").textContent = "Error: " + e.message; }
}
async function perf() {
  try { const a = (await signals(500)).filter(x => (x.strategy || "V3") === $("strat").value && (x.res === "W" || x.res === "L")).sort((x, y) => x.t - y.t), pay = +ls("pay", 0.88);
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

// ---- live prices: one shared feed (feed.js) serves the dashboard, market picker and digits ----
const px = new Proxy({}, { get: (_, k) => feed.data[k]?.price ?? undefined });
setSymbols(ALL); onTick(() => { diag.tick = Date.now(); });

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
    const cc = D[+$("tf").value] || c, ccl = cc.map(x => x.close); cs.setData(cc); if (liveC && liveC.time > cc[cc.length - 1].time) cs.update(liveC);
    lnS.setData(cc.map((x, i) => ({ time: x.time, value: ccl[i] }))); arS.setData(cc.map((x, i) => ({ time: x.time, value: ccl[i] })));
    const ich = $("tI").checked ? ichimoku(cc, +$("tf").value) : { t: [], k: [], a: [], b: [] }; iT.setData(ich.t); iK.setData(ich.k); iA.setData(ich.a); iB.setData(ich.b);
    const sto = stoch(cc); stK.setData(line(cc, sto.k)); stD.setData(line(cc, sto.d));
    l10.setData(line(cc, ema(ccl, 10))); l20.setData(line(cc, ema(ccl, 20))); const dn = donchian(cc, 20); dU.setData(line(cc, dn.up)); dL.setData(line(cc, dn.lo));
    const bb = bands(cc); bU.setData(line(cc, bb.up)); bM.setData(line(cc, bb.mid)); bL.setData(line(cc, bb.lo));
    const mm = macd(ccl); mh.setData(cc.map((x, i) => ({ time: x.time, value: mm.h[i], color: mm.h[i] >= 0 ? "#2ebd85" : "#f6465d" }))); ml.setData(line(cc, mm.m)); ms.setData(line(cc, mm.s));
    // Dedicated 1M Higher/Lower pullback strategy (closed candles only).
    const pb = evaluatePullback1m(D[60] || []);
    const pbState = $("pb1m-state"), pbChecks = $("pb1m-checks"), pbPay = $("pb1m-payout"), pbPayInfo = $("pb1m-payinfo");
    if (pbState && pbChecks && pbPay && pbPayInfo) {
      pbState.innerHTML = `<div class="row"><b>Current decision</b><b class="${pb.signal ? (pb.direction > 0 ? "y" : "n") : "m"}">${pb.signal ? (pb.direction > 0 ? "HIGHER SETUP" : "LOWER SETUP") : "NO TRADE"}</b></div><p>${pb.reason}</p>`;
      pbChecks.innerHTML = pb.checks.map(x => `<div class="row"><span>${x.label}</span><span class="${x.ok ? "y" : "n"}">${x.ok ? "PASS" : "WAIT / FAIL"} ${x.value}</span></div>`).join("");
      const pg = payoutGate(pbPay.value), be = pg.valid ? (pg.breakeven * 100).toFixed(1) + "%" : "—";
      pbPayInfo.textContent = `Quoted payout break-even: ${be}. This is a mathematical threshold, not a win-rate forecast.`;
      pbPay.onchange = () => { const g = payoutGate(pbPay.value); pbPayInfo.textContent = g.valid ? `Quoted payout break-even: ${(g.breakeven * 100).toFixed(1)}%. This is not a win-rate forecast.` : g.note; };
    }
    const L = c.length - 1, adx = P.M15.adx[P.i15[L]], a5 = P.M5.atr, av = a5.slice(-100).reduce((x, y) => x + y, 0) / 100, vr = a5[L] / av;
    lastAtr[sym()] = a5[L];
    const e20 = P.M15.e20[P.i15[L]], e50 = P.M15.e50[P.i15[L]];
    const reg = adx >= 30 ? (e20 > e50 ? "Strong uptrend" : "Strong downtrend") : adx >= 20 ? (e20 > e50 ? "Weak uptrend" : "Weak downtrend") : vr > 1.4 ? "Volatility expansion" : vr < 0.7 ? "Volatility contraction" : adx < 18 ? "Range / consolidation" : "Uncertain / conflicting";
    $("msx").innerHTML = [["Regime (rules: ADX, 15M EMA20/50, ATR ratio)", reg], ["Trend strength (ADX 15M)", isNaN(adx) ? "-" : adx.toFixed(1) + (adx >= 25 ? " Trending" : adx < 18 ? " Ranging" : " Mixed")],
      ["Volatility (ATR 5M vs avg)", vr.toFixed(2) + "x " + (vr > 1.3 ? "expanding" : vr < 0.8 ? "quiet" : "normal")], ["RSI 5M", P.M5.rsi[L].toFixed(1)]].map(([k, v]) => `<div class="row"><span>${k}</span><span>${v}</span></div>`).join(""); rl.setData(line(cc, rsi(ccl)));
    const bt = S === "V3" ? backtest(P, +ls("pay", 0.88)) : backtest2(P2, STRATS[S], +ls("pay", 0.88));
    cs.setMarkers(bt.tr.map(t => ({ time: t.time - t.time % +$("tf").value, position: t.dir > 0 ? "belowBar" : "aboveBar",
      shape: t.dir > 0 ? "arrowUp" : "arrowDown", text: t.pending ? "…" : t.win ? "W" : "L",
      color: t.pending ? "#aaa" : t.win ? "#26a69a" : "#ef5350" })));
    const r = S === "V3" ? evaluate(P, c.length - 1) : STRATS[S].evaluate(P2, P2.M1.c.length - 1); if (S === "V3") journal(r, c);
    $("chk").innerHTML = r ? r.checks.map(k => `<div class="row"><span>${k.label}</span>
      <span class="${k.ok === null ? "m" : k.ok ? "y" : "n"}">${k.ok === null ? "—" : k.ok ? "YES" : "NO"} ${k.val}</span></div>`).join("")
      + `<div class="row"><span>Rule confluence (not a win probability)</span><span>${r.checks.filter(k => k.ok === true).length}/${TOT[S]}</span></div><div class="row"><b>Signal now</b><b class="${r.signal ? "y" : "m"}">${r.signal ? (r.dir > 0 ? "RISE" : "FALL") : "none"}</b></div>` : "Not enough data";
    const f = x => (x * 100).toFixed(1) + "%";
    $("stats").innerHTML = `<div class="row"><span>Payout (net per 1)</span><input id="pay" type="number" step="0.01" value="${ls("pay", 0.88)}"></div>`
      + [["Trades", bt.N], ["Wins", bt.w], ["Win rate", f(bt.wr)], ["Break-even", f(bt.be)],
      ["Expectancy / trade", bt.exp.toFixed(3) + " stakes"], ["Net", bt.net.toFixed(2) + " stakes"], ["Max losing streak", bt.mx]]
      .map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join("")
      + `<p class="m">${S === "V3" ? "" : "1M history is only ~3.5 days, so expect very few trades. Journal/alerts are V3-only for now. "}Under ~100 trades proves nothing. Chart times: ${$("tz").value}.</p>`;
    $("pay").onchange = () => { sv("pay", +$("pay").value || 0.88); run(); };
    lastLen = c.length; if (first) { first = false; fitRecent(); }
    cloud(); $("st").textContent = "updated " + new Date().toLocaleTimeString();
  } catch (e) { $("st").textContent = "Error: " + e.message + " – retrying…"; setTimeout(run, 8000); } finally { runBusy = false; }
}

// ---- live forming candle; a new 5M candle triggers a full re-check ----
function live() {
  liveUnsub && liveUnsub();
  liveUnsub = subscribe({ ticks_history: sym(), end: "latest", count: 1, style: "candles", granularity: +$("tf").value, subscribe: 1 }, m => { if (m.msg_type !== "ohlc") return;
    const o = m.ohlc, k = { time: +o.open_time, open: +o.open, high: +o.high, low: +o.low, close: +o.close };
    const nb = liveC && k.time !== liveC.time; liveC = k; try { cs.update(k); } catch (_) {} if (nb && (+$("tf").value >= 300 || k.time % 300 === 0 || $("strat").value !== "V3")) run(); });
}
$("sym").onchange = () => { liveC = null; first = true; drawSR(); run().then(live); };
try { initBot(sym); } catch (e) { $("acs").textContent = "Demo bot panel error: " + e.message; }
$("strat").value = ls("strat", "V3"); $("strat").onchange = () => { sv("strat", $("strat").value); run(); };
$("go").onclick = run; drawSR(); run().then(live); setInterval(run, 300000);

// ---- coming back to the tab: reconnect everything (browsers freeze sockets in background tabs) ----
document.addEventListener("visibilitychange", () => { if (document.hidden) return;
  reconnect(); run().then(live); cloud(); });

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
  try { const a = await signals(3000), pay = +ls("pay", 0.88), g = {};
    a.filter(x => x.res === "W" || x.res === "L").forEach(x => { const k = x.symbol + " · " + (x.strategy || "V3"); g[k] ??= { w: 0, l: 0 }; g[k][x.res === "W" ? "w" : "l"]++; });
    const rows = Object.entries(g).map(([k, v]) => ({ k, n: v.w + v.l, wr: v.w / (v.w + v.l) })).sort((p, q) => q.n - p.n);
    const tg2 = {}; a.filter(x => x.tag && (x.res === "W" || x.res === "L")).forEach(x => { tg2[x.tag] ??= { w: 0, l: 0 }; tg2[x.tag][x.res === "W" ? "w" : "l"]++; });
    $("rv").innerHTML = Object.entries(tg2).map(([k, v]) => `<div class="row"><span>${k}</span><span>${v.w + v.l} trades · ${(100 * v.w / (v.w + v.l)).toFixed(0)}% wins</span></div>`).join("") || "No tagged signals yet.";
    $("ms2").innerHTML = rows.map(r => `<div class="row"><span>${r.k}</span><span class="${r.n < 30 ? "m" : r.wr * (1 + pay) - 1 > 0 ? "y" : "n"}">${r.n} · ${(r.wr * 100).toFixed(0)}% · ${(r.wr * pay - (1 - r.wr)).toFixed(2)}${r.n < 30 ? " (too few)" : ""}</span></div>`).join("")
      + (rows.length ? `<p class="m">Columns: trades · win rate · expectancy per stake. Grey = under 30 trades, not meaningful. Break-even ${(100 / (1 + pay)).toFixed(1)}%.</p>` : "No resolved signals yet.");
  } catch (e) { $("ms2").textContent = "Error: " + e.message; }
}
// ---- deep backtest, week by week ----
$("dgo").onclick = async () => {
  const S = $("dst").value, days = +$("dd").value, pay = +ls("pay", 0.88), o = $("dr");
  try { o.textContent = "Downloading history…";
    const D = await fetchDeep(sym(), days, S === "V3" ? [300, 900, 3600] : [60, 300, 900, 3600], (g, n, t) => { o.textContent = `Downloading ${g / 60}m candles ${Math.min(100, Math.round(n / t * 100))}%…`; });
    o.textContent = "Testing the rules…"; await sleep(30);
    const bt = S === "V3" ? backtest(prepare(D), pay) : backtest2(prepare2(D), STRATS[S], pay), wk = {};
    bt.tr.filter(t => !t.pending).forEach(t => { const k = Math.floor(t.time / 604800); wk[k] ??= { n: 0, w: 0 }; wk[k].n++; if (t.win) wk[k].w++; });
    const f = x => (x * 100).toFixed(1) + "%";
    o.innerHTML = Object.entries(wk).map(([k, v]) => `<div class="row"><span>Week of ${new Date(k * 604800000).toISOString().slice(0, 10)}</span><span>${v.n} trades · ${f(v.w / v.n)}</span></div>`).join("")
      + `<div class="row"><b>Total ${sym()} ${S}</b><b>${bt.N} trades · ${f(bt.wr)}</b></div><div class="row"><span>Break-even / expectancy</span><span>${f(bt.be)} / ${bt.exp.toFixed(3)}</span></div><div class="row"><span>Longest losing streak</span><span>${bt.mx}</span></div>`
      + metBlock(bt, pay) + `<p class="m">${bt.N < 100 ? "Under 100 trades: not enough to judge. " : ""}This is a test on past data, not a promise.</p>`;
  } catch (e) { o.textContent = "Error: " + e.message; }
};
// ---- status bar ----
setInterval(() => { $("sb1").innerHTML = navigator.onLine ? '<b class="y">●</b> Net' : '<b class="n">●</b> Offline'; statusExtra(); $("sb2").textContent = sym() + " · " + $("strat").value; $("clk").textContent = new Date().toISOString().slice(0, 19).replace("T", " ") + " UTC"; }, 1000);

$("tf").onchange = () => { liveC = null; first = true; run().then(live); };
$("shot").onclick = () => { const a = document.createElement("a"); a.href = main.takeScreenshot().toDataURL("image/png"); a.download = `wolf-${sym()}-${Date.now()}.png`; a.click(); };
$("fs").onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
// ---- research metrics: all / in-sample 70% / out-of-sample 30% ----
function metBlock(bt, pay) {
  const r = bt.tr.filter(t => !t.pending).map(t => !!t.win), k = Math.floor(r.length * 0.7);
  const part = (name, a) => { const m = metrics(a, pay); return `<div class="row"><b>${name}</b><span>${m.n} trades · ${(m.wr * 100).toFixed(0)}% · PF ${isFinite(m.pf) ? m.pf.toFixed(2) : "∞"} · DD ${m.dd.toFixed(1)} · exp ${m.exp.toFixed(2)}</span></div>`; };
  const all = metrics(r, pay);
  return part("All", r) + part("In-sample 70%", r.slice(0, k)) + part("Out-of-sample 30%", r.slice(k))
    + `<div class="row"><span>Recovery factor · best/worst streak</span><span>${all.rec.toFixed(2)} · ${all.mw}W / ${all.ml}L</span></div><p class="m">PF = profit factor, DD = max drawdown in stakes. Trust a result only if the out-of-sample part agrees with the in-sample part.</p>`;
}
// ---- diagnostics ----

addEventListener("error", e => diag.errs.unshift(new Date().toISOString().slice(11, 19) + " " + e.message));
addEventListener("unhandledrejection", e => diag.errs.unshift(new Date().toISOString().slice(11, 19) + " " + String(e.reason).slice(0, 80)));
async function pingSb() { const t0 = performance.now();
  try { const r = await fetch(DEF.u + "/rest/v1/controls?key=eq.last_scan", { headers: { apikey: DEF.k } }); diag.sbOk = r.ok; diag.sbMs = Math.round(performance.now() - t0);
    const a = await r.json(); diag.scan = Array.isArray(a) && a[0] ? a[0].value : null; } catch (_) { diag.sbOk = false; } }
const ago = ms => ms < 90000 ? Math.round(ms / 1000) + "s" : ms < 5400000 ? Math.round(ms / 60000) + "m" : Math.round(ms / 3600000) + "h";
function statusExtra() {
  const ta = diag.tick ? Date.now() - diag.tick : null, sa = diag.scan ? Date.now() - Date.parse(diag.scan) : null, up = dstate.status === "open" && ta !== null && ta < 15000;
  const dot = ok => `<b class="${ok ? "y" : "n"}">●</b> `;
  $("sbd").innerHTML = dot(up) + "Deriv " + (ta !== null ? ago(ta) : "-");
  $("sbs").innerHTML = dot(diag.sbOk) + "Supabase" + (diag.sbOk ? " " + diag.sbMs + "ms" : "");
  $("sbc").innerHTML = dot(sa !== null && sa < 180000) + "Scanner " + (sa !== null ? ago(sa) + " ago" : "-");
  $("dg").innerHTML = [["Version", APP_VERSION], ["Browser online", navigator.onLine ? "yes" : "NO"], ["Deriv socket", (up ? "live" : "stale or down") + (ta !== null ? ", last tick " + ago(ta) : "")],
    ["Supabase", diag.sbOk ? "ok " + diag.sbMs + " ms" : "unreachable"], ["Scanner last run", diag.scan ? diag.scan.slice(0, 19).replace("T", " ") + " UTC (" + ago(sa) + " ago)" : "unknown"]]
    .map(([k, v]) => `<div class="row"><span>${k}</span><span>${v}</span></div>`).join("") + (diag.errs.length ? `<p class="n">Recent errors:<br>${diag.errs.slice(0, 5).join("<br>")}</p>` : '<p class="m">No errors this session.</p>');
}
pingSb(); setInterval(pingSb, 30000);

$("ct").onchange = vis; vis();
function ichimoku(c, tf) {
  const hh = (i, p) => Math.max(...c.slice(i - p + 1, i + 1).map(x => x.high)), ll = (i, p) => Math.min(...c.slice(i - p + 1, i + 1).map(x => x.low)), t = [], k = [], a = [], b = [];
  for (let i = 0; i < c.length; i++) { const tv = i >= 8 ? (hh(i, 9) + ll(i, 9)) / 2 : null, kv = i >= 25 ? (hh(i, 26) + ll(i, 26)) / 2 : null;
    if (tv !== null) t.push({ time: c[i].time, value: tv }); if (kv !== null) k.push({ time: c[i].time, value: kv });
    if (tv !== null && kv !== null) a.push({ time: c[i].time + 26 * tf, value: (tv + kv) / 2 }); if (i >= 51) b.push({ time: c[i].time + 26 * tf, value: (hh(i, 52) + ll(i, 52)) / 2 }); }
  return { t, k, a, b };
}
function stoch(c, p = 14) {
  const raw = c.map((x, i) => { if (i < p - 1) return NaN; const s = c.slice(i - p + 1, i + 1), h = Math.max(...s.map(y => y.high)), l = Math.min(...s.map(y => y.low)); return h === l ? 50 : (x.close - l) / (h - l) * 100; });
  const sm = a => a.map((_, i) => i < 2 || a.slice(i - 2, i + 1).some(Number.isNaN) ? NaN : (a[i] + a[i - 1] + a[i - 2]) / 3), k = sm(raw); return { k, d: sm(k) };
}
// ---- multi-chart workspace (1 / 2 / 4 charts, each with its own market and timeframe; saved) ----
const mcells = [], MS = ls("layout", [["1HZ75V", 300], ["1HZ100V", 300], ["1HZ50V", 900], ["R_75", 3600]]);
function buildMulti() {
  const box = $("multi"); box.innerHTML = "";
  MS.forEach((cfg, i) => { const d = document.createElement("div"); d.className = "mcell";
    d.innerHTML = `<select class="ms">${ALL.map(([s, n]) => `<option value="${s}">${n}</option>`).join("")}</select> <select class="mt">${[[60, "M1"], [300, "M5"], [900, "M15"], [3600, "H1"]].map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select><div class="mc"></div>`;
    box.appendChild(d); const s = d.querySelector(".ms"), t = d.querySelector(".mt"); s.value = cfg[0]; t.value = cfg[1];
    const ch = createChart(d.querySelector(".mc"), { ...th, ...themeOpts }); mcharts.push(ch); const cd = ch.addCandlestickSeries({ upColor: "#26A69A", downColor: "#EF5350", borderUpColor: "#26A69A", borderDownColor: "#EF5350", wickUpColor: "#26A69A", wickDownColor: "#EF5350" }), e2 = ch.addLineSeries({ color: "#3b9cff", lineWidth: 1, priceLineVisible: false });
    const load = async () => { try { const g = +t.value, c = (await fetchAll(s.value, [[g, 300]], 2))[g]; cd.setData(c); e2.setData(line(c, ema(c.map(x => x.close), 20))); } catch (_) {} };
    s.onchange = t.onchange = () => { MS[i] = [s.value, +t.value]; sv("layout", MS); load(); }; mcells.push({ d, load }); });
}
function applyLayout() { const n = +$("lay").value; sv("lay", n); $("charts").classList.toggle("nomain", n > 1);
  if (n > 1 && !mcells.length) buildMulti(); mcells.forEach((c, i) => { c.d.hidden = i >= n; if (i < n) c.load(); }); }
$("lay").value = ls("lay", 1); $("lay").onchange = applyLayout; applyLayout();
setInterval(() => { const n = +$("lay").value; n > 1 && mcells.forEach((c, i) => i < n && c.load()); }, 30000);
// ---- live symbol catalogue from Deriv (falls back to the built-in list if the API shape differs) ----
async function loadSymbols() {
  try { const list = (await request({ active_symbols: "brief" }, 8000)).active_symbols;
    const syn = list.filter(x => x.market === "synthetic_index" && x.symbol).map(x => [x.symbol, x.display_name || x.symbol]);
    if (syn.length > 5) { ALL.length = 0; ALL.push(...syn); const cur = $("sym").value;
      $("sym").innerHTML = ALL.map(([s, n]) => `<option value="${s}">${n}</option>`).join(""); $("sym").value = ALL.some(a => a[0] === cur) ? cur : ALL[0][0]; setSymbols(ALL); }
  } catch (_) {}
}
loadSymbols();
