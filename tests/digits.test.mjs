import test from 'node:test';
import assert from 'node:assert/strict';
import { extractDigit, digitCounts, chiSquareUniform, lagOne, testOverUnderRule, analyseDigits } from '../src/digit-engine.js';

test('extracts final displayed decimal digit using pip precision',()=>{assert.equal(extractDigit(123.456,3),6);assert.equal(extractDigit(123.4,2),0);assert.equal(extractDigit(1.2,0),1);});
test('rejects invalid quotes and pip sizes',()=>{assert.throws(()=>extractDigit(NaN,2));assert.throws(()=>extractDigit(1.2,11));});
test('counts digits into ten fixed buckets',()=>{assert.deepEqual(digitCounts([0,9,9,3]),[1,0,0,1,0,0,0,0,0,2]);});
test('chi square checks expected-count adequacy',()=>{assert.equal(chiSquareUniform(Array(10).fill(2)).adequate,false);assert.equal(chiSquareUniform(Array(10).fill(10)).adequate,true);assert.equal(chiSquareUniform(Array(10).fill(10)).statistic,0);});
test('lag one correlation is positive for a rising sequence',()=>{assert.ok(lagOne([1,2,3,4,5])>0.9);});
test('rule test counts one event per uninterrupted qualifying run',()=>{const r=testOverUnderRule([1,2,1,3,1,2,9,1,2,3,8],{runLength:2,barrier:4,mode:'reversion'});assert.equal(r.bets,2);assert.equal(r.events.length,2);});
test('analysis returns frequencies summing to one',()=>{const a=analyseDigits([0,1,2,3,4,5,6,7,8,9]);assert.equal(a.n,10);assert.ok(Math.abs(a.frequencies.reduce((x,y)=>x+y,0)-1)<1e-12);});

import { resolveDecimals, digitsFromPrices, chiSquarePValue, normalCdf, digitStats, overUnderTable, runStats, expectedRunHist, transitionMatrix, gapStats, rolling, testRule, verdict, proportionTest } from '../src/digit-engine.js';
const lcg = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const randDigits = (n, s = 1) => { const r = lcg(s); return Array.from({ length: n }, () => Math.floor(r() * 10)); };

test('decimals come from pip count, pip size, or the data itself', () => {
  assert.equal(resolveDecimals(2, [1, 2]), 2); assert.equal(resolveDecimals(0.01, []), 2); assert.equal(resolveDecimals(undefined, [123.45, 100.1]), 2);
  assert.equal(resolveDecimals(0, [5, 6]), 0); assert.equal(resolveDecimals(1e-7, []), 7);
});
test('trailing zeros are kept when extracting digits', () => {
  assert.deepEqual(digitsFromPrices([1500.1, 1500.2, 1500.25, 1500.3], 2).digits, [0, 0, 5, 0]);
  assert.deepEqual(digitsFromPrices([10, 11, 12.5], undefined).digits, [0, 0, 5]);
});
test('chi-square and normal tail probabilities match known values', () => {
  assert.ok(Math.abs(chiSquarePValue(16.919, 9) - 0.05) < 1e-3); assert.ok(Math.abs(chiSquarePValue(21.666, 9) - 0.01) < 1e-3);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-3);
});
test('random digits look random, a biased stream is flagged', () => {
  const d = randDigits(5000), a = analyseDigits(d); assert.ok(a.chiSquare.p > 0.01); assert.equal(verdict(a).level === 'anomaly', false);
  const r = lcg(9), biased = d.map(x => (r() < 0.3 ? 7 : x)), b = analyseDigits(biased); assert.equal(verdict(b).level, 'anomaly'); assert.equal(b.hot, 7); assert.ok(digitStats(b.counts)[7].flag);
});
test('over/under table uses Deriv probabilities', () => {
  const t = overUnderTable([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]); assert.equal(t[4].over.p, 0.5); assert.equal(t[4].over.hits, 5); assert.equal(t[3].under.p, 0.3); assert.equal(t[0].under, undefined); assert.equal(t[9].over, undefined);
});
test('proportion test is zero when the hit rate equals theory', () => { assert.equal(proportionTest(50, 100, .5).z, 0); });
test('run stats count runs and the current streak', () => {
  const r = runStats([0, 2, 4, 1, 3, 6], d => d % 2 === 0, 5); assert.equal(r.runs, 3); assert.deepEqual(r.current, { value: true, length: 1 }); assert.equal(r.longest, 3); assert.equal(r.hist[3], 1); assert.equal(r.hist[2], 1);
});
test('expected run histogram sums to about half the ticks for a fair coin', () => { const e = expectedRunHist(1000, .5, 12).reduce((a, b) => a + b, 0); assert.ok(Math.abs(e - 500) < 1); });
test('transition matrix counts pairs and gap stats track last seen', () => {
  const t = transitionMatrix([1, 2, 1, 2, 3]); assert.equal(t.m[1][2], 2); assert.equal(t.m[2][1], 1); assert.equal(t.N, 4);
  const g = gapStats([5, 1, 1, 5, 2]); assert.equal(g[5].since, 1); assert.equal(g[2].since, 0); assert.equal(g[9].since, 5);
});
test('rolling share has the expected window arithmetic', () => { const r = rolling([0, 2, 4, 1, 1, 1], d => d % 2 === 0, 3, 1); assert.deepEqual(r.map(x => +x.v.toFixed(4)), [1, 0.6667, 0.3333, 0]); });
test('rule test: one event per run, even/odd mode, split and curve', () => {
  const d = randDigits(3000, 5), r = testRule(d, { kind: 'eo', runLength: 3, mode: 'momentum', edge: .05 });
  assert.ok(r.bets > 100 && r.events.length === r.bets && r.curve.length === r.bets); assert.equal(r.inSample.bets + r.outSample.bets, r.bets); assert.ok(Math.abs(r.z) < 4);
  assert.throws(() => testRule(d, { kind: 'zz' })); assert.throws(() => testRule(d, { barrier: 9 }));
});
test('with a payout margin a random rule has a negative expectation', () => {
  const r = testRule(randDigits(20000, 3), { kind: 'ou', runLength: 2, barrier: 4, edge: .05 }); assert.ok(r.net < 0); assert.ok(r.breakEven > r.expectedRate);
});
