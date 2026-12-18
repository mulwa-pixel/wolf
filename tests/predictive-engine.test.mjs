import test from "node:test";import assert from "node:assert/strict";import{predictOverUnder,rankOverUnder}from"../src/predictive-engine.js";
test("Deriv strict barrier baselines",()=>{const d=Array.from({length:600},(_,i)=>i%10);assert.equal(predictOverUnder(d,{barrier:5,kind:"over"}).baseline,.4);assert.equal(predictOverUnder(d,{barrier:6,kind:"under"}).baseline,.6)});
test("short samples never qualify",()=>assert.equal(predictOverUnder(Array.from({length:100},(_,i)=>i%10),{barrier:5,kind:"over",payoutProfit:2}).status,"no-edge"));
test("invalid contract edges",()=>{assert.equal(predictOverUnder([1,2],{barrier:9,kind:"over"}).status,"invalid-contract");assert.equal(predictOverUnder([1,2],{barrier:0,kind:"under"}).status,"invalid-contract")});
test("invalid digits throw",()=>assert.throws(()=>predictOverUnder([1,10],{})));
test("rank compares OVER and UNDER at the same selected barrier",()=>{const r=rankOverUnder(Array.from({length:600},(_,i)=>i%10),5);assert.equal(r.length,2);assert.deepEqual(new Set(r.map(x=>`${x.kind}:${x.barrier}`)),new Set(["over:5","under:5"]));assert.equal(rankOverUnder([1,2],0).length,1);assert.equal(rankOverUnder([1,2],9).length,1);});
