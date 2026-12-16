// Home dashboard: live hero for the selected market, digit pulse, and a grid of every market ticking in real time.
import { feed, onTick, get, fmt, changePct, lastDigit, rate, sortedSymbols } from "./feed.js";
import { mountScanner } from "./scanner.js";
import { el, flash, spark, sparkSvg, Tape } from "./live-ui.js";
const root = document.getElementById("p-home"), sym = () => document.getElementById("sym");
if (root) {
  const go = p => dispatchEvent(new CustomEvent("wolf:go", { detail: p }));
  const pick = s => { sym().value = s; sym().dispatchEvent(new Event("change")); };
  root.innerHTML = `
  <div class="pgh"><h1 id="hi">Markets</h1><p>Live synthetic-index ticks from Deriv. Pick a market, then jump into Digits or the Chart.</p></div>
  <section class="hero card">
    <div class="hero-l"><div class="hero-top"><h2 id="h-name">—</h2><span class="live"><i class="ldot"></i>LIVE</span></div>
      <div class="bigp" id="h-price"><span id="h-main">…</span><span id="h-dig" class="bd">–</span></div>
      <div class="hchg"><b id="h-chg" class="chg">0.00%</b><span class="m" id="h-sub">since you opened the app</span></div>
      <div class="hbtns"><button class="pri" id="h-digits">Open Digits analysis →</button><button class="ghost" id="h-chart">Open chart</button></div></div>
    <div class="hero-r">${sparkSvg("h")}<div class="stats4"><div><small>Ticks / sec</small><b id="s-rate">–</b></div><div><small>Session high</small><b id="s-hi">–</b></div><div><small>Session low</small><b id="s-lo">–</b></div><div><small>Ticks seen</small><b id="s-n">0</b></div></div></div>
  </section>
  <section class="card"><div class="ch"><h3>Digit pulse</h3><span class="m small" id="pulse-sub">last 30 ticks</span></div><div id="pulse-tape"></div>
    <div class="mbars" id="pulse-bars"></div></section>
  <section class="card" id="home-scan"></section>
  <div class="ch gh"><h3>All markets</h3><span class="m small">tap a market to select it</span></div>
  <div class="mgrid" id="mgrid"></div>`;
  const $ = id => root.querySelector("#" + id), grid = $("mgrid");
  const tape = new Tape($("pulse-tape"), 70, d => (d % 2 ? "odd" : "even")), bars = $("pulse-bars");
  bars.innerHTML = [...Array(10).keys()].map(d => `<div class="mb2"><i style="height:10%"></i><span>${d}</span></div>`).join("");
  const cards = {};
  const buildGrid = () => { grid.innerHTML = ""; Object.keys(cards).forEach(k => delete cards[k]);
    sortedSymbols().forEach(([s, n], i) => { const c = el("div", "mk", `<div class="mk-h"><span>${n}</span><b class="bd" data-k="d">–</b></div><div class="mk-p" data-k="p">…</div>${sparkSvg("m" + i)}<div class="mk-f"><em data-k="c" class="chg">0.00%</em><span class="mk-a"><button data-a="digits">Digits</button><button data-a="chart">Chart</button></span></div>`);
      c.dataset.s = s; c.tabIndex = 0; grid.appendChild(c); cards[s] = c; paintCard(s); }); mark(); };
  const paintCard = s => { const c = cards[s]; if (!c) return; const d = get(s), p = changePct(d);
    const pe = c.querySelector('[data-k="p"]'); pe.textContent = fmt(d); const ce = c.querySelector('[data-k="c"]'); ce.textContent = (p >= 0 ? "+" : "") + p.toFixed(2) + "%"; ce.className = "chg " + (p >= 0 ? "up" : "dn");
    c.querySelector('[data-k="d"]').textContent = lastDigit(d) ?? "–"; spark(c.querySelector("svg"), d.ticks.slice(-50).map(x => x.p)); c.dataset.dir = d.dir; };
  const mark = () => grid.querySelectorAll(".mk").forEach(c => c.classList.toggle("act", c.dataset.s === sym().value));
  grid.onclick = e => { const c = e.target.closest(".mk"); if (!c) return; pick(c.dataset.s); const a = e.target.closest("[data-a]"); if (a) go(a.dataset.a); };
  grid.onkeydown = e => { if (e.key === "Enter" && e.target.classList.contains("mk")) pick(e.target.dataset.s); };

  let tapeSym = null;
  const paintHero = (full = false) => { const s = sym().value, d = get(s), p = changePct(d), name = feed.symbols.find(x => x[0] === s)?.[1] || s;
    $("h-name").textContent = name; const txt = fmt(d), dig = txt.slice(-1); $("h-main").textContent = txt.slice(0, -1); $("h-dig").textContent = dig;
    const ch = $("h-chg"); ch.textContent = (p >= 0 ? "▲ +" : "▼ ") + p.toFixed(2) + "%"; ch.className = "chg " + (p >= 0 ? "up" : "dn");
    $("s-rate").textContent = rate(d) ? rate(d).toFixed(1) : "–"; $("s-hi").textContent = d.hi == null ? "–" : d.hi.toFixed(d.dec ?? 2); $("s-lo").textContent = d.lo == null ? "–" : d.lo.toFixed(d.dec ?? 2); $("s-n").textContent = d.n.toLocaleString();
    spark(root.querySelector(".hero svg"), d.ticks.slice(-120).map(x => x.p));
    const digs = d.ticks.map(x => Number(x.p.toFixed(d.dec ?? 2).slice(-1)));
    if (full || tapeSym !== s) { tapeSym = s; tape.reset(digs); }
    const cnt = Array(10).fill(0); digs.slice(-200).forEach(x => cnt[x]++); const mx = Math.max(...cnt, 1);
    bars.querySelectorAll(".mb2").forEach((b, i) => { b.firstChild.style.height = Math.max(6, cnt[i] / mx * 100) + "%"; b.title = `${i}: ${cnt[i]}`; });
    return digs; };
  onTick((s, d) => {
    paintCard(s); if (s !== sym().value) return; const digs = paintHero();
    const m = $("h-price"); flash(m, d.dir); if (digs.length) tape.add(digs.at(-1));
  });
  sym().addEventListener("change", () => { paintHero(true); mark(); });
  addEventListener("wolf:markets", () => { buildGrid(); paintHero(true); }); addEventListener("wolf:favs", buildGrid);
  mountScanner($("home-scan"), { select: pick });
  $("h-digits").onclick = () => go("digits"); $("h-chart").onclick = () => go("chart");
  const hr = new Date().getHours(); $("hi").textContent = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  if (feed.symbols.length) { buildGrid(); paintHero(true); }
}
