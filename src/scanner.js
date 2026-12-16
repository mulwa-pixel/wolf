// Market scanner: ranks every market by how unusual its recent digits look, straight from the shared live feed.
// Scanning 15 markets x 10 digits is 150 simultaneous tests, so the "unusual" flag uses a much stricter threshold (|z| >= 3.6)
// than a single chart would; a handful of weaker flags are expected by pure chance and should be ignored.
import { feed, onTick, get, fmt, sortedSymbols } from "./feed.js";
import { digitCounts, digitStats } from "./digit-engine.js";
import { esc } from "./live-ui.js";
export const Z_SCAN = 3.6, MIN = 80;
const cfgB = () => { try { return Math.max(0, Math.min(8, JSON.parse(localStorage.getItem("dg_cfg"))?.barrier ?? 4)); } catch { return 4; } };

export function scanRows() {
  const b = cfgB(), rows = [];
  for (const [s, name] of sortedSymbols()) { const d = get(s), dig = d.ticks.map(t => Number(t.p.toFixed(d.dec ?? 2).slice(-1)));
    if (dig.length < MIN) { rows.push({ s, name, n: dig.length, warm: true }); continue; }
    const c = digitCounts(dig), st = digitStats(c), n = dig.length, top = st.reduce((p, q) => (q.f > p.f ? q : p));
    const mz = st.reduce((p, q) => (Math.abs(q.z) > Math.abs(p.z) ? q : p)), over = dig.filter(x => x > b).length / n, even = dig.filter(x => x % 2 === 0).length / n;
    let k = 0; const z = x => x > b, side = z(dig.at(-1)); for (let i = n - 1; i >= 0 && z(dig[i]) === side; i--) k++;
    rows.push({ s, name, n, top, low: st.reduce((p, q) => (q.f < p.f ? q : p)), mz, over, even, streak: k, side, f: st.map(x => x.f), flag: Math.abs(mz.z) >= Z_SCAN });
  }
  return rows.sort((a, z2) => (z2.warm ? -1 : 0) - (a.warm ? -1 : 0) || Math.abs(z2.mz?.z ?? 0) - Math.abs(a.mz?.z ?? 0));
}
export function mountScanner(root, { select } = {}) {
  root.innerHTML = `<div class="ch"><h3>Market scanner</h3><span class="m small">ranked by most unusual digit · live</span></div><div class="tbw"><table class="scan"><thead><tr><th>Market</th><th>Digit mix</th><th>Top</th><th>Over <span class="bv"></span></th><th>Even</th><th>Streak</th><th>Max |z|</th></tr></thead><tbody></tbody></table></div>
   <p class="m small" id="scan-note"></p>`;
  const tb = root.querySelector("tbody"), note = root.querySelector("#scan-note"), bv = root.querySelector(".bv");
  const mini = r => `<span class="mini">${r.f.map((f, d) => `<i class="${d === r.top.d ? "t" : d === r.low.d ? "l" : ""}" style="height:${Math.max(8, Math.min(100, f / .2 * 100))}%"></i>`).join("")}</span>`;
  function draw() { if (!root.offsetParent) return; const rows = scanRows(), b = cfgB(); bv.textContent = ">" + b;
    tb.innerHTML = rows.map(r => r.warm ? `<tr data-s="${r.s}" class="warm"><td>${esc(r.name)}</td><td colspan="6" class="m">warming up · ${r.n}/${MIN} ticks</td></tr>`
      : `<tr data-s="${r.s}" class="${r.flag ? "flag" : ""}"><td>${esc(r.name)}${r.flag ? ' <em class="chip">unusual</em>' : ""}</td><td>${mini(r)}</td><td><b class="bd">${r.top.d}</b> ${(r.top.f * 100).toFixed(0)}%</td><td>${(r.over * 100).toFixed(0)}%</td><td>${(r.even * 100).toFixed(0)}%</td><td>${r.streak}× ${r.side ? "over" : "under"}</td><td class="${r.flag ? "n" : Math.abs(r.mz.z) >= 2.81 ? "w" : ""}">${r.mz.z >= 0 ? "+" : ""}${r.mz.z.toFixed(1)} <small class="m">(d${r.mz.d})</small></td></tr>`).join("");
    const nf = rows.filter(r => r.flag).length, ready = rows.filter(r => !r.warm).length;
    note.textContent = `${ready} markets scanned on their last ~240 ticks. Flagged at |z| ≥ ${Z_SCAN} (stricter than a single chart because ${ready * 10} digits are tested at once). ${nf ? nf + " flagged." : "None flagged: nothing beats chance right now."}`; }
  tb.onclick = e => { const tr = e.target.closest("tr[data-s]"); if (tr) (select || (() => {}))(tr.dataset.s); };
  setInterval(draw, 1500); addEventListener("wolf:page", () => setTimeout(draw, 50)); addEventListener("wolf:markets", draw); addEventListener("wolf:favs", draw); draw();
}
