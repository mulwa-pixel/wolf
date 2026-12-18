import fs from "node:fs";import path from "node:path";
const f=path.resolve("src/digits.js");let s=fs.readFileSync(f,"utf8");
if(s.includes('id="dg-predictor"')){console.log("Already integrated");process.exit(0)}
const imp='import { digitsFromPrices, analyseDigits, verdict, rolling, runStats, expectedRunHist, testRule, proportionTest } from "./digit-engine.js";';
if(!s.includes(imp))throw Error("Digits import anchor not found; no changes made");
s=s.replace(imp,imp+'\nimport { predictOverUnder } from "./predictive-engine.js";');
const anchor='<section class="card" id="dg-why"></section>';
const card=`<section class="card" id="dg-predictor"><div class="ch"><div><h3>WOLF predictive intelligence</h3><p class="m small">Experimental one-tick forecast</p></div><span class="live" id="wp-status">COLLECTING</span></div><div class="ctl"><label>Digit barrier<select id="wp-barrier">${[0,1,2,3,4,5,6,7,8,9].map(x=>'<option value="'+x+'" '+(x===5?'selected':'')+'>'+x+'</option>').join('')}</select></label><label>OVER net profit / 1 stake<input id="wp-over-payout" type="number" min="0" step=".01" placeholder="Live quote"></label><label>UNDER net profit / 1 stake<input id="wp-under-payout" type="number" min="0" step=".01" placeholder="Live quote"></label></div><div class="dg-two"><div><small>OVER barrier</small><h2 id="wp-over">—</h2><p id="wp-over-meta" class="m small"></p></div><div><small>UNDER barrier + 1</small><h2 id="wp-under">—</h2><p id="wp-under-meta" class="m small"></p></div></div><div class="tile" id="wp-decision"><small>WOLF decision</small><b>NO TRADE</b><span>Collecting data.</span></div><div class="dg-two"><div>Estimated probability <b id="wp-prob">—</b></div><div>95% interval <b id="wp-ci">—</b></div><div>OOS Brier <b id="wp-brier">—</b></div><div>Break-even <b id="wp-be">—</b></div></div><p id="wp-reasons" class="m small"></p><p class="m small">Historical confidence intervals are not next-tick win probabilities. Candidate edge is not a guarantee. NO TRADE is the default.</p></section>`;
if(!s.includes(anchor))throw Error("Card insertion anchor not found");
s=s.replace(anchor,card+anchor);
const mark="// orbs\n";const calc=\`// WOLF predictive comparison: OVER b versus UNDER b+1.
const wb=+$("wp-barrier").value,wo=predictOverUnder(all,{barrier:wb,kind:"over",payoutProfit:$("wp-over-payout").value||null}),wu=predictOverUnder(all,{barrier:wb+1,kind:"under",payoutProfit:$("wp-under-payout").value||null}),wf=x=>Number.isFinite(x)?pc(x,1):"—";
$("wp-over").textContent=wf(wo.estimatedProbability);$("wp-under").textContent=wf(wu.estimatedProbability);
$("wp-over-meta").textContent="Observed "+wf(wo.observedRate)+" · baseline "+wf(wo.baseline)+" · n="+wo.sampleSize;
$("wp-under-meta").textContent="Observed "+wf(wu.observedRate)+" · baseline "+wf(wu.baseline)+" · n="+wu.sampleSize;
const wbest=[wo,wu].filter(x=>x.status==="candidate-edge").sort((a,b)=>(b.expectedValuePerStake??-Infinity)-(a.expectedValuePerStake??-Infinity))[0]||null,wshow=wbest||wo;
$("wp-decision").querySelector("b").textContent=wbest?wbest.side:"NO TRADE";$("wp-decision").querySelector("span").textContent=wbest?"Candidate edge only; verify quote and risk.":"No validated payout-positive edge.";
$("wp-status").textContent=all.length>=500?"ANALYSING":"COLLECTING";$("wp-prob").textContent=wf(wshow.estimatedProbability);$("wp-ci").textContent=wshow.confidenceInterval95?wf(wshow.confidenceInterval95.low)+" – "+wf(wshow.confidenceInterval95.high):"—";$("wp-brier").textContent=Number.isFinite(wshow.validation?.brier)?wshow.validation.brier.toFixed(4):"—";$("wp-be").textContent=wshow.breakEvenProbability==null?"Enter quote":wf(wshow.breakEvenProbability);$("wp-reasons").textContent=(wbest?wbest.reasons:[...new Set([...(wo.reasons||[]),...(wu.reasons||[])])]).join(" · ");
\`;
if(!s.includes(mark))throw Error("Stats insertion anchor not found");s=s.replace(mark,calc+mark);
const wire='$("dg-bar").onclick = e =>';if(!s.includes(wire))throw Error("Barrier event anchor not found");s=s.replace(wire,'$("wp-barrier").onchange=stats;["wp-over-payout","wp-under-payout"].forEach(id=>$(id).onchange=stats);\n  '+wire);
const backup=f+".pre-predictor.bak";if(!fs.existsSync(backup))fs.copyFileSync(f,backup);fs.writeFileSync(f,s);console.log("Predictor integrated; backup: "+backup);
