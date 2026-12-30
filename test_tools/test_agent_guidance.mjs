import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const MAX_LINES = 200;
const countLines = text => text.split(/\r?\n/).length - Number(text.endsWith('\n'));
const assertLineLimit = (text, source) => {
  const lines = countLines(text);
  assert.ok(lines <= MAX_LINES, `${source} has ${lines} lines; maximum is ${MAX_LINES}`);
};

const violatingText = Array.from({ length: MAX_LINES + 1 }, (_, index) => `line ${index + 1}`).join('\n');
assert.throws(
  () => assertLineLimit(violatingText, '.agent/memory/MEMORY.md'),
  /201 lines; maximum is 200/,
  'line-limit check must reject a 201-line memory file',
);

const memory = await readFile(new URL('../.agent/memory/MEMORY.md', import.meta.url), 'utf8');
assertLineLimit(memory, '.agent/memory/MEMORY.md');
console.log(`MEMORY.md line count is within the ${MAX_LINES}-line limit (${countLines(memory)} lines).`);