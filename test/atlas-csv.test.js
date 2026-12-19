import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { blankCsvTemplate, importAtlasCsv, parseCsv } from "../src/_atlas/csv.js";
import { toCsv } from "../src/_atlas/exports.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CLI = join(ROOT, "scripts", "import-atlas-csv.mjs");
const TEMPLATE_FILE = join(ROOT, "data", "atlas-template.csv");
const realAtlas = JSON.parse(readFileSync(join(ROOT, "src/_data/atlas.json"), "utf8"));
const sampleAtlas = JSON.parse(readFileSync(join(ROOT, "test/fixtures/atlas-sample.json"), "utf8"));

test("parseCsv handles UTF-8 BOM, CRLF, quoted commas, escaped quotes, embedded newlines, and blank rows", () => {
  const input =
    '\uFEFFa,b,c\r\n"hello, world","said ""hi""","line1\r\nline2"\r\n\r\n   ,  ,  \r\n1,2,\r\n';
  const rows = parseCsv(input);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { rowNumber: 1, cells: ["a", "b", "c"] });
  assert.deepEqual(rows[1], { rowNumber: 2, cells: ["hello, world", 'said "hi"', "line1\nline2"] });
  assert.deepEqual(rows[2], { rowNumber: 6, cells: ["1", "2", ""] });

  assert.throws(() => parseCsv('a,b\n"unterminated,row\n'), /Unterminated quoted field starting on CSV line 2/);
});

test("committed data/atlas-template.csv matches blankCsvTemplate() and imports cleanly as an empty draft", () => {
  const diskTemplate = readFileSync(TEMPLATE_FILE, "utf8");
  assert.equal(diskTemplate, blankCsvTemplate());
  const res = importAtlasCsv(diskTemplate, realAtlas);
  assert.equal(res.ok, true, res.errors.join("; "));
  assert.equal(res.stats.rowsRead, 0);
  assert.equal(res.atlas.published, false);
  assert.equal(res.atlas.records.length, 0);
});

test("round-trip export -> import preserves all records identically", () => {
  const csv = toCsv(sampleAtlas);
  const res = importAtlasCsv(csv, sampleAtlas);
  assert.equal(res.ok, true, res.errors.join("; "));
  assert.equal(res.stats.rowsRead, 5);
  assert.equal(res.stats.products, 2);
  assert.equal(res.stats.countries, 3);

  const expectedSorted = [...sampleAtlas.records].sort(
    (a, b) => a.product_slug.localeCompare(b.product_slug) || a.country_iso3.localeCompare(b.country_iso3),
  );
  assert.deepEqual(res.atlas.records, expectedSorted);
});

test("importAtlasCsv auto-fills country_name, subregion, and lag days from minimal spreadsheet rows", () => {
  const minimalCsv = [
    "product_slug,product_name,category,disease_area,first_approval_date,first_approval_authority,country_iso3,country_status,country_approval_date,country_introduction_date,source_url,evidence_grade,notes",
    'Synthetic-Vax-A,"Synthetic Vaccine A",VACCINE,Malaria,2023-01-01,Reference NRA,nga,Introduced,2023-01-11,2024-01-01,https://example.org/nga,VERIFIED_REGULATORY,"Includes, comma"',
    "synthetic-vax-a,Synthetic Vaccine A,vaccine,Malaria,2023-01-01,Reference NRA,gha,approved,2023-04-11,,https://example.org/gha,official_ministry_or_who,",
  ].join("\n");

  const res = importAtlasCsv(minimalCsv, realAtlas, { updated: "2027-01-15" });
  assert.equal(res.ok, true, res.errors.join("; "));
  assert.equal(res.atlas.published, false, "never auto-publishes without explicit publish: true");
  assert.equal(res.atlas.updated, "2027-01-15");
  assert.equal(res.atlas.temporal_coverage, "2023/2024");
  assert.equal(res.stats.autoFilledCountries, 2);
  assert.equal(res.stats.autoComputedLags, 3);

  const [gha, nga] = res.atlas.records;
  assert.equal(gha.country_iso3, "GHA");
  assert.equal(gha.country_name, "Ghana");
  assert.equal(gha.subregion, "West Africa");
  assert.equal(gha.approval_lag_days, 100);
  assert.equal(gha.introduction_lag_days, null);

  assert.equal(nga.country_iso3, "NGA");
  assert.equal(nga.country_name, "Nigeria");
  assert.equal(nga.subregion, "West Africa");
  assert.equal(nga.approval_lag_days, 10);
  assert.equal(nga.introduction_lag_days, 365);
  assert.equal(nga.notes, "Includes, comma");
});

test("importAtlasCsv rejects bad dates, negative lags, missing columns, and invalid ISO-3 with row numbers", () => {
  const missingCol = importAtlasCsv("product_slug,product_name\nx,X\n", realAtlas);
  assert.equal(missingCol.ok, false);
  assert.ok(missingCol.errors.some((e) => e.includes('missing required column "country_iso3"')));

  const badRows = [
    "product_slug,product_name,category,disease_area,first_approval_date,first_approval_authority,country_iso3,country_status,country_approval_date,evidence_grade",
    "test-prod,Test Product,vaccine,Malaria,13/04/2023,Ghana FDA,NGA,approved,2023-04-17,verified_regulatory",
    "test-prod-2,Test Product 2,vaccine,Malaria,2023-05-01,Ghana FDA,KEN,approved,2023-04-01,verified_regulatory",
    "test-prod-3,Test Product 3,vaccine,Malaria,2023-05-01,Ghana FDA,ZZZ,pending,,secondary_report",
  ].join("\n");
  const res = importAtlasCsv(badRows, realAtlas);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("CSV row 2") && e.includes("YYYY-MM-DD")));
  assert.ok(res.errors.some((e) => e.includes("CSV row 3") && e.includes("precedes")));
  assert.ok(res.errors.some((e) => e.includes('country_iso3 "ZZZ"')));
});

test("merge mode updates matching rows and appends new ones without dropping existing products", () => {
  const updateCsv = [
    "product_slug,product_name,category,disease_area,first_approval_date,first_approval_authority,who_pq_date,country_iso3,country_status,country_approval_date,source_url,evidence_grade",
    "synthetic-vax-a,Synthetic Vaccine A,vaccine,Malaria,2023-01-01,Reference NRA,2023-07-01,KEN,approved,2023-06-01,https://example.org/ken-approved,verified_regulatory",
    "synthetic-vax-a,Synthetic Vaccine A,vaccine,Malaria,2023-01-01,Reference NRA,2023-07-01,SEN,pending,,https://example.org/sen,secondary_report",
  ].join("\n");

  const res = importAtlasCsv(updateCsv, sampleAtlas, { merge: true });
  assert.equal(res.ok, true, res.errors.join("; "));
  assert.equal(res.atlas.records.length, 6);
  const ken = res.atlas.records.find((r) => r.product_slug === "synthetic-vax-a" && r.country_iso3 === "KEN");
  assert.equal(ken.country_status, "approved");
  assert.equal(ken.approval_lag_days, 151);
  assert.ok(res.atlas.records.some((r) => r.product_slug === "synthetic-dx-b" && r.country_iso3 === "NGA"));
  assert.ok(res.atlas.records.some((r) => r.product_slug === "synthetic-vax-a" && r.country_iso3 === "SEN"));
});

test("CLI scripts/import-atlas-csv.mjs works end-to-end (--dry-run, --out, --version, --updated, --init-template, errors)", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "atlas-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const tplPath = join(dir, "template.csv");
  const tplOut = execFileSync(process.execPath, [CLI, "--init-template", tplPath], { encoding: "utf8" });
  assert.match(tplOut, /Wrote blank CSV template/);
  assert.equal(readFileSync(tplPath, "utf8"), blankCsvTemplate());

  const csvPath = join(dir, "input.csv");
  writeFileSync(csvPath, toCsv(sampleAtlas), "utf8");
  const outPath = join(dir, "atlas.json");
  writeFileSync(outPath, JSON.stringify(realAtlas, null, 2), "utf8");

  // Dry run validates without modifying target JSON.
  const dryOut = execFileSync(process.execPath, [CLI, csvPath, "--out", outPath, "--dry-run"], { encoding: "utf8" });
  assert.match(dryOut, /DRY RUN OK/);
  assert.equal(JSON.parse(readFileSync(outPath, "utf8")).records.length, 0);

  // Real write updates JSON while keeping published: false unless --publish is set.
  const writeOut = execFileSync(
    process.execPath,
    [CLI, csvPath, "--out", outPath, "--version", "1.0.0-rc1", "--updated", "2027-01-20"],
    { encoding: "utf8" },
  );
  assert.match(writeOut, /Wrote /);
  const written = JSON.parse(readFileSync(outPath, "utf8"));
  assert.equal(written.records.length, 5);
  assert.equal(written.version, "1.0.0-rc1");
  assert.equal(written.updated, "2027-01-20");
  assert.equal(written.published, false);

  // Invalid CSV exits non-zero and preserves existing JSON.
  const badCsv = join(dir, "bad.csv");
  writeFileSync(badCsv, "product_slug,product_name\nbad,Bad\n", "utf8");
  assert.throws(() => execFileSync(process.execPath, [CLI, badCsv, "--out", outPath], { stdio: "pipe" }));
  assert.equal(JSON.parse(readFileSync(outPath, "utf8")).records.length, 5);
});
