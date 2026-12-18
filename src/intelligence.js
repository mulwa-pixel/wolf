// WOLF Intelligence Suite: forward testing, local risk controls, market diagnostics and replay lab.
// Research and paper-trading only. This module never submits a Deriv order.
import { feed, onTick, rate } from './feed.js';
import { resolveDecimals } from './digit-engine.js';
import { contractBaseline, contractWins, smoothedProbability, scoreForecasts, riskGate } from './intelligence-core.js';

const $ = id => document.getElementById(id);
const KEY = 'wolf_intel_v1';
const defaults = { barrier: 4, side: 'over', minSample: 500, edge: 0.015, stake: 1, dailyLoss: 5, maxTrades: 10, maxStreak: 3, sessionStop: true };
const load = () => { try { return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { ...defaults }; } };
const cfg = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} };
const storeKey = 'wolf_forward_v1';
const getRows = () => { try { return JSON.parse(localStorage.getItem(storeKey)) || []; } catch { return []; } };
let rows = getRows(), pending = new Map(), unsavedRows = 0, lastForwardPaint = 0, paper = (() => { try { return JSON.parse(localStorage.getItem('wolf_paper_v1')) || []; } catch { return []; } })();
const stats = { ticks: 0, duplicate: 0, outOfOrder: 0, lastEpoch: {}, lastAt: 0, errors: 0 };
const digitsByMarket = new Map();
try { const cache=JSON.parse(localStorage.getItem('wolf_tick_cache_v1')||'{}'); for(const [s,v] of Object.entries(cache)) if(Array.isArray(v?.digits)) digitsByMarket.set(s,v.digits.slice(-5000)); } catch {}
let cacheWrites=0;
function persistTickCache(){ if(++cacheWrites%25) return; const obj={}; for(const [s,a] of digitsByMarket) obj[s]={digits:a.slice(-5000)}; try{localStorage.setItem('wolf_tick_cache_v1',JSON.stringify(obj));}catch{} }
const fmt = (n, d=2) => Number.isFinite(n) ? n.toFixed(d) : '—';
const pct = n => Number.isFinite(n) ? `${(n*100).toFixed(1)}%` : '—';
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dayKey = t => new Date(t*1000).toISOString().slice(0,10);
const baseRate = contractBaseline;
const wins = contractWins;
function digitsFor(s,d) { if (!digitsByMarket.has(s)) { const p=d.ticks.map(x=>x.p), dec=resolveDecimals(d.dec,p); digitsByMarket.set(s,p.map(x=>Number(Number(x).toFixed(dec).slice(-1))).filter(Number.isInteger)); } return digitsByMarket.get(s); }
function estimate(ds, side, b) { return smoothedProbability(ds,side,b,40); }
function recordResolution(symbol, nextDigit, epoch) {
  const forecast = pending.get(symbol);
  if (!forecast) return;
  const won = wins(nextDigit,forecast.side,forecast.barrier);
  const row = { ...forecast, resolvedAt: epoch, outcome: won ? 1 : 0, actualDigit: nextDigit };
  rows.push(row); if (rows.length>5000) rows=rows.slice(-5000);
  if (++unsavedRows >= 10) persistRows();
  pending.delete(symbol);
}
function persistRows(){ try{localStorage.setItem(storeKey,JSON.stringify(rows));unsavedRows=0;}catch{} }
function makeForecast(symbol, d, digit, epoch) {
  const ds=digitsFor(symbol,d).slice(0,-1); // exclude the tick currently being forecast
  const b=cfg.barrier, side=cfg.side, p0=baseRate(side,b);
  if (ds.length<cfg.minSample || p0<=0 || p0>=1) return;
  const p=estimate(ds.slice(-5000),side,b), delta=p-p0;
  const signal=delta>=cfg.edge ? 'candidate' : delta<=-cfg.edge ? 'below-baseline' : 'no-edge';
  pending.set(symbol,{ id:`${symbol}:${epoch}`, symbol, epoch, barrier:b, side, probability:p, baseline:p0, edge:delta, signal, sample:Math.min(ds.length,5000) });
}
function onMarketTick(symbol,d) {
  const t=d.ticks.at(-1); if(!t) return;
  const prev=stats.lastEpoch[symbol];
  if (prev && prev.e===t.e && prev.p===t.p) { stats.duplicate++; return; }
  if (prev && t.e<prev.e) { stats.outOfOrder++; return; }
  stats.lastEpoch[symbol]={e:t.e,p:t.p}; stats.ticks++; stats.lastAt=Date.now();
  if(!digitsByMarket.has(symbol)){const hist=d.ticks.filter(x=>x.e<t.e);const ps=hist.map(x=>x.p);const dp=resolveDecimals(d.dec,ps);digitsByMarket.set(symbol,ps.map(x=>Number(Number(x).toFixed(dp).slice(-1))).filter(Number.isInteger));}
  const history=digitsFor(symbol,d);
  const dec=resolveDecimals(d.dec,d.ticks.map(x=>x.p));
  const dg=Number(Number(t.p).toFixed(dec).slice(-1));
  if(Number.isInteger(dg)) { recordResolution(symbol,dg,t.e); history.push(dg); if(history.length>5000)history.shift(); persistTickCache(); makeForecast(symbol,d,dg,t.e); }
  if (symbol===document.getElementById('sym')?.value && Date.now()-lastForwardPaint>1000) { lastForwardPaint=Date.now(); renderForward(); }
}


function resolvedRows() { return rows.filter(x=>x.outcome===0||x.outcome===1); }
function forwardSummary(symbol) {
  const a=resolvedRows().filter(x=>x.symbol===symbol&&x.barrier===cfg.barrier&&x.side===cfg.side), scored=scoreForecasts(a), n=scored.count, hit=a.reduce((s,x)=>s+x.outcome,0), brier=scored.brier;
  const base=scored.baselineBrier;
  const candidate=a.filter(x=>x.signal==='candidate'), cn=candidate.length, cw=candidate.reduce((s,x)=>s+x.outcome,0);
  return { n, hit, rate:n?hit/n:NaN, brier, baselineBrier:base, candidateN:cn, candidateRate:cn?cw/cn:NaN };
}
function riskSummary() {
  const today=dayKey(Date.now()/1000), a=paper.filter(x=>dayKey(x.t)===today), pnl=a.reduce((s,x)=>s+x.pnl,0);
  let streak=0,maxStreak=0; for(const x of a){streak=x.pnl<0?streak+1:0;maxStreak=Math.max(maxStreak,streak)}
  const gate=riskGate({pnl,trades:a.length,lossStreak:streak,dailyLoss:cfg.dailyLoss,maxTrades:cfg.maxTrades,maxStreak:cfg.maxStreak,enabled:cfg.sessionStop});
  return {today:a.length,pnl,streak,maxStreak,blocked:!gate.allowed,reasons:gate.reasons};
}
function renderForward(){
 const el=$('wi-forward'); if(!el)return; const symbol=document.getElementById('sym')?.value; const s=forwardSummary(symbol), p=pending.get(symbol);
 el.innerHTML=`<div class="wi-kpis"><div><small>Resolved forecasts</small><b>${s.n}</b></div><div><small>Overall hit rate</small><b>${pct(s.rate)}</b></div><div><small>Candidate signals</small><b>${s.candidateN}</b></div><div><small>Candidate hit rate</small><b>${pct(s.candidateRate)}</b></div><div><small>Forecast Brier</small><b>${fmt(s.brier,4)}</b></div><div><small>Baseline Brier</small><b>${fmt(s.baselineBrier,4)}</b></div></div>
 <p class="m small">${p?`Next tick will resolve: ${esc(p.side.toUpperCase())} ${p.barrier} · estimated ${pct(p.probability)} vs theoretical ${pct(p.baseline)} · ${p.sample} prior ticks.`:'Waiting for enough prior ticks to register a forecast.'}</p>
 <p class="m small">Forecasts are recorded before the resolving tick. Brier scores are only meaningful with a sufficient, representative sample; the candidate subset is selected by the configured rule and is not independent validation.</p>`;
}
function renderRisk(){
 const el=$('wi-risk');if(!el)return;const r=riskSummary();
 el.innerHTML=`<div class="wi-kpis"><div><small>Paper trades today</small><b>${r.today}/${cfg.maxTrades}</b></div><div><small>Paper P/L</small><b class="${r.pnl<0?'bad':''}">${fmt(r.pnl,2)} units</b></div><div><small>Loss streak</small><b>${r.streak}/${cfg.maxStreak}</b></div><div><small>Guard status</small><b class="${r.blocked?'bad':'good'}">${r.blocked?'STOPPED':'CLEAR'}</b></div></div>
 <div class="wi-actions"><button id="wi-win" ${r.blocked?'disabled':''}>Record paper win</button><button id="wi-loss" ${r.blocked?'disabled':''}>Record paper loss</button><button id="wi-reset">Reset today's paper log</button></div>
 <p class="m small">Paper-only guard. A win adds the configured stake as a simplified 1:1 result; a loss subtracts it. This is not a broker balance or payout model.</p>`;
 $('wi-win').onclick=()=>paperTrade(true);$('wi-loss').onclick=()=>paperTrade(false);$('wi-reset').onclick=()=>{if(confirm("Reset today's WOLF paper-trade log?")){const today=dayKey(Date.now()/1000);paper=paper.filter(x=>dayKey(x.t)!==today);persistPaper();renderRisk();}};
}
function persistPaper(){try{localStorage.setItem('wolf_paper_v1',JSON.stringify(paper.slice(-2000)))}catch{}}
function paperTrade(win){const r=riskSummary();if(r.blocked)return;paper.push({t:Math.floor(Date.now()/1000),pnl:win?Math.abs(cfg.stake):-Math.abs(cfg.stake),result:win?'W':'L'});persistPaper();renderRisk();}
function renderMarkets(){const el=$('wi-markets');if(!el)return;const items=feed.symbols.map(([s,n])=>{const d=feed.data[s], raw=d?.ticks?.map(x=>x.p)||[], dec=resolveDecimals(d?.dec,raw), ds=raw.slice(-240).map(x=>Number(Number(x).toFixed(dec).slice(-1))).filter(Number.isInteger), count=ds.length, c=Array(10).fill(0);ds.forEach(x=>c[x]++);const entropy=count?c.reduce((z,x)=>x?z-(x/count)*Math.log2(x/count):z,0):NaN;const age=d?.at?(Date.now()-d.at)/1000:Infinity;const quality=count>=100&&age<15?'READY':age<60?'WARM':'STALE';return {s,n,count,entropy,age,quality,rate:rate(d)}}).sort((a,b)=>({READY:0,WARM:1,STALE:2}[a.quality] - {READY:0,WARM:1,STALE:2}[b.quality]));
 el.innerHTML=`<div class="wi-table"><div class="wi-tr wi-th"><span>Market</span><span>Ticks</span><span>Entropy / 3.322</span><span>Rate</span><span>Feed</span></div>${items.map(x=>`<div class="wi-tr"><b>${esc(x.n)}</b><span>${x.count}</span><span>${fmt(x.entropy,3)}</span><span>${fmt(x.rate,2)}/s</span><span class="${x.quality==='READY'?'good':x.quality==='STALE'?'bad':'warn'}">${x.quality}</span></div>`).join('')}</div><p class="m small">Entropy is descriptive only. Values near 3.322 bits indicate a more even recent digit distribution; it does not establish predictability or a trading edge.</p>`;
}
function renderOps(){const el=$('wi-ops');if(!el)return;const online=navigator.onLine,age=stats.lastAt?(Date.now()-stats.lastAt)/1000:Infinity;el.innerHTML=`<div class="wi-kpis"><div><small>Network</small><b class="${online?'good':'bad'}">${online?'ONLINE':'OFFLINE'}</b></div><div><small>Last tick received</small><b>${Number.isFinite(age)?`${fmt(age,1)}s ago`:'—'}</b></div><div><small>Ticks observed</small><b>${stats.ticks.toLocaleString()}</b></div><div><small>Duplicate epochs</small><b>${stats.duplicate}</b></div><div><small>Out-of-order</small><b>${stats.outOfOrder}</b></div><div><small>Runtime errors</small><b>${stats.errors}</b></div></div><p class="m small">Feed age uses browser receipt time. Tick epoch resolution is seconds, so duplicate epoch counts can occur naturally on sub-second markets and are diagnostic—not necessarily feed faults.</p>`;}
function runLab(){const s=document.getElementById('sym')?.value,d=feed.data[s],out=$('wi-lab-result');if(!d||!out)return;const ds=digitsFor(s,d),side=cfg.side,b=cfg.barrier,p0=baseRate(side,b),warm=cfg.minSample,edge=cfg.edge;if(ds.length<=warm){out.textContent=`Need at least ${warm+2} cached ticks; currently have ${ds.length}. Keep WOLF open to collect live history.`;return;}let n=0,h=0,bs=0,base=0,signals=0,sh=0,split=Math.floor(ds.length*.7),inN=0,inH=0,outN=0,outH=0;
 for(let i=Math.max(warm,30);i<ds.length-1;i++){const hist=ds.slice(Math.max(0,i-5000),i),p=estimate(hist,side,b),y=wins(ds[i],side,b)?1:0;n++;bs+=(p-y)**2;base+=(p0-y)**2;if(i<split){inN++;inH+=y}else{outN++;outH+=y}if(p-p0>=edge){signals++;sh+=y}}
 const brier=n?bs/n:NaN,baseB=n?base/n:NaN;out.innerHTML=`<div class="wi-kpis"><div><small>Replay forecasts</small><b>${n}</b></div><div><small>Signal events</small><b>${signals}</b></div><div><small>Signal hit rate</small><b>${pct(signals?sh/signals:NaN)}</b></div><div><small>Full Brier</small><b>${fmt(brier,4)}</b></div><div><small>Baseline Brier</small><b>${fmt(baseB,4)}</b></div><div><small>70/30 split</small><b>${pct(inN?inH/inN:NaN)} / ${pct(outN?outH/outN:NaN)}</b></div></div><p class="m small">Chronological replay of locally cached ticks. No fees/slippage or contract quote modelling. The 70/30 split is reported separately; parameters were not automatically tuned.</p>`;
}
function mount(){const host=document.querySelector('#pages > section.page[data-p="signals"]');if(!host||$('wi-suite'))return;const box=document.createElement('section');box.id='wi-suite';box.className='wi-suite';box.innerHTML=`<div class="pgh"><h2>WOLF Intelligence & Risk Suite</h2><p>Forward evidence, paper controls, market quality and strategy replay. No live orders are placed here.</p></div>
<section class="card"><div class="ch"><h3>1. Forward-test monitor</h3><span class="live warn">PRE-REGISTERED RULE</span></div><div class="wi-controls"><label>Barrier <select id="wi-barrier">${Array.from({length:9},(_,i)=>`<option value="${i}">${i}</option>`).join('')}</select></label><label>Side <select id="wi-side"><option value="over">OVER</option><option value="under">UNDER</option></select></label><label>Minimum history <select id="wi-sample"><option>250</option><option>500</option><option>1000</option></select></label><label>Minimum deviation <input id="wi-edge" type="number" min="0" max="0.2" step="0.005"></label></div><div id="wi-forward"></div><div class="wi-actions"><button id="wi-export">Export forecast CSV</button><button id="wi-clear">Clear forward-test history</button></div></section>
<section class="card"><div class="ch"><h3>2. Risk management · paper only</h3><span class="m small">Daily guardrails</span></div><div class="wi-controls"><label>Paper stake (units)<input id="wi-stake" type="number" min="0.01" step="0.01"></label><label>Daily loss limit<input id="wi-loss-limit" type="number" min="0.01" step="0.01"></label><label>Max paper trades/day<input id="wi-max-trades" type="number" min="1" max="100"></label><label>Max consecutive losses<input id="wi-max-streak" type="number" min="1" max="20"></label></div><label class="wi-check"><input id="wi-stop" type="checkbox"> Enforce session stop switch</label><div id="wi-risk"></div></section>
<section class="card"><div class="ch"><h3>3. Market intelligence</h3><span class="m small">Live feed diagnostics</span></div><div id="wi-markets"></div></section>
<section class="card"><div class="ch"><h3>4. Strategy laboratory</h3><button id="wi-run-lab" class="pri">Replay cached history</button></div><p class="m small">Uses the currently selected market and the same fixed barrier/side rule above. Chronological walk-forward replay; no random shuffling.</p><div id="wi-lab-result" class="m">Run a replay to calculate results.</div></section>
<section class="card"><div class="ch"><h3>5. Operational health</h3><span class="m small">Browser + shared feed</span></div><div id="wi-ops"></div></section>`;host.appendChild(box);
 $('wi-barrier').value=cfg.barrier;$('wi-side').value=cfg.side;$('wi-sample').value=cfg.minSample;$('wi-edge').value=cfg.edge;$('wi-stake').value=cfg.stake;$('wi-loss-limit').value=cfg.dailyLoss;$('wi-max-trades').value=cfg.maxTrades;$('wi-max-streak').value=cfg.maxStreak;$('wi-stop').checked=cfg.sessionStop;
 // explicit binding avoids accidental event/number coercion differences
 const bind=(id,key,type='number')=>$(id).addEventListener('change',e=>{cfg[key]=type==='checkbox'?e.target.checked:type==='string'?e.target.value:Number(e.target.value);save();renderForward();renderRisk();});
 bind('wi-barrier','barrier');bind('wi-side','side','string');bind('wi-sample','minSample');bind('wi-edge','edge');bind('wi-stake','stake');bind('wi-loss-limit','dailyLoss');bind('wi-max-trades','maxTrades');bind('wi-max-streak','maxStreak');bind('wi-stop','sessionStop','checkbox');
 $('wi-run-lab').onclick=runLab;$('wi-export').onclick=()=>downloadCSV(rows,'wolf-forward-test.csv');$('wi-clear').onclick=()=>{if(confirm('Clear all locally stored forward-test forecasts?')){rows=[];pending.clear();unsavedRows=0;localStorage.removeItem(storeKey);renderForward();}};
 renderForward();renderRisk();renderMarkets();renderOps();
}
function downloadCSV(data,name){const cols=['symbol','epoch','barrier','side','probability','baseline','edge','sample','signal','resolvedAt','outcome','actualDigit'];const q=v=>`"${String(v??'').replace(/"/g,'""')}"`;const csv=[cols.join(','),...data.map(r=>cols.map(k=>q(r[k])).join(','))].join('\n');const a=document.createElement('a'),u=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.href=u;a.download=name;a.click();URL.revokeObjectURL(u);}
mount();
onTick(onMarketTick);
addEventListener('pagehide',persistRows);addEventListener('online',renderOps);addEventListener('offline',renderOps);addEventListener('error',()=>{stats.errors++;renderOps();});addEventListener('unhandledrejection',()=>{stats.errors++;renderOps();});addEventListener('wolf:page',e=>{if(e.detail==='signals'){renderForward();renderRisk();renderMarkets();renderOps();}});
setInterval(()=>{renderOps();renderMarkets();renderRisk();},5000);
