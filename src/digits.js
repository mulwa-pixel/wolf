// Digits page. One persistent DOM that is updated in place on every tick, so rings fill, bars grow and the tape slides (CSS transitions).
// History comes from ticks_history; live ticks come from the shared feed (never a second subscription).
// Historical diagnostics and conservative, walk-forward Over/Under research; no orders are placed by this module.
import { request } from "./deriv.js";
import { callFn } from "./cloud.js";
import { feed, onTick, get, fmt, rate, changePct, sortedSymbols } from "./feed.js";
import { mountScanner } from "./scanner.js";
import { mountAlerts } from "./alerts.js";
import { toast } from "./toast.js";
import { digitsFromPrices, analyseDigits, verdict, rolling, runStats, expectedRunHist, testRule, proportionTest } from "./digit-engine.js";
import { predictOverUnder } from "./predictive-engine.js";
import { strategyDesk, fmtPct, fmtZ, fmtEV } from "./strategy-desk.js";
import { lineChart, equityChart, runChart, fmtP, pc } from "./digit-charts.js";
import { el, esc, flash, tween, spark, sparkSvg, Tape } from "./live-ui.js";

const root = document.getElementById("digitsView");
if (root) { try { init(root); } catch (e) { root.innerHTML = `<div class="card"><p class="n">Digits failed to start: ${esc(e.message)}</p></div>`; console.error(e); } }

function init(root) {
  const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const cfg = { win: 1000, kind: "ou", barrier: 4, digit: 5, mode: "reversion", k: 3, edge: 5, stratFamily: "ou", stratDigit: 5, payOver: "", payUnder: "", payEven: "", payOdd: "", payMatches: "", payDiffers: "", ...ls("dg_cfg", {}) };
  const save = () => localStorage.setItem("dg_cfg", JSON.stringify(cfg));
  const st = { sym: null, prices: [], times: [], pip: null, ready: false, token: 0, started: false, err: "", lastDigits: 0 };
  const trade = { run: false, busy: false, lastT: 0, n: 0, pl: 0, rows: [] };
  const symEl = () => document.getElementById("sym");
  const Z = 2.81, C = 2 * Math.PI * 26;

  const segHtml = (id, opts, v) => `<div class="seg" id="${id}">${opts.map(([val, l]) => `<button data-v="${val}" class="${String(val) === String(v) ? "on" : ""}">${l}</button>`).join("")}</div>`;
  root.innerHTML = `
  <div class="pgh dgh"><div><h1>Digits analysis</h1><p>Live last-digit statistics for the selected market. Updates on every tick.</p></div>
    <div class="dglive"><span class="live" id="dg-state"><i class="ldot"></i><span>CONNECTING</span></span><span class="m small" id="dg-rate"></span><button class="ghost sm" id="dg-csv" title="Download the analysed ticks">⬇ CSV</button><button class="ghost sm" id="dg-copy" title="Copy a text summary">Copy summary</button></div></div>
  <div class="mstrip" id="dg-mk" role="listbox" aria-label="Markets"></div>
  <div class="dg-hero">
   <section class="card tickcard"><div class="ch"><h3 id="dg-name">—</h3><span class="m small" id="dg-meta">loading…</span></div>
     <div class="bigp"><span id="dg-main">…</span><span id="dg-dig" class="bd big">–</span></div>
     <div class="hchg"><b id="dg-chg" class="chg">0.00%</b><span class="m small" id="dg-streak"></span></div>
     ${sparkSvg("dg")}
     <div class="ch tapeh"><span class="m small">Latest digits</span>${segHtml("dg-kind", [["ou", "Over/Under"], ["eo", "Even/Odd"]], cfg.kind)}</div><div id="dg-tape"></div></section>
   <section class="card orbcard"><div class="ch"><h3>Digit distribution</h3>${segHtml("dg-win", [[100, "100"], [250, "250"], [500, "500"], [1000, "1K"], [5000, "5K"]], cfg.win)}</div>
     <div class="orbs" id="dg-orbs">${[...Array(10).keys()].map(d => `<button class="orb" data-d="${d}" aria-label="Digit ${d}"><svg viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="26"/><circle class="fg" cx="32" cy="32" r="26" transform="rotate(-90 32 32)" stroke-dasharray="0 ${C.toFixed(1)}"/></svg><span class="on">${d}</span><b class="op">–</b><small class="oz">–</small><i class="rk"></i></button>`).join("")}</div>
     <p class="m small">Ring = share of ticks. <span class="y">Green</span> most common · <span class="n">red</span> least · pulsing = latest digit · tap a digit to inspect it.</p></section>
  </div>
  <div class="tiles">
   <div class="tile" id="t-verdict"><small>Randomness check</small><b>…</b><span class="m"></span></div>
   <div class="tile"><small>Chi-square p-value</small><b id="t-chi">–</b><span class="m" id="t-chi2"></span></div>
   <div class="tile"><small>Next-digit dependence</small><b id="t-lag">–</b><span class="m" id="t-lag2"></span></div>
   <div class="tile"><small>Ticks analysed</small><b id="t-n">–</b><span class="m" id="t-n2"></span></div>
  </div>
  <section class="card" id="dg-why"></section>
  <section class="card wolf-predictor" id="dg-predictor">
    <div class="ch"><div><div class="wp-eyebrow">WOLF QUANT RESEARCH</div><h3>Over / Under predictive validation</h3><p class="m small">Walk-forward probability estimates, confidence bounds and live-payout expectancy. Research only — no orders.</p></div><span class="live warn" id="wp-status">COLLECTING</span></div>
    <div class="wp-contracts">
      <div class="wp-contract"><div class="wp-contract-title">OVER <b id="wp-over-side">4</b></div><strong id="wp-over-prob">—</strong><small id="wp-over-meta">Awaiting sample</small><div class="wp-meter"><i id="wp-over-bar"></i></div></div>
      <div class="wp-contract"><div class="wp-contract-title">UNDER <b id="wp-under-side">4</b></div><strong id="wp-under-prob">—</strong><small id="wp-under-meta">Awaiting sample</small><div class="wp-meter"><i id="wp-under-bar"></i></div></div>
    </div>
    <div class="wp-controls">
      <label>OVER net profit / 1 stake<input id="wp-pay-over" type="number" min="0" step="0.01" placeholder="Live quote" value="${cfg.payOver ?? ""}"></label>
      <label>UNDER net profit / 1 stake<input id="wp-pay-under" type="number" min="0" step="0.01" placeholder="Live quote" value="${cfg.payUnder ?? ""}"></label>
      <span class="m small">Enter net profit, not total return. Quotes are contract-specific.</span>
    </div>
    <div class="wp-decision" id="wp-decision"><span>WOLF ASSESSMENT</span><b id="wp-decision-title">NO TRADE</b><small id="wp-decision-note">Collect at least 500 ticks and enter current quotes.</small></div>
    <div class="wp-metrics">
      <div><small>Selected side</small><b id="wp-side">—</b></div><div><small>95% historical interval</small><b id="wp-ci">—</b></div><div><small>Out-of-sample Brier</small><b id="wp-brier">—</b></div><div><small>Break-even probability</small><b id="wp-be">—</b></div><div><small>Expected value / stake</small><b id="wp-ev">—</b></div><div><small>Walk-forward forecasts</small><b id="wp-oos">—</b></div>
    </div>
    <div class="wp-reasons" id="wp-reasons">No validated edge is assumed.</div>
    <p class="m small">OVER b wins on digits greater than b. UNDER b wins on digits less than b. The selected barrier is identical on both sides; the middle digit loses both contracts. Confidence intervals describe historical frequency, not certainty about the next tick. A candidate edge is not a guarantee.</p>
  </section>
  <section class="card" id="dg-scan"></section>
  <div class="dg-two">
   <section class="card"><div class="ch"><h3>Over / Under</h3><div class="pills" id="dg-bar">${[...Array(9).keys()].map(b => `<button data-b="${b}" class="${b === cfg.barrier ? "on" : ""}">${b}</button>`).join("")}</div></div>
     <div class="meters">
      <div class="meter" id="m-over"><div class="mh"><span class="ml">OVER</span><b class="mv">–</b></div><div class="mbar"><i></i><u></u></div><div class="mf"><span class="mt"></span><span class="mz"></span></div></div>
      <div class="meter" id="m-under"><div class="mh"><span class="ml">UNDER</span><b class="mv">–</b></div><div class="mbar"><i></i><u></u></div><div class="mf"><span class="mt"></span><span class="mz"></span></div></div>
      <div class="meter" id="m-even"><div class="mh"><span class="ml">EVEN</span><b class="mv">–</b></div><div class="mbar"><i></i><u></u></div><div class="mf"><span class="mt"></span><span class="mz"></span></div></div>
      <div class="meter" id="m-odd"><div class="mh"><span class="ml">ODD</span><b class="mv">–</b></div><div class="mbar"><i></i><u></u></div><div class="mf"><span class="mt"></span><span class="mz"></span></div></div></div>
     <div class="recent" id="dg-recent"></div></section>
   <section class="card"><div class="ch"><h3>Frequency vs random</h3><span class="m small">band = ±2σ noise</span></div>
     <div class="vplot" id="dg-vp"><div class="vband"></div><div class="vref"><span>10%</span></div>${[...Array(10).keys()].map(d => `<div class="vb" data-d="${d}"><span class="vv">–</span><div class="vt"><i></i></div><span class="vl">${d}</span></div>`).join("")}</div>
     <div class="insp" id="dg-insp"></div></section>
  </div>
  <div class="dg-two">
   <section class="card"><div class="ch"><h3 id="dg-rollh">Rolling share</h3></div><div id="dg-roll"></div></section>
   <section class="card"><div class="ch"><h3>Next-digit map</h3><span class="m small">row = previous · column = next</span></div><div class="heat" id="dg-heat"><div></div>${[...Array(10).keys()].map(b => `<div class="hax">${b}</div>`).join("")}${[...Array(10).keys()].map(a => `<div class="hax">${a}</div>${[...Array(10).keys()].map(b => `<div class="hc" data-a="${a}" data-b="${b}"><span></span></div>`).join("")}`).join("")}</div><p class="m small" id="dg-heatnote"></p></section>
  </div>
  <div class="dg-two">
   <section class="card"><div class="ch"><h3>Streak lengths</h3><span class="m small" id="dg-runh"></span></div><div id="dg-runs"></div><p class="m small">Left bar = seen · right bar = expected by chance.</p></section>
   <section class="card"><div class="ch"><h3>Ticks since last seen</h3><span class="m small">| = average gap</span></div><div class="gaps" id="dg-gaps">${[...Array(10).keys()].map(d => `<div class="gp"><b>${d}</b><div class="tk"><i></i><u></u></div><span>–</span></div>`).join("")}</div><p class="m small">A digit that is "overdue" is not more likely next: each tick is independent in a fair generator.</p></section>
  </div>
  <section class="card" id="dg-alerts"></section>
  <section class="card strat-desk" id="dg-strat">
   <div class="ch"><h3>Strategy desk</h3><span class="m small">select a digit · maths + confidence</span></div>
   <div class="ctl strat-ctl">
     <label>Family
       <select id="dg-sfam">
         <option value="ou">Over / Under</option>
         <option value="eo">Even / Odd</option>
         <option value="md">Matches / Differs</option>
         <option value="scan">Auto-scan all barriers</option>
       </select>
     </label>
     <label>Digit / barrier
       <div class="pills" id="dg-sdig">${[...Array(10).keys()].map(d => `<button data-d="${d}" class="${d === cfg.stratDigit ? "on" : ""}">${d}</button>`).join("")}</div>
     </label>
   </div>
   <div class="ctl strat-pay">
     <label title="Net profit on a 1-unit stake from Deriv quote">Payout Over <input id="dg-pay-over" type="number" step="0.01" min="0" placeholder="e.g. 0.85" value="${cfg.payOver ?? ""}"></label>
     <label>Under <input id="dg-pay-under" type="number" step="0.01" min="0" placeholder="e.g. 0.85" value="${cfg.payUnder ?? ""}"></label>
     <label>Even <input id="dg-pay-even" type="number" step="0.01" min="0" value="${cfg.payEven ?? ""}"></label>
     <label>Odd <input id="dg-pay-odd" type="number" step="0.01" min="0" value="${cfg.payOdd ?? ""}"></label>
     <label>Matches <input id="dg-pay-matches" type="number" step="0.01" min="0" value="${cfg.payMatches ?? ""}"></label>
     <label>Differs <input id="dg-pay-differs" type="number" step="0.01" min="0" value="${cfg.payDiffers ?? ""}"></label>
   </div>
   <div id="dg-strat-head" class="strat-head"></div>
   <div id="dg-strat-pred" class="strat-pred" hidden></div>
   <div id="dg-strat-cards" class="strat-cards"></div>
   <div id="dg-strat-run" class="strat-run m small"></div>
   <p id="dg-strat-note" class="m small strat-note"></p>
  </section>
  <section class="card"><div class="ch"><h3>Rule lab</h3><span class="m small">tests an idea on history only</span></div>
    <div class="ctl"><label>Behaviour<select id="dg-mode"><option value="reversion">Reversion: bet against a run</option><option value="momentum">Momentum: bet with a run</option></select></label>
     <label>Run length K<input id="dg-k" type="number" min="1" max="20" value="${cfg.k}"></label><label>Payout margin %<input id="dg-edge" type="number" min="0" max="30" step="0.5" value="${cfg.edge}"></label></div><div id="dg-rule"></div></section>
  <details class="card"><summary>Demo auto-trading (demo account only)</summary>
    <p class="m small">Places 1-tick demo contracts through your Supabase function when the rule above fires once per run. It cannot beat the payout margin over time; use it to test the plumbing.</p>
    <div class="ctl"><label>Stake (max 2)<input id="dg-stk" type="number" value="1" min="1" max="2"></label><label>Max trades<input id="dg-max" type="number" value="20" min="1"></label><label>Loss cap<input id="dg-cap" type="number" value="5" min="1"></label><button id="dg-auto" class="pri">Start demo trading</button></div>
    <p id="dg-note" class="m"></p><div id="dg-pl" class="row"></div><div id="dg-log"></div></details>`;

  const $ = id => root.querySelector("#" + id);
  const tape = new Tape($("dg-tape"), 70, d => (cfg.kind === "eo" ? (d % 2 ? "odd" : "even") : d > cfg.barrier ? "hi" : "lo"));
  const orbs = [...root.querySelectorAll(".orb")], vbs = [...root.querySelectorAll(".vb")], hcs = [...root.querySelectorAll(".hc")], gps = [...root.querySelectorAll(".gp")];
  $("dg-mode").value = cfg.mode;
  const visible = () => document.body.dataset.page === "digits";
  const sym = () => symEl()?.value;

  // ---- data ----
  const decoded = () => digitsFromPrices(st.prices, st.pip);
  function addTick(q, e) { const L = st.times.length; if (L && e === st.times[L - 1] && q === st.prices[L - 1]) return false;
    st.prices.push(q); st.times.push(e); if (st.prices.length > 10500) { st.prices.splice(0, 500); st.times.splice(0, 500); } return true; }
  async function load() {
    const s = sym(); if (!s) { setTimeout(load, 300); return; } const tk = ++st.token; st.started = true; st.err = "";
    Object.assign(st, { sym: s, prices: [], times: [], pip: get(s).dec, ready: false }); root.classList.add("loading"); setState("LOADING", "warn"); paintHero(true);
    try { const m = await request({ ticks_history: s, end: "latest", count: 5000, style: "ticks" }, 60000); if (tk !== st.token) return;
      const h = m.history || {}; st.prices = (h.prices || []).map(Number); st.times = (h.times || []).map(Number); if (m.pip_size != null) st.pip = m.pip_size;
    } catch (e) { if (tk !== st.token) return; st.err = "History unavailable (" + e.message + "): using live ticks only."; }
    const fd = get(s), last = st.times.at(-1) ?? 0; fd.ticks.forEach(t => { if (t.e > last) { st.prices.push(t.p); st.times.push(t.e); } });
    st.ready = true; root.classList.remove("loading"); paintHero(true); stats();
  }
  function setState(t, cls) { const n = $("dg-state"); n.className = "live " + (cls || ""); n.lastChild.textContent = t; }

  // ---- live hero: runs on every tick of the selected market ----
  function paintHero(reset) {
    const s = sym(), d = get(s), name = feed.symbols.find(x => x[0] === s)?.[1] || s; $("dg-name").textContent = name;
    const txt = fmt(d), c = changePct(d); $("dg-main").textContent = txt.slice(0, -1); $("dg-dig").textContent = txt.slice(-1);
    $("dg-chg").textContent = (c >= 0 ? "▲ +" : "▼ ") + c.toFixed(2) + "%"; $("dg-chg").className = "chg " + (c >= 0 ? "up" : "dn"); spark(root.querySelector(".tickcard svg"), d.ticks.slice(-90).map(x => x.p));
    const r = rate(d); $("dg-rate").textContent = r ? r.toFixed(1) + " ticks/s" : "";
    const age = d.at ? (Date.now() - d.at) / 1000 : null; if (st.ready) age !== null && age < 12 ? setState("LIVE", "ok") : setState("STALE", "warn");
    if (reset) { const ds = digitsFromPrices(st.prices.length ? st.prices.slice(-60) : d.ticks.map(x => x.p), st.pip ?? d.dec).digits; tape.reset(ds); }
  }
  onTick((s, d) => { chipUpd(s, d); if (s !== sym() || !st.started || !st.ready) return;
    if (!addTick(d.price, d.ticks.at(-1).e)) return;
    if (visible()) { paintHero(false); flash($("dg-dig"), d.dir); tape.add(Number(d.price.toFixed(st.dec ?? d.dec ?? 2).slice(-1))); }
    tradeTick(); schedule(); });

  // ---- market strip ----
  const chips = {};
  function buildStrip() { const box = $("dg-mk"); box.innerHTML = ""; sortedSymbols().forEach(([s, n]) => { const b = el("button", "mchip", `<span>${n}</span><b class="bd" data-k="d">–</b><em data-k="p">…</em>`); b.dataset.s = s; box.appendChild(b); chips[s] = b; chipUpd(s, get(s)); }); markChip(); }
  const chipUpd = (s, d) => { const b = chips[s]; if (!b) return; b.querySelector('[data-k="p"]').textContent = fmt(d); b.querySelector('[data-k="d"]').textContent = d.price == null ? "–" : fmt(d).slice(-1); };
  const markChip = () => { for (const [s, b] of Object.entries(chips)) b.classList.toggle("act", s === sym()); chips[sym()]?.scrollIntoView({ inline: "center", block: "nearest" }); };
  $("dg-mk").onclick = e => { const b = e.target.closest(".mchip"); if (b) { symEl().value = b.dataset.s; symEl().dispatchEvent(new Event("change")); } };
  addEventListener("wolf:markets", buildStrip); addEventListener("wolf:favs", buildStrip);

  // ---- heavy stats: throttled, updates existing nodes in place ----
  let timer = 0; function schedule() { if (timer || !visible()) return; timer = setTimeout(() => { timer = 0; stats(); }, 400); }
  const zone = () => (cfg.kind === "eo" ? d => d % 2 === 0 : d => d > cfg.barrier);
  function meter(id, label, t, theory) { const m = $(id), v = t.rate; m.querySelector(".ml").textContent = label; tween(m.querySelector(".mv"), v * 100, x => x.toFixed(1) + "%");
    m.querySelector(".mbar i").style.width = (v * 100).toFixed(1) + "%"; m.querySelector(".mbar u").style.left = (theory * 100).toFixed(1) + "%";
    m.querySelector(".mt").textContent = "theory " + (theory * 100).toFixed(0) + "%"; const z = m.querySelector(".mz"); z.textContent = "z " + (t.z >= 0 ? "+" : "") + t.z.toFixed(1); z.className = "mz " + (Math.abs(t.z) >= Z ? "n" : Math.abs(t.z) >= 2 ? "w" : ""); }
  function stats() {
    if (!st.ready && !st.prices.length) return; const { digits: all, decimals } = decoded(), n0 = Math.min(cfg.win, all.length), digits = all.slice(-n0), n = digits.length, b = cfg.barrier;
    st.dec = decimals; $("dg-meta").textContent = `${all.length.toLocaleString()} ticks loaded · ${decimals} dp${st.err ? " · " + st.err : ""}`;
    if (n < 30) return; const a = analyseDigits(digits, { barrier: b, short: 100 }), v = verdict(a), last = a.last; st.snap = { a, v, n, b, digits };
    // orbs
    const mx = Math.max(...a.frequencies, .1); orbs.forEach((o, d) => { const s = a.stats[d]; o.querySelector(".fg").setAttribute("stroke-dasharray", `${(C * Math.min(1, s.f / mx)).toFixed(1)} ${C.toFixed(1)}`);
      tween(o.querySelector(".op"), s.f * 100, x => x.toFixed(1) + "%"); const z = o.querySelector(".oz"); z.textContent = (s.z >= 0 ? "+" : "") + s.z.toFixed(1) + "σ"; z.className = "oz" + (s.flag ? " flag" : "");
      o.classList.toggle("hot", d === a.hot); o.classList.toggle("cold", d === a.cold); o.classList.toggle("cur", d === last); o.classList.toggle("sel", d === cfg.digit); o.querySelector(".rk").textContent = d === a.hot ? "▲ most" : d === a.cold ? "▼ least" : ""; });
    // tiles
    const tv = $("t-verdict"); tv.className = "tile " + v.level; tv.querySelector("b").textContent = v.headline; tv.querySelector("span").textContent = "chi-square, parity, runs, transitions";
    $("t-chi").textContent = fmtP(a.chiSquare.p); $("t-chi2").textContent = `χ² ${a.chiSquare.statistic.toFixed(1)} · 9 df`;
    $("t-lag").textContent = (a.lag1 >= 0 ? "+" : "") + a.lag1.toFixed(3); $("t-lag2").textContent = `noise ±${(3 / Math.sqrt(n)).toFixed(3)}`;
    tween($("t-n"), n, x => Math.round(x).toLocaleString()); $("t-n2").textContent = n < 500 ? "collect 500+ for firm reads" : "sample of " + all.length.toLocaleString() + " loaded";
    $("dg-why").innerHTML = `<div class="ch"><h3>What the numbers say</h3></div><ul class="why">${v.notes.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`;
    // meters
    const o = a.overUnder[b]; meter("m-over", `OVER ${b} · digits ${b + 1}–9`, o.over, (9 - b) / 10);
    const u = a.overUnder[b + 1]; meter("m-under", `UNDER ${b + 1} · digits 0–${b}`, u.under, (b + 1) / 10);
    meter("m-even", "EVEN", a.parity.even, .5); meter("m-odd", "ODD", a.parity.odd, .5);
    const zn = zone(), pz = cfg.kind === "eo" ? .5 : (9 - b) / 10, wins = [20, 50, 100].filter(w => w <= n);
    $("dg-recent").innerHTML = `<div class="rc-h">${cfg.kind === "eo" ? "Even" : "Over " + b} in the most recent ticks</div>` + wins.map(w => { const t = proportionTest(digits.slice(-w).filter(zn).length, w, pz);
      return `<div class="rc"><span>last ${w}</span><div class="mbar sm"><i style="width:${(t.rate * 100).toFixed(0)}%"></i><u style="left:${pz * 100}%"></u></div><b class="${Math.abs(t.z) >= 2 ? "w" : ""}">${pc(t.rate, 0)}</b></div>`; }).join("");
    // streak line
    const run = runStats(digits, zn, 12), cur = run.current, lab = cfg.kind === "eo" ? ["EVEN", "ODD"] : [`OVER ${b}`, `UNDER ${b + 1}`];
    $("dg-streak").textContent = `${cur.length}× ${cur.value ? lab[0] : lab[1]} in a row · chance ${pc((cur.value ? pz : 1 - pz) ** cur.length, cur.length > 5 ? 2 : 1)}`; tape.recolor();
    // bars + band
    const sd = Math.sqrt(.09 / n), top = Math.max(.14, ...a.frequencies.map(f => f + .02), .1 + 2.5 * sd), vp = $("dg-vp");
    vp.querySelector(".vband").style.cssText = `--bf:${((.1 - 2 * sd) / top).toFixed(4)};--hf:${(4 * sd / top).toFixed(4)}`; vp.querySelector(".vref").style.cssText = `--bf:${(.1 / top).toFixed(4)}`;
    vbs.forEach((x, d) => { const s = a.stats[d]; const bar = x.querySelector(".vt i"); bar.style.height = (s.f / top * 100).toFixed(1) + "%"; bar.dataset.v = (s.f * 100).toFixed(1);
      x.className = "vb" + (s.flag ? (s.z > 0 ? " up" : " dn") : Math.abs(s.z) > 2 ? " mid" : "") + (d === cfg.digit ? " sel" : "") + (d === last ? " cur" : ""); });
    // inspector for the selected digit
    const D = cfg.digit, ds = a.stats[D], gp = a.gaps[D]; $("dg-insp").innerHTML = `<div class="ih">Digit <b class="bd">${D}</b></div>
      <div class="ig"><div><small>Matches ${D}</small><b>${pc(ds.f, 1)}</b><span class="m">theory 10%</span></div><div><small>Differs ${D}</small><b>${pc(1 - ds.f, 1)}</b><span class="m">theory 90%</span></div>
      <div><small>Since last</small><b>${gp.since}</b><span class="m">avg gap ${Number.isFinite(gp.avg) ? gp.avg.toFixed(1) : "–"}</span></div><div><small>z-score</small><b class="${ds.flag ? "n" : ""}">${ds.z >= 0 ? "+" : ""}${ds.z.toFixed(2)}</b><span class="m">${ds.flag ? "beyond band" : "within noise"}</span></div></div>`;
    // rolling, heat, runs, gaps
    const win = Math.min(100, Math.max(20, Math.floor(n / 5))), step = Math.max(1, Math.floor(n / 150));
    $("dg-rollh").textContent = `Rolling ${cfg.kind === "eo" ? "even" : "over " + b} share · window ${win}`;
    $("dg-roll").innerHTML = lineChart(rolling(digits, zn, win, step), { expected: pz, sd: Math.sqrt(pz * (1 - pz) / win), label: "Rolling share", total: n });
    const T = a.transitions; hcs.forEach(h => { const A = +h.dataset.a, B = +h.dataset.b, z = T.z[A][B]; h.style.setProperty("--k", Math.min(1, Math.abs(z) / 3.5).toFixed(2)); h.dataset.s = z >= 0 ? "p" : "n"; h.firstChild.textContent = T.m[A][B]; h.title = `${A} → ${B}: ${T.m[A][B]} (z ${z.toFixed(2)})`; });
    $("dg-heatnote").textContent = T.adequate ? `Independence test p ${fmtP(T.p)}: ${T.p < .01 ? "dependence detected" : "no dependence found"}.` : "Need ~500+ ticks for a firm independence test.";
    $("dg-runh").textContent = cfg.kind === "eo" ? "even / odd runs" : `over / under ${b} runs`; $("dg-runs").innerHTML = runChart(run.hist, expectedRunHist(n, pz, 12), 12);
    const gm = Math.max(12, ...a.gaps.map(g => g.since), ...a.gaps.map(g => g.avg || 0)); gps.forEach((g, d) => { const x = a.gaps[d]; g.querySelector("i").style.width = Math.min(100, x.since / gm * 100) + "%"; g.querySelector("u").style.left = Math.min(100, (x.avg || 0) / gm * 100) + "%"; g.lastChild.textContent = x.since; });
    drawRule(digits);
    drawStrategy(digits);
    drawPredictor(all, b);
  }
  const wp = id => document.getElementById(id);
  const wpPct = x => Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : "—";
  const wpNum = x => Number.isFinite(x) ? x.toFixed(4) : "—";
  function drawPredictor(all, barrier) {
    const over = predictOverUnder(all, { barrier, kind: "over", payoutProfit: cfg.payOver === "" ? null : Number(cfg.payOver) });
    const under = predictOverUnder(all, { barrier, kind: "under", payoutProfit: cfg.payUnder === "" ? null : Number(cfg.payUnder) });
    const fmtSide = (x, side) => {
      wp(`wp-${side}-side`).textContent = String(barrier);
      wp(`wp-${side}-prob`).textContent = wpPct(x.estimatedProbability);
      wp(`wp-${side}-meta`).textContent = x.status === "invalid-contract" ? "Invalid Deriv contract at this barrier" : `Observed ${wpPct(x.observedRate)} · theoretical ${wpPct(x.baseline)} · ${x.sampleSize.toLocaleString()} ticks`;
      wp(`wp-${side}-bar`).style.width = `${Math.max(0, Math.min(100, (x.estimatedProbability || 0) * 100))}%`;
    };
    fmtSide(over, "over"); fmtSide(under, "under");
    const eligible = [over, under].filter(x => x.status === "candidate-edge").sort((a,b) => (b.expectedValuePerStake ?? -Infinity) - (a.expectedValuePerStake ?? -Infinity));
    const best = eligible[0] || null, shown = best || ((over.sampleSize || 0) >= (under.sampleSize || 0) ? over : under);
    const status = wp("wp-status"); status.textContent = all.length >= 500 ? (best ? "EDGE CANDIDATE" : "NO VALIDATED EDGE") : "COLLECTING";
    status.className = `live ${best ? "ok" : "warn"}`;
    wp("wp-decision-title").textContent = best ? best.side : "NO TRADE";
    wp("wp-decision-note").textContent = best ? "Statistical gates passed in this sample; independently verify quote and risk." : (shown.reasons || ["Insufficient evidence."]).join(" · ");
    wp("wp-side").textContent = shown.side || `Invalid ${shown.kind?.toUpperCase() || "contract"}`;
    wp("wp-ci").textContent = shown.confidenceInterval95 ? `${wpPct(shown.confidenceInterval95.low)} – ${wpPct(shown.confidenceInterval95.high)}` : "—";
    wp("wp-brier").textContent = Number.isFinite(shown.validation?.brier) ? wpNum(shown.validation.brier) : "—";
    wp("wp-be").textContent = shown.breakEvenProbability == null ? "Enter quote" : wpPct(shown.breakEvenProbability);
    wp("wp-ev").textContent = shown.expectedValuePerStake == null ? "—" : `${shown.expectedValuePerStake >= 0 ? "+" : ""}${wpNum(shown.expectedValuePerStake)}`;
    wp("wp-oos").textContent = shown.validation?.n?.toLocaleString?.() ?? "0";
    wp("wp-reasons").textContent = best ? "All configured statistical and payout gates passed. This remains a candidate, not proof of a persistent market edge." : [...new Set([...(over.reasons || []), ...(under.reasons || [])])].join(" · ");
  }

  function drawRule(digits) {
    const k = Math.max(1, Math.min(20, Math.round(cfg.k))), edge = Math.max(0, Math.min(.3, cfg.edge / 100)), r = testRule(digits, { kind: cfg.kind, runLength: k, barrier: cfg.barrier, mode: cfg.mode, edge }), t = proportionTest(r.wins, r.bets, r.expectedRate || .5);
    const ln = (nme, s) => `<div class="row"><span>${nme}</span><span class="${Math.abs(s.z) >= 2 ? "w" : ""}">${s.bets ? `${s.bets} bets · ${pc(s.hitRate)} vs ${pc(s.expectedRate)} · z ${s.z.toFixed(2)}` : "no bets"}</span></div>`;
    $("dg-rule").innerHTML = `<div class="rule2"><div>${[["Events (one per run)", r.bets], ["Hit rate / chance", `${pc(r.hitRate)} / ${pc(r.expectedRate)}`], ["Break-even hit rate", pc(r.breakEven)], ["z-score · p", `${Number.isFinite(r.z) ? r.z.toFixed(2) : "–"} · ${fmtP(t.pValue)}`], ["Net (stakes, margin applied)", (r.net >= 0 ? "+" : "") + r.net.toFixed(1)]].map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join("")}${ln("First 70%", r.inSample)}${ln("Last 30% (out of sample)", r.outSample)}</div><div>${equityChart(r.curve)}</div></div>
      <p class="m small">${!r.bets ? "No qualifying runs in this sample." : Math.abs(r.z) < 2 ? "Hit rate is within noise of chance: no evidence of an edge. After the payout margin the expected result is a slow loss." : "|z| above 2 happens by chance about 1 time in 20 per rule tried. If the last 30% disagrees with the first 70%, it was noise."}</p>`;
  }


  function drawStrategy(digits) {
    const fam = cfg.stratFamily || "ou";
    const dig = Math.max(0, Math.min(9, Math.round(+cfg.stratDigit || 0)));
    const payout = {
      over: cfg.payOver === "" || cfg.payOver == null ? null : +cfg.payOver,
      under: cfg.payUnder === "" || cfg.payUnder == null ? null : +cfg.payUnder,
      even: cfg.payEven === "" || cfg.payEven == null ? null : +cfg.payEven,
      odd: cfg.payOdd === "" || cfg.payOdd == null ? null : +cfg.payOdd,
      matches: cfg.payMatches === "" || cfg.payMatches == null ? null : +cfg.payMatches,
      differs: cfg.payDiffers === "" || cfg.payDiffers == null ? null : +cfg.payDiffers,
    };
    // hide digit pills when scanning or even/odd
    const digRow = $("dg-sdig");
    if (digRow) digRow.closest("label").style.display = (fam === "eo" || fam === "scan") ? "none" : "";
    let desk;
    try {
      desk = strategyDesk(digits, { family: fam, digitOrBarrier: dig, payout, runK: cfg.k });
    } catch (e) {
      $("dg-strat-head").innerHTML = `<b class="n">Strategy desk error</b>`;
      $("dg-strat-cards").innerHTML = "";
      $("dg-strat-run").textContent = "";
      $("dg-strat-note").textContent = e.message;
      const pred = $("dg-strat-pred"); if (pred) { pred.hidden = true; pred.innerHTML = ""; }
      return;
    }
    st.desk = desk;
    const toneCls = desk.tone === "good" ? "y" : desk.tone === "warn" ? "w" : "m";
    $("dg-strat-head").innerHTML = `<div class="strat-title"><b class="${toneCls}">${esc(desk.headline)}</b><span class="m small">${esc(desk.title)} · ${desk.sampleSize.toLocaleString()} ticks</span></div>`;

    // Prediction banner
    const predEl = $("dg-strat-pred");
    if (predEl) {
      if (desk.prediction) {
        const p = desk.prediction;
        const cls = desk.tone === "good" ? "pred-good" : "pred-watch";
        predEl.hidden = false;
        predEl.className = "strat-pred " + cls;
        predEl.innerHTML = `<div class="pred-main"><span class="pred-badge">${desk.tone === "good" ? "TRADE IDEA" : "WATCH"}</span>
          <b>${esc(p.side)}</b>
          <span class="pred-conf">Confidence ${p.confidence}</span>
          <span class="m">est ${fmtPct(p.estimate)} · theory ${fmtPct(p.theory, 0)}${p.ev != null ? ` · EV ${fmtEV(p.ev)}` : ""}</span>
        </div>
        <p class="pred-msg m">${esc(p.message)}</p>
        ${desk.tone === "good" ? `<button class="pri sm" id="dg-strat-buy" data-type="${esc(p.contractType || "")}" data-barrier="${p.barrier != null ? p.barrier : ""}">Demo trade ${esc(p.side)}</button>` : ""}`;
        const buy = $("dg-strat-buy");
        if (buy) buy.onclick = () => {
          const type = buy.dataset.type, barrier = buy.dataset.barrier === "" ? null : +buy.dataset.barrier;
          if (!type) return toast("Unknown contract type", "", 2500);
          placeFromDesk({ type, barrier, label: p.side });
        };
      } else {
        predEl.hidden = true;
        predEl.innerHTML = "";
      }
    }

    $("dg-strat-cards").innerHTML = desk.cards.map(c => {
      const stc = c.status === "candidate" ? "cand" : c.status === "watch" ? "watch" : "none";
      const confBar = Math.round(c.confidence);
      const canTrade = c.contractType && (c.status === "candidate" || c.status === "watch");
      return `<div class="scard ${stc}" data-type="${esc(c.contractType || "")}" data-barrier="${c.barrier != null ? c.barrier : ""}" data-label="${esc(c.label)}">
        <div class="sc-h"><b>${esc(c.label)}</b><span class="sc-st">${c.status}</span></div>
        <div class="sc-grid">
          <div><span class="m">Observed</span><b>${fmtPct(c.observed)}</b></div>
          <div><span class="m">Theory</span><b>${fmtPct(c.theory, 0)}</b></div>
          <div><span class="m">Estimate</span><b>${fmtPct(c.estimate)}</b></div>
          <div><span class="m">95% CI</span><b>${fmtPct(c.ci.low)}–${fmtPct(c.ci.high)}</b></div>
          <div><span class="m">z</span><b>${fmtZ(c.z)}</b></div>
          <div><span class="m">Stability</span><b>${(c.stability * 100).toFixed(0)}%</b></div>
          <div><span class="m">EV / stake</span><b class="${c.expectedValue > 0 ? "y" : c.expectedValue < 0 ? "n" : ""}">${fmtEV(c.expectedValue)}</b></div>
          <div><span class="m">Break-even</span><b>${c.breakEven != null ? fmtPct(c.breakEven) : "–"}</b></div>
        </div>
        <div class="sc-conf"><span>Confidence ${confBar}</span><div class="sc-bar"><i style="width:${confBar}%"></i></div></div>
        ${c.reasons.length ? `<ul class="sc-why">${c.reasons.slice(0, 3).map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
        ${canTrade ? `<button class="ghost sm sc-buy">Demo ${esc(c.label)}</button>` : ""}
      </div>`;
    }).join("");
    $("dg-strat-cards").querySelectorAll(".sc-buy").forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const card = btn.closest(".scard");
        if (!card) return;
        placeFromDesk({
          type: card.dataset.type,
          barrier: card.dataset.barrier === "" ? null : +card.dataset.barrier,
          label: card.dataset.label,
        });
      };
    });

    let runTxt = "";
    if (desk.runInfo) {
      const r = desk.runInfo;
      runTxt = `Current ${r.zone} run length: <b>${r.currentLength}</b>${Number.isFinite(r.z) ? ` · runs z ${fmtZ(r.z)}` : ""}. Longest in sample: ${r.longest}.`;
    }
    if (desk.digitShare) {
      const s = desk.digitShare;
      runTxt += (runTxt ? " · " : "") + `Digit ${s.digit} share ${fmtPct(s.share)} (theory 10%, z ${fmtZ(s.z)}).`;
    }
    if (desk.context.gap) {
      const g = desk.context.gap;
      runTxt += (runTxt ? " · " : "") + `Ticks since last ${desk.context.digit}: <b>${g.since}</b>${Number.isFinite(g.avg) ? ` (avg gap ${g.avg.toFixed(1)})` : ""}.`;
    }
    $("dg-strat-run").innerHTML = runTxt || "—";
    $("dg-strat-note").textContent = desk.disclaimer;
  }

  async function placeFromDesk(sg) {
    if (trade.busy) return toast("Trade in progress", "", 2000);
    if (!st.sym) return toast("Pick a market first", "", 2500);
    const stake = Math.min(2, +$("dg-stk")?.value || 1);
    trade.busy = true;
    try {
      const payload = { mode: "buy", symbol: st.sym, type: sg.type, stake };
      if (sg.barrier != null && Number.isFinite(sg.barrier)) payload.barrier = sg.barrier;
      const r = await callFn("digits", payload);
      const t = { id: r.contract_id, label: sg.label, stake: r.stake ?? stake, profit: null };
      trade.rows.unshift(t); trade.n++; trade.lastT = Date.now();
      toast(`Demo ${sg.label} placed`, "ok", 2500);
      setTimeout(() => settle(t), 3500);
      drawTrade();
    } catch (e) {
      toast("Trade failed: " + e.message, "", 4000);
    } finally {
      trade.busy = false;
    }
  }

  // ---- demo trading (unchanged behaviour: demo only, via Supabase function) ----
  function signalNow() { const d = decoded().digits, k = Math.max(1, Math.round(cfg.k)), b = cfg.barrier; if (d.length < k + 2) return null;
    const zf = cfg.kind === "eo" ? x => x % 2 : x => (x > b ? 1 : 0), z = zf(d.at(-1)); for (let i = 1; i <= k; i++) if (zf(d.at(-i)) !== z) return null; if (zf(d.at(-k - 1)) === z) return null;
    const betB = cfg.mode === "momentum" ? z === 1 : z === 0; if (cfg.kind === "eo") return { type: betB ? "DIGITODD" : "DIGITEVEN", label: betB ? "ODD" : "EVEN" };
    return betB ? { type: "DIGITOVER", barrier: b, label: "OVER " + b } : { type: "DIGITUNDER", barrier: b + 1, label: "UNDER " + (b + 1) }; }
  const row = (a, b, c = "") => `<div class="row"><span>${a}</span><span class="${c}">${b}</span></div>`;
  async function settle(t, k = 0) { try { const r = await callFn("digits", { mode: "status", contract_id: t.id }); if (r.sold) { t.profit = +r.profit; trade.pl += t.profit; drawTrade(); return; } } catch (_) {} if (k < 8) setTimeout(() => settle(t, k + 1), 2500); }
  async function place(sg) { trade.busy = true; trade.lastT = Date.now();
    try { const r = await callFn("digits", { mode: "buy", symbol: st.sym, type: sg.type, barrier: sg.barrier, stake: Math.min(2, +$("dg-stk").value || 1) }); const t = { id: r.contract_id, label: sg.label, stake: r.stake, profit: null }; trade.rows.unshift(t); trade.n++; setTimeout(() => settle(t), 3500); }
    catch (e) { $("dg-note").textContent = e.message; if (/limit|log|owner/i.test(e.message)) stopTrade(); } finally { trade.busy = false; drawTrade(); } }
  function stopTrade() { trade.run = false; $("dg-auto").textContent = "Start demo trading"; }
  function tradeTick() { if (!trade.run || trade.busy || Date.now() - trade.lastT < 3000) return; if (trade.n >= (+$("dg-max").value || 20) || trade.pl <= -(+$("dg-cap").value || 5)) { $("dg-note").textContent = "Stopped: session limit reached."; stopTrade(); return; } const sg = signalNow(); if (sg) place(sg); }
  function drawTrade() { $("dg-pl").innerHTML = `<span>Trades ${trade.n} · session P/L</span><b class="${trade.pl >= 0 ? "y" : "n"}">${trade.pl >= 0 ? "+" : ""}${trade.pl.toFixed(2)}</b>`;
    $("dg-log").innerHTML = trade.rows.slice(0, 10).map(t => row(`#${t.id} ${t.label} $${t.stake}`, t.profit == null ? "open" : (t.profit >= 0 ? "+" : "") + t.profit.toFixed(2), t.profit == null ? "m" : t.profit >= 0 ? "y" : "n")).join(""); }
  $("dg-auto").onclick = () => { if (trade.run) return stopTrade(); Object.assign(trade, { run: true, n: 0, pl: 0 }); $("dg-note").textContent = ""; $("dg-auto").textContent = "Stop demo trading"; };

  // ---- export ----
  const download = (name, text, type = "text/csv") => { const u = URL.createObjectURL(new Blob([text], { type })), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1500); };
  $("dg-csv").onclick = () => { const { digits } = decoded(); const n = Math.min(cfg.win, digits.length); if (!n) return toast("Nothing loaded yet", "", 2500);
    const P = st.prices.slice(-n), T = st.times.slice(-n), D = digits.slice(-n); download(`${st.sym}_digits_${n}.csv`, "epoch,price,last_digit\n" + P.map((p, i) => `${T[i]},${p},${D[i]}`).join("\n")); toast(`Exported ${n.toLocaleString()} ticks`, "ok", 2500); };
  $("dg-copy").onclick = async () => { const x = st.snap; if (!x) return toast("Nothing to copy yet", "", 2500); const { a, v, n, b } = x, o = a.overUnder[b];
    const txt = [`${$("dg-name").textContent} · last ${n} ticks`, `Verdict: ${v.headline}`, `Chi-square p ${fmtP(a.chiSquare.p)} · lag-1 ${a.lag1.toFixed(3)}`, `Digit shares: ` + a.stats.map(s => `${s.d}:${(s.f * 100).toFixed(1)}%`).join(" "), `Over ${b}: ${pc(o.over.rate)} (theory ${pc(o.over.p, 0)}) · Even ${pc(a.parity.even.rate)}`].join("\n");
    try { await navigator.clipboard.writeText(txt); toast("Summary copied", "ok", 2500); } catch { toast("Copy blocked by the browser", "", 3000); } };
  mountScanner($("dg-scan"), { select: s => { symEl().value = s; symEl().dispatchEvent(new Event("change")); window.scrollTo(0, 0); document.getElementById("pages").scrollTo({ top: 0, behavior: "smooth" }); } });
  mountAlerts($("dg-alerts"));

  // ---- wiring ----
  const segBind = (id, key, num) => { $(id).onclick = e => { const b = e.target.closest("button"); if (!b) return; cfg[key] = num ? +b.dataset.v : b.dataset.v; save(); $(id).querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); if (key === "kind") tape.recolor(); stats(); }; };
  segBind("dg-win", "win", true); segBind("dg-kind", "kind", false);
  $("dg-bar").onclick = e => { const b = e.target.closest("button"); if (!b) return; cfg.barrier = +b.dataset.b; save(); $("dg-bar").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); stats(); };
  $("dg-orbs").onclick = e => { const o = e.target.closest(".orb"); if (o) { cfg.digit = +o.dataset.d; save(); stats(); } };
  $("dg-vp").onclick = e => { const o = e.target.closest(".vb"); if (o) { cfg.digit = +o.dataset.d; save(); stats(); } };
  const num = (id, key) => { $(id).onchange = () => { cfg[key] = +$(id).value; save(); stats(); }; }; num("dg-k", "k"); num("dg-edge", "edge");
  $("dg-sfam").value = cfg.stratFamily || "ou";
  $("dg-sfam").onchange = () => { cfg.stratFamily = $("dg-sfam").value; save(); stats(); };
  $("dg-sdig").onclick = e => { const b = e.target.closest("button"); if (!b) return; cfg.stratDigit = +b.dataset.d; save(); $("dg-sdig").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); stats(); };
  const payBind = (id, key) => { $(id).onchange = () => { cfg[key] = $(id).value; if (key === "payOver" && wp("wp-pay-over")) wp("wp-pay-over").value = $(id).value; if (key === "payUnder" && wp("wp-pay-under")) wp("wp-pay-under").value = $(id).value; save(); stats(); }; };
  payBind("dg-pay-over", "payOver"); payBind("dg-pay-under", "payUnder");
  [ ["wp-pay-over", "payOver", "dg-pay-over"], ["wp-pay-under", "payUnder", "dg-pay-under"] ].forEach(([id, key, mirror]) => {
    $(id).onchange = () => { cfg[key] = $(id).value; $(mirror).value = $(id).value; save(); stats(); };
    $(mirror).addEventListener("input", () => { $(id).value = $(mirror).value; });
  });
  payBind("dg-pay-even", "payEven"); payBind("dg-pay-odd", "payOdd");
  payBind("dg-pay-matches", "payMatches"); payBind("dg-pay-differs", "payDiffers");

  $("dg-mode").onchange = () => { cfg.mode = $("dg-mode").value; save(); stats(); };
  symEl().addEventListener("change", () => { markChip(); if (st.started) load(); });
  addEventListener("wolf:page", e => { if (e.detail === "digits") { markChip(); if (!st.started) load(); else { paintHero(true); stats(); } } });
  setInterval(() => { if (visible() && st.started) paintHero(false); }, 3000);
  if (feed.symbols.length) buildStrip();
  if (document.body.dataset.page === "digits") load();
}
