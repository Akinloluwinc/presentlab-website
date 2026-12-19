// Validates src/_data/atlas.json (or a file passed as argv[2]) against The Access Lag Atlas schema.
// Usage: npm run atlas:validate [path/to/atlas.json]
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateAtlas } from "../src/_atlas/schema.js";

const target = resolve(process.argv[2] || "src/_data/atlas.json");

let data;
try {
  data = JSON.parse(readFileSync(target, "utf8"));
} catch (err) {
  console.error(`[atlas:validate] Could not parse ${target}: ${err.message}`);
  process.exit(1);
}

const result = validateAtlas(data);

if (result.warnings.length) {
  console.warn(`[atlas:validate] ${result.warnings.length} warning(s) in ${target}:`);
  for (const w of result.warnings) console.warn(`  - ${w}`);
}

if (!result.ok) {
  console.error(`[atlas:validate] FAILED with ${result.errors.length} error(s) in ${target}:`);
  for (const e of result.errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `[atlas:validate] OK (${target}): published=${Boolean(data.published)}, version=${data.version}, records=${data.records.length}`,
);
