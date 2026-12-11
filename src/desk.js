// Trade desk: open and closed contracts with live profit, and robots (one per market + strategy, each with its own stake, limits and exits).
import { signals, callFn, dbGet, dbWrite } from "./cloud.js";
import { ALL } from "./hound.js";
const $ = id => document.getElementById(id), tabs = $("tabs"), host = document.querySelector(".tdock") || $("side");
if (tabs && host) {
const sign = x => (+x >= 0 ? "+" : "") + (+x).toFixed(2), when = t => new Date(t * 1000).toISOString().slice(5, 16).replace("T", " ");
function addTab(key, label) { const b = document.createElement("button"); b.dataset.t = key; b.textContent = label; tabs.appendChild(b);
  const s = document.createElement("section"); s.className = "tab"; s.dataset.t = key; s.hidden = true; host.appendChild(s); return s; }
const tTrade = addTab("t", "Trade"), tHist = addTab("h", "History"), tBots = addTab("r", "Robots");
let rows = [], live = {}, bots = [];
const tr = (cells, cls = "") => `<div class="trow ${cls}">${cells.map(c => `<span>${c}</span>`).join("")}</div>`, why = r => r.exit_reason || (r.res ? "expiry" : "…");
function render() {
  const open = rows.filter(r => r.profit == null), done = rows.filter(r => r.profit != null), day0 = Math.floor(Date.now() / 86400000) * 86400, today = done.filter(r => +r.t >= day0);
  const net = today.reduce((a, r) => a + +r.profit, 0), flo = open.reduce((a, r) => a + (live[r.contract_id] ? +live[r.contract_id].profit || 0 : 0), 0), cl = v => v >= 0 ? "y" : "n";
  tTrade.innerHTML = `<div class="card tbl"><div class="tbxsum"><span>Open <b>${open.length}</b></span><span>Floating <b class="${cl(flo)}">${sign(flo)}</b></span><span>Closed today <b>${today.length}</b></span><span>Net today <b class="${cl(net)}">${sign(net)}</b></span></div>`
    + tr(["Time", "Robot", "Market", "Side", "Stake", "Entry", "Profit now", "TP / SL"], "th") + (open.map(r => { const l = live[r.contract_id], p = l ? +l.profit : null;
      return tr([when(r.t), (r.bot_id ? "#" + r.bot_id + " " : "") + r.strategy, r.symbol, r.dir > 0 ? "RISE" : "FALL", r.stake ?? "-", r.entry, p === null || isNaN(p) ? "…" : `<b class="${cl(p)}">${sign(p)}</b>`, (r.take_profit ?? "-") + " / " + (r.stop_loss ?? "-")]); }).join("") || '<p class="m">No open contracts.</p>') + "</div>";
  const wins = done.filter(r => +r.profit > 0).length;
  tHist.innerHTML = `<div class="card tbl"><div class="tbxsum"><span>Closed <b>${done.length}</b></span><span>Wins <b>${wins}</b></span><span>Win rate <b>${done.length ? (100 * wins / done.length).toFixed(0) : 0}%</b></span><span>Net <b class="${cl(done.reduce((a, r) => a + +r.profit, 0))}">${sign(done.reduce((a, r) => a + +r.profit, 0))}</b></span></div>`
    + tr(["Time", "Robot", "Market", "Side", "Stake", "Profit", "Closed by", "App check"], "th") + (done.slice(0, 80).map(r => tr([when(r.t), (r.bot_id ? "#" + r.bot_id + " " : "") + r.strategy, r.symbol, r.dir > 0 ? "RISE" : "FALL", r.stake ?? "-", `<b class="${cl(+r.profit)}">${sign(r.profit)}</b>`, why(r), r.res || "-"])).join("") || '<p class="m">Nothing closed yet.</p>') + "</div>";
  drawBots();
}
tBots.innerHTML = `<div class="card"><h3>New robot (demo)</h3>
 <div class="row"><span>Market</span><select id="rbm">${ALL.map(([s, n]) => `<option value="${s}">${n}</option>`).join("")}</select></div>
 <div class="row"><span>Strategy</span><select id="rbs"><option>V3</option><option>S1</option><option>S2A</option><option>S2B</option></select></div>
 <div class="row"><span>Stake (USD)</span><span class="step"><button data-k="-1">−</button><input id="rbk" type="number" value="1" min="1" step="1"><button data-k="1">+</button></span></div>
 <div class="presets"><button data-p="1">1</button><button data-p="2">2</button><button data-p="5">5</button></div>
 <div class="row"><span>Expiry (minutes)</span><input id="rbe" type="number" value="10" step="any"></div>
 <div class="row"><span>Take profit (USD, 0 = off)</span><input id="rbt" type="number" value="0" step="any"></div>
 <div class="row"><span>Stop loss (USD, 0 = off)</span><input id="rbl" type="number" value="0" step="any"></div>
 <div class="row"><span>Run for</span><select id="rbu"><option value="0">Until I stop it</option><option value="1">1 hour</option><option value="4">4 hours</option><option value="8">8 hours</option><option value="24">24 hours</option></select></div>
 <button id="rbadd" class="pri">Start robot</button> <span id="rbmsg" class="m"></span></div><div class="card"><h3>Robots</h3><div id="rblist" class="m">Log in as owner to see robots.</div></div>`;
const msg = t => { $("rbmsg").textContent = t; };
function drawBots() {
  const day0 = Math.floor(Date.now() / 86400000) * 86400;
  $("rblist").innerHTML = bots.map(b => { const mine = rows.filter(r => +r.bot_id === +b.id), pl = mine.filter(r => r.profit != null && +r.t >= day0).reduce((a, r) => a + +r.profit, 0), op = mine.filter(r => r.profit == null).length;
    const st = !b.enabled ? "PAUSED" : b.until && Date.parse(b.until) < Date.now() ? "EXPIRED" : "RUNNING";
    return `<div class="row" style="flex-wrap:wrap"><span><b>#${b.id}</b> ${b.strategy} · ${(ALL.find(a => a[0] === b.symbol) || [0, b.symbol])[1]} · $${b.stake} · ${b.minutes}m${b.take_profit ? " · TP " + b.take_profit : ""}${b.stop_loss ? " · SL " + b.stop_loss : ""}</span>
      <span class="${st === "RUNNING" ? "y" : "m"}">${st} · open ${op} · today <b class="${pl >= 0 ? "y" : "n"}">${sign(pl)}</b></span>
      <span style="width:100%"><button data-act="${b.enabled ? "pause" : "resume"}" data-id="${b.id}">${b.enabled ? "Pause" : "Resume"}</button> <button data-act="del" data-id="${b.id}">Delete</button></span></div>`; }).join("") || "No robots yet.";
}
tBots.onclick = async e => { const b = e.target.closest("button"); if (!b) return;
  try { if (b.dataset.k) $("rbk").value = Math.max(1, +$("rbk").value + +b.dataset.k); else if (b.dataset.p) $("rbk").value = b.dataset.p;
    else if (b.dataset.act === "del") { await dbWrite(`bots?id=eq.${b.dataset.id}`, "DELETE"); load(); }
    else if (b.dataset.act) { await dbWrite(`bots?id=eq.${b.dataset.id}`, "PATCH", { enabled: b.dataset.act === "resume" }); load(); }
    else if (b.id === "rbadd") { const m = $("rbm").value, s = $("rbs").value, h = +$("rbu").value;
      if (bots.some(x => x.enabled && x.symbol === m && x.strategy === s)) return msg("A running robot already trades " + s + " on this market. Pause or delete it first.");
      await dbWrite("bots", "POST", { symbol: m, strategy: s, stake: +$("rbk").value || 1, minutes: +$("rbe").value || 10, take_profit: +$("rbt").value || null, stop_loss: +$("rbl").value || null, until: h ? new Date(Date.now() + h * 3600000).toISOString() : null, enabled: true });
      msg("Robot started."); load(); } } catch (err) { msg(err.message); } };
async function load() { try { const a = await signals(300); if (Array.isArray(a)) rows = a.filter(x => x.contract_id); } catch (_) {}
  try { const b = await dbGet("bots?order=id.desc"); if (Array.isArray(b)) bots = b; } catch (_) {} render(); }
async function poll() { for (const x of rows.filter(r => r.profit == null).slice(0, 6)) { try { live[x.contract_id] = await callFn("trade", { mode: "status", contract_id: x.contract_id }); } catch (_) {} } render(); }
load().then(poll); setInterval(load, 20000); setInterval(poll, 8000);
}
