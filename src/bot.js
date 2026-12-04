// DEMO trading through the Supabase "trade" function. No Deriv token is kept in this browser.
import { callFn } from "./cloud.js";
const $ = id => document.getElementById(id);
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const POS = () => ls("pos", []), savePos = p => localStorage.setItem("pos", JSON.stringify(p.slice(-20)));
const say = t => { $("bmsg").textContent = t; };
let getSym = () => "1HZ75V";
function renderPos() { $("bpos").innerHTML = POS().slice().reverse().map(p => `<div class="row"><span>#${p.id} ${p.type} ${p.sym}</span><span style="color:${p.profit > 0 ? "#00D084" : p.profit < 0 ? "#F04452" : "#8aa"}">${p.sold ? (p.profit >= 0 ? "+" : "") + p.profit : "open"}</span></div>`).join(""); }
async function refreshPos() { const p = POS(); let ch = false;
  for (const x of p) { if (x.sold) continue; try { const s = await callFn("trade", { mode: "status", contract_id: x.id }); x.sold = s.sold; x.profit = +s.profit; ch = true; } catch (_) {} }
  if (ch) { savePos(p); renderPos(); } }
export function initBot(symFn) {
  getSym = symFn;
  ["b_bt", "b_ba", "b_bid", "tok", "chat"].forEach(k => localStorage.removeItem(k)); // wipe old secrets saved by earlier versions
  ["bs", "bc", "bd", "bm"].forEach(f => { const e = $(f), v = ls("b_" + f, null); if (v !== null) e.value = v; e.onchange = () => localStorage.setItem("b_" + f, JSON.stringify(e.value)); });
  $("bauto").checked = ls("bauto", false); $("bauto").onchange = () => localStorage.setItem("bauto", JSON.stringify($("bauto").checked));
  $("bping").onclick = async () => { try { say("checking…"); say(JSON.stringify(await callFn("trade", { mode: "ping" }))); } catch (e) { say("Error: " + e.message); } };
  $("brise").onclick = () => trade(1); $("bfall").onclick = () => trade(-1);
  renderPos(); setInterval(refreshPos, 20000);
}
export async function trade(dir) {
  const rise = $("bm").value, type = dir > 0 ? rise : rise === "CALL" ? "PUT" : "CALL"; say("placing demo trade…");
  try { const r = await callFn("trade", { type, symbol: getSym(), stake: +$("bs").value, currency: $("bc").value.trim(), minutes: +$("bd").value });
    const p = POS(); p.push({ id: r.contract_id, type, sym: getSym(), sold: false, profit: null }); savePos(p); renderPos();
    say(`Bought ${type} #${r.contract_id}, stake ${r.stake}. Check the direction on Deriv.`);
  } catch (e) { say("Error: " + e.message); }
}
