import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

export async function readTypeScript(url, transform = (source) => source) {
  const source = transform(await readFile(url, "utf8"));
  return stripTypeScriptTypes(source, { mode: "strip" });
}
