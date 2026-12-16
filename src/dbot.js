import * as Blockly from "blockly";
import "blockly/blocks";
import "./strategy-lab.css";
import { onTick, get, lastDigit } from "./feed.js";
import { callFn } from "./cloud.js";

// WOLF DBot: safe Blockly strategy authoring + paper simulation + server-side Deriv DEMO execution.
// Imported files are treated strictly as data. No arbitrary JavaScript is evaluated.
const host = document.querySelector("#dbot-host");
if (!host) throw new Error("WOLF DBot host was not found.");
host.innerHTML = `
<section class="sl-shell">
 <header class="sl-head"><div><div class="sl-kicker">WOLF AUTOMATION STUDIO</div><h2>DBot Strategy Builder</h2><p>Design, simulate, and run automated strategies on a Deriv demo account.</p></div>
  <div class="sl-head-actions"><button id="sl-new">New</button><button id="sl-save" class="pri">Save</button><button id="sl-export">Export</button><label class="sl-file">Import<input id="sl-import" type="file" accept=".json,application/json"></label></div>
 </header>
 <div class="sl-toolbar">
  <label>Strategy <input id="sl-name" maxlength="60" value="My strategy"></label>
  <label>Market <select id="sl-market"><option value="1HZ75V">Volatility 75 (1s)</option><option value="1HZ10V">Volatility 10 (1s)</option><option value="1HZ25V">Volatility 25 (1s)</option><option value="1HZ50V">Volatility 50 (1s)</option><option value="1HZ100V">Volatility 100 (1s)</option><option value="R_75">Volatility 75</option><option value="R_100">Volatility 100</option><option value="R_50">Volatility 50</option></select></label>
  <label>Execution <select id="sl-mode"><option value="simulation">Paper simulation</option><option value="demo">Deriv demo account</option></select></label>
  <label>Template <select id="sl-template"><option value="">Choose template…</option><option value="ema">EMA trend continuation</option><option value="rsi">RSI momentum</option><option value="over">Last digit Over</option><option value="under">Last digit Under</option><option value="even">Even digit</option><option value="odd">Odd digit</option></select></label>
  <button id="sl-check" class="pri">Validate</button><button id="sl-backtest">Backtest last ticks</button>
 </div>
 <div class="sl-workarea"><div id="sl-blockly" aria-label="Visual DBot workspace"></div></div>
 <section class="sl-panel"><div class="sl-panel-title">Historical backtest</div><div id="sl-backtest-result" class="sl-status">Run a backtest against the most recent ticks loaded for this market.</div></section>
 <section class="sl-runbar">
  <div class="sl-run-title"><b>Bot controls</b><span id="sl-live" class="sl-pill">STOPPED</span></div>
  <div class="sl-run-controls">
    <label>Max trades / session <input id="sl-maxtrades" type="number" min="1" max="20" value="5"></label>
   <label>Cooldown (seconds) <input id="sl-cooldown" type="number" min="5" max="3600" value="60"></label>
   <label>Expiry <input id="sl-duration" type="number" min="1" max="60" value="1"></label>
   <label>Unit <select id="sl-unit"><option value="m">Minutes</option><option value="t">Ticks</option></select></label>
   <button id="sl-run" class="pri">▶ Run bot</button><button id="sl-stop" disabled>■ Stop</button>
  </div>
  <p class="sl-warning">Demo mode places real orders on your Deriv DEMO account. Paper mode simulates outcomes locally. Real-money execution is disabled.</p>
 </section>
 <div class="sl-bottom">
  <div class="sl-panel"><div class="sl-panel-title">Validation & runtime</div><div id="sl-status" class="sl-status">Create a strategy or choose a template.</div><pre id="sl-output" class="sl-output">No strategy compiled yet.</pre></div>
  <div class="sl-panel"><div class="sl-panel-title">Session monitor</div><div id="sl-monitor" class="sl-monitor"></div><div class="sl-panel-title" style="margin-top:12px">Saved strategies</div><div id="sl-saved" class="sl-saved"></div></div>
 </div>
 <div class="sl-panel"><div class="sl-panel-title">Execution journal</div><div id="sl-journal" class="sl-journal">No executions yet.</div></div>
 <div class="sl-footer"><span>Blockly editor · Paper simulation · Deriv demo execution</span><span>Real account trading disabled</span></div>
</section>`;

const $ = id => document.getElementById(id);
const STORE = "wolf_strategy_lab_v2", JOURNAL = "wolf_dbot_journal_v1";
const templates = {
 ema: {name:"EMA trend continuation", condition:"ema_above", threshold:20, contract:"CALL", barrier:4},
 rsi: {name:"RSI momentum", condition:"rsi_above", threshold:55, contract:"CALL", barrier:4},
 over:{name:"Last digit Over 4",condition:"digit_over",threshold:4,contract:"DIGITOVER",barrier:4,unit:"t"},
 under:{name:"Last digit Under 5",condition:"digit_under",threshold:5,contract:"DIGITUNDER",barrier:5,unit:"t"},
 even:{name:"Even digit",condition:"digit_even",threshold:0,contract:"DIGITEVEN",barrier:4,unit:"t"},
 odd:{name:"Odd digit",condition:"digit_odd",threshold:0,contract:"DIGITODD",barrier:4,unit:"t"}
};
Blockly.defineBlocksWithJsonArray([
 {type:"wolf_strategy",message0:"WOLF strategy %1 Market %2 Stake %3",args0:[
  {type:"field_input",name:"NAME",text:"My strategy"},
  {type:"field_dropdown",name:"MARKET",options:[["Volatility 75 (1s)","1HZ75V"],["Volatility 10 (1s)","1HZ10V"],["Volatility 25 (1s)","1HZ25V"],["Volatility 50 (1s)","1HZ50V"],["Volatility 100 (1s)","1HZ100V"],["Volatility 75","R_75"],["Volatility 100","R_100"],["Volatility 50","R_50"]]},
  {type:"field_number",name:"STAKE",value:1,min:.35,max:5,precision:.01}],
  message1:"When %1",args1:[{type:"input_statement",name:"RULES"}],colour:210,tooltip:"Root strategy block.",deletable:false,movable:false},
 {type:"wolf_if",message0:"IF %1 threshold %2 THEN %3",args0:[
  {type:"field_dropdown",name:"CONDITION",options:[
   ["Price above EMA","ema_above"],["Price below EMA","ema_below"],["RSI above","rsi_above"],["RSI below","rsi_below"],
   ["Last digit Over","digit_over"],["Last digit Under","digit_under"],["Last digit Even","digit_even"],["Last digit Odd","digit_odd"]]},
  {type:"field_number",name:"VALUE",value:20,min:0,max:100,precision:1},{type:"input_statement",name:"DO"}],
  previousStatement:null,nextStatement:null,colour:145,tooltip:"Condition checked against live ticks."},
 {type:"wolf_trade",message0:"BUY %1 Barrier %2 Duration %3 %4",args0:[
  {type:"field_dropdown",name:"CONTRACT",options:[["Rise","CALL"],["Fall","PUT"],["Digit Over","DIGITOVER"],["Digit Under","DIGITUNDER"],["Even","DIGITEVEN"],["Odd","DIGITODD"]]},
  {type:"field_number",name:"BARRIER",value:4,min:0,max:9,precision:1},
  {type:"field_number",name:"DURATION",value:1,min:1,max:1440,precision:1},
  {type:"field_dropdown",name:"UNIT",options:[["minutes","m"],["ticks","t"]]}],
  previousStatement:null,colour:25,tooltip:"Trade instruction."}
]);
const toolbox={kind:"categoryToolbox",contents:[
 {kind:"category",name:"Strategy",categorystyle:"logic_category",contents:[{kind:"block",type:"wolf_strategy"}]},
 {kind:"category",name:"Conditions",categorystyle:"loop_category",contents:[{kind:"block",type:"wolf_if"}]},
 {kind:"category",name:"Trade",categorystyle:"math_category",contents:[{kind:"block",type:"wolf_trade"}]},
 {kind:"category",name:"Logic",categorystyle:"logic_category",contents:[{kind:"block",type:"controls_if"},{kind:"block",type:"logic_compare"},{kind:"block",type:"logic_operation"},{kind:"block",type:"logic_boolean"}]},
 {kind:"category",name:"Math",categorystyle:"math_category",contents:[{kind:"block",type:"math_number"},{kind:"block",type:"math_arithmetic"}]}
]};
const workspace=Blockly.inject("sl-blockly",{toolbox,trashcan:true,sounds:false,move:{scrollbars:true,drag:true,wheel:true},
 zoom:{controls:true,wheel:true,startScale:.9,maxScale:1.5,minScale:.4,scaleSpeed:1.1},grid:{spacing:24,length:3,colour:"#34445b",snap:true},
 theme:Blockly.Theme.defineTheme("wolfDark",{base:Blockly.Themes.Classic,componentStyles:{workspaceBackgroundColour:"#0b1422",toolboxBackgroundColour:"#101d30",toolboxForegroundColour:"#dce8f8",flyoutBackgroundColour:"#132239",flyoutForegroundColour:"#e5eefb",flyoutOpacity:1,scrollbarColour:"#53647a",insertionMarkerColour:"#2dd4bf",insertionMarkerOpacity:.3,markerColour:"#fff",cursorColour:"#2dd4bf"}})});
const rootBlock=()=>workspace.getTopBlocks(true).find(b=>b.type==="wolf_strategy");
function newStrategy(name="My strategy", market=$("sl-market").value, cfg=null){
 workspace.clear();const r=workspace.newBlock("wolf_strategy");r.setFieldValue(name,"NAME");r.setFieldValue(market,"MARKET");r.setFieldValue(String(cfg?.stake??1),"STAKE");r.initSvg();r.render();
 const c=workspace.newBlock("wolf_if");c.setFieldValue(cfg?.condition||"ema_above","CONDITION");c.setFieldValue(String(cfg?.threshold??20),"VALUE");c.initSvg();c.render();
 const a=workspace.newBlock("wolf_trade");a.setFieldValue(cfg?.contract||"CALL","CONTRACT");a.setFieldValue(String(cfg?.barrier??4),"BARRIER");a.setFieldValue(String(cfg?.duration??1),"DURATION");a.setFieldValue(cfg?.unit||"m","UNIT");a.initSvg();a.render();
 r.getInput("RULES").connection.connect(c.previousConnection);c.getInput("DO").connection.connect(a.previousConnection);r.moveBy(60,45);Blockly.svgResize(workspace);
}
function compile(){
 const tops=workspace.getTopBlocks(true),r=rootBlock();if(!r)throw Error("Add a WOLF Strategy block.");
 if(tops.length!==1)throw Error("Keep one WOLF Strategy root block in the workspace.");
 const rules=[];let b=r.getInputTargetBlock("RULES"),action=null;
 while(b){if(b.type!=="wolf_if")throw Error("Only WOLF IF condition blocks can be executed.");
  const condition=b.getFieldValue("CONDITION"),threshold=Number(b.getFieldValue("VALUE"));
  if(!Number.isFinite(threshold))throw Error("Invalid condition threshold.");
  rules.push({condition,threshold});
  const a=b.getInputTargetBlock("DO");if(a){if(a.type!=="wolf_trade")throw Error("THEN must contain a WOLF BUY block.");if(action)throw Error("Use one BUY action per condition.");action={contract:a.getFieldValue("CONTRACT"),barrier:Number(a.getFieldValue("BARRIER")),duration:Number(a.getFieldValue("DURATION")),unit:a.getFieldValue("UNIT")};}
  b=b.getNextBlock();
 }
 if(!rules.length)throw Error("Add at least one IF condition.");
 if(!action)throw Error("Connect a BUY action to THEN.");
 const stake=Number(r.getFieldValue("STAKE"));if(!(stake>=.35&&stake<=5))throw Error("Stake must be between 0.35 and 5 (server-side demo cap).");
 if(!Number.isInteger(action.duration)||action.duration<1)throw Error("Duration must be a positive whole number.");
 if(["DIGITOVER","DIGITUNDER"].includes(action.contract)&&(!Number.isInteger(action.barrier)||action.barrier<0||action.barrier>9))throw Error("Digit barrier must be 0–9.");
 if(["CALL","PUT"].includes(action.contract)&&action.unit==="t")throw Error("Rise/Fall demo execution currently requires a time duration (minutes).");
 return {schema:"wolf.strategy.v2",name:$("sl-name").value.trim()||r.getFieldValue("NAME"),market:$("sl-market").value||r.getFieldValue("MARKET"),stake,rules,action};
}
function status(t,k="info"){$("sl-status").textContent=t;$("sl-status").className="sl-status "+k;}
function validate(){try{const s=compile();$("sl-output").textContent=JSON.stringify(s,null,2);status("Valid strategy. Ready to run in the selected mode.","ok");return s;}catch(e){$("sl-output").textContent="";status(e.message,"bad");return null;}}
const safeRead=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const saved=()=>safeRead(STORE,[]),persist=a=>localStorage.setItem(STORE,JSON.stringify(a));
function snapshot(){return {schema:"wolf.blockly.v1",version:2,name:$("sl-name").value,market:$("sl-market").value,workspace:Blockly.serialization.workspaces.save(workspace)};}
function loadData(d){if(!d||!["wolf.blockly.v1","wolf.strategy.v1"].includes(d.schema)||!d.workspace)throw Error("Unsupported WOLF strategy JSON.");workspace.clear();Blockly.serialization.workspaces.load(d.workspace,workspace);$("sl-name").value=d.name||"Imported strategy";$("sl-market").value=d.market||"1HZ75V";const r=rootBlock();if(r){r.setFieldValue($("sl-name").value,"NAME");r.setFieldValue($("sl-market").value,"MARKET");}Blockly.svgResize(workspace);validate();}
function renderSaved(){const el=$("sl-saved");el.replaceChildren();const list=saved();if(!list.length){el.textContent="No saved strategies.";return;}list.forEach((it,i)=>{const row=document.createElement("div");row.className="sl-saved-row";const name=document.createElement("b");name.textContent=it.name||"Untitled";const load=document.createElement("button");load.textContent="Load";load.onclick=()=>{try{loadData(it.data);status("Loaded "+it.name,"ok")}catch(e){status(e.message,"bad")}};const del=document.createElement("button");del.textContent="Delete";del.onclick=()=>{const a=saved();a.splice(i,1);persist(a);renderSaved()};row.append(name,load,del);el.append(row)});}
const journal=()=>safeRead(JOURNAL,[]);
function addLog(item){const a=journal();a.unshift(item);localStorage.setItem(JOURNAL,JSON.stringify(a.slice(0,100)));renderJournal();}
function renderJournal(){const el=$("sl-journal"),a=journal();if(!a.length){el.textContent="No executions yet.";return;}el.innerHTML=a.slice(0,15).map(x=>`<div class="sl-jrow"><span>${new Date(x.at).toLocaleTimeString()} · ${x.market} · ${x.contract}</span><b>${x.mode.toUpperCase()} · ${x.result||x.state}</b></div>`).join("");}
function digitAt(price,decimals){const fixed=Number(price).toFixed(Math.max(0,Math.min(10,decimals??2)));return Number(fixed.slice(-1));}
function runBacktest(){
 const s=validate();if(!s)return;const fs=get(s.market),ticks=(fs?.ticks||[]).slice().sort((a,b)=>a.e-b.e);
 if(ticks.length<30){$("sl-backtest-result").textContent=`Need at least 30 historical ticks; only ${ticks.length} are loaded.`;return;}
 const prices=[],signals=[];
 for(let i=0;i<ticks.length;i++){
  prices.push(ticks[i].p);const state={price:ticks[i].p,dec:fs.dec,ticks:ticks.slice(0,i+1)};
  if(i<20)continue;
  if(s.rules.some(r=>checkRule(r,state)))signals.push(i);
 }
 let wins=0,losses=0,skipped=0;
 for(const i of signals){
  const a=s.action,expiryIndex=a.unit==="t"?i+a.duration:ticks.findIndex((t,j)=>j>i&&t.e>=ticks[i].e+a.duration*60);
  if(expiryIndex<0||expiryIndex>=ticks.length){skipped++;continue;}
  const entry=ticks[i].p,exit=ticks[expiryIndex].p,digit=digitAt(exit,fs.dec);
  const win=a.contract==="CALL"?exit>entry:a.contract==="PUT"?exit<entry:a.contract==="DIGITOVER"?digit>a.barrier:a.contract==="DIGITUNDER"?digit<a.barrier:a.contract==="DIGITEVEN"?digit%2===0:digit%2===1;
  if(win)wins++;else losses++;
 }
 const n=wins+losses,wr=n?wins/n*100:0;
 $("sl-backtest-result").textContent=`${ticks.length} ticks · ${signals.length} signals · ${wins} wins · ${losses} losses · ${skipped} unresolved · ${wr.toFixed(1)}% observed win rate. This is historical sample analysis, not a prediction or proof of profitability.`;
}
let running=false,unsubscribe=null,lastExecution=0,sessionCount=0,busy=false,latest={},pendingPaper=[],demoOpen=safeRead("wolf_dbot_open_demo_v1",[]);
function rsiValue(prices,n=14){if(prices.length<n+1)return null;let gain=0,loss=0;for(let i=prices.length-n;i<prices.length;i++){const d=prices[i]-prices[i-1];if(d>0)gain+=d;else loss-=d;}if(loss===0)return 100;return 100-100/(1+gain/loss);}
function emaValue(prices,n=20){if(prices.length<n)return null;const k=2/(n+1);let e=prices.slice(0,n).reduce((a,b)=>a+b,0)/n;for(const p of prices.slice(n))e=p*k+e*(1-k);return e;}
function checkRule(rule,feedState){const prices=feedState.ticks.map(x=>x.p),price=feedState.price,digit=lastDigit(feedState);if(price==null)return false;
 switch(rule.condition){case"ema_above":{const e=emaValue(prices,Math.max(2,Math.min(100,Math.round(rule.threshold||20))));return e!==null&&price>e}
 case"ema_below":{const e=emaValue(prices,Math.max(2,Math.min(100,Math.round(rule.threshold||20))));return e!==null&&price<e}
 case"rsi_above":{const v=rsiValue(prices,14);return v!==null&&v>rule.threshold}
 case"rsi_below":{const v=rsiValue(prices,14);return v!==null&&v<rule.threshold}
 case"digit_over":return digit!==null&&digit>rule.threshold;
 case"digit_under":return digit!==null&&digit<rule.threshold;
 case"digit_even":return digit!==null&&digit%2===0;
 case"digit_odd":return digit!==null&&digit%2===1;
 default:return false;}}
function monitor(){const f=latest.state||{},d=f.price==null?"—":String(f.price);$("sl-monitor").innerHTML=`<div class="sl-metric"><span>Market price</span><b>${d}</b></div><div class="sl-metric"><span>Last digit</span><b>${latest.digit??"—"}</b></div><div class="sl-metric"><span>Session trades</span><b>${sessionCount}/${+$("sl-maxtrades").value||5}</b></div><div class="sl-metric"><span>Mode</span><b>${$("sl-mode").value==="demo"?"DERIV DEMO":"PAPER"}</b></div>`;}
function setRunState(v){running=v;$("sl-live").textContent=v?"RUNNING":"STOPPED";$("sl-live").classList.toggle("active",v);$("sl-run").disabled=v;$("sl-stop").disabled=!v;}
function paperExecute(s,fs){
 const a=s.action, isDigit=a.contract.startsWith("DIGIT");
 pendingPaper.push({market:s.market,contract:a.contract,barrier:a.barrier,entry:fs.price,entryDigit:lastDigit(fs),stake:s.stake,started:Date.now(),remaining:isDigit?a.duration:0,expires:Date.now()+(isDigit?0:a.duration*60000)});
 addLog({at:Date.now(),market:s.market,contract:a.contract,mode:"paper",state:"simulation opened",result:"PENDING",price:fs.price,stake:s.stake});
 status(`Paper position opened: ${a.contract} at ${fs.price}`,"ok");
}
function settlePaper(symbol,fs){
 pendingPaper=pendingPaper.filter(p=>{
  if(p.market!==symbol)return true;
  if(p.contract.startsWith("DIGIT"))p.remaining--;
  const done=p.contract.startsWith("DIGIT")?p.remaining<=0:Date.now()>=p.expires;
  if(!done)return true;
  const digit=lastDigit(fs),won=p.contract==="CALL"?fs.price>p.entry:p.contract==="PUT"?fs.price<p.entry:p.contract==="DIGITOVER"?digit>p.barrier:p.contract==="DIGITUNDER"?digit<p.barrier:p.contract==="DIGITEVEN"?digit%2===0:digit%2===1;
  addLog({at:Date.now(),market:p.market,contract:p.contract,mode:"paper",state:won?"WIN":"LOSS",result:won?"WIN":"LOSS",price:fs.price,stake:p.stake});
  status(`Paper position settled: ${won?"WIN":"LOSS"} · ${p.contract}` ,won?"ok":"bad");return false;
 });
}
async function demoExecute(s,fs){if(busy)return;busy=true;try{
 const a=s.action, type=a.contract, payload={type,symbol:s.market,stake:s.stake,currency:"USD",minutes:a.duration,unit:a.unit,barrier:a.barrier};
 const result=await callFn("trade",payload);
 demoOpen.unshift({id:result.contract_id,market:s.market,contract:type,at:Date.now(),stake:s.stake});demoOpen=demoOpen.slice(0,20);localStorage.setItem("wolf_dbot_open_demo_v1",JSON.stringify(demoOpen));
 addLog({at:Date.now(),market:s.market,contract:type,mode:"demo",state:"order bought",result:`Contract #${result.contract_id}`,price:fs.price,stake:s.stake});
 status(`DEMO order placed: ${type}, contract #${result.contract_id}`,"ok");
 }catch(e){status("Demo order failed: "+e.message,"bad");addLog({at:Date.now(),market:s.market,contract:s.action.contract,mode:"demo",state:"rejected",result:e.message});}
 finally{busy=false;}}
async function tick(symbol,fs){latest={symbol,state:fs,digit:lastDigit(fs)};monitor();settlePaper(symbol,fs);if(!running)return;let s;try{s=compile()}catch(e){status("Strategy invalid: "+e.message,"bad");stop();return;}if(symbol!==s.market)return;
 const now=Date.now(),cooldown=Math.max(5,Math.min(3600,+$("sl-cooldown").value||60))*1000,max=Math.max(1,Math.min(20,+$("sl-maxtrades").value||5));
 if(sessionCount>=max){status("Session trade limit reached. Bot stopped.","bad");stop();return;}
 if(busy||now-lastExecution<cooldown)return;
 const hit=s.rules.some(r=>checkRule(r,fs));if(!hit)return;
 lastExecution=now;sessionCount++;
 if($("sl-mode").value==="demo")await demoExecute(s,fs);else paperExecute(s,fs);
 monitor();
}
function stop(){if(unsubscribe){unsubscribe();unsubscribe=null;}setRunState(false);status("Bot stopped.","info");}
async function refreshDemoPositions(){
 const items=[...demoOpen];for(const item of items){try{const r=await callFn("trade",{mode:"status",contract_id:item.id});if(r.sold){addLog({at:Date.now(),market:item.market,contract:item.contract,mode:"demo",state:r.status||"settled",result:`Settled · P/L ${Number(r.profit||0).toFixed(2)}`});demoOpen=demoOpen.filter(x=>String(x.id)!==String(item.id));localStorage.setItem("wolf_dbot_open_demo_v1",JSON.stringify(demoOpen));}}catch{}}
}
setInterval(()=>{if(demoOpen.length)refreshDemoPositions()},20000);
$("sl-account").onclick=async()=>{try{status("Checking Deriv accounts…");const r=await callFn("trade",{mode:"accounts"});const demos=(r.accounts||[]).filter(a=>a.account_type==="demo"&&a.status==="active");status(demos.length?`Demo account ready: ${demos.map(a=>`${a.account_id} · ${a.currency} ${a.balance}`).join(" | ")}`:"No active demo account was returned.",demos.length?"ok":"bad")}catch(e){status("Account check failed: "+e.message,"bad")}};
$("sl-run").onclick=async()=>{if(running)return;const s=validate();if(!s)return;
 if($("sl-mode").value==="demo"){
  if(!confirm("You are about to run this strategy on your DERIV DEMO account. It can place orders automatically. Continue?"))return;
  try{status("Checking demo connection…");await callFn("trade",{mode:"ping"});}catch(e){status("Demo connection unavailable: "+e.message,"bad");return;}
 }
 sessionCount=0;lastExecution=0;setRunState(true);status($("sl-mode").value==="demo"?"Running on Deriv DEMO account.":"Paper simulation running.","ok");
 unsubscribe=onTick((sym,fs)=>{tick(sym,fs).catch(e=>status(e.message,"bad"));});const f= get(s.market);if(f?.price!=null)tick(s.market,f);
};
$("sl-stop").onclick=stop;
$("sl-new").onclick=()=>{stop();$("sl-name").value="My strategy";$("sl-market").value="1HZ75V";newStrategy();status("New strategy created.");};
$("sl-check").onclick=validate;
$("sl-backtest").onclick=runBacktest;
$("sl-save").onclick=()=>{try{const data=snapshot(),a=saved(),name=$("sl-name").value.trim()||"Untitled",i=a.findIndex(x=>x.name===name),v={name,updatedAt:new Date().toISOString(),data};if(i>=0)a[i]=v;else a.unshift(v);persist(a);renderSaved();status("Saved in this browser.","ok")}catch(e){status(e.message,"bad")}};
$("sl-export").onclick=()=>{try{const blob=new Blob([JSON.stringify(snapshot(),null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=($("sl-name").value||"wolf-strategy").replace(/[^a-z0-9-_]/gi,"-")+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status("Strategy exported.","ok")}catch(e){status(e.message,"bad")}};
$("sl-import").onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{loadData(JSON.parse(await f.text()));status("Imported strategy.","ok")}catch(err){status("Import failed: "+err.message,"bad")}finally{e.target.value=""}};
$("sl-template").onchange=()=>{const t=templates[$("sl-template").value];if(!t)return;stop();$("sl-name").value=t.name;newStrategy(t.name,$("sl-market").value,t);validate();$("sl-template").value=""};
$("sl-market").onchange=()=>{const r=rootBlock();if(r)r.setFieldValue($("sl-market").value,"MARKET");};
$("sl-name").onchange=()=>{const r=rootBlock();if(r)r.setFieldValue($("sl-name").value,"NAME");};
$("sl-mode").onchange=()=>{if(running)stop();status($("sl-mode").value==="demo"?"DEMO mode selected. Confirm before running.":"Paper simulation selected.");};
workspace.addChangeListener(e=>{if(e.type!==Blockly.Events.UI)status("Workspace changed. Validate before running.","info");});
addEventListener("wolf:page",e=>{if(e.detail==="dbot")requestAnimationFrame(()=>Blockly.svgResize(workspace));});
newStrategy();renderSaved();renderJournal();monitor();new ResizeObserver(()=>Blockly.svgResize(workspace)).observe($("sl-blockly"));
