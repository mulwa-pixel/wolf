// Deriv Bot launcher: your own deployed Deriv Bot (DBot) site, opened as a pop-out window (or embedded if the browser allows it).
import { addSection } from "./ui.js";
const s = addSection("x", "Deriv Bot", `<div class="card"><h3>Deriv Bot (DBot)</h3>
 <p class="m">Your Deriv Bot site runs as its own app with its own Deriv login. Paste its address once; this button then opens it next to the workstation.</p>
 <div class="row"><span>Bot site address</span><input id="dburl" placeholder="https://your-bot.netlify.app" style="width:220px"></div>
 <button id="dbopen" class="pri">Open Deriv Bot</button> <button id="dbembed">Show inside this window</button> <span id="dbmsg" class="m"></span><div id="dbframe"></div></div>`);
if (s) {
  const $ = id => document.getElementById(id) || {}; $("dburl").value = localStorage.getItem("dbot_url") || "";
  const url = () => { const u = $("dburl").value.trim(); localStorage.setItem("dbot_url", u); return /^https?:\/\//.test(u) ? u : ""; };
  $("dbopen").onclick = () => { const u = url(); if (!u) { $("dbmsg").textContent = "Paste your Deriv Bot site address first."; return; } window.open(u, "dbot", "width=1280,height=860"); };
  $("dbembed").onclick = () => { const u = url(); if (!u) { $("dbmsg").textContent = "Paste your Deriv Bot site address first."; return; }
    $("dbframe").innerHTML = `<iframe src="${u}" style="width:100%;height:330px;border:1px solid var(--line);margin-top:8px;background:#fff" referrerpolicy="no-referrer"></iframe><p class="m">If login fails or the frame stays blank, Deriv's login blocks embedding. Use Open Deriv Bot instead.</p>`; };
}
