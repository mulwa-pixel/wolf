// DEMO-ONLY trade execution via Deriv's new API (PAT -> OTP url -> proposal -> buy)
const $ = id => document.getElementById(id);
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const FIELDS = ["bt", "ba", "bid", "bs", "bc", "bd", "bm"];
const H = () => ({ Authorization: "Bearer " + $("bt").value.trim(), "Deriv-App-ID": $("ba").value.trim(), "Content-Type": "application/json" });
const say = t => { $("bmsg").textContent = t; };
const POS = () => ls("pos", []), savePos = p => localStorage.setItem("pos", JSON.stringify(p.slice(-20)));
function renderPos() { $("bpos").innerHTML = POS().slice().reverse().map(p => `<div class="row"><span>#${p.id} ${p.type} ${p.sym}</span><span style="color:${p.profit > 0 ? "#26a69a" : p.profit < 0 ? "#ef5350" : "#8aa"}">${p.sold ? (p.profit >= 0 ? "+" : "") + p.profit : "open"}</span></div>`).join(""); }
let getSym = () => "1HZ75V";

export function initBot(symFn) {
  getSym = symFn;
  FIELDS.forEach(f => { const e = $(f), v = ls("b_" + f, null); if (v !== null) e.value = v; e.onchange = () => localStorage.setItem("b_" + f, JSON.stringify(e.value)); });
  $("bauto").checked = ls("bauto", false);
  $("bauto").onchange = () => localStorage.setItem("bauto", JSON.stringify($("bauto").checked));
  $("bacc").onclick = async () => { try { const r = await fetch("/dx/trading/v1/options/accounts", { headers: H() }); say((await r.text()).slice(0, 700)); } catch (e) { say("Error: " + e.message); } };
  renderPos();
  $("brise").onclick = () => trade(1); $("bfall").onclick = () => trade(-1);
}
export async function trade(dir) {
  const rise = $("bm").value, type = dir > 0 ? rise : rise === "CALL" ? "PUT" : "CALL", stake = +$("bs").value;
  say("requesting…");
  try {
    const o = await fetch(`/dx/trading/v1/options/accounts/${$("bid").value.trim()}/otp`, { method: "POST", headers: H() });
    const j = await o.json(), url = j.data && j.data.url;
    if (!url) throw new Error(JSON.stringify(j).slice(0, 300));
    if (!url.includes("/ws/demo")) throw new Error("Not a DEMO account – blocked");
    const ws = new WebSocket(url);
    ws.onopen = () => ws.send(JSON.stringify({ proposal: 1, amount: stake, basis: "stake", contract_type: type,
      currency: $("bc").value.trim(), duration: +$("bd").value, duration_unit: "m", underlying_symbol: getSym() }));
    ws.onmessage = e => { const m = JSON.parse(e.data);
      if (m.error) { say("Error: " + m.error.message); ws.close(); return; }
      if (m.msg_type === "proposal") ws.send(JSON.stringify({ buy: m.proposal.id, price: m.proposal.ask_price }));
      if (m.msg_type === "buy") { const p = POS(); p.push({ id: m.buy.contract_id, type, sym: getSym(), sold: false, profit: null }); savePos(p); renderPos();
        say(`Bought ${type} #${m.buy.contract_id}, stake ${stake}. Check the direction on Deriv.`);
        ws.send(JSON.stringify({ proposal_open_contract: 1, contract_id: m.buy.contract_id, subscribe: 1 })); }
      if (m.msg_type === "proposal_open_contract" && m.proposal_open_contract) { const o = m.proposal_open_contract, p = POS(), x = p.find(q => q.id === o.contract_id);
        if (x) { x.profit = +o.profit; x.sold = !!o.is_sold; savePos(p); renderPos(); } if (o.is_sold) ws.close(); } };
  } catch (e) { say("Error: " + e.message); }
}
