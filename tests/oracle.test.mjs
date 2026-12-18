import test from "node:test";
import assert from "node:assert/strict";
import { oracle, scanAll, contractsFor, evaluate, Ledger, obsFromPrices } from "../src/oracle.js";

let seed = 20261218; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gen = (N, fn) => Array.from({ length: N }, fn);

test("contracts match Deriv rules", () => {
  const [over, under] = contractsFor("ou", 5);
  assert.equal(over.p0, 0.4); assert.equal(under.p0, 0.5);
  assert.deepEqual(over.win, [0,0,0,0,0,0,1,1,1,1]); assert.deepEqual(under.win, [1,1,1,1,1,0,0,0,0,0]);
  assert.equal(contractsFor("ou", 9).length, 1); assert.equal(contractsFor("ou", 0).length, 1);
  const [m, d] = contractsFor("md", 3); assert.equal(m.p0, 0.1); assert.equal(d.p0, 0.9);
});

test("rise/fall observations treat ties separately", () => {
  assert.deepEqual(obsFromPrices([1, 2, 2, 1]), [1, 2, 0]);
});

test("random digits never produce a TRADE signal (calibration)", () => {
  let signals = 0, total = 0;
  for (let k = 0; k < 60; k++) { const d = gen(3000, () => Math.floor(rnd() * 10));
    for (const [f, g] of [["ou", 5], ["eo", 0], ["md", 7]]) for (const c of oracle(d, { family: f, digit: g }).cards) { total++; if (c.status === "signal") signals++; } }
  assert.ok(total > 300); assert.equal(signals, 0);
});

test("a planted frequency edge is detected", () => {
  const d = gen(4000, () => (rnd() < 0.52 ? 6 + Math.floor(rnd() * 4) : Math.floor(rnd() * 6)));
  const c = oracle(d, { family: "ou", digit: 5 }).cards.find(x => x.id === "over5");
  assert.equal(c.status, "signal"); assert.ok(c.pHat > c.breakEven); assert.ok(c.pAdj < 0.05);
});

test("a planted next-digit memory is detected", () => {
  let prev = 0; const d = gen(4000, () => { prev = prev === 3 && rnd() < 0.35 ? 3 : Math.floor(rnd() * 10); return prev; });
  const c = oracle(d, { family: "md", digit: 3 }).cards.find(x => x.id === "match3");
  assert.equal(c.status, "signal"); assert.equal(c.model.id, "last");
});

test("short samples only collect", () => {
  const c = oracle(gen(120, () => 4), { family: "ou", digit: 5 }).cards[0];
  assert.equal(c.status, "collecting");
});

test("typed payout replaces the assumed one", () => {
  const d = gen(1500, () => Math.floor(rnd() * 10));
  const a = oracle(d, { family: "eo" }).cards[0], b = oracle(d, { family: "eo", payouts: { even: 0.88 } }).cards[0];
  assert.equal(a.payoutAssumed, true); assert.equal(b.payoutAssumed, false); assert.ok(Math.abs(b.breakEven - 1 / 1.88) < 1e-9);
});

test("rise/fall works on prices and scanAll corrects for every contract", () => {
  let px = 100; const prices = gen(2500, () => (px += rnd() - 0.5));
  const r = oracle([], { family: "rf", prices }); assert.equal(r.cards.length, 2);
  const s = scanAll(gen(3000, () => Math.floor(rnd() * 10)), prices); assert.equal(s.tests, 42); assert.equal(s.signals, 0);
});

test("invalid digits throw", () => { assert.throws(() => oracle([1, 2, 11], { family: "ou" }), TypeError); });

test("ledger settles wins and losses", () => {
  const L = new Ledger(), call = { label: "OVER 5", win: [0,0,0,0,0,0,1,1,1,1], pay: 1, breakEven: 0.5 };
  L.arm(call); L.settle(7); L.arm(call); L.settle(2);
  const s = L.stats(); assert.equal(s.bets, 2); assert.equal(s.wins, 1); assert.equal(s.pl, 0);
});
