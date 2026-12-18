import test from 'node:test';
import assert from 'node:assert/strict';
import { contractBaseline, contractWins, smoothedProbability, scoreForecasts, riskGate } from '../src/intelligence-core.js';

test('same-barrier OVER and UNDER use strict Deriv digit rules', () => {
  assert.equal(contractBaseline('over', 4), .5);
  assert.equal(contractBaseline('under', 4), .4);
  assert.equal(contractWins(5, 'over', 4), true);
  assert.equal(contractWins(4, 'over', 4), false);
  assert.equal(contractWins(3, 'under', 4), true);
  assert.equal(contractWins(4, 'under', 4), false);
});
test('Bayesian smoothing shrinks a small sample toward theoretical probability', () => {
  const p = smoothedProbability([9,9,9,9], 'over', 4);
  assert.ok(p > .5 && p < 1);
});
test('forecast score compares calibrated probabilities with theoretical baseline', () => {
  const s = scoreForecasts([{probability:.6,baseline:.5,outcome:1},{probability:.4,baseline:.5,outcome:0}]);
  assert.equal(s.count,2); assert.ok(s.brier < s.baselineBrier);
});
test('risk gate blocks at configured daily loss, count and loss streak', () => {
  assert.equal(riskGate({pnl:-5,trades:2,lossStreak:0,dailyLoss:5,maxTrades:10,maxStreak:3}).allowed,false);
  assert.equal(riskGate({pnl:0,trades:10,lossStreak:0,dailyLoss:5,maxTrades:10,maxStreak:3}).allowed,false);
  assert.equal(riskGate({pnl:0,trades:1,lossStreak:3,dailyLoss:5,maxTrades:10,maxStreak:3}).allowed,false);
  assert.equal(riskGate({pnl:-99,trades:99,lossStreak:99,dailyLoss:5,maxTrades:10,maxStreak:3,enabled:false}).allowed,true);
});

test('the live Intelligence Suite is mounted from the application entry point', async () => {
  const fs = await import('node:fs');
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const suite = fs.readFileSync(new URL('../src/intelligence.js', import.meta.url), 'utf8');
  assert.match(main, /import\s+["']\.\/intelligence\.js["']/);
  assert.match(suite, /data-p="signals"|data-p=\"signals\"/);
  assert.match(suite, /onTick\(onMarketTick\)/);
  assert.match(suite, /wolf_forward_v1/);
});
