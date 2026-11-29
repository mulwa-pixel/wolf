// DEMO-ONLY trade execution via Deriv's new API (PAT -> OTP url -> proposal -> buy)
const $ = id => document.getElementById(id);
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const FIELDS = ["bt", "ba", "bid", "bs", "bc", "bd", "bm"];
const H = () => ({ Authorization: "Bearer " + $("bt").value.trim(), "Deriv-App-ID": $("ba").value.trim(), "Content-Type": "application/json" });
const say = t => { $("bmsg").textContent = t; };
let getSym = () => "1HZ75V";

export function initBot(symFn) {
  getSym = symFn;
  FIELDS.forEach(f => { const e = $(f), v = ls("b_" + f, null); if (v !== null) e.value = v; e.onchange = () => localStorage.setItem("b_" + f, JSON.stringify(e.value)); });
  $("bauto").checked = ls("bauto", false);
  $("bauto").onchange = () => localStorage.setItem("bauto", JSON.stringify($("bauto").checked));
  $("bacc").onclick = async () => { try { const r = await fetch("/dx/trading/v1/options/accounts", { headers: H() }); say((await r.text()).slice(0, 700)); } catch (e) { say("Error: " + e.message); } };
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
      if (m.msg_type === "buy") { say(`Bought ${type} #${m.buy.contract_id}, stake ${stake}. Check the direction on Deriv.`); ws.close(); } };
  } catch (e) { say("Error: " + e.message); }
}
