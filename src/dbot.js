import * as Blockly from "blockly";
import "blockly/blocks";
import "./strategy-lab.css";

// WOLF Strategy Lab: visual strategy authoring only. Imported strategies are data,
// never executable JavaScript. Execution is deliberately not wired to real accounts.
const host = document.querySelector('.tab[data-t="x"]');
if (!host) throw new Error("WOLF Strategy Lab host section was not found.");

host.innerHTML = `
<section class="sl-shell">
  <header class="sl-head">
    <div><div class="sl-kicker">WOLF AUTOMATION STUDIO</div><h2>Strategy Lab</h2>
    <p>Build, save and test visual strategies. Import/export Blockly JSON.</p></div>
    <div class="sl-head-actions">
      <button id="sl-new" type="button">New</button>
      <button id="sl-save" class="pri" type="button">Save</button>
      <button id="sl-export" type="button">Export</button>
      <label class="sl-file">Import<input id="sl-import" type="file" accept=".json,application/json"></label>
    </div>
  </header>
  <div class="sl-toolbar">
    <label>Strategy name <input id="sl-name" maxlength="60" value="My strategy"></label>
    <label>Market <select id="sl-market">
      <option value="1HZ75V">Volatility 75 (1s)</option><option value="1HZ100V">Volatility 100 (1s)</option>
      <option value="1HZ50V">Volatility 50 (1s)</option><option value="R_75">Volatility 75</option>
      <option value="R_100">Volatility 100</option><option value="R_50">Volatility 50</option>
    </select></label>
    <label>Mode <select id="sl-mode"><option value="simulation">Simulation</option><option value="demo">Demo (not connected)</option><option value="real" disabled>Real trading (not enabled)</option></select></label>
    <button id="sl-template" type="button">Load template ▾</button>
    <button id="sl-check" class="pri" type="button">Validate strategy</button>
  </div>
  <div class="sl-workarea"><div id="sl-blockly" aria-label="Visual strategy workspace"></div></div>
  <div class="sl-bottom">
    <div class="sl-panel"><div class="sl-panel-title">Strategy check</div><div id="sl-status" class="sl-status">Create a strategy or load a template.</div><pre id="sl-output" class="sl-output">No strategy compiled yet.</pre></div>
    <div class="sl-panel"><div class="sl-panel-title">Saved strategies</div><div id="sl-saved" class="sl-saved"></div></div>
  </div>
  <div class="sl-footer"><span>Blockly visual editor · Local browser storage</span><span>Real-money execution is disabled.</span></div>
</section>`;

const $ = id => document.getElementById(id);
const STORE = "wolf_strategy_lab_v1";
const templates = [
  {id:"ema-pullback", name:"EMA trend filter", desc:"EMA direction with a Rise/Fall action", cond:"ema_above", value:20, side:"CALL"},
  {id:"rsi-filter", name:"RSI momentum filter", desc:"RSI threshold with a Rise/Fall action", cond:"rsi_above", value:50, side:"CALL"},
  {id:"digit-over", name:"Last digit Over", desc:"Digit condition with an Over contract", cond:"digit_over", value:4, side:"DIGITOVER"},
  {id:"digit-even", name:"Even digit", desc:"Even digit condition with an Even contract", cond:"digit_even", value:0, side:"DIGITEVEN"}
];

Blockly.defineBlocksWithJsonArray([
 {type:"wolf_strategy", message0:"WOLF strategy %1 %2 Market %3 %4 Stake %5 %6", args0:[
  {type:"field_input",name:"NAME",text:"My strategy"},{type:"input_dummy"},
  {type:"field_dropdown",name:"MARKET",options:[["Volatility 75 (1s)","1HZ75V"],["Volatility 100 (1s)","1HZ100V"],["Volatility 50 (1s)","1HZ50V"],["Volatility 75","R_75"],["Volatility 100","R_100"],["Volatility 50","R_50"]]},
  {type:"input_dummy"},{type:"field_number",name:"STAKE",value:1,min:0.35,max:1000,precision:0.01},{type:"input_dummy"}],
  message1:"When %1",args1:[{type:"input_statement",name:"RULES"}],colour:210,tooltip:"Root block for one strategy.",deletable:false, movable:false},
 {type:"wolf_if",message0:"IF %1 threshold %2 THEN %3",args0:[
  {type:"field_dropdown",name:"CONDITION",options:[
   ["Price above EMA","ema_above"],["Price below EMA","ema_below"],["RSI above","rsi_above"],["RSI below","rsi_below"],
   ["Last digit over","digit_over"],["Last digit under","digit_under"],["Last digit is even","digit_even"],["Last digit is odd","digit_odd"]]},
  {type:"field_number",name:"VALUE",value:20,min:0,max:100,precision:1},{type:"input_statement",name:"DO"}],
  previousStatement:null,nextStatement:null,colour:145,tooltip:"A condition that must be true before the trade block runs."},
 {type:"wolf_trade",message0:"BUY %1 Stake %2 Duration %3 %4 Barrier %5",args0:[
  {type:"field_dropdown",name:"CONTRACT",options:[["Rise","CALL"],["Fall","PUT"],["Digit Over","DIGITOVER"],["Digit Under","DIGITUNDER"],["Even","DIGITEVEN"],["Odd","DIGITODD"]]},
  {type:"field_number",name:"STAKE",value:1,min:0.35,max:1000,precision:0.01},
  {type:"field_number",name:"DURATION",value:1,min:1,max:1440,precision:1},
  {type:"field_dropdown",name:"UNIT",options:[["minutes","m"],["ticks","t"]]},
  {type:"field_number",name:"BARRIER",value:4,min:0,max:9,precision:1}],
  previousStatement:null,colour:25,tooltip:"Trade instruction. Strategy Lab does not execute real trades."}
]);

const toolbox = {kind:"categoryToolbox",contents:[
 {kind:"category",name:"Strategy",categorystyle:"logic_category",contents:[{kind:"block",type:"wolf_strategy"}]},
 {kind:"category",name:"Conditions",categorystyle:"loop_category",contents:[{kind:"block",type:"wolf_if"}]},
 {kind:"category",name:"Trade",categorystyle:"math_category",contents:[{kind:"block",type:"wolf_trade"}]},
 {kind:"category",name:"Logic",categorystyle:"logic_category",contents:[{kind:"block",type:"controls_if"},{kind:"block",type:"logic_compare"},{kind:"block",type:"logic_operation"},{kind:"block",type:"logic_boolean"}]},
 {kind:"category",name:"Math",categorystyle:"math_category",contents:[{kind:"block",type:"math_number"},{kind:"block",type:"math_arithmetic"}]}
]};
const workspace = Blockly.inject("sl-blockly",{
 toolbox, trashcan:true, sounds:false, move:{scrollbars:true,drag:true,wheel:true},
 zoom:{controls:true,wheel:true,startScale:0.9,maxScale:1.5,minScale:0.45,scaleSpeed:1.1},
 grid:{spacing:24,length:3,colour:"#34445b",snap:true},
 theme:Blockly.Theme.defineTheme("wolfDark",{base:Blockly.Themes.Classic,componentStyles:{
  workspaceBackgroundColour:"#0b1422",toolboxBackgroundColour:"#101d30",toolboxForegroundColour:"#dce8f8",
  flyoutBackgroundColour:"#132239",flyoutForegroundColour:"#e5eefb",flyoutOpacity:1,
  scrollbarColour:"#53647a",insertionMarkerColour:"#2dd4bf",insertionMarkerOpacity:0.3,
  markerColour:"#ffffff",cursorColour:"#2dd4bf"}})
});
const saveAll = () => { try { return JSON.parse(localStorage.getItem(STORE)||"[]"); } catch { return []; } };
const persist = (items) => localStorage.setItem(STORE,JSON.stringify(items));
function rootBlock(){return workspace.getTopBlocks(true).find(b=>b.type==="wolf_strategy");}
function newStrategy(){
 workspace.clear();
 const root=workspace.newBlock("wolf_strategy"); root.setFieldValue($("sl-name").value||"My strategy","NAME");root.setFieldValue($("sl-market").value,"MARKET");root.initSvg();root.render();
 const cond=workspace.newBlock("wolf_if");cond.setFieldValue("ema_above","CONDITION");cond.setFieldValue("20","VALUE");cond.initSvg();cond.render();
 const trade=workspace.newBlock("wolf_trade");trade.setFieldValue("CALL","CONTRACT");trade.initSvg();trade.render();
 root.getInput("RULES").connection.connect(cond.previousConnection);cond.getInput("DO").connection.connect(trade.previousConnection);
 root.moveBy(70,55);Blockly.svgResize(workspace);
}
function compile(){
 const root=rootBlock(); if(!root) throw new Error("Add the WOLF strategy block from the Strategy toolbox.");
 const rules=[]; let c=root.getInputTargetBlock("RULES"), action=null;
 while(c){
  if(c.type!=="wolf_if") throw new Error("Only WOLF IF condition blocks are supported in the first compiler version.");
  const condition=c.getFieldValue("CONDITION"), threshold=Number(c.getFieldValue("VALUE"));
  rules.push({condition,threshold});
  const a=c.getInputTargetBlock("DO");
  if(a){if(a.type!=="wolf_trade")throw new Error("The THEN section must contain a WOLF BUY trade block."); if(action)throw new Error("Use one trade action per strategy.");action={contract:a.getFieldValue("CONTRACT"),stake:Number(a.getFieldValue("STAKE")),duration:Number(a.getFieldValue("DURATION")),unit:a.getFieldValue("UNIT"),barrier:Number(a.getFieldValue("BARRIER"))};}
  c=c.getNextBlock();
 }
 if(!rules.length) throw new Error("Add at least one IF condition.");
 if(!action) throw new Error("Connect a BUY trade block to the THEN section.");
 if(!Number.isFinite(action.stake)||action.stake<=0||!Number.isFinite(action.duration)||action.duration<1)throw new Error("Stake and duration must be positive numbers.");
 if(["DIGITOVER","DIGITUNDER"].includes(action.contract)&&(!Number.isInteger(action.barrier)||action.barrier<0||action.barrier>9))throw new Error("Digit Over/Under requires a barrier from 0 to 9.");
 return {schema:"wolf.strategy.v1",name:$("sl-name").value.trim()||root.getFieldValue("NAME")||"Untitled strategy",market:$("sl-market").value||root.getFieldValue("MARKET"),stake:Number(root.getFieldValue("STAKE")),mode:$("sl-mode").value,rules,action,execution:"disabled"};
}
function status(msg,kind="info"){ $("sl-status").textContent=msg;$("sl-status").className="sl-status "+kind; }
function validate(){try{const out=compile();$("sl-output").textContent=JSON.stringify(out,null,2);status("Valid strategy structure. Ready for simulation integration.","ok");return out;}catch(e){$("sl-output").textContent="";status(e.message,"bad");return null;}}
function renderSaved(){
 const list=saveAll();$("sl-saved").innerHTML="";
 if(!list.length){$("sl-saved").textContent="No saved strategies yet.";return;}
 list.forEach((item,i)=>{const row=document.createElement("div");row.className="sl-saved-row";
  const name=document.createElement("b");name.textContent=item.name||"Untitled";
  const load=document.createElement("button");load.textContent="Load";load.onclick=()=>loadData(item.data);
  const del=document.createElement("button");del.textContent="Delete";del.onclick=()=>{const a=saveAll();a.splice(i,1);persist(a);renderSaved();};
  row.append(name,load,del);$("sl-saved").append(row);});
}
function snapshot(){return {schema:"wolf.blockly.v1",name:$("sl-name").value,market:$("sl-market").value,workspace:Blockly.serialization.workspaces.save(workspace)};}
function loadData(data){
 if(!data||data.schema!=="wolf.blockly.v1"||!data.workspace)throw new Error("This is not a supported WOLF Blockly strategy file.");
 workspace.clear();Blockly.serialization.workspaces.load(data.workspace,workspace);
 $("sl-name").value=data.name||"Imported strategy";$("sl-market").value=data.market||"1HZ75V";
 const root=rootBlock();if(root){root.setFieldValue($("sl-name").value,"NAME");root.setFieldValue($("sl-market").value,"MARKET");}
 Blockly.svgResize(workspace);validate();
}
$("sl-new").onclick=()=>{newStrategy();status("New strategy workspace created.");};
$("sl-save").onclick=()=>{try{const data=snapshot(),items=saveAll();const name=$("sl-name").value.trim()||"Untitled strategy";const idx=items.findIndex(x=>x.name===name);const item={name,updatedAt:new Date().toISOString(),data};if(idx>=0)items[idx]=item;else items.unshift(item);persist(items);renderSaved();status("Saved in this browser.","ok");}catch(e){status(e.message,"bad");}};
$("sl-check").onclick=validate;
$("sl-export").onclick=()=>{try{const blob=new Blob([JSON.stringify(snapshot(),null,2)],{type:"application/json"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=($("sl-name").value.trim()||"wolf-strategy").replace(/[^a-z0-9-_]+/gi,"-")+".json";a.click();URL.revokeObjectURL(url);status("Strategy JSON exported.","ok");}catch(e){status(e.message,"bad");}};
$("sl-import").onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{const data=JSON.parse(await f.text());loadData(data);status("Strategy imported.","ok");}catch(err){status("Import failed: "+err.message,"bad");}finally{e.target.value="";}};
$("sl-template").onclick=()=>{const choice=prompt("Choose template number:\n"+templates.map((t,i)=>`${i+1}. ${t.name} — ${t.desc}`).join("\n"));const t=templates[Number(choice)-1];if(!t)return;
 newStrategy();const c=workspace.getAllBlocks(false).find(b=>b.type==="wolf_if"),a=workspace.getAllBlocks(false).find(b=>b.type==="wolf_trade");
 $("sl-name").value=t.name;$("sl-market").value="1HZ75V";c.setFieldValue(t.cond,"CONDITION");c.setFieldValue(String(t.value),"VALUE");a.setFieldValue(t.side,"CONTRACT");const r=rootBlock();r.setFieldValue(t.name,"NAME");validate();};
$("sl-market").onchange=()=>{const r=rootBlock();if(r)r.setFieldValue($("sl-market").value,"MARKET");};
$("sl-name").onchange=()=>{const r=rootBlock();if(r)r.setFieldValue($("sl-name").value,"NAME");};
workspace.addChangeListener(e=>{if(e.type!==Blockly.Events.UI) status("Workspace changed. Validate before saving.");});
newStrategy();renderSaved();
new ResizeObserver(()=>Blockly.svgResize(workspace)).observe($("sl-blockly"));
