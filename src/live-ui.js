// Small helpers that make the UI feel alive: restartable flashes, number tweening, sparklines and a sliding tape.
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

/** Restart a CSS flash animation (class fu = up, fd = down). */
export function flash(node, dir) { node.classList.remove("fu", "fd"); void node.offsetWidth; node.classList.add(dir < 0 ? "fd" : "fu"); }

/** Smoothly count a number element to a new value. */
const tweens = new WeakMap();
export function tween(node, to, fmt = v => v.toFixed(1), ms = 450) {
  if (!Number.isFinite(to)) { node.textContent = "—"; return; }
  const from = tweens.get(node)?.v ?? to, t0 = performance.now(); cancelAnimationFrame(tweens.get(node)?.raf); const st = { v: from, raf: 0 }; tweens.set(node, st);
  if (Math.abs(from - to) < 1e-9 || matchMedia("(prefers-reduced-motion: reduce)").matches) { st.v = to; node.textContent = fmt(to); return; }
  const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3; st.v = from + (to - from) * e; node.textContent = fmt(st.v); if (k < 1) st.raf = requestAnimationFrame(step); else st.v = to; };
  st.raf = requestAnimationFrame(step);
}

/** Sparkline into an <svg viewBox="0 0 200 60"> holding <path class="sa"> (area) and <path class="sl"> (line) and <circle class="sd">. */
export function spark(svg, values) {
  if (!values || values.length < 2) return; const W = 200, H = 60, P = 4, lo = Math.min(...values), hi = Math.max(...values), s = hi - lo || 1;
  const pts = values.map((v, i) => [P + i / (values.length - 1) * (W - 2 * P), H - P - (v - lo) / s * (H - 2 * P)]);
  const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  svg.querySelector(".sl").setAttribute("d", line); svg.querySelector(".sa").setAttribute("d", line + ` L${W - P},${H} L${P},${H} Z`);
  const dot = svg.querySelector(".sd"); if (dot) { dot.setAttribute("cx", pts.at(-1)[0]); dot.setAttribute("cy", pts.at(-1)[1]); }
  svg.dataset.dir = values.at(-1) >= values[0] ? "up" : "dn";
}
export const sparkSvg = (id = "") => `<svg class="spark" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="g${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path class="sa" fill="url(#g${id})"/><path class="sl" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><circle class="sd" r="3.2" fill="currentColor"/></svg>`;

/** A row of digit chips. push(d) slides a new chip in on the right and drops the oldest. */
export class Tape {
  constructor(root, n = 30, cls = d => "") { this.root = root; this.n = n; this.cls = cls; this.chips = []; root.classList.add("tape"); }
  reset(digits) { this.root.innerHTML = ""; this.chips = []; digits.slice(-this.n).forEach(d => this.add(d, false)); }
  add(d, animate = true) { const c = el("span", "dchip " + this.cls(d) + (animate ? " pop" : ""), d); this.root.appendChild(c); this.chips.push(c); while (this.chips.length > this.n) this.chips.shift().remove(); this.chips.forEach((x, i) => x.classList.toggle("now", i === this.chips.length - 1)); }
  recolor() { this.chips.forEach(c => { c.className = "dchip " + this.cls(+c.textContent) + (c === this.chips.at(-1) ? " now" : ""); }); }
}
