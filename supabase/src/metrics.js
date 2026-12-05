// Performance measures from an ordered list of results (true = win). Win pays `pay`, loss costs 1 stake.
export function metrics(res, pay) {
  let w = 0, gw = 0, gl = 0, bal = 0, peak = 0, dd = 0, cw = 0, cl = 0, mw = 0, ml = 0;
  res.forEach(x => { if (x) { w++; gw += pay; bal += pay; cw++; cl = 0; } else { gl++; bal -= 1; cl++; cw = 0; }
    mw = Math.max(mw, cw); ml = Math.max(ml, cl); peak = Math.max(peak, bal); dd = Math.max(dd, peak - bal); });
  const n = res.length, wr = n ? w / n : 0;
  return { n, w, wr, pf: gl ? gw / gl : gw ? Infinity : 0, exp: wr * pay - (1 - wr), net: bal, dd, rec: dd ? bal / dd : 0, mw, ml, be: 1 / (1 + pay) };
}
