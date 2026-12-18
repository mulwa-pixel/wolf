import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const digits = readFileSync(new URL('../src/digits.js', import.meta.url), 'utf8');

test('predictive engine is mounted in the live Digits page and refreshed by stats()', () => {
  assert.match(digits, /import \{ predictOverUnder \} from "\.\/predictive-engine\.js"/);
  assert.match(digits, /id="dg-predictor"/);
  assert.match(digits, /drawPredictor\(all, b\)/);
  assert.match(digits, /predictOverUnder\(all, \{ barrier, kind: "over"/);
  assert.match(digits, /predictOverUnder\(all, \{ barrier, kind: "under"/);
  assert.match(digits, /id="wp-pay-over"/);
  assert.match(digits, /id="wp-pay-under"/);
});
