/** Pure statistical helpers for last-digit research. These describe samples; they do not predict the next tick. */
export function extractDigit(quote, pipSize) {
  const p = Number(pipSize);
  if (!Number.isFinite(p) || !Number.isInteger(p) || p < 0 || p > 10) throw new RangeError('pipSize must be an integer from 0 to 10');
  const q = Number(quote);
  if (!Number.isFinite(q)) throw new TypeError('quote must be a finite number');
  const fixed = q.toFixed(p);
  const digit = Number(fixed.at(-1));
  if (!Number.isInteger(digit) || digit < 0 || digit > 9) throw new Error('Could not extract final decimal digit');
  return digit;
}

export function digitCounts(digits) {
  const counts = Array(10).fill(0);
  for (const d of digits) {
    if (!Number.isInteger(d) || d < 0 || d > 9) throw new RangeError('Digits must be integers from 0 to 9');
    counts[d]++;
  }
  return counts;
}

export function chiSquareUniform(counts) {
  const n = counts.reduce((a, b) => a + b, 0);
  if (!n) return { statistic: NaN, df: 9, expected: 0, adequate: false };
  const expected = n / 10;
  const statistic = counts.reduce((s, c) => s + ((c - expected) ** 2) / expected, 0);
  return { statistic, df: 9, expected, adequate: expected >= 5 };
}

export function lagOne(digits) {
  if (digits.length < 3) return NaN;
  const x = digits.slice(0, -1), y = digits.slice(1);
  const mx = x.reduce((a,b)=>a+b,0)/x.length, my = y.reduce((a,b)=>a+b,0)/y.length;
  let cov=0, vx=0, vy=0;
  for(let i=0;i<x.length;i++){const a=x[i]-mx,b=y[i]-my;cov+=a*b;vx+=a*a;vy+=b*b;}
  return vx && vy ? cov/Math.sqrt(vx*vy) : NaN;
}

export function testOverUnderRule(digits, { runLength = 3, barrier = 4, mode = 'reversion' } = {}) {
  if (!Number.isInteger(runLength) || runLength < 1 || runLength > 100) throw new RangeError('runLength must be 1–100');
  if (!Number.isInteger(barrier) || barrier < 0 || barrier > 8) throw new RangeError('barrier must be 0–8');
  if (!['reversion','momentum'].includes(mode)) throw new TypeError('mode must be reversion or momentum');
  let bets=0, wins=0, expectedWins=0, variance=0, lastSide=null;
  const events=[];
  for(let i=runLength;i<digits.length;i++){
    const prev=digits.slice(i-runLength,i);
    const allLow=prev.every(d=>d<=barrier), allHigh=prev.every(d=>d>barrier);
    const side = allLow ? 'low' : allHigh ? 'high' : null;
    if(!side){lastSide=null;continue;}
    // Count one opportunity per uninterrupted qualifying run, not every overlapping window.
    if(side===lastSide) continue;
    lastSide=side;
    const chooseOver = mode==='reversion' ? side==='low' : side==='high';
    const probability = chooseOver ? (9-barrier)/10 : (barrier+1)/10;
    const win = chooseOver ? digits[i]>barrier : digits[i]<=barrier;
    bets++; wins += Number(win); expectedWins += probability; variance += probability*(1-probability);
    events.push({ index:i, side, chooseOver, win, probability });
  }
  const z = variance > 0 ? (wins-expectedWins)/Math.sqrt(variance) : NaN;
  return { bets, wins, hitRate:bets?wins/bets:NaN, expectedRate:bets?expectedWins/bets:NaN, z, events };
}

export function analyseDigits(digits) {
  const counts=digitCounts(digits), n=digits.length, chi=chiSquareUniform(counts);
  const max=Math.max(...counts), min=Math.min(...counts);
  return { n, counts, frequencies:counts.map(c=>n?c/n:0), chiSquare:chi, lag1:lagOne(digits), maxDigitCount:max, minDigitCount:min };
}
