// App shell: page router (with #hash deep links), live market picker, sub-tabs, segmented controls, one-click trade, connection pill.
import { feed, onTick, get, fmt, changePct } from "./feed.js";
const $ = id => document.getElementById(id), body = document.body;
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
if (localStorage.getItem("theme") === null || localStorage.getItem("theme") === '"mt5"') sv("theme", "wolf");

// ---- router ----
const PAGES = ["home", "digits", "chart", "signals", "trade", "tools"];
function go(p, push = true) {
  if (!PAGES.includes(p)) p = "home";
  body.dataset.page = p;
  document.querySelectorAll(".page").forEach(e => (e.hidden = e.dataset.p !== p));
  document.querySelectorAll("[data-p].nv").forEach(b => { const on = b.dataset.p === p; b.classList.toggle("on", on); b.setAttribute("aria-current", on ? "page" : "false"); });
  if (push && location.hash !== "#" + p) history.pushState(null, "", "#" + p);
  $("pages").scrollTo(0, 0); sv("page", p);
  dispatchEvent(new CustomEvent("wolf:page", { detail: p })); dispatchEvent(new Event("resize"));
  syncSeg(); document.title = "WOLF · " + p[0].toUpperCase() + p.slice(1);
}
document.querySelectorAll(".nv").forEach(b => (b.onclick = () => go(b.dataset.p)));
addEventListener("popstate", () => go(location.hash.slice(1), false));
addEventListener("wolf:go", e => go(e.detail));

// ---- sub-tabs inside Trade / Tools ----
document.querySelectorAll(".subtabs").forEach(st => st.querySelectorAll("button").forEach(b => (b.onclick = () => {
  st.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
  st.parentElement.querySelectorAll(":scope > .tab").forEach(t => (t.hidden = t.dataset.t !== b.dataset.t)); })));

// ---- segmented controls mirror the (hidden) selects main.js already reads ----
function seg(id, selId) { const box = $(id), sel = $(selId);
  box.querySelectorAll("button").forEach(b => (b.onclick = () => { sel.value = b.dataset.v; sel.dispatchEvent(new Event("change")); syncSeg(); })); }
function syncSeg() { for (const [id, selId] of [["tfseg", "tf"], ["ctseg", "ct"]]) { const v = $(selId).value; $(id).querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === v)); } }
seg("tfseg", "tf"); seg("ctseg", "ct");
const opts = $("opts"), optb = $("optb"); optb.onclick = () => { opts.hidden = !opts.hidden; optb.setAttribute("aria-expanded", !opts.hidden); optb.classList.toggle("on", !opts.hidden); dispatchEvent(new Event("resize")); };

// ---- market picker (live prices, searchable) ----
const picker = $("picker"), pop = $("pickpop"), list = $("picklist"), q = $("pickq");
const symEl = () => $("sym"), cur = () => symEl().value;
export function selectMarket(s) { symEl().value = s; symEl().dispatchEvent(new Event("change")); paintPicker(); closePick(); }
function rowHtml([s, n]) { const d = get(s), c = changePct(d); return `<button role="option" class="pr ${s === cur() ? "act" : ""}" data-s="${s}"><span class="pn">${n}</span><b data-k="p">${fmt(d)}</b><em data-k="c" class="${c >= 0 ? "y" : "n"}">${c >= 0 ? "+" : ""}${c.toFixed(2)}%</em></button>`; }
function buildList() { const f = q.value.trim().toLowerCase(); list.innerHTML = feed.symbols.filter(([s, n]) => !f || (s + n).toLowerCase().includes(f)).map(rowHtml).join("") || '<p class="m pad">No match</p>'; }
function paintPicker() { const s = cur(), d = get(s), c = changePct(d), n = feed.symbols.find(x => x[0] === s)?.[1] || symEl().selectedOptions[0]?.text || s;
  $("pk-n").textContent = n; $("pk-p").textContent = fmt(d); const e = $("pk-c"); e.textContent = (c >= 0 ? "+" : "") + c.toFixed(2) + "%"; e.className = "pk-c " + (c >= 0 ? "y" : "n"); }
function openPick() { pop.hidden = false; picker.setAttribute("aria-expanded", "true"); q.value = ""; buildList(); q.focus({ preventScroll: true }); }
function closePick() { pop.hidden = true; picker.setAttribute("aria-expanded", "false"); }
picker.onclick = e => { e.stopPropagation(); pop.hidden ? openPick() : closePick(); };
q.oninput = buildList; q.onclick = e => e.stopPropagation(); pop.onclick = e => { const r = e.target.closest("[data-s]"); if (r) selectMarket(r.dataset.s); else e.stopPropagation(); };
document.addEventListener("click", closePick); addEventListener("keydown", e => { if (e.key === "Escape") closePick(); });
symEl().addEventListener("change", paintPicker);
onTick((s, d) => { if (s === cur()) { paintPicker(); const e = $("pk-p"); e.classList.remove("fu", "fd"); void e.offsetWidth; e.classList.add(d.dir >= 0 ? "fu" : "fd"); }
  if (!pop.hidden) { const r = list.querySelector(`[data-s="${s}"]`); if (r) { const c = changePct(d); r.querySelector('[data-k="p"]').textContent = fmt(d); const ce = r.querySelector('[data-k="c"]'); ce.textContent = (c >= 0 ? "+" : "") + c.toFixed(2) + "%"; ce.className = c >= 0 ? "y" : "n"; } } });
addEventListener("wolf:markets", () => { paintPicker(); if (!pop.hidden) buildList(); });
paintPicker();

// ---- connection pill ----
setInterval(() => { const age = feed.lastTick ? (Date.now() - feed.lastTick) / 1000 : null, live = age !== null && age < 12;
  document.querySelector(".conn").classList.toggle("ok", live); document.querySelectorAll(".hero .live").forEach(e => e.classList.toggle("ok", live)); $("connt").textContent = age === null ? "connecting…" : live ? "Live feed" : "Reconnecting…"; }, 1000);

// ---- one-click demo trade (drives the demo-bot fields, so there is one source of truth) ----
(() => { const w = document.querySelector(".oct"); if (!w) return; const stake = w.querySelector(".oks"), exp = w.querySelector(".oke");
  const fire = id => { for (const [v, dst] of [[stake.value, "bs"], [exp.value, "bd"]]) { const t = $(dst); if (t) { t.value = v; t.dispatchEvent(new Event("change")); } }
    const u = $("bu"); if (u) { u.value = "m"; u.dispatchEvent(new Event("change")); } $(id)?.click(); };
  $("ocr").onclick = () => fire("brise"); $("ocf").onclick = () => fire("bfall");
  onTick(s => { if (s === cur()) w.querySelectorAll(".op").forEach(b => (b.textContent = fmt(get(s)))); });
  setInterval(() => { const m = $("bmsg"); if (m && m.textContent) w.querySelector(".octs").textContent = m.textContent; }, 1000); })();

// ---- browser bar colour follows the theme ----
const syncColor = () => { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#070B14"; };
new MutationObserver(syncColor).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

// start
go(location.hash.slice(1) || ls("page", "home"), false); syncColor();
