// Phone helpers: keep-screen-on toggle (Wake Lock API) and a theme-coloured browser bar on Android.
const btn = document.createElement("button"); btn.id = "wake"; btn.textContent = "Keep awake"; btn.title = "Stops the phone sleeping while WOLF is open";
let lock = null;
btn.onclick = async () => {
  try { if (lock) { await lock.release(); lock = null; btn.textContent = "Keep awake"; }
    else { lock = await navigator.wakeLock.request("screen"); btn.textContent = "Awake ✓"; lock.addEventListener("release", () => { lock = null; if (btn.textContent === "Awake ✓") btn.textContent = "Keep awake"; }); } }
  catch (_) { btn.textContent = "Not supported"; }
};
if ("wakeLock" in navigator) document.getElementById("bar")?.appendChild(btn);
document.addEventListener("visibilitychange", async () => { if (!document.hidden && btn.textContent === "Keep awake" && btn.dataset.want) { try { lock = await navigator.wakeLock.request("screen"); btn.textContent = "Awake ✓"; } catch (_) {} } });
btn.addEventListener("click", () => { btn.dataset.want = lock ? "" : "1"; });
const syncColor = () => { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#07111F"; };
new MutationObserver(syncColor).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); syncColor();
