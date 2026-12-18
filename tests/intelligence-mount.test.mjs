import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('WOLF Intelligence Suite mounts into the Signals page, not the nav button', () => {
  const source = readFileSync(new URL('../src/intelligence.js', import.meta.url), 'utf8');
  assert.match(source, /document\.querySelector\('#pages > section\.page\[data-p="signals"\]'\)/);
  assert.doesNotMatch(source, /document\.querySelector\('\[data-p="signals"\]'\)/);
});
