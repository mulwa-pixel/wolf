// Over/Under digit lab: are the last digits really random, and does a digit rule beat chance? (past ticks only, no trades)
import { request } from "./deriv.js";
const $ = id => document.getElementById(id), lab = document.querySelector('.tab[data-t="e"]');
if (lab) {
  const card = document.createElement("div"); card.className = "card";
  card.innerHTML = `<h3>Over/Under digits: analysis and strategy test</h3>
  <p class="m">Downloads the last 5,000 ticks of the market chosen at the top and tests whether the last digit is random and whether a digit rule beats chance. No trades are placed.</p>
  <div class="row"><span>Rule</span><select id="dmode"><option value="rev">Reversion: bet against a run</option><option value="mom">Momentum: bet with a run</option></select></div>
  <div class="row"><span>Run length K / barrier</span><span><input id="dk" type="number" value="3" min="1" max="10" style="width:56px"> <input id="db" type="number" value="4" min="0" max="8" style="width:56px"></span></div>
  <button id="dgo2" class="pri">Analyse digits</button><div id="dout" class="m"></div>`;
  lab.appendChild(card); $("dgo2").onclick = analyse;
}
async function analyse() {
  const sym = $("sym").value, out = $("dout"); out.textContent = "Downloading ticks…";
  try {
    const m = await request({ ticks_history: sym, end: "latest", count: 5000, style: "ticks" }, 60000), pr = m.history.prices;
    const pip = m.pip_size ?? Math.max(...pr.slice(0, 50).map(p => (String(p).split(".")[1] || "").length));
    const d = pr.map(p => +Number(p).toFixed(pip).slice(-1)), n = d.length, cnt = Array(10).fill(0); d.forEach(x => cnt[x]++);
    const chi = cnt.reduce((a, c) => a + (c - n / 10) ** 2 / (n / 10), 0), pc = x => (100 * x).toFixed(1) + "%";
    const K = +$("dk").value, b = +$("db").value, mode = $("dmode").value; let bets = 0, hits = 0, exp = 0, vr = 0;
    for (let i = K; i < n; i++) { const run = d.slice(i - K, i), lows = run.every(x => x <= b), highs = run.every(x => x > b); if (!lows && !highs) continue;
      const over = mode === "rev" ? lows : highs, po = (9 - b) / 10, p = over ? po : 1 - po, win = over ? d[i] > b : d[i] <= b;
      bets++; hits += win; exp += p; vr += p * (1 - p); }
    const z = vr ? (hits - exp) / Math.sqrt(vr) : 0, row = (a, c, cls = "") => `<div class="row"><span>${a}</span><span class="${cls}">${c}</span></div>`;
    out.innerHTML = row("Ticks / last digit decimals", `${n} / ${pip}`) + row("Chi-square vs random (9 df)", `${chi.toFixed(1)} ${chi < 16.92 ? "consistent with random" : "unusual (check)"}`, chi < 16.92 ? "y" : "n")
      + `<h3>Digit frequency</h3>` + cnt.map((c, i) => `<div class="row"><span>Digit ${i}</span><span>${pc(c / n)} (random: 10.0%)</span></div>`).join("")
      + `<h3>Over contracts</h3>` + [0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => { const p = (9 - k) / 10, e = d.filter(x => x > k).length / n;
        return row(`Over ${k}`, `theory ${pc(p)} · seen ${pc(e)} · fair payout ${((1 - p) / p).toFixed(2)}`); }).join("")
      + `<h3>Rule test: ${mode === "rev" ? "reversion" : "momentum"}, K=${K}, barrier ${b}</h3>`
      + row("Bets / hit rate / chance rate", bets ? `${bets} / ${pc(hits / bets)} / ${pc(exp / bets)}` : "no bets")
      + row("z-score (|z| above 2 = unusual)", z.toFixed(2), Math.abs(z) > 2 ? "n" : "y")
      + `<p class="m">${bets && Math.abs(z) < 2 ? "No evidence of an edge: the rule did about as well as guessing. " : ""}Deriv's real payout is below the fair payout shown, so even a hit rate equal to chance loses money over time. Overlapping runs make this a rough test.</p>`;
  } catch (e) { out.textContent = "Error: " + e.message; }
}
