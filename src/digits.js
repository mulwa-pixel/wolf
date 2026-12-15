// Digits workspace: live last-digit analysis with visuals, a rule lab, and optional DEMO digit trading (Supabase "digits" function).
// Analysis is descriptive statistics on past ticks. It does not predict the next tick.
import { request, subscribe } from "./deriv.js";
import { callFn } from "./cloud.js";
import { digitsFromPrices, analyseDigits, verdict, rolling, runStats, expectedRunHist, testRule, proportionTest, probOf } from "./digit-engine.js";
import { digitCircles, freqBars, digitStrip, lineChart, equityChart, heatmap, runChart, gapBars, ouTable, esc, pc, fmtP } from "./digit-charts.js";

const root = document.getElementById("digitsView");
if (root) { try { init(root); } catch (e) { root.innerHTML = `<div class="card"><p class="n">Digits failed to start: ${esc(e.message)}</p></div>`; console.error(e); } }

function init(root) {
  const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const cfg = { win: 1000, kind: "ou", barrier: 4, mode: "reversion", k: 3, edge: 5, ...ls("dg_cfg", {}) };
  const save = () => localStorage.setItem("dg_cfg", JSON.stringify(cfg));
  const st = { sym: null, prices: [], times: [], pip: null, unsub: null, ready: false, token: 0, started: false, err: "" };
  const trade = { run: false, busy: false, lastT: 0, lastIdx: -1, n: 0, pl: 0, rows: [] };
  const sel = (id, opts, v) => `<select id="${id}">${opts.map(([val, l]) => `<option value="${val}" ${String(val) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;

  root.innerHTML = `
  <section class="card dg-head"><div class="dg-title"><div><h2 id="dg-sym">Digits</h2><p class="m" id="dg-meta">Open this tab to start the live feed.</p></div><span id="dg-live" class="pill">● idle</span></div>
    <div class="dg-ctl">
      <label>Sample${sel("dg-win", [[100, "Last 100"], [250, "Last 250"], [500, "Last 500"], [1000, "Last 1,000"], [2500, "Last 2,500"], [5000, "Last 5,000"], [10000, "All loaded"]], cfg.win)}</label>
      <label>Focus${sel("dg-kind", [["ou", "Over / Under"], ["eo", "Even / Odd"]], cfg.kind)}</label>
      <label>Barrier${sel("dg-bar", [...Array(9).keys()].map(b => [b, `Over ${b} / Under ${b + 1}`]), cfg.barrier)}</label>
      <button id="dg-reload" title="Reload history">↻ Reload</button></div></section>
  <section class="card dg-verdict" id="dg-verdict"></section>
  <section class="card"><h3>Digit frequency <span class="m">(ring = share · σ = distance from 10%)</span></h3><div id="dg-circ"></div><p class="m small">Green = most common, red = least common, ▲ = latest digit. A σ beyond ±2.8 is the only deviation that survives checking ten digits at once.</p></section>
  <div class="dg-cols">
    <section class="card"><h3>Distribution vs random</h3><div id="dg-freq"></div><p class="m small">Dashed line = 10%, shaded = ±2σ noise band for this sample size.</p><div id="dg-diag"></div></section>
    <section class="card"><h3>Live tape</h3><div id="dg-strip"></div><div id="dg-streak"></div><div id="dg-live2"></div></section>
  </div>
  <div class="dg-cols">
    <section class="card"><h3>Over / Under by barrier</h3><div id="dg-ou"></div><p class="m small">Bar = seen, tick = theory. Shaded rows = selected barrier.</p></section>
    <section class="card"><h3>Even / Odd · High / Low</h3><div id="dg-eo"></div><h3 id="dg-rollh" class="sub">Rolling share</h3><div id="dg-roll"></div></section>
  </div>
  <div class="dg-cols">
    <section class="card"><h3>Next-digit map <span class="m">(row = previous, col = next)</span></h3><div id="dg-heat"></div><div id="dg-heatnote" class="m small"></div></section>
    <section class="card"><h3>Streaks <span id="dg-runh" class="m"></span></h3><div id="dg-runs"></div><h3 class="sub">Ticks since each digit last printed <span class="m">(| = average)</span></h3><div id="dg-gaps"></div><p class="m small">"Overdue" digits are not more likely: each tick is independent in a fair generator.</p></section>
  </div>
  <section class="card"><h3>Rule lab (history only)</h3>
    <div class="dg-ctl">
      <label>Behaviour${sel("dg-mode", [["reversion", "Reversion: bet against a run"], ["momentum", "Momentum: bet with a run"]], cfg.mode)}</label>
      <label>Run length K<input id="dg-k" type="number" min="1" max="20" value="${cfg.k}"></label>
      <label>Payout margin %<input id="dg-edge" type="number" min="0" max="30" step="0.5" value="${cfg.edge}"></label></div>
    <div id="dg-rule"></div></section>
  <details class="card"><summary>Demo auto-trading (demo account only, via your Supabase function)</summary>
    <p class="m small">Places 1-tick demo contracts when the rule above fires once per run. Statistically this does not beat the payout margin; use it to test, not to earn.</p>
    <div class="dg-ctl"><label>Stake (max 2)<input id="dg-stk" type="number" value="1" min="1" max="2"></label><label>Max trades<input id="dg-max" type="number" value="20" min="1"></label><label>Loss cap<input id="dg-cap" type="number" value="5" min="1"></label>
    <button id="dg-auto" class="pri">Start demo trading</button></div><p id="dg-note" class="m"></p><div id="dg-pl" class="row"></div><div id="dg-log"></div></details>`;

  const $ = id => root.querySelector("#" + id), symEl = () => document.getElementById("sym");
  const visible = () => document.body.dataset.view === "digits";

  // ---- data ----
  const decoded = () => digitsFromPrices(st.prices, st.pip);
  function addTick(q, e) { const L = st.times.length; if (L && e === st.times[L - 1] && q === st.prices[L - 1]) return;
    st.prices.push(q); st.times.push(e); if (st.prices.length > 10500) { st.prices.splice(0, 500); st.times.splice(0, 500); } schedule(); tradeTick(); }
  async function load() {
    const sym = symEl()?.value; if (!sym) { setTimeout(load, 300); return; } const tk = ++st.token; st.started = true; st.err = "";
    st.unsub && st.unsub(); Object.assign(st, { sym, prices: [], times: [], pip: null, ready: false }); const buf = [];
    $("dg-live").textContent = "● loading"; $("dg-live").className = "pill warn"; draw();
    st.unsub = subscribe({ ticks: sym, subscribe: 1 }, m => { if (m.msg_type !== "tick" || tk !== st.token) return; const t = m.tick, q = +t.quote; if (!Number.isFinite(q)) return;
      if (st.pip == null && t.pip_size != null) st.pip = t.pip_size; if (!st.ready) buf.push([q, t.epoch]); else addTick(q, t.epoch); });
    try { const m = await request({ ticks_history: sym, end: "latest", count: 5000, style: "ticks" }, 60000); if (tk !== st.token) return;
      const h = m.history || {}; st.prices = (h.prices || []).map(Number); st.times = (h.times || []).map(Number); if (m.pip_size != null) st.pip = m.pip_size;
    } catch (e) { if (tk !== st.token) return; st.err = "History failed (" + e.message + "). Showing live ticks only."; }
    const last = st.times.at(-1) ?? 0; buf.forEach(([q, e]) => { if (e > last) { st.prices.push(q); st.times.push(e); } });
    st.ready = true; draw();
  }
  let timer = 0; function schedule() { if (timer || !visible()) return; timer = setTimeout(() => { timer = 0; draw(); }, 350); }

  // ---- rendering ----
  const row = (a, b, cls = "") => `<div class="row"><span>${a}</span><span class="${cls}">${b}</span></div>`;
  const zcls = z => (Math.abs(z) >= 2.81 ? "n" : Math.abs(z) >= 2 ? "w" : "y");
  function draw() {
    const name = symEl()?.selectedOptions?.[0]?.text || st.sym || "";
    $("dg-sym").textContent = name ? name + " · digits" : "Digits";
    if (!st.ready && !st.prices.length) { $("dg-meta").textContent = st.err || "Loading ticks…"; return; }
    const { digits: all, decimals } = decoded(), digits = all.slice(-Math.min(cfg.win, all.length)), n = digits.length, b = cfg.barrier, eo = cfg.kind === "eo";
    const lastP = st.prices.at(-1), age = st.times.length ? Date.now() / 1000 - st.times.at(-1) : null;
    $("dg-meta").textContent = `${all.length.toLocaleString()} ticks loaded · ${decimals} decimals · last ${lastP ?? "–"}${st.err ? " · " + st.err : ""}`;
    const lv = $("dg-live"), fresh = age !== null && age < 15; lv.textContent = fresh ? "● live" : "● stale"; lv.className = "pill " + (fresh ? "ok" : "warn");
    if (n < 30) { $("dg-verdict").innerHTML = `<p class="m">Need at least 30 ticks (have ${n}).</p>`; return; }
    const a = analyseDigits(digits, { barrier: b, short: 100 }), v = verdict(a), sd = Math.sqrt(.25 / 100);

    $("dg-verdict").innerHTML = `<div class="vd ${v.level}"><b>${esc(v.headline)}</b><span class="m">${n.toLocaleString()} ticks · chi-square ${a.chiSquare.statistic.toFixed(1)} (p ${fmtP(a.chiSquare.p)}) · lag-1 r ${a.lag1.toFixed(3)}</span></div><ul>${v.notes.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`;
    $("dg-circ").innerHTML = digitCircles(a.stats, a.hot, a.cold, a.last);
    $("dg-freq").innerHTML = freqBars(a.stats, n);
    const dr = a.drift.reduce((p, q) => (Math.abs(q.z) > Math.abs(p.z) ? q : p));
    $("dg-diag").innerHTML = row("Chi-square (9 df)", `${a.chiSquare.statistic.toFixed(2)} · p ${fmtP(a.chiSquare.p)}${a.chiSquare.adequate ? "" : " (sample too small)"}`, a.chiSquare.p < .01 ? "n" : a.chiSquare.p < .05 ? "w" : "y")
      + row("Most / least common", `${a.hot} (${pc(a.frequencies[a.hot])}) / ${a.cold} (${pc(a.frequencies[a.cold])})`)
      + row("Lag-1 correlation", a.lag1.toFixed(3) + ` (noise ±${(3 / Math.sqrt(n)).toFixed(3)})`, Math.abs(a.lag1) > 3 / Math.sqrt(n) ? "w" : "y")
      + row("Last 100 vs earlier: biggest shift", `digit ${dr.d}: ${pc(dr.short)} vs ${pc(dr.long)} (z ${dr.z.toFixed(1)})`, zcls(dr.z));

    // live tape
    const zone = d => (eo ? d % 2 === 0 : d > b), lab = eo ? ["EVEN", "ODD"] : [`HIGH >${b}`, `LOW ≤${b}`], run = runStats(digits, zone, 12), cur = run.current, pz = eo ? .5 : (9 - b) / 10;
    const pSide = cur.value ? pz : 1 - pz;
    $("dg-strip").innerHTML = digitStrip(digits, 40, cfg.kind, eo ? 0 : b + .5);
    $("dg-streak").innerHTML = row("Current streak", `<b>${cur.length}× ${cur.value ? lab[0] : lab[1]}</b>`) + row("Chance of a streak this long", pc(pSide ** cur.length, cur.length > 5 ? 2 : 1)) + row("Longest in sample", run.longest + " ticks");
    const wins = [20, 50, 100].filter(w => w <= n);
    $("dg-live2").innerHTML = wins.map(w => { const s = digits.slice(-w), t = proportionTest(s.filter(zone).length, w, pz);
      return row(`${lab[0]} in last ${w}`, `${pc(t.rate, 0)} <small class="m">(theory ${pc(pz, 0)})</small>`, zcls(t.z)); }).join("");
    // tables
    $("dg-ou").innerHTML = ouTable(a.overUnder, b);
    const P = a.parity; $("dg-eo").innerHTML = [["Even", P.even], ["Odd", P.odd], ["High 5–9", P.high], ["Low 0–4", P.low]].map(([l, t]) => row(l, `${pc(t.rate)} <small class="m">z ${t.z.toFixed(2)}</small>`, zcls(t.z))).join("")
      + row("Even/odd runs test", Number.isFinite(a.runsEO.z) ? `z ${a.runsEO.z.toFixed(2)}${Math.abs(a.runsEO.z) > 3 ? " (unusual)" : ""}` : "–", Math.abs(a.runsEO.z) > 3 ? "n" : "y");
    const win = Math.min(100, Math.max(20, Math.floor(n / 5))), step = Math.max(1, Math.floor(n / 150));
    $("dg-rollh").textContent = `Rolling ${eo ? "even" : "high (>" + b + ")"} share · window ${win}`;
    $("dg-roll").innerHTML = lineChart(rolling(digits, zone, win, step), { expected: pz, sd: Math.sqrt(pz * (1 - pz) / win), label: "Rolling share", total: n });
    const T = a.transitions; $("dg-heat").innerHTML = heatmap(T);
    $("dg-heatnote").textContent = T.adequate ? `Independence test p ${fmtP(T.p)} (${T.p < .01 ? "dependence detected" : "no dependence"}). Brighter = further from chance; blue above, orange below.` : "Need ~500+ ticks for a reliable independence test; colours shown are indicative only.";
    $("dg-runh").textContent = `(${eo ? "even/odd" : "high/low"} runs)`;
    $("dg-runs").innerHTML = runChart(run.hist, expectedRunHist(run.runs ? n : 0, pz, 12).slice(0, 13), 12) + `<p class="m small">Left bar = runs of that length seen, right bar = expected by chance.</p>`;
    $("dg-gaps").innerHTML = gapBars(a.gaps);
    drawRule(digits);
  }
  function drawRule(digits) {
    const out = $("dg-rule"), k = Math.max(1, Math.min(20, Math.round(cfg.k))), edge = Math.max(0, Math.min(.3, cfg.edge / 100));
    const r = testRule(digits, { kind: cfg.kind, runLength: k, barrier: cfg.barrier, mode: cfg.mode, edge }), t = proportionTest(r.wins, r.bets, r.expectedRate || .5);
    const line = (n, s) => row(n, s.bets ? `${s.bets} bets · ${pc(s.hitRate)} vs ${pc(s.expectedRate)} · z ${s.z.toFixed(2)}` : "no bets", Math.abs(s.z) >= 2 ? "w" : "y");
    out.innerHTML = row("Rule", `${cfg.mode} · K=${k} · ${cfg.kind === "eo" ? "even/odd" : "barrier " + cfg.barrier}`) + row("Events (one per run)", r.bets)
      + row("Hit rate / chance", `${pc(r.hitRate)} / ${pc(r.expectedRate)}`) + row("Break-even hit rate (after margin)", pc(r.breakEven), r.hitRate >= r.breakEven ? "y" : "n")
      + row("z-score · p", `${Number.isFinite(r.z) ? r.z.toFixed(2) : "–"} · ${fmtP(t.pValue)}`, Math.abs(r.z) >= 2 ? "w" : "y")
      + row("Net (stakes, margin applied)", (r.net >= 0 ? "+" : "") + r.net.toFixed(1), r.net >= 0 ? "y" : "n") + line("First 70%", r.inSample) + line("Last 30% (out of sample)", r.outSample) + equityChart(r.curve)
      + `<p class="m small">${!r.bets ? "No qualifying runs in this sample." : Math.abs(r.z) < 2 ? "Hit rate is within noise of chance, so there is no evidence of an edge. With the payout margin the expected result is a slow loss." : "A |z| above 2 happens by chance about 1 time in 20 per rule tried. If the last 30% disagrees with the first 70%, it was noise."}</p>`;
  }

  // ---- demo trading ----
  function signalNow() { const d = decoded().digits, k = Math.max(1, Math.round(cfg.k)), b = cfg.barrier; if (d.length < k + 2) return null;
    const zone = cfg.kind === "eo" ? x => x % 2 : x => (x > b ? 1 : 0), z = zone(d.at(-1)); for (let i = 1; i <= k; i++) if (zone(d.at(-i)) !== z) return null;
    if (zone(d.at(-k - 1)) === z) return null; // fire once, when the run first reaches K
    const betB = cfg.mode === "momentum" ? z === 1 : z === 0;
    if (cfg.kind === "eo") return { type: betB ? "DIGITODD" : "DIGITEVEN", label: betB ? "ODD" : "EVEN" };
    return betB ? { type: "DIGITOVER", barrier: b, label: "OVER " + b } : { type: "DIGITUNDER", barrier: b + 1, label: "UNDER " + (b + 1) }; }
  async function settle(t, k = 0) { try { const r = await callFn("digits", { mode: "status", contract_id: t.id }); if (r.sold) { t.profit = +r.profit; trade.pl += t.profit; drawTrade(); return; } } catch (_) {} if (k < 8) setTimeout(() => settle(t, k + 1), 2500); }
  async function place(sg) { trade.busy = true; trade.lastT = Date.now();
    try { const r = await callFn("digits", { mode: "buy", symbol: st.sym, type: sg.type, barrier: sg.barrier, stake: Math.min(2, +$("dg-stk").value || 1) }); const t = { id: r.contract_id, label: sg.label, stake: r.stake, profit: null };
      trade.rows.unshift(t); trade.n++; setTimeout(() => settle(t), 3500); } catch (e) { $("dg-note").textContent = e.message; if (/limit|log|owner/i.test(e.message)) stopTrade(); } finally { trade.busy = false; drawTrade(); } }
  function stopTrade() { trade.run = false; $("dg-auto").textContent = "Start demo trading"; }
  function tradeTick() { if (!trade.run || trade.busy || Date.now() - trade.lastT < 3000) return;
    if (trade.n >= (+$("dg-max").value || 20) || trade.pl <= -(+$("dg-cap").value || 5)) { $("dg-note").textContent = "Stopped: session limit reached."; stopTrade(); return; }
    const sg = signalNow(); if (sg) place(sg); }
  function drawTrade() { $("dg-pl").innerHTML = `<span>Trades ${trade.n} · session P/L</span><b class="${trade.pl >= 0 ? "y" : "n"}">${trade.pl >= 0 ? "+" : ""}${trade.pl.toFixed(2)}</b>`;
    $("dg-log").innerHTML = trade.rows.slice(0, 10).map(t => row(`#${t.id} ${t.label} $${t.stake}`, t.profit == null ? "open" : (t.profit >= 0 ? "+" : "") + t.profit.toFixed(2), t.profit == null ? "m" : t.profit >= 0 ? "y" : "n")).join(""); }
  $("dg-auto").onclick = () => { if (trade.run) return stopTrade(); Object.assign(trade, { run: true, n: 0, pl: 0 }); $("dg-note").textContent = ""; $("dg-auto").textContent = "Stop demo trading"; };

  // ---- wiring ----
  const bind = (id, key, num = true) => { $(id).onchange = () => { cfg[key] = num ? +$(id).value : $(id).value; save(); draw(); }; };
  bind("dg-win", "win"); bind("dg-kind", "kind", false); bind("dg-bar", "barrier"); bind("dg-mode", "mode", false); bind("dg-k", "k"); bind("dg-edge", "edge");
  $("dg-reload").onclick = load;
  symEl()?.addEventListener("change", () => { if (st.started) load(); });
  addEventListener("wolf:view", e => { if (e.detail === "digits") { if (!st.started) load(); else draw(); } });
  setInterval(() => { if (visible()) draw(); }, 5000); // keeps the live/stale badge honest
  if (visible()) load();
}
