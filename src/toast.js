// Toasts, beep and (optional) browser notifications. Used by alerts and exports.
const box = (() => { let b = document.getElementById("toasts"); if (!b) { b = document.createElement("div"); b.id = "toasts"; b.setAttribute("role", "status"); b.setAttribute("aria-live", "polite"); document.body.appendChild(b); } return b; })();
export function toast(msg, kind = "", ms = 5000) {
  const t = document.createElement("div"); t.className = "toast " + kind; t.textContent = msg; t.onclick = () => t.remove(); box.appendChild(t);
  while (box.children.length > 4) box.firstChild.remove(); setTimeout(() => t.classList.add("out"), ms - 300); setTimeout(() => t.remove(), ms); return t;
}
let ac = null;
export function beep() { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.type = "sine"; o.frequency.value = 880; g.gain.value = .0001; o.connect(g); g.connect(ac.destination);
  const t = ac.currentTime; g.gain.exponentialRampToValueAtTime(.18, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .35); o.start(t); o.stop(t + .4); } catch {} }
export const canNotify = () => "Notification" in window;
export async function askNotify() { if (!canNotify()) return "unsupported"; if (Notification.permission === "default") return await Notification.requestPermission(); return Notification.permission; }
export function alertUser(title, body, { sound = true, notify = true } = {}) {
  toast(title + (body ? " · " + body : ""), "alert", 8000); if (sound) beep(); if (navigator.vibrate) navigator.vibrate(120);
  if (notify && canNotify() && Notification.permission === "granted" && document.hidden) try { new Notification(title, { body }); } catch {}
}
