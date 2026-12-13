// Adds a tool section (and its tab button) to the hidden window store on desktop, or to the side panel on phones.
export function addSection(key, label, html) {
  const host = document.querySelector(".tdock") || document.getElementById("side"), tabs = document.getElementById("tabs"); if (!host || !tabs) return null;
  const b = document.createElement("button"); b.dataset.t = key; b.textContent = label; tabs.appendChild(b);
  const s = document.createElement("section"); s.className = "tab"; s.dataset.t = key; s.hidden = true; s.innerHTML = html; host.appendChild(s); return s;
}
