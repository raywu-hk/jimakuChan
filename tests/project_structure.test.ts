import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { access, readdir } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const excludedDirectories = new Set([".git", ".idea", ".junie", "build", "dist", "node_modules"]);

async function findMjsFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = await Promise.all(
    entries.map(async (entry) => {
      const path = resolve(directory, entry.name);
      if (entry.isFile()) return entry.name.endsWith(".mjs") ? [relative(root, path)] : [];
      if (entry.isDirectory() && !excludedDirectories.has(entry.name)) return findMjsFiles(path);
      return [];
    }),
  );
  return paths.flat();
}

test("no JavaScript module files remain", async () => {
  const mjsFiles = await findMjsFiles(root);
  if (mjsFiles.length > 0) throw new Error(`Found legacy .mjs files: ${mjsFiles.join(", ")}`);
});

test("the app uses root-level Vite entry pages", async () => {
  await assert.doesNotReject(access(resolve(root, "index.html")));
  await assert.doesNotReject(access(resolve(root, "overlay.html")));
  await assert.rejects(access(resolve(root, "v2")), { code: "ENOENT" });
});
