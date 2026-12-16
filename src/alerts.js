// Digit alerts: evaluated on every tick of every market from the shared feed. Edge-triggered (fires once when a condition becomes true,
// re-arms when it becomes false) with a cooldown, so they never spam. They flag a pattern; they do not signal an edge.
import { onTick, feed, get } from "./feed.js";
import { toast, alertUser, askNotify, canNotify } from "./toast.js";
import { esc } from "./live-ui.js";
const KEY = "dg_alerts", ls = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }, save = r => localStorage.setItem(KEY, JSON.stringify(r));
let rules = ls(); const armed = new Map(), cool = new Map();
const digitsOf = d => d.ticks.map(t => Number(t.p.toFixed(d.dec ?? 2).slice(-1)));
export const nameOf = s => feed.symbols.find(x => x[0] === s)?.[1] || s;

export function describe(r) {
  const where = r.sym === "*" ? "any market" : nameOf(r.sym);
  if (r.type === "streak") return `${r.n}+ ticks in a row ${r.kind === "eo" ? "even or odd" : "over " + r.b + " or under " + (r.b + 1)} · ${where}`;
  if (r.type === "repeat") return `digit repeats ${r.n}× in a row · ${where}`;
  return `digit ${r.digit} share ${r.op === "ge" ? "≥" : "≤"} ${r.pct}% over last ${r.win} ticks · ${where}`;
}
/** returns null or a short text describing the hit */
export function check(r, digs) {
  if (digs.length < 20) return null; const last = digs.at(-1);
  if (r.type === "repeat") { let k = 0; for (let i = digs.length - 1; i >= 0 && digs[i] === last; i--) k++; return k >= r.n ? `${k}× digit ${last}` : null; }
  if (r.type === "streak") { const z = r.kind === "eo" ? x => x % 2 : x => (x > r.b ? 1 : 0), side = z(last); let k = 0; for (let i = digs.length - 1; i >= 0 && z(digs[i]) === side; i--) k++;
    const lab = r.kind === "eo" ? (side ? "odd" : "even") : side ? "over " + r.b : "under " + (r.b + 1); return k >= r.n ? `${k}× ${lab}` : null; }
  const w = Math.min(r.win, digs.length); if (w < r.win * .8) return null; const s = digs.slice(-w).filter(x => x === r.digit).length / w * 100;
  return (r.op === "ge" ? s >= r.pct : s <= r.pct) ? `digit ${r.digit} at ${s.toFixed(1)}%` : null;
}
onTick((s, d) => { if (!rules.length) return; let digs = null;
  for (const r of rules) { if (!r.on || (r.sym !== "*" && r.sym !== s)) continue; digs ??= digitsOf(d); const hit = check(r, digs), k = r.id + s, was = armed.get(k) || false;
    if (hit && !was) { armed.set(k, true); if (Date.now() - (cool.get(k) || 0) > 20000) { cool.set(k, Date.now()); alertUser(nameOf(s), hit, { sound: r.sound !== false }); dispatchEvent(new CustomEvent("wolf:alert", { detail: { s, hit, r } })); } }
    else if (!hit && was) armed.set(k, false); } });

export function mountAlerts(root) {
  const sel = (id, opts, v) => `<select id="${id}">${opts.map(([a, b]) => `<option value="${a}" ${String(a) === String(v) ? "selected" : ""}>${b}</option>`).join("")}</select>`;
  root.innerHTML = `<div class="ch"><h3>Alerts</h3><span class="m small" id="al-perm"></span></div>
   <div class="ctl"><label>Type${sel("al-type", [["streak", "Streak (over/under or even/odd)"], ["repeat", "Same digit repeats"], ["share", "Digit share"]], "streak")}</label>
    <label>Market<select id="al-sym"></select></label>
    <label id="al-kindw">Kind${sel("al-kind", [["ou", "Over/Under"], ["eo", "Even/Odd"]], "ou")}</label>
    <label id="al-bw">Barrier<input id="al-b" type="number" min="0" max="8" value="4"></label>
    <label id="al-nw">Length (ticks)<input id="al-n" type="number" min="2" max="30" value="6"></label>
    <label id="al-dw">Digit<input id="al-d" type="number" min="0" max="9" value="7"></label>
    <label id="al-ow">Condition${sel("al-op", [["ge", "share is at least"], ["le", "share is at most"]], "ge")}</label>
    <label id="al-pw">Percent<input id="al-p" type="number" min="1" max="60" value="16"></label>
    <label id="al-ww">Window<input id="al-w" type="number" min="30" max="240" value="100"></label>
    <button class="pri" id="al-add">Add alert</button></div>
   <div id="al-list"></div><div class="btns"><button id="al-test">Test sound</button><button id="al-notif">Enable notifications</button></div>
   <p class="m small">Alerts tell you a pattern happened. They do not mean the next tick is more likely: on a fair generator every tick is independent.</p>`;
  const $ = id => root.querySelector("#" + id);
  const fillSyms = () => { const v = $("al-sym").value || "*"; $("al-sym").innerHTML = `<option value="*">Any market</option>` + feed.symbols.map(([s, n]) => `<option value="${s}">${esc(n)}</option>`).join(""); $("al-sym").value = [...$("al-sym").options].some(o => o.value === v) ? v : "*"; };
  const vis = () => { const t = $("al-type").value; const on = (ids, f) => ids.forEach(i => ($(i).hidden = !f));
    on(["al-kindw", "al-bw"], t === "streak"); on(["al-nw"], t !== "share"); on(["al-dw", "al-ow", "al-pw", "al-ww"], t === "share"); };
  const list = () => { $("al-list").innerHTML = rules.length ? rules.map(r => `<div class="row al"><span><b class="${r.on ? "y" : "m"}">●</b> ${esc(describe(r))}</span><span><button data-t="${r.id}" class="ghost sm">${r.on ? "Pause" : "Resume"}</button> <button data-x="${r.id}" class="ghost sm">Delete</button></span></div>`).join("") : '<p class="m small">No alerts yet. Add one above.</p>';
    $("al-perm").textContent = !canNotify() ? "" : Notification.permission === "granted" ? "notifications on" : ""; };
  $("al-type").onchange = vis; vis(); fillSyms(); list(); addEventListener("wolf:markets", fillSyms);
  $("al-add").onclick = () => { const t = $("al-type").value, n = Math.max(2, Math.min(30, +$("al-n").value || 6));
    const r = { id: Date.now().toString(36), on: true, sym: $("al-sym").value, type: t, kind: $("al-kind").value, b: Math.max(0, Math.min(8, +$("al-b").value || 0)), n, digit: Math.max(0, Math.min(9, +$("al-d").value || 0)), op: $("al-op").value, pct: +$("al-p").value || 15, win: Math.max(30, Math.min(240, +$("al-w").value || 100)) };
    rules.push(r); save(rules); list(); toast("Alert added", "ok", 2500); };
  $("al-list").onclick = e => { const t = e.target.closest("[data-t]"), x = e.target.closest("[data-x]"); if (t) { const r = rules.find(r => r.id === t.dataset.t); r.on = !r.on; } if (x) rules = rules.filter(r => r.id !== x.dataset.x); if (t || x) { save(rules); list(); } };
  $("al-test").onclick = () => alertUser("Test alert", "sound, vibration and toast work", { notify: false });
  $("al-notif").onclick = async () => { const p = await askNotify(); toast(p === "granted" ? "Notifications enabled (shown when this tab is in the background)" : "Notifications: " + p, p === "granted" ? "ok" : "", 4000); list(); };
}
