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
