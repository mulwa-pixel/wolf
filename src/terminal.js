// Desktop: re-tiles the existing panels into a dense terminal workspace (watch left, charts centre, signal + ticket right, dock below).
// Phones keep the single-column app layout. No panel code changes: panels are only moved, so every button keeps working.
const $ = id => document.getElementById(id), card = id => { const e = $(id); return e ? e.closest(".card") : null; };
const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
const big = matchMedia("(min-width: 1100px)"), sec = t => document.querySelector(`.tab[data-t="${t}"]`);

function ticket() {
  const c = el("div", "card tkt");
  c.innerHTML = `<h3>Demo trade ticket</h3><div class="row"><span>Stake</span><input id="tks" type="number" value="1" min="1" step="1"></div>
    <div class="row"><span>Expiry (min)</span><input id="tkd" type="number" value="1" min="1" step="1"></div>
    <div class="tbtns"><button class="buy">RISE</button><button class="sell">FALL</button></div><p class="m" id="tkm">Demo account only. Uses the Demo bot settings (Tools).</p>`;
  const fire = id => { for (const [src, dst] of [["tks", "bs"], ["tkd", "bd"]]) { const t = $(dst); if (t) { t.value = $(src).value; t.dispatchEvent(new Event("change")); } } const b = $(id); if (b) b.click(); };
  c.querySelector(".buy").onclick = () => fire("brise"); c.querySelector(".sell").onclick = () => fire("bfall");
  setInterval(() => { const m = $("bmsg"); if (m && m.textContent) $("tkm").textContent = m.textContent; }, 1000);
  return c;
}
function ticker() {
  const bar = $("bar"); if (!bar) return; const t = el("span", "tickr"), brand = bar.querySelector(".brand"); brand ? brand.after(t) : bar.prepend(t);
  setInterval(() => { const s = $("sym"), row = s && document.querySelector(`#mw [data-s="${s.value}"]`); t.innerHTML = row ? `<b>${s.selectedOptions[0].text}</b>${row.lastElementChild.innerHTML}` : ""; }, 1000);
}
function build() {
  const tk = ticket(); ticker();
  if (!big.matches) { const a = sec("a"); if (a) a.prepend(tk); return; }
  const wrap = $("wrap"), charts = $("charts"), tabs = $("tabs"); if (!wrap || !charts || !tabs) return;
  document.body.classList.add("term-on");
  const term = el("div", "term"), left = el("aside", "tleft"), center = el("div", "tcenter"), right = el("aside", "tright"), dock = el("div", "tdock");
  const mw = card("mw"); if (mw) left.appendChild(mw);
  center.appendChild(charts); right.appendChild(tk);
  ["chk", "msx", "stats"].forEach(id => { const c = card(id); if (c) right.appendChild(c); });
  dock.appendChild(tabs); ["b", "d", "e", "c"].forEach((t, i) => { const s = sec(t); if (s) { s.hidden = i !== 0; dock.appendChild(s); } });
  const a = sec("a"); if (a) a.remove();
  tabs.querySelectorAll("button").forEach(b => { if (b.dataset.t === "a") b.remove(); else b.classList.toggle("on", b.dataset.t === "b"); });
  term.append(left, center, right, dock); wrap.replaceWith(term);
}
build(); big.addEventListener("change", () => location.reload());
