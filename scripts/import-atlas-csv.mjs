// Imports a researcher spreadsheet CSV (Google Sheets / Excel UTF-8 export) into
// src/_data/atlas.json with automatic country-name/subregion lookup, lag-day calculation,
// and full schema validation.
//
// Usage:
//   npm run atlas:import -- path/to/sheet.csv [options]
//   npm run atlas:template
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { blankCsvTemplate, importAtlasCsv } from "../src/_atlas/csv.js";

const USAGE = `Usage:
  npm run atlas:import -- <input.csv> [options]
  npm run atlas:import -- --init-template [data/atlas-template.csv]

Options:
  --dry-run             Validate and show summary without writing JSON
  --merge               Merge CSV rows into existing records (default replaces all records)
  --out <path>          Target JSON file (default: src/_data/atlas.json)
  --updated <date>      Set top-level updated date (YYYY-MM-DD or "today")
  --version <semver>    Set dataset version (e.g. 1.0.0)
  --doi <10.xxxx/...>   Set Zenodo DOI
  --publish             Set "published": true (only if validation passes)
  --unpublish           Set "published": false
  --init-template [p]   Write a blank CSV template (default: data/atlas-template.csv)
  -h, --help            Show this help message
`;

function parseArgs(argv) {
  const opts = {
    input: null,
    out: "src/_data/atlas.json",
    dryRun: false,
    merge: false,
    initTemplate: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--merge") {
      opts.merge = true;
    } else if (arg === "--publish") {
      opts.publish = true;
    } else if (arg === "--unpublish") {
      opts.publish = false;
    } else if (arg === "--init-template") {
      const next = argv[i + 1];
      if (next && !next.startsWith("-")) {
        opts.initTemplate = next;
        i += 1;
      } else {
        opts.initTemplate = "data/atlas-template.csv";
      }
    } else if (arg === "--out" || arg === "--updated" || arg === "--version" || arg === "--doi") {
      const val = argv[i + 1];
      if (!val || val.startsWith("-")) {
        throw new Error(`Option ${arg} requires a value.`);
      }
      i += 1;
      if (arg === "--out") opts.out = val;
      if (arg === "--updated") opts.updated = val === "today" ? new Date().toISOString().slice(0, 10) : val;
      if (arg === "--version") opts.version = val;
      if (arg === "--doi") opts.doi = val;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!opts.input) {
      opts.input = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }
  return opts;
}

let opts;
try {
  opts = parseArgs(process.argv.slice(2));
} catch (err) {
  console.error(`[atlas:import] ${err.message}\n`);
  console.error(USAGE);
  process.exit(1);
}

if (opts.help) {
  console.log(USAGE);
  process.exit(0);
}

if (opts.initTemplate) {
  const dest = resolve(opts.initTemplate);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, blankCsvTemplate(), "utf8");
  console.log(`[atlas:import] Wrote blank CSV template to ${dest}`);
  process.exit(0);
}

if (!opts.input) {
  console.error("[atlas:import] Missing input CSV path.\n");
  console.error(USAGE);
  process.exit(1);
}

const inputPath = resolve(opts.input);
const outPath = resolve(opts.out);

let csvText;
try {
  csvText = readFileSync(inputPath, "utf8");
} catch (err) {
  console.error(`[atlas:import] Could not read ${inputPath}: ${err.message}`);
  process.exit(1);
}

let existingAtlas = {};
if (existsSync(outPath)) {
  try {
    existingAtlas = JSON.parse(readFileSync(outPath, "utf8"));
  } catch (err) {
    console.error(`[atlas:import] Could not parse existing ${outPath}: ${err.message}`);
    process.exit(1);
  }
}

const result = importAtlasCsv(csvText, existingAtlas, {
  merge: opts.merge,
  updated: opts.updated,
  version: opts.version,
  doi: opts.doi,
  publish: opts.publish,
});

if (result.warnings.length) {
  console.warn(`[atlas:import] ${result.warnings.length} warning(s):`);
  for (const w of result.warnings) console.warn(`  - ${w}`);
}

if (!result.ok) {
  console.error(`[atlas:import] FAILED with ${result.errors.length} error(s):`);
  for (const e of result.errors) console.error(`  - ${e}`);
  process.exit(1);
}

const { stats, atlas } = result;
const summary = [
  `rows_read=${stats.rowsRead}`,
  `total_records=${stats.totalRecords}`,
  `products=${stats.products}`,
  `countries=${stats.countries}`,
  `auto_filled_countries=${stats.autoFilledCountries}`,
  `auto_computed_lags=${stats.autoComputedLags}`,
  `published=${atlas.published}`,
  `version=${atlas.version}`,
].join(", ");

if (opts.dryRun) {
  console.log(`[atlas:import] DRY RUN OK (${summary}). No files written.`);
  process.exit(0);
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(atlas, null, 2)}\n`, "utf8");
console.log(`[atlas:import] Wrote ${outPath} (${summary}).`);
