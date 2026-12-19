import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { AFRICAN_COUNTRIES, validateAtlas } from "../src/_atlas/schema.js";
import { compareCountries, computeLagStats, deriveAtlasView, getMethodology, queryRecords, summarizeProduct } from "../src/_atlas/engine.js";
import { toCsv, toDataPackage, toPublicJson } from "../src/_atlas/exports.js";
import { createAtlasApiHandler } from "../src/_atlas/http.js";
import { createAtlasMcpHandler } from "../src/_atlas/mcp.js";
import { structuredData } from "../src/_seo/structured-data.js";
import { writeMarkdownPages } from "../src/_seo/markdown-pages.js";
import site from "../src/_data/site.js";

const realAtlas = JSON.parse(readFileSync(new URL("../src/_data/atlas.json", import.meta.url), "utf8"));
const sampleAtlas = JSON.parse(readFileSync(new URL("./fixtures/atlas-sample.json", import.meta.url), "utf8"));

test("real src/_data/atlas.json is valid and remains unpublished with zero placeholder records", () => {
  const result = validateAtlas(realAtlas);
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.equal(realAtlas.published, false);
  assert.equal(realAtlas.records.length, 0);
});

test("schema covers all 54 sovereign African states and catches malformed records", () => {
  assert.equal(Object.keys(AFRICAN_COUNTRIES).length, 54);
  assert.equal(validateAtlas(sampleAtlas).ok, true);

  // Publishing with empty records is refused.
  const emptyPublished = { ...realAtlas, published: true, updated: "2027-01-01" };
  assert.equal(validateAtlas(emptyPublished).ok, false);

  // Invalid ISO-3, mismatched lag, and duplicate product-country pairs are refused.
  const bad = structuredClone(sampleAtlas);
  bad.records[0].country_iso3 = "XXX";
  bad.records[1].approval_lag_days = 999;
  bad.records.push(structuredClone(sampleAtlas.records[2]));
  const res = validateAtlas(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes("ISO-3")));
  assert.ok(res.errors.some((e) => e.includes("approval_lag_days")));
  assert.ok(res.errors.some((e) => e.includes("duplicates")));
});

test("engine computes stats, derived views, queries, summaries, comparisons, and methodology", () => {
  assert.equal(computeLagStats([]).count, 0);
  assert.equal(computeLagStats([]).median_days, null);
  const stats = computeLagStats([10, 100, 200]);
  assert.equal(stats.count, 3);
  assert.equal(stats.min_days, 10);
  assert.equal(stats.median_days, 100);
  assert.equal(stats.max_days, 200);

  const view = deriveAtlasView(sampleAtlas);
  assert.equal(view.overview.record_count, 5);
  assert.equal(view.overview.product_count, 2);
  assert.equal(view.overview.country_count, 3);
  assert.equal(view.overview.approval_lag.median_days, 100);

  const ngaVaccines = queryRecords(sampleAtlas, { country: "NGA", category: "vaccine" });
  assert.equal(ngaVaccines.total_matches, 1);
  assert.equal(ngaVaccines.records[0].product_slug, "synthetic-vax-a");
  assert.equal(ngaVaccines.records[0].approval_lag_days, 10);

  const prod = summarizeProduct(sampleAtlas, "synthetic-vax-a");
  assert.equal(prod.found, true);
  assert.equal(prod.product.fastest_approval.country_iso3, "NGA");
  assert.equal(prod.product.slowest_approval.country_iso3, "GHA");

  const missingProd = summarizeProduct(sampleAtlas, "does-not-exist");
  assert.equal(missingProd.found, false);
  assert.equal(missingProd.available_products.length, 2);

  const compared = compareCountries(sampleAtlas, { countries: ["NGA", "Ghana", "ZZZ"] });
  assert.equal(compared.comparisons.length, 3);
  assert.equal(compared.comparisons[0].country_iso3, "NGA");
  assert.equal(compared.comparisons[1].country_iso3, "GHA");
  assert.equal(compared.comparisons[2].found, false);

  const meth = getMethodology(sampleAtlas);
  assert.equal(meth.metrics.length, 3);
  assert.equal(meth.statuses.length, 5);
  assert.equal(meth.evidence_grades.length, 4);
});

test("exports produce RFC 4180 CSV, versioned JSON, and Frictionless Data Package", () => {
  const emptyCsv = toCsv(realAtlas);
  assert.equal(emptyCsv.trim().split("\n").length, 1);
  assert.match(emptyCsv, /^product_slug,product_name,category,/);

  const sampleCsv = toCsv(sampleAtlas);
  assert.equal(sampleCsv.trim().split("\n").length, 6);

  const parsedJson = JSON.parse(toPublicJson(sampleAtlas));
  assert.equal(parsedJson.record_count, 5);
  assert.equal(parsedJson.doi, "10.5281/zenodo.0000000");

  const pkg = JSON.parse(toDataPackage(sampleAtlas, "https://presentlab.org"));
  assert.equal(pkg.profile, "tabular-data-package");
  assert.equal(pkg.resources.length, 2);
  assert.equal(pkg.resources[0].path, "https://presentlab.org/atlas/data/access-lag.csv");
  assert.deepEqual(pkg.resources[0].schema.primaryKey, ["product_slug", "country_iso3"]);
});

test("structuredData emits schema.org/Dataset on /atlas/ and writeMarkdownPages respects published/preview gates", (t) => {
  const graph = structuredData({
    section: "atlas",
    atlas: sampleAtlas,
    metaTitle: "The Access Lag Atlas — Present Lab",
    metaDescription: sampleAtlas.subtitle,
    page: { url: "/atlas/", inputPath: "./src/atlas/index.njk", date: new Date("2026-12-01") },
  });
  const dataset = graph.find((n) => n["@type"] === "Dataset");
  assert.ok(dataset, "Dataset node present");
  assert.equal(dataset["@id"], "https://presentlab.org/atlas/#dataset");
  assert.equal(dataset.creator["@id"], "https://presentlab.org/#organization");
  assert.equal(dataset.identifier.value, "10.5281/zenodo.0000000");
  assert.equal(dataset.distribution.length, 3);

  const prodDir = mkdtempSync(join(tmpdir(), "atlas-md-prod-"));
  const pubDir = mkdtempSync(join(tmpdir(), "atlas-md-pub-"));
  t.after(() => {
    rmSync(prodDir, { recursive: true, force: true });
    rmSync(pubDir, { recursive: true, force: true });
  });

  const prodSite = { ...site, preview: false };
  const realComputed = { ...deriveAtlasView(realAtlas), methodology: getMethodology(realAtlas) };
  writeMarkdownPages({ outputDir: prodDir, site: prodSite, practices: [], notes: [], products: [], work: { items: [] }, atlas: realAtlas, atlasComputed: realComputed });
  assert.equal(existsSync(join(prodDir, "atlas.md")), false, "unpublished atlas emits no .md in production");

  const sampleComputed = { ...deriveAtlasView(sampleAtlas), methodology: getMethodology(sampleAtlas) };
  writeMarkdownPages({ outputDir: pubDir, site: prodSite, practices: [], notes: [], products: [], work: { items: [] }, atlas: sampleAtlas, atlasComputed: sampleComputed });
  assert.equal(existsSync(join(pubDir, "atlas.md")), true);
  assert.equal(existsSync(join(pubDir, "atlas/methodology.md")), true);
  assert.equal(existsSync(join(pubDir, "atlas/products/synthetic-vax-a.md")), true);
  assert.equal(existsSync(join(pubDir, "atlas/countries/nga.md")), true);
});

test("JSON API (/api/v1/atlas) stays 404 while unpublished and serves filtered queries once published", async () => {
  const unpubHandler = createAtlasApiHandler(realAtlas);
  const unpubRes = await unpubHandler(new Request("https://presentlab.org/api/v1/atlas"));
  assert.equal(unpubRes.status, 404);
  assert.equal(unpubRes.headers.get("x-robots-tag"), "noindex, nofollow");

  const handler = createAtlasApiHandler(sampleAtlas);

  const filtered = await handler(new Request("https://presentlab.org/api/v1/atlas?country=NGA&category=vaccine"));
  assert.equal(filtered.status, 200);
  assert.equal(filtered.headers.get("content-signal"), "search=yes, ai-input=yes, ai-train=yes");
  const body = await filtered.json();
  assert.equal(body.total_matches, 1);
  assert.equal(body.records[0].country_iso3, "NGA");

  const summary = await handler(new Request("https://presentlab.org/api/v1/atlas?view=summary"));
  assert.equal(summary.status, 200);
  assert.equal((await summary.json()).products.length, 2);

  const methodology = await handler(new Request("https://presentlab.org/api/v1/atlas?view=methodology"));
  assert.equal(methodology.status, 200);
  assert.equal((await methodology.json()).metrics.length, 3);

  const head = await handler(new Request("https://presentlab.org/api/v1/atlas", { method: "HEAD" }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");

  assert.equal((await handler(new Request("https://presentlab.org/api/v1/atlas?category=invalid"))).status, 400);
  assert.equal((await handler(new Request("https://presentlab.org/api/v1/atlas?limit=999"))).status, 400);
  const postRes = await handler(new Request("https://presentlab.org/api/v1/atlas", { method: "POST" }));
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get("allow"), "GET, HEAD");
});

test("MCP server (/mcp) stays 404 while unpublished, enforces method/bearer rules, and serves all 4 read-only tools", async () => {
  const unpub = createAtlasMcpHandler(realAtlas);
  const unpubRes = await unpub(new Request("https://presentlab.org/mcp", { method: "POST" }));
  assert.equal(unpubRes.status, 404);

  const guarded = createAtlasMcpHandler(sampleAtlas, { bearerToken: "synthetic-test-secret-token" });
  assert.equal((await guarded(new Request("https://presentlab.org/mcp", { method: "POST" }))).status, 401);
  assert.equal((await guarded(new Request("https://presentlab.org/mcp", { method: "POST", headers: { Authorization: "Bearer wrong" } }))).status, 401);

  const handler = createAtlasMcpHandler(sampleAtlas);
  const getRes = await handler(new Request("https://presentlab.org/mcp", { method: "GET" }));
  assert.equal(getRes.status, 405);

  const rpc = async (payload) => {
    const res = await handler(
      new Request("https://presentlab.org/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify(payload),
      }),
    );
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal(res.headers.get("content-signal"), "search=yes, ai-input=yes, ai-train=yes");
    return res.json();
  };

  const init = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "atlas-test", version: "1.0.0" },
    },
  });
  assert.equal(init.result.serverInfo.name, "presentlab-access-lag-atlas");

  const list = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  const names = list.result.tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["compare_countries", "get_atlas_methodology", "query_access_lag", "summarize_product"]);

  const queryCall = await rpc({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "query_access_lag", arguments: { country: "NGA", category: "vaccine" } },
  });
  const queryPayload = JSON.parse(queryCall.result.content[0].text);
  assert.equal(queryPayload.total_matches, 1);
  assert.equal(queryPayload.records[0].product_slug, "synthetic-vax-a");

  const sumCall = await rpc({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "summarize_product", arguments: { product: "synthetic-vax-a" } },
  });
  const sumPayload = JSON.parse(sumCall.result.content[0].text);
  assert.equal(sumPayload.found, true);
  assert.equal(sumPayload.product.approval_lag.median_days, 55);

  const cmpCall = await rpc({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "compare_countries", arguments: { countries: ["NGA", "GHA"] } },
  });
  const cmpPayload = JSON.parse(cmpCall.result.content[0].text);
  assert.equal(cmpPayload.comparisons.length, 2);

  const methCall = await rpc({
    jsonrpc: "2.0",
    id: 6,
    method: "tools/call",
    params: { name: "get_atlas_methodology", arguments: {} },
  });
  const methPayload = JSON.parse(methCall.result.content[0].text);
  assert.equal(methPayload.metrics.length, 3);
});
