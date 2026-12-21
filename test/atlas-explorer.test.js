import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { deriveAtlasView, getMethodology } from "../src/_atlas/engine.js";
import { buildAtlasOgCards, writeOgCards } from "../src/_og/cards.js";
import { structuredData } from "../src/_seo/structured-data.js";
import site from "../src/_data/site.js";
import atlasDirData from "../src/atlas/atlas.11tydata.js";
import methodologyData from "../src/atlas/methodology.11tydata.js";
import contributeData from "../src/atlas/contribute.11tydata.js";
import {
  applyExplorerQuery,
  compareRowData,
  foldText,
  formatStatusCount,
  matchesRowData,
} from "../src/assets/js/atlas.js";

const realAtlas = JSON.parse(readFileSync(new URL("../src/_data/atlas.json", import.meta.url), "utf8"));
const sampleAtlas = JSON.parse(readFileSync(new URL("./fixtures/atlas-sample.json", import.meta.url), "utf8"));

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test("buildAtlasOgCards reflects draft vs populated published metadata cleanly", () => {
  const draftComputed = { ...deriveAtlasView(realAtlas), methodology: getMethodology(realAtlas) };
  const draftCards = buildAtlasOgCards(realAtlas, draftComputed);
  assert.equal(draftCards.length, 3);
  assert.deepEqual(
    draftCards.map((c) => c.out),
    ["assets/og/atlas.png", "assets/og/atlas-methodology.png", "assets/og/atlas-contribute.png"],
  );
  assert.equal(draftCards[0].kind, "atlas");
  assert.equal(draftCards[0].kicker, "Open dataset · Draft");
  assert.deepEqual(draftCards[0].stats, []);

  const pubComputed = { ...deriveAtlasView(sampleAtlas), methodology: getMethodology(sampleAtlas) };
  const pubCards = buildAtlasOgCards(sampleAtlas, pubComputed);
  assert.equal(pubCards[0].kicker, "Open dataset · Africa");
  assert.equal(pubCards[0].stats.length, 3);
  assert.equal(pubCards[0].stats[0].value, "2");
  assert.equal(pubCards[0].stats[1].value, "3");
  assert.equal(pubCards[0].stats[2].value, "100 days");
  assert.match(pubCards[0].metaRight, /v0\.0\.0-test/);
});

test("writeOgCards respects the published/preview gate and renders valid 1200x630 Atlas PNG cards", async (t) => {
  const prodDraftDir = mkdtempSync(join(tmpdir(), "atlas-og-prod-draft-"));
  const previewDraftDir = mkdtempSync(join(tmpdir(), "atlas-og-preview-draft-"));
  const pubDir = mkdtempSync(join(tmpdir(), "atlas-og-pub-"));
  t.after(() => {
    rmSync(prodDraftDir, { recursive: true, force: true });
    rmSync(previewDraftDir, { recursive: true, force: true });
    rmSync(pubDir, { recursive: true, force: true });
  });

  const prodSite = { ...site, preview: false, typeList: [] };
  const previewSite = { ...site, preview: true, typeList: [] };
  const draftComputed = { ...deriveAtlasView(realAtlas), methodology: getMethodology(realAtlas) };
  const pubComputed = { ...deriveAtlasView(sampleAtlas), methodology: getMethodology(sampleAtlas) };

  // Production with unpublished Atlas: must omit Atlas OG cards.
  await writeOgCards({ outputDir: prodDraftDir, site: prodSite, atlas: realAtlas, atlasComputed: draftComputed });
  assert.equal(existsSync(join(prodDraftDir, "assets/og/home.png")), true);
  assert.equal(existsSync(join(prodDraftDir, "assets/og/atlas.png")), false);
  assert.equal(existsSync(join(prodDraftDir, "assets/og/atlas-methodology.png")), false);
  assert.equal(existsSync(join(prodDraftDir, "assets/og/atlas-contribute.png")), false);

  // Preview with unpublished Atlas: renders all 3 Atlas OG PNGs.
  await writeOgCards({ outputDir: previewDraftDir, site: previewSite, atlas: realAtlas, atlasComputed: draftComputed });
  for (const rel of ["assets/og/atlas.png", "assets/og/atlas-methodology.png", "assets/og/atlas-contribute.png"]) {
    const file = join(previewDraftDir, rel);
    assert.equal(existsSync(file), true, `${rel} should exist in preview`);
    const bytes = readFileSync(file);
    assert.ok(bytes.subarray(0, 8).equals(PNG_MAGIC), `${rel} should be a valid PNG`);
    assert.ok(bytes.length > 5000, `${rel} should be non-trivial size`);
  }

  // Production with published Atlas (including stat strip): renders all 3 Atlas OG PNGs.
  await writeOgCards({ outputDir: pubDir, site: prodSite, atlas: sampleAtlas, atlasComputed: pubComputed });
  for (const rel of ["assets/og/atlas.png", "assets/og/atlas-methodology.png", "assets/og/atlas-contribute.png"]) {
    const file = join(pubDir, rel);
    assert.equal(existsSync(file), true, `${rel} should exist when published`);
    const bytes = readFileSync(file);
    assert.ok(bytes.subarray(0, 8).equals(PNG_MAGIC), `${rel} should be a valid PNG`);
    assert.ok(bytes.length > 5000, `${rel} should be non-trivial size`);
  }
});

test("Atlas route data and JSON-LD reference dedicated Atlas OG images", () => {
  assert.equal(atlasDirData.ogImage, "/assets/og/atlas.png");
  assert.equal(methodologyData.ogImage, "/assets/og/atlas-methodology.png");
  assert.equal(contributeData.ogImage, "/assets/og/atlas-contribute.png");

  const atlasGraph = structuredData({
    section: "atlas",
    atlas: sampleAtlas,
    ogImage: atlasDirData.ogImage,
    metaTitle: "The Access Lag Atlas — Present Lab",
    metaDescription: sampleAtlas.subtitle,
    page: { url: "/atlas/", inputPath: "./src/atlas/index.njk", date: new Date("2026-12-01") },
  });
  const dataset = atlasGraph.find((n) => n["@type"] === "Dataset");
  assert.equal(dataset.image, "https://presentlab.org/assets/og/atlas.png");

  const methGraph = structuredData({
    section: "atlas",
    atlas: sampleAtlas,
    ogImage: methodologyData.ogImage,
    metaTitle: "Methodology — The Access Lag Atlas — Present Lab",
    metaDescription: "Scope",
    page: { url: "/atlas/methodology/", inputPath: "./src/atlas/methodology.njk", date: new Date("2026-12-01") },
  });
  const techArticle = methGraph.find((n) => n["@type"] === "TechArticle");
  assert.equal(techArticle.image, "https://presentlab.org/assets/og/atlas-methodology.png");
});

test("explorer filtering supports diacritics, multi-token search, and exact field filters", () => {
  assert.equal(foldText("Côte d’Ivoire"), "cote d’ivoire");
  assert.equal(foldText("São Tomé and Príncipe"), "sao tome and principe");

  const rows = [
    { name: "Côte d’Ivoire", subregion: "West Africa", status: "introduced", search: "Côte d’Ivoire CIV West Africa" },
    { name: "São Tomé and Príncipe", subregion: "Central Africa", status: "pending", search: "São Tomé and Príncipe STP Central Africa" },
    { name: "Nigeria", subregion: "West Africa", status: "approved", search: "Nigeria NGA West Africa" },
  ];

  assert.equal(matchesRowData(rows[0], { query: "cote west" }), true);
  assert.equal(matchesRowData(rows[1], { query: "sao tome" }), true);
  assert.equal(matchesRowData(rows[2], { query: "nga", filters: { subregion: "West Africa", status: "approved" } }), true);
  assert.equal(matchesRowData(rows[2], { query: "nga", filters: { subregion: "East Africa" } }), false);
});

test("explorer sorting keeps missing metrics last in both asc and desc, and sorts statuses semantically", () => {
  const items = [
    { name: "Ghana", approvalLag: "100", status: "approved", evidence: "official_ministry_or_who", firstApproval: "2023-04-13" },
    { name: "Kenya", approvalLag: "", status: "no_public_record", evidence: "unverified", firstApproval: "" },
    { name: "Nigeria", approvalLag: "10", status: "introduced", evidence: "verified_regulatory", firstApproval: "2024-01-15" },
    { name: "Benin", approvalLag: "", status: "pending", evidence: "secondary_report", firstApproval: "2022-06-01" },
  ];

  const ascLag = applyExplorerQuery(items, { sortKey: "approvalLag", sortType: "number", sortDir: "asc" });
  assert.deepEqual(
    ascLag.map((r) => r.name),
    ["Nigeria", "Ghana", "Benin", "Kenya"],
  );

  const descLag = applyExplorerQuery(items, { sortKey: "approvalLag", sortType: "number", sortDir: "desc" });
  assert.deepEqual(
    descLag.map((r) => r.name),
    ["Ghana", "Nigeria", "Benin", "Kenya"],
  );

  const byDateDesc = applyExplorerQuery(items, { sortKey: "firstApproval", sortType: "date", sortDir: "desc" });
  assert.deepEqual(
    byDateDesc.map((r) => r.name),
    ["Nigeria", "Ghana", "Benin", "Kenya"],
  );

  const byStatus = applyExplorerQuery(items, { sortKey: "status", sortType: "status", sortDir: "asc" });
  assert.deepEqual(
    byStatus.map((r) => r.status),
    ["introduced", "approved", "pending", "no_public_record"],
  );

  const byEvidence = applyExplorerQuery(items, { sortKey: "evidence", sortType: "evidence", sortDir: "asc" });
  assert.deepEqual(
    byEvidence.map((r) => r.evidence),
    ["verified_regulatory", "official_ministry_or_who", "secondary_report", "unverified"],
  );

  assert.equal(compareRowData({ name: "Algeria", approvalLag: "" }, { name: "Benin", approvalLag: "" }, { key: "approvalLag", type: "number", dir: "desc" }) < 0, true);
});

test("explorer query works on derived sample Atlas view and formats status messages", () => {
  const view = deriveAtlasView(sampleAtlas);
  const countryRows = view.countries.map((c) => ({
    name: c.name,
    subregion: c.subregion,
    count: String(c.record_count),
    approvalLag: c.approval_lag.median_days !== null ? String(c.approval_lag.median_days) : "",
    search: `${c.name} ${c.iso3} ${c.subregion}`,
  }));

  const westByLag = applyExplorerQuery(countryRows, {
    filters: { subregion: "West Africa" },
    sortKey: "approvalLag",
    sortType: "number",
    sortDir: "asc",
  });
  assert.deepEqual(
    westByLag.map((r) => r.name),
    ["Ghana", "Nigeria"],
  );

  assert.equal(formatStatusCount(0, 5, "product", "products"), "No matching products (5 total)");
  assert.equal(formatStatusCount(1, 1, "product", "products"), "Showing 1 product");
  assert.equal(formatStatusCount(5, 5, "product", "products"), "Showing all 5 products");
  assert.equal(formatStatusCount(2, 5, "country", "countries"), "Showing 2 of 5 countries");
});

test("Atlas templates stay strict-CSP clean and wire explorer accessibility attributes", () => {
  const baseHtml = readFileSync(new URL("../src/_includes/layouts/base.njk", import.meta.url), "utf8");
  assert.match(baseHtml, /if section == 'atlas'/);
  assert.match(baseHtml, /type="module" src="\/assets\/js\/atlas\.js/);

  for (const file of ["index.njk", "product.njk", "country.njk", "methodology.njk", "contribute.njk"]) {
    const src = readFileSync(new URL(`../src/atlas/${file}`, import.meta.url), "utf8");
    assert.equal(/<script\b/i.test(src), false, `${file} must not contain inline <script>`);
    assert.equal(/\sstyle=/i.test(src), false, `${file} must not contain inline style=`);
  }

  for (const file of ["index.njk", "product.njk", "country.njk"]) {
    const src = readFileSync(new URL(`../src/atlas/${file}`, import.meta.url), "utf8");
    assert.match(src, /data-atlas-explorer=/);
    assert.match(src, /aria-live="polite"/);
    assert.match(src, /aria-sort="ascending"/);
    assert.match(src, /class="atlas-empty-row" hidden/);
  }
});
