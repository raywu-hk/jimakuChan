import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { test } from "vite-plus/test";

const MAX_LINES = 200;
const countLines = (text) => text.split(/\r?\n/).length - Number(text.endsWith("\n"));
const assertLineLimit = (text, source) => {
  const lines = countLines(text);
  assert.ok(lines <= MAX_LINES, `${source} has ${lines} lines; maximum is ${MAX_LINES}`);
};

test("agent memory guidance rejects text above its line limit", () => {
  const violatingText = Array.from(
    { length: MAX_LINES + 1 },
    (_, index) => `line ${index + 1}`,
  ).join("\n");
  assert.throws(
    () => assertLineLimit(violatingText, ".agent/memory/MEMORY.md"),
    /201 lines; maximum is 200/,
    "line-limit check must reject a 201-line memory file",
  );
});

const memoryPath = new URL("../.agent/memory/MEMORY.md", import.meta.url);
if (existsSync(memoryPath)) {
  test("local agent memory remains within its line limit", async () => {
    const memory = await readFile(memoryPath, "utf8");
    assertLineLimit(memory, ".agent/memory/MEMORY.md");
    console.log(
      `MEMORY.md line count is within the ${MAX_LINES}-line limit (${countLines(memory)} lines).`,
    );
  });
}
