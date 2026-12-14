// MT5 Web workspace v2 (desktop): slim top bar, left icon rail, every tool opens in its own movable window.
// Panels are only MOVED, never rebuilt, so every existing button keeps working. Phones keep the single-column app layout.
const $ = id => document.getElementById(id), card = id => { const e = $(id); return e ? e.closest(".card") : null; };
const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
if (!localStorage.getItem("mt5v")) { localStorage.setItem("theme", JSON.stringify("mt5")); localStorage.setItem("mt5v", "1"); }
const big = matchMedia("(min-width: 1100px)"), sec = t => document.querySelector(`.tab[data-t="${t}"]`);
const price = () => { const s = $("sym"), r = s && document.querySelector(`#mw [data-s="${s.value}"]`); return r ? r.lastElementChild.textContent.trim().split(" ")[0] : "-"; };

function widget() {
  const w = el("div", "oct");
  w.innerHTML = `<div class="octh"><span>ONE-CLICK TRADING (DEMO)</span><span class="x">×</span></div>
   <div class="octb"><button class="sell"><small>FALL</small><b class="op">-</b></button>
   <div class="octm"><input class="oks" type="number" value="1" min="1" step="1"><span class="stp"><button class="mn">−</button><button class="pl">+</button></span>
   <select class="oke"><option value="1">1 min</option><option value="3">3 min</option><option value="5">5 min</option><option value="10">10 min</option></select></div>
   <button class="buy"><small>RISE</small><b class="op">-</b></button></div><div class="octs"></div>`;
  const stake = w.querySelector(".oks");
  const fire = id => { for (const [v, dst] of [[stake.value, "bs"], [w.querySelector(".oke").value, "bd"]]) { const t = $(dst); if (t) { t.value = v; t.dispatchEvent(new Event("change")); } } const b = $(id); if (b) b.click(); };
  w.querySelector(".buy").onclick = () => fire("brise"); w.querySelector(".sell").onclick = () => fire("bfall");
  w.querySelector(".mn").onclick = () => { stake.value = Math.max(1, +stake.value - 1); }; w.querySelector(".pl").onclick = () => { stake.value = Math.min(5, +stake.value + 1); };
  w.querySelector(".x").onclick = () => w.classList.add("off");
  setInterval(() => { const p = price(); w.querySelectorAll(".op").forEach(b => b.textContent = p); const m = $("bmsg"); if (m && m.textContent) w.querySelector(".octs").textContent = m.textContent; }, 1000);
  return w;
}
function toolbar() {
  const bar = $("bar"); if (!bar) return; const t = el("span", "tickr"), brand = bar.querySelector(".brand"); brand ? brand.after(t) : bar.prepend(t);
  setInterval(() => { const s = $("sym"), row = s && document.querySelector(`#mw [data-s="${s.value}"]`); t.innerHTML = row ? `<b>${s.selectedOptions[0].text}</b>${row.lastElementChild.innerHTML}` : ""; }, 1000);
  const g = el("span", "tfs"), btn = (txt, sel, v) => { const b = el("button", "tfb"); b.textContent = txt; b.dataset.sel = sel; b.dataset.v = v; b.onclick = () => { const s = $(sel); s.value = v; s.dispatchEvent(new Event("change")); }; g.appendChild(b); };
  [["M1", 60], ["M5", 300], ["M15", 900], ["H1", 3600]].forEach(([n, v]) => btn(n, "tf", v)); [["Candles", "c"], ["Line", "l"], ["Area", "a"]].forEach(([n, v]) => btn(n, "ct", v));
  const no = el("button", "pri neword"); no.textContent = "+ New Order"; no.onclick = () => { const w = document.querySelector(".oct"); if (w) w.classList.toggle("off"); };
  t.after(g); bar.appendChild(no);
  setInterval(() => g.querySelectorAll(".tfb").forEach(b => b.classList.toggle("on", ($(b.dataset.sel) || {}).value === b.dataset.v)), 400);
}
function watchTools() {
  const mw = $("mw"); if (!mw) return; const q = el("input", "mwq"); q.placeholder = "Search symbol…"; mw.parentElement.insertBefore(q, mw);
  setInterval(() => { const f = q.value.trim().toLowerCase(), cur = ($("sym") || {}).value;
    mw.querySelectorAll("[data-s]").forEach(r => { r.style.display = !f || r.textContent.toLowerCase().includes(f) ? "" : "none"; r.classList.toggle("act", r.dataset.s === cur); }); }, 500);
}
const RAIL = [["a", "📋", "Signals"], ["t", "💱", "Trade"], ["h", "🕘", "History"], ["r", "🤖", "Robots"], ["g", "🔢", "Digits"], ["x", "🧩", "Deriv Bot"], ["d", "🐺", "Hound"], ["e", "🧪", "Lab"], ["b", "☁️", "Cloud"], ["c", "⚙️", "Tools"], ["s", "🎛️", "Chart"]];
const wins = {}, cache = {}; let zTop = 60;
function content(key) {
  if (cache[key]) return cache[key];
  const d = el("div", "wbi");
  if (key === "a") { ["chk", "msx", "stats"].forEach(id => { const c = card(id); if (c) d.appendChild(c); }); return d; }
  if (key === "s") { d.classList.add("cfg"); const row = (label, node) => { const r = el("div", "row"); r.innerHTML = `<span>${label}</span>`; r.appendChild(node); d.appendChild(r); };
    ["tE", "tD", "tB", "tM", "tI", "tS"].forEach(id => { const e = $(id); if (e && e.closest("label")) d.appendChild(e.closest("label")); });
    [["tz", "Time zone"], ["theme", "Theme"], ["lay", "Charts on screen"]].forEach(([id, l]) => { const e = $(id); if (e) row(l, e); });
    const bt = el("div", "row"); ["shot", "fs", "clr"].forEach(id => { const e = $(id); if (e) bt.appendChild(e); }); d.appendChild(bt); cache.s = d; return d; }
  const s = sec(key); if (!s) return null; s.hidden = false; return s;
}
function drag(w) { const h = w.querySelector(".wh");
  h.onpointerdown = e => { if (e.target.classList.contains("wx") || e.target.classList.contains("wp")) return; const ox = e.clientX - w.offsetLeft, oy = e.clientY - w.offsetTop; h.setPointerCapture(e.pointerId);
    h.onpointermove = m => { w.style.left = Math.max(0, m.clientX - ox) + "px"; w.style.top = Math.max(0, m.clientY - oy) + "px"; }; h.onpointerup = () => { h.onpointermove = null; }; }; }
const mark = () => document.querySelectorAll(".rail button").forEach(b => b.classList.toggle("on", !!wins[b.dataset.k] && !wins[b.dataset.k].hidden));
function openWin(key, title) {
  let w = wins[key];
  if (!w) { const c = content(key); if (!c) return; w = el("div", "win"); w.hidden = true;
    w.innerHTML = `<div class="wh"><b>${title}</b><span><span class="wp" title="Keep this window open">📌</span><span class="wx">×</span></span></div><div class="wb"></div>`;
    w.querySelector(".wb").appendChild(c); document.body.appendChild(w); wins[key] = w; drag(w); w.onpointerdown = () => { w.style.zIndex = ++zTop; };
    w.querySelector(".wx").onclick = () => { w.hidden = true; mark(); }; w.querySelector(".wp").onclick = e => { w.classList.toggle("pin"); e.stopPropagation(); }; }
  const show = w.hidden;
  if (show) { Object.values(wins).forEach(o => { if (o !== w && !o.classList.contains("pin")) o.hidden = true; });   // one tool at a time, unless pinned
    const n = Object.values(wins).filter(o => o !== w && !o.hidden).length; if (!w.style.left) { w.style.left = 336 + 30 * n + "px"; w.style.top = 62 + 30 * n + "px"; } }
  w.hidden = !show; w.style.zIndex = ++zTop; mark();
}
function build() {
  toolbar(); watchTools(); const w = widget();
  if (!big.matches) { const a = sec("a"); if (a) a.prepend(w); return; }
  const wrap = $("wrap"), charts = $("charts"), tabs = $("tabs"); if (!wrap || !charts || !tabs) return;
  document.body.classList.add("term-on");
  const term = el("div", "term"), rail = el("nav", "rail"), left = el("aside", "tleft"), center = el("div", "tcenter"), store = el("div", "tdock"); store.id = "winstore"; store.hidden = true;
  RAIL.forEach(([k, ic, name]) => { const b = el("button", ""); b.dataset.k = k; b.title = name; b.innerHTML = `${ic}<small>${name}</small>`; b.onclick = () => openWin(k, name); rail.appendChild(b); });
  const mw = card("mw"); if (mw) left.appendChild(mw);
  const mainCard = charts.querySelector(".card:has(#main)"); if (mainCard) mainCard.appendChild(w); center.appendChild(charts);
  store.appendChild(tabs); const cfg = content("s"); if (cfg) store.appendChild(cfg); // chart controls leave the top bar now
  ["a", "b", "d", "e", "c"].forEach(t => { const s = sec(t); if (s) { s.hidden = true; store.appendChild(s); } });
  term.append(rail, left, center); wrap.replaceWith(term); document.body.appendChild(store);
}
build(); big.addEventListener("change", () => location.reload());
