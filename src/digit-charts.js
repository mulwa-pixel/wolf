// SVG / HTML renderers for the Digits workspace. Pure string builders: colours come from CSS variables so every theme works,
// and every SVG uses a viewBox so it scales to any screen without overlap.
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pc = (x, d = 1) => (Number.isFinite(x) ? (x * 100).toFixed(d) + "%" : "—");
export const fmtP = p => (!Number.isFinite(p) ? "—" : p < 0.001 ? "<0.001" : p.toFixed(3));

/** Ten digit circles: ring = share of ticks, green = most common, red = least, ▲ marks the latest digit. */
export function digitCircles(stats, hot, cold, last) {
  const max = Math.max(...stats.map(s => s.f), 0.1);
  return `<div class="dcirc">${stats.map(s => { const R = 26, C = 2 * Math.PI * R, frac = Math.min(1, s.f / max), cls = s.d === hot ? "hot" : s.d === cold ? "cold" : "";
    return `<div class="dc ${cls} ${s.d === last ? "last" : ""}" title="Digit ${s.d}: ${s.c} ticks, z = ${s.z.toFixed(2)}${s.flag ? " (beyond corrected band)" : ""}">
      <svg viewBox="0 0 64 64" aria-hidden="true"><circle class="bg" cx="32" cy="32" r="${R}"/><circle class="fg" cx="32" cy="32" r="${R}" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/>
      <text x="32" y="38" text-anchor="middle" class="dn">${s.d}</text></svg>
      <b>${pc(s.f)}</b><small class="${s.flag ? "flag" : ""}">${s.z >= 0 ? "+" : ""}${s.z.toFixed(1)}σ</small>${s.d === last ? '<i class="ptr">▲</i>' : ""}</div>`; }).join("")}</div>`;
}

/** Bars with the 10% expected line and a ±2σ noise band. Bars outside the band are coloured. */
export function freqBars(stats, n) {
  const W = 400, H = 200, L = 34, R = 8, T = 12, B = 24, pw = W - L - R, ph = H - T - B, sd = n ? Math.sqrt(.09 / n) : 0;
  const top = Math.max(.14, ...stats.map(s => s.f + .01), .1 + 2.5 * sd), y = v => T + ph - v / top * ph, bw = pw / 10;
  const ticks = [0, .05, .1, .15, .2].filter(t => t <= top);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Digit frequency">
    ${ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 4}" y="${y(t) + 3}" text-anchor="end" class="ax">${(t * 100).toFixed(0)}%</text>`).join("")}
    <rect x="${L}" y="${y(.1 + 2 * sd)}" width="${pw}" height="${Math.max(1, y(.1 - 2 * sd) - y(.1 + 2 * sd))}" class="band"/>
    ${stats.map((s, i) => { const x = L + i * bw + bw * .15, h = Math.max(1, T + ph - y(s.f)), cls = s.flag ? (s.z > 0 ? "up" : "dn") : Math.abs(s.z) > 2 ? "mid" : "";
      return `<rect x="${x.toFixed(1)}" y="${y(s.f).toFixed(1)}" width="${(bw * .7).toFixed(1)}" height="${h.toFixed(1)}" class="bar ${cls}"><title>Digit ${s.d}: ${pc(s.f, 2)} (${s.c}) z=${s.z.toFixed(2)}</title></rect>
      <text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${s.d}</text>
      <text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${(y(s.f) - 3).toFixed(1)}" text-anchor="middle" class="val">${(s.f * 100).toFixed(1)}</text>`; }).join("")}
    <line x1="${L}" x2="${W - R}" y1="${y(.1)}" y2="${y(.1)}" class="ref"/></svg>`;
}

/** Last N digits as coloured chips. mode: 'ou' (over/under barrier) or 'eo' (even/odd). */
export function digitStrip(digits, n, mode, barrier) {
  return `<div class="strip">${digits.slice(-n).map((d, i, a) => `<span class="dchip ${mode === "eo" ? (d % 2 ? "odd" : "even") : d > barrier ? "hi" : d < barrier ? "lo" : "eq"} ${i === a.length - 1 ? "new" : ""}">${d}</span>`).join("")}</div>`;
}

/** Generic line chart with an expected line and ±band. pts = [{i,v}] with v in 0..1. */
export function lineChart(pts, { expected = .5, sd = 0, label = "", total = 0 } = {}) {
  if (pts.length < 2) return '<p class="m">Collecting data…</p>';
  const W = 400, H = 170, L = 34, R = 8, T = 10, B = 20, pw = W - L - R, ph = H - T - B;
  const vs = pts.map(p => p.v), lo = Math.min(...vs, expected - 2.2 * sd), hi = Math.max(...vs, expected + 2.2 * sd), pad = (hi - lo) * .08 || .02, a = lo - pad, b = hi + pad;
  const x = i => L + (i - pts[0].i) / ((pts.at(-1).i - pts[0].i) || 1) * pw, y = v => T + ph - (v - a) / (b - a) * ph;
  const d = pts.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const gl = [a + pad, expected, b - pad];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
    ${gl.map(g => `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" class="grid"/><text x="${L - 4}" y="${y(g) + 3}" text-anchor="end" class="ax">${(g * 100).toFixed(0)}%</text>`).join("")}
    ${sd ? `<rect x="${L}" y="${y(expected + 2 * sd)}" width="${pw}" height="${Math.max(1, y(expected - 2 * sd) - y(expected + 2 * sd))}" class="band"/>` : ""}
    <line x1="${L}" x2="${W - R}" y1="${y(expected)}" y2="${y(expected)}" class="ref"/><path d="${d}" class="ln"/>
    <circle cx="${x(pts.at(-1).i).toFixed(1)}" cy="${y(pts.at(-1).v).toFixed(1)}" r="3" class="dot"/>
    <text x="${W - R}" y="${H - 5}" text-anchor="end" class="ax">now</text><text x="${L}" y="${H - 5}" class="ax">${total ? "−" + (total - pts[0].i) + " ticks" : ""}</text></svg>`;
}

/** Equity curve (stakes) for the rule lab. */
export function equityChart(curve) {
  if (curve.length < 2) return '<p class="m">Not enough rule events yet.</p>';
  const W = 400, H = 130, L = 34, R = 8, T = 8, B = 8, pw = W - L - R, ph = H - T - B, lo = Math.min(0, ...curve), hi = Math.max(0, ...curve), s = (hi - lo) || 1;
  const x = i => L + i / (curve.length - 1) * pw, y = v => T + ph - (v - lo) / s * ph;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rule equity curve"><line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="ref"/>
    <text x="${L - 4}" y="${y(hi) + 3}" text-anchor="end" class="ax">${hi.toFixed(1)}</text><text x="${L - 4}" y="${y(lo) + 3}" text-anchor="end" class="ax">${lo.toFixed(1)}</text>
    <path d="${curve.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}" class="ln ${curve.at(-1) >= 0 ? "pos" : "neg"}"/></svg>`;
}

/** 10×10 next-digit heatmap. Colour = how far a cell is from independence (z). Rows: previous digit, columns: next digit. */
export function heatmap(tr) {
  const cells = []; for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) { const z = tr.z[a][b], k = Math.min(1, Math.abs(z) / 3.5), c = tr.m[a][b];
    cells.push(`<div class="hc" style="--k:${k.toFixed(2)}" data-s="${z >= 0 ? "p" : "n"}" title="${a} → ${b}: ${c} times (z = ${z.toFixed(2)})"><span>${c}</span></div>`); }
  return `<div class="heat"><div class="hcorner"></div>${[...Array(10).keys()].map(b => `<div class="hax">${b}</div>`).join("")}${[...Array(10).keys()].map(a => `<div class="hax">${a}</div>${cells.slice(a * 10, a * 10 + 10).join("")}`).join("")}</div>`;
}

/** Observed vs expected run counts. */
export function runChart(obs, exp, cap = 10) {
  const W = 400, H = 150, L = 34, R = 8, T = 10, B = 22, pw = W - L - R, ph = H - T - B, mx = Math.max(1, ...obs.slice(1), ...exp.slice(1)), bw = pw / cap, y = v => T + ph - v / mx * ph;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Run lengths"><line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="grid"/><text x="${L - 4}" y="${y(mx) + 3}" text-anchor="end" class="ax">${Math.round(mx)}</text>`;
  for (let L2 = 1; L2 <= cap; L2++) { const x = L + (L2 - 1) * bw;
    s += `<rect x="${(x + bw * .08).toFixed(1)}" y="${y(obs[L2]).toFixed(1)}" width="${(bw * .38).toFixed(1)}" height="${Math.max(0, T + ph - y(obs[L2])).toFixed(1)}" class="bar"><title>Length ${L2}: ${obs[L2]} seen, ${exp[L2].toFixed(1)} expected</title></rect>
      <rect x="${(x + bw * .5).toFixed(1)}" y="${y(exp[L2]).toFixed(1)}" width="${(bw * .38).toFixed(1)}" height="${Math.max(0, T + ph - y(exp[L2])).toFixed(1)}" class="bar exp"/>
      <text x="${(x + bw / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" class="ax">${L2 === cap ? cap + "+" : L2}</text>`; }
  return s + "</svg>";
}

/** Ticks since each digit last appeared; tick mark = its average gap. */
export function gapBars(gaps) {
  const mx = Math.max(12, ...gaps.map(g => g.since), ...gaps.map(g => g.avg || 0));
  return `<div class="gaps">${gaps.map(g => `<div class="gp"><b>${g.d}</b><div class="tk"><i style="width:${Math.min(100, g.since / mx * 100).toFixed(1)}%"></i>${Number.isFinite(g.avg) ? `<u style="left:${Math.min(100, g.avg / mx * 100).toFixed(1)}%"></u>` : ""}</div><span>${g.since}</span></div>`).join("")}</div>`;
}

/** Over / Under probability table with mini bars. */
export function ouTable(rows, sel) {
  const cell = (t, kind, b) => !t ? "<td></td>" : `<td class="${Math.abs(t.z) >= 2.81 ? "flag" : ""}"><div class="mb"><i style="width:${(t.rate * 100).toFixed(1)}%"></i><u style="left:${(t.p * 100).toFixed(1)}%"></u></div>${pc(t.rate)} <small>vs ${pc(t.p, 0)}</small></td>`;
  return `<div class="tbw"><table class="ou"><thead><tr><th>Barrier</th><th>Over</th><th>Under</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.b === sel ? "sel" : ""}"><th>${r.b}</th>${cell(r.over, "over", r.b)}${cell(r.under, "under", r.b)}</tr>`).join("")}</tbody></table></div>`;
}
export { esc, pc };
