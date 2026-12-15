// Layout glue: Chart/Digits switch, options drawer, market-watch placement, one-click trade widget, header height, phone helpers.
// Nothing here floats over the charts; it only shows/hides docked regions.
const $ = id => document.getElementById(id), body = document.body;
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// first visit gets the MT5 look
if (localStorage.getItem("theme") === null) sv("theme", "mt5");

// ---- Chart / Digits switch ----
function setView(v) {
  body.dataset.view = v; sv("view", v);
  document.querySelectorAll("#views button").forEach(b => { b.classList.toggle("on", b.dataset.v === v); b.setAttribute("aria-pressed", b.dataset.v === v); });
  $("digitsView").hidden = v !== "digits";
  dispatchEvent(new CustomEvent("wolf:view", { detail: v })); dispatchEvent(new Event("resize")); // charts re-measure after being shown
}
document.querySelectorAll("#views button").forEach(b => (b.onclick = () => setView(b.dataset.v)));
setView(ls("view", "chart") === "digits" ? "digits" : "chart");

// ---- options drawer ----
const opts = $("opts"), optb = $("optb");
const setOpts = open => { opts.hidden = !open; optb.setAttribute("aria-expanded", open); optb.querySelector(".lbl").textContent = open ? " Hide options" : " Options"; sv("opts", open); measure(); };
optb.onclick = () => setOpts(opts.hidden);
setOpts(ls("opts", false));

// ---- sticky offsets follow the real header height (it wraps differently on every screen) ----
function measure() { document.documentElement.style.setProperty("--hdr", $("bar").offsetHeight + "px"); }
new ResizeObserver(measure).observe($("bar")); measure();

// ---- market watch: left column on wide screens, top of Signals otherwise ----
const wide = matchMedia("(min-width:1360px)"), mwc = $("mwcard");
function placeWatch() { (wide.matches ? $("left") : $("mwslot")).appendChild(mwc); }
wide.addEventListener("change", placeWatch); placeWatch();
const q = $("mwq");
setInterval(() => { const f = q.value.trim().toLowerCase(), cur = $("sym")?.value;
  $("mw").querySelectorAll("[data-s]").forEach(r => { r.style.display = !f || r.textContent.toLowerCase().includes(f) ? "" : "none"; r.classList.toggle("act", r.dataset.s === cur); }); }, 500);

// ---- one-click demo trade (drives the demo bot settings, so there is one source of truth) ----
(() => { const w = document.querySelector(".oct"); if (!w) return; const stake = w.querySelector(".oks"), exp = w.querySelector(".oke");
  const fire = id => { for (const [v, dst] of [[stake.value, "bs"], [exp.value, "bd"]]) { const t = $(dst); if (t) { t.value = v; t.dispatchEvent(new Event("change")); } } const u = $("bu"); if (u) { u.value = "m"; u.dispatchEvent(new Event("change")); } $(id)?.click(); };
  $("ocr").onclick = () => fire("brise"); $("ocf").onclick = () => fire("bfall");
  setInterval(() => { const r = document.querySelector(`#mw [data-s="${$("sym")?.value}"]`), p = r ? r.lastElementChild.textContent.trim().split(" ")[0] : "-";
    w.querySelectorAll(".op").forEach(b => (b.textContent = p)); const m = $("bmsg"); if (m && m.textContent) w.querySelector(".octs").textContent = m.textContent; }, 1000); })();

// ---- browser bar colour follows the theme; optional keep-awake for phones ----
const syncColor = () => { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#0D1117"; };
new MutationObserver(syncColor).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); syncColor();
if ("wakeLock" in navigator) { let lock = null; const b = document.createElement("button"); b.textContent = "Keep awake"; b.title = "Stops the phone sleeping while WOLF is open";
  b.onclick = async () => { try { if (lock) { await lock.release(); lock = null; b.textContent = "Keep awake"; } else { lock = await navigator.wakeLock.request("screen"); b.textContent = "Awake ✓"; lock.addEventListener("release", () => { lock = null; b.textContent = "Keep awake"; }); } } catch { b.textContent = "Not supported"; } };
  document.querySelector("#opts .btns")?.appendChild(b); }
