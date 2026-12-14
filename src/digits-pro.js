import { request } from './deriv.js';
import { analyseDigits, extractDigit, testOverUnderRule } from './digit-engine.js';

const tab = document.querySelector('.tab[data-t="e"]');
if (tab && !document.getElementById('wolf-digit-lab')) {
  const root = document.createElement('section');
  root.id = 'wolf-digit-lab';
  root.className = 'w-dlab card';
  root.innerHTML = `
    <div class="w-dlab-head"><div><div class="w-eyebrow">QUANTITATIVE RESEARCH</div><h3>Digit Intelligence Lab</h3><p class="w-muted">Historical last-digit distribution, dependence diagnostics and rule validation.</p></div><span class="w-lab-tag">RESEARCH · NO LIVE ORDERS</span></div>
    <div class="w-dlab-controls">
      <label>History sample<select id="wd-sample"><option value="1000">1,000 ticks</option><option value="2500">2,500 ticks</option><option value="5000" selected>5,000 ticks</option><option value="10000">10,000 ticks</option></select></label>
      <label>Rule<select id="wd-mode"><option value="reversion">Reversion</option><option value="momentum">Momentum</option></select></label>
      <label>Run length<input id="wd-k" type="number" min="1" max="100" value="3"></label>
      <label>Barrier<input id="wd-b" type="number" min="0" max="8" value="4"></label>
      <button id="wd-run" class="pri">Analyse market</button>
    </div>
    <div id="wd-status" class="w-status" role="status">Ready. Select a market in the workstation header, then run the analysis.</div>
    <div id="wd-results" class="w-results" hidden>
      <div class="w-kpis" id="wd-kpis"></div>
      <div class="w-analysis-grid">
        <div class="w-panel"><div class="w-panel-title">DIGIT FREQUENCY</div><div class="w-chart" id="wd-bars"></div><p class="w-foot">Uniform reference: 10% per digit. Bars show the observed sample, not future odds.</p></div>
        <div class="w-panel"><div class="w-panel-title">DISTRIBUTION DIAGNOSTICS</div><div id="wd-diagnostics"></div></div>
      </div>
      <div class="w-panel"><div class="w-panel-title">OVER / UNDER RULE TEST</div><div id="wd-rule"></div></div>
      <p class="w-disclaimer">Interpretation: a chi-square result is a diagnostic, not proof of predictability. The test is only reported when expected counts are adequate. Rule events are de-duplicated within uninterrupted qualifying runs, but historical testing can still be affected by selection bias, changing market conditions and multiple testing. Deriv payout, spread/contract terms and execution determine profitability; this report does not establish a trading edge.</p>
    </div>`;
  tab.appendChild(root);
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct = x => Number.isFinite(x) ? `${(x*100).toFixed(1)}%` : '—';
  const row = (a,b) => `<div class="w-data-row"><span>${esc(a)}</span><b>${esc(b)}</b></div>`;
  $('wd-run').addEventListener('click', runAnalysis);
  async function runAnalysis(){
    const btn=$('wd-run'), status=$('wd-status'), out=$('wd-results');
    const sample=Number($('wd-sample').value), k=Number($('wd-k').value), barrier=Number($('wd-b').value), mode=$('wd-mode').value;
    if(!Number.isInteger(k)||k<1||k>100||!Number.isInteger(barrier)||barrier<0||barrier>8){status.textContent='Invalid settings. Run length: 1–100; barrier: 0–8.';return;}
    btn.disabled=true;btn.textContent='Analysing…';status.textContent='Requesting historical ticks from Deriv…';out.hidden=true;
    try{
      const symbol=$('sym')?.value;
      if(!symbol) throw new Error('Choose a market in the workstation header first.');
      const m=await request({ticks_history:symbol,end:'latest',count:sample,style:'ticks'},60000);
      const prices=m?.history?.prices;
      if(!Array.isArray(prices)||prices.length<Math.max(100,k+2)) throw new Error('Deriv returned too few historical prices.');
      const pip=Number(m.pip_size ?? Math.max(0,...prices.slice(0,100).map(p=>(String(p).split('.')[1]||'').length)));
      const digits=prices.map(p=>extractDigit(p,pip));
      const a=analyseDigits(digits), rule=testOverUnderRule(digits,{runLength:k,barrier,mode});
      const chi=a.chiSquare, chiText=!chi.adequate?'Insufficient expected count (<5)':chi.statistic>16.919?'Unusual at nominal 5% threshold':'No strong deviation detected';
      $('wd-kpis').innerHTML=[['SAMPLE',a.n.toLocaleString()],['DECIMAL PRECISION',`${pip} places`],['CHI-SQUARE',chi.statistic.toFixed(2)],['RULE OPPORTUNITIES',rule.bets]].map(([l,v])=>`<div class="w-kpi"><span>${l}</span><b>${v}</b></div>`).join('');
      $('wd-bars').innerHTML=a.counts.map((c,i)=>`<div class="w-digit-row"><b>${i}</b><div class="w-track"><i style="width:${Math.max(0,Math.min(100,a.frequencies[i]*1000))}%"></i></div><span>${pct(a.frequencies[i])}</span><small>${c.toLocaleString()}</small></div>`).join('');
      $('wd-diagnostics').innerHTML=row('Uniformity check',chiText)+row('Degrees of freedom','9')+row('Expected count / digit',chi.expected.toFixed(1))+row('Lag-1 correlation',Number.isFinite(a.lag1)?a.lag1.toFixed(3):'Not available')+row('Most / least frequent',`${a.counts.indexOf(a.maxDigitCount)} (${a.maxDigitCount}) / ${a.counts.indexOf(a.minDigitCount)} (${a.minDigitCount})`);
      $('wd-rule').innerHTML=row('Configuration',`${mode} · K=${k} · barrier ${barrier}`)+row('Distinct opportunities',String(rule.bets))+row('Observed hit rate',pct(rule.hitRate))+row('Theoretical chance rate',pct(rule.expectedRate))+row('Approx. z-score',Number.isFinite(rule.z)?rule.z.toFixed(2):'Not available')+row('Wins / losses',`${rule.wins} / ${rule.bets-rule.wins}`);
      out.hidden=false;status.textContent=`Analysis complete · ${symbol} · sample ending at latest available tick.`;
    }catch(e){status.textContent=`Analysis failed: ${e?.message||e}`;}
    finally{btn.disabled=false;btn.textContent='Analyse market';}
  }
  const style=document.createElement('style');
  style.textContent=`
  #wolf-digit-lab{margin-top:12px;padding:14px;background:linear-gradient(145deg,var(--panel),color-mix(in srgb,var(--panel) 82%,var(--acc)));border-color:color-mix(in srgb,var(--acc) 35%,var(--line))}
  #wolf-digit-lab .w-dlab-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:14px}#wolf-digit-lab .w-eyebrow{font:10px var(--mono);letter-spacing:1.6px;color:var(--acc);margin-bottom:5px}#wolf-digit-lab .w-dlab-head h3{font-size:15px;color:var(--tx);letter-spacing:.4px;border:0;padding:0;margin:0 0 4px}#wolf-digit-lab .w-muted,#wolf-digit-lab .w-foot{font-size:11px;color:var(--mut);margin:0}#wolf-digit-lab .w-lab-tag{font:9px var(--mono);border:1px solid var(--line);color:var(--acc);padding:5px 7px;white-space:nowrap}
  #wolf-digit-lab .w-dlab-controls{display:grid;grid-template-columns:repeat(4,minmax(70px,1fr)) auto;gap:7px;align-items:end;margin:12px 0}#wolf-digit-lab .w-dlab-controls label{display:grid;gap:4px;font-size:10px;color:var(--mut)}#wolf-digit-lab .w-dlab-controls input,#wolf-digit-lab .w-dlab-controls select{width:100%;min-width:0;height:32px;font-size:11px}#wolf-digit-lab .w-dlab-controls button{height:32px;font-size:11px;white-space:nowrap}
  #wolf-digit-lab .w-status{font-size:11px;color:var(--mut);padding:9px;background:var(--p2);border-left:2px solid var(--acc);margin-bottom:10px}#wolf-digit-lab .w-results{display:grid;gap:10px}#wolf-digit-lab .w-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}#wolf-digit-lab .w-kpi{background:var(--p2);padding:9px;min-width:0}#wolf-digit-lab .w-kpi span{display:block;font:9px var(--mono);color:var(--mut);margin-bottom:4px}#wolf-digit-lab .w-kpi b{font:600 18px var(--mono);color:var(--tx)}
  #wolf-digit-lab .w-analysis-grid{display:grid;grid-template-columns:1.2fr 1fr;gap:8px}#wolf-digit-lab .w-panel{border:1px solid var(--line);background:color-mix(in srgb,var(--panel) 85%,var(--p2));padding:10px;min-width:0}#wolf-digit-lab .w-panel-title{font:10px var(--mono);letter-spacing:1px;color:var(--acc);margin-bottom:9px}#wolf-digit-lab .w-digit-row{display:grid;grid-template-columns:14px 1fr 44px 32px;gap:6px;align-items:center;font:10px var(--mono);margin:5px 0}#wolf-digit-lab .w-digit-row>span{text-align:right}#wolf-digit-lab .w-digit-row small{color:var(--mut);text-align:right}#wolf-digit-lab .w-track{height:7px;background:var(--p2);overflow:hidden}#wolf-digit-lab .w-track i{display:block;height:100%;background:var(--acc);min-width:1px}#wolf-digit-lab .w-data-row{display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--line);font-size:11px}#wolf-digit-lab .w-data-row span{color:var(--mut)}#wolf-digit-lab .w-data-row b{text-align:right;font-family:var(--mono);font-size:10px}#wolf-digit-lab .w-foot,#wolf-digit-lab .w-disclaimer{line-height:1.5;margin-top:8px}#wolf-digit-lab .w-disclaimer{font-size:10px;color:var(--mut);border-top:1px solid var(--line);padding-top:8px}
  @media(max-width:560px){#wolf-digit-lab .w-dlab-head{display:block}#wolf-digit-lab .w-lab-tag{display:inline-block;margin-top:8px}#wolf-digit-lab .w-dlab-controls{grid-template-columns:repeat(2,minmax(0,1fr))}#wolf-digit-lab .w-dlab-controls button{grid-column:span 2}#wolf-digit-lab .w-kpis{grid-template-columns:repeat(2,1fr)}#wolf-digit-lab .w-analysis-grid{grid-template-columns:1fr}}
  `;
  document.head.appendChild(style);
}
