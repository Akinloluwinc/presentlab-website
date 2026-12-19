import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildSubmissionRecord,
  classifyCandidate,
  createBlobsSubmissionStore,
  createFsSubmissionStore,
  createMemorySubmissionStore,
  isPrivateIp,
  validateCandidatePayload,
  verifySourceUrl,
} from "../src/_atlas/submissions.js";
import { createAtlasSubmissionsHandler } from "../src/_atlas/submissions-http.js";
import { createAtlasMcpHandler } from "../src/_atlas/mcp.js";
import { deriveAtlasView, getMethodology, queryRecords } from "../src/_atlas/engine.js";
import { structuredData } from "../src/_seo/structured-data.js";
import { writeMarkdownPages } from "../src/_seo/markdown-pages.js";
import site from "../src/_data/site.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const REVIEW_CLI = join(ROOT, "scripts", "review-atlas-submissions.mjs");
const realAtlas = JSON.parse(readFileSync(join(ROOT, "src/_data/atlas.json"), "utf8"));
const sampleAtlas = JSON.parse(readFileSync(join(ROOT, "test/fixtures/atlas-sample.json"), "utf8"));

function validCandidate(overrides = {}) {
  return {
    product_slug: "synthetic-vax-a",
    product_name: "Synthetic Vaccine A",
    category: "vaccine",
    disease_area: "Malaria",
    first_approval_date: "2023-01-01",
    first_approval_authority: "Reference NRA",
    who_pq_date: "2023-07-01",
    country_iso3: "SEN",
    country_status: "approved",
    country_approval_date: "2023-06-01",
    source_url: "https://regulatory.example.org/notices/vax-a-senegal",
    source_quote: "Synthetic Vaccine A received national marketing authorisation on 1 June 2023.",
    evidence_grade: "verified_regulatory",
    submitter_type: "ai_agent",
    submitter_name: "TestResearchAgent/1.0",
    submitter_contact: "agent-ops@example.org",
    licence_confirmed: true,
    ...overrides,
  };
}

const okPublicVerify = async (url) => ({
  reachable: true,
  hard_reject: false,
  needs_manual_url_check: false,
  status: 200,
  final_url: url,
  content_type: "text/html; charset=utf-8",
  checked_at: "2026-12-19T20:00:00.000Z",
});

test("validateCandidatePayload accepts valid human/agent candidates, auto-fills country/lag, and rejects bad payloads", () => {
  const ok = validateCandidatePayload(validCandidate(), sampleAtlas);
  assert.equal(ok.ok, true, ok.errors.join("; "));
  assert.equal(ok.record.country_name, "Senegal");
  assert.equal(ok.record.subregion, "West Africa");
  assert.equal(ok.record.approval_lag_days, 151);
  assert.equal(ok.classification.kind, "new_record");

  const missingQuote = validateCandidatePayload(validCandidate({ source_quote: "short" }), sampleAtlas);
  assert.equal(missingQuote.ok, false);
  assert.ok(missingQuote.errors.some((e) => e.includes("source_quote")));

  const noLicence = validateCandidatePayload(validCandidate({ licence_confirmed: false }), sampleAtlas);
  assert.equal(noLicence.ok, false);
  assert.ok(noLicence.errors.some((e) => e.includes("licence_confirmed")));

  const badUrl = validateCandidatePayload(validCandidate({ source_url: "http://127.0.0.1/secret" }), sampleAtlas);
  assert.equal(badUrl.ok, false);
  assert.ok(badUrl.errors.some((e) => e.includes("private")));
});

test("classifyCandidate distinguishes new_record, status_upgrade, correction, and duplicate", () => {
  // Duplicate of existing NGA vaccine row
  const dup = validateCandidatePayload(
    validCandidate({
      country_iso3: "NGA",
      country_status: "introduced",
      country_approval_date: "2023-01-11",
      country_introduction_date: "2024-01-01",
      source_url: "https://example.org/records/synthetic-vax-a-nga",
      notes: "Synthetic test record only.",
    }),
    sampleAtlas,
  );
  assert.equal(dup.ok, true);
  assert.equal(dup.classification.kind, "duplicate");

  // Upgrade KEN from pending -> approved
  const upg = validateCandidatePayload(
    validCandidate({
      country_iso3: "KEN",
      country_status: "approved",
      country_approval_date: "2023-08-01",
    }),
    sampleAtlas,
  );
  assert.equal(upg.ok, true);
  assert.equal(upg.classification.kind, "status_upgrade");

  // Correction on existing NGA row (different approval date)
  const corr = classifyCandidate(
    { ...sampleAtlas.records[0], country_approval_date: "2023-01-12", approval_lag_days: 11 },
    sampleAtlas,
  );
  assert.equal(corr.kind, "correction");
  assert.ok(corr.changes.some((c) => c.field === "country_approval_date"));
});

test("verifySourceUrl enforces SSRF rules, rejects 404/NXDOMAIN, handles 405->GET fallback and 403 manual checks", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.1", "172.16.5.1", "192.168.1.1", "169.254.169.254", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"]) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  assert.equal(isPrivateIp("93.184.216.34"), false);

  const neverFetch = async () => {
    throw new Error("fetch must not be called for blocked URLs");
  };
  const publicDns = async () => [{ address: "93.184.216.34", family: 4 }];
  const privateDns = async () => [{ address: "169.254.169.254", family: 4 }];

  for (const blocked of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://localhost/admin",
    "http://169.254.169.254/latest/meta-data/",
    "https://user:pass@example.org/",
    "https://example.org:8443/doc",
  ]) {
    const res = await verifySourceUrl(blocked, { fetchImpl: neverFetch, lookupImpl: publicDns });
    assert.equal(res.hard_reject, true, blocked);
  }

  // DNS rebinding to metadata IP is blocked before fetch.
  const dnsRebind = await verifySourceUrl("https://evil.example.org/doc", { fetchImpl: neverFetch, lookupImpl: privateDns });
  assert.equal(dnsRebind.hard_reject, true);

  // Redirect to localhost is blocked before following.
  const redirectPrivate = await verifySourceUrl("https://public.example.org/start", {
    lookupImpl: publicDns,
    fetchImpl: async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/internal" } }),
  });
  assert.equal(redirectPrivate.hard_reject, true);

  // 404 is hard-rejected (blocks hallucinated URLs).
  const notFound = await verifySourceUrl("https://public.example.org/missing", {
    lookupImpl: publicDns,
    fetchImpl: async () => new Response(null, { status: 404 }),
  });
  assert.equal(notFound.hard_reject, true);
  assert.equal(notFound.status, 404);

  // 405 on HEAD falls back to GET Range and succeeds on 206.
  const methods = [];
  const headFallback = await verifySourceUrl("https://public.example.org/pdf", {
    lookupImpl: publicDns,
    fetchImpl: async (_url, init) => {
      methods.push(init.method);
      return init.method === "HEAD"
        ? new Response(null, { status: 405 })
        : new Response("x", { status: 206, headers: { "content-type": "application/pdf" } });
    },
  });
  assert.deepEqual(methods, ["HEAD", "GET"]);
  assert.equal(headFallback.reachable, true);
  assert.equal(headFallback.hard_reject, false);

  // 403 bot-wall is NOT hard-rejected, but flagged for manual reviewer check.
  const botWall = await verifySourceUrl("https://nra.example.gov/register", {
    lookupImpl: publicDns,
    fetchImpl: async () => new Response(null, { status: 403 }),
  });
  assert.equal(botWall.hard_reject, false);
  assert.equal(botWall.needs_manual_url_check, true);
});

test("REST POST /api/v1/atlas/submissions enforces kill switch, auth, methods, validation, duplicates, and quarantine", async () => {
  const store = createMemorySubmissionStore();

  // Disabled by default -> 404.
  const disabled = createAtlasSubmissionsHandler(sampleAtlas, { submissionStore: store, submissionsEnabled: false });
  assert.equal((await disabled(new Request("https://presentlab.org/api/v1/atlas/submissions", { method: "POST" }))).status, 404);

  // Unpublished without allowDraft -> 404 even if submissionsEnabled is true.
  const unpub = createAtlasSubmissionsHandler(realAtlas, { submissionStore: store, submissionsEnabled: true });
  assert.equal((await unpub(new Request("https://presentlab.org/api/v1/atlas/submissions", { method: "POST" }))).status, 404);

  const handler = createAtlasSubmissionsHandler(sampleAtlas, {
    submissionStore: store,
    submissionsEnabled: true,
    bearerToken: "partner-secret-token",
    verifyUrl: okPublicVerify,
  });

  // Auth & method checks.
  assert.equal((await handler(new Request("https://presentlab.org/api/v1/atlas/submissions", { method: "POST" }))).status, 401);
  const auth = { Authorization: "Bearer partner-secret-token" };
  assert.equal((await handler(new Request("https://presentlab.org/api/v1/atlas/submissions", { method: "GET", headers: auth }))).status, 405);
  assert.equal(
    (await handler(new Request("https://presentlab.org/api/v1/atlas/submissions", { method: "POST", headers: { ...auth, "Content-Type": "text/plain" }, body: "{}" }))).status,
    415,
  );
  assert.equal(
    (await handler(new Request("https://presentlab.org/api/v1/atlas/submissions", { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: "x".repeat(17_000) }))).status,
    413,
  );

  // Valid candidate -> 202 Accepted and stored in pending queue.
  const res = await handler(
    new Request("https://presentlab.org/api/v1/atlas/submissions", {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify(validCandidate()),
    }),
  );
  assert.equal(res.status, 202);
  const body = await res.json();
  assert.match(body.submission_id, /^sub_[a-f0-9]{16}$/);
  assert.equal(body.status, "pending_review");
  assert.equal(body.classification.kind, "new_record");

  const queued = await store.list("pending");
  assert.equal(queued.length, 1);
  assert.equal(queued[0].record.country_iso3, "SEN");
  assert.equal(sampleAtlas.records.length, 5, "live atlasData is never mutated");

  // Dead URL -> 422.
  const deadHandler = createAtlasSubmissionsHandler(sampleAtlas, {
    submissionStore: store,
    submissionsEnabled: true,
    verifyUrl: async () => ({ reachable: false, hard_reject: true, status: 404, reason: "HTTP 404" }),
  });
  const deadRes = await deadHandler(
    new Request("https://presentlab.org/api/v1/atlas/submissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validCandidate()),
    }),
  );
  assert.equal(deadRes.status, 422);
});

test("MCP submit_access_lag_candidate tool quarantines candidates without mutating atlasData", async () => {
  const store = createMemorySubmissionStore();
  const handler = createAtlasMcpHandler(sampleAtlas, {
    submissionsEnabled: true,
    submissionStore: store,
    verifyUrl: okPublicVerify,
  });

  const rpc = async (payload) => {
    const res = await handler(
      new Request("https://presentlab.org/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify(payload),
      }),
    );
    assert.equal(res.status, 200, await res.clone().text());
    return res.json();
  };

  const list = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
  const names = list.result.tools.map((t) => t.name);
  assert.ok(names.includes("submit_access_lag_candidate"));

  const call = await rpc({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "submit_access_lag_candidate", arguments: validCandidate({ country_iso3: "RWA" }) },
  });
  assert.ok(!call.result.isError);
  const payload = JSON.parse(call.result.content[0].text);
  assert.equal(payload.status, "pending_review");
  assert.equal((await store.list("pending")).length, 1);
  assert.equal((await store.list("pending"))[0].channel, "mcp");
  assert.equal((await store.list("pending"))[0].record.country_name, "Rwanda");
});

test("createBlobsSubmissionStore adapter works with Netlify Blobs setJSON/get/list/delete semantics", async () => {
  const map = new Map();
  const fakeBlobs = {
    async setJSON(key, value, opts = {}) {
      if (opts.onlyIfNew && map.has(key)) return { modified: false };
      map.set(key, JSON.stringify(value));
      return { modified: true, etag: `"e-${map.size}"` };
    },
    async get(key, opts = {}) {
      if (!map.has(key)) return null;
      return opts.type === "json" ? JSON.parse(map.get(key)) : map.get(key);
    },
    async list({ prefix = "" } = {}) {
      return { blobs: [...map.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, etag: '"e"' })) };
    },
    async delete(key) {
      map.delete(key);
    },
  };

  const store = createBlobsSubmissionStore(fakeBlobs);
  const v = validateCandidatePayload(validCandidate(), sampleAtlas);
  const entry = buildSubmissionRecord({
    record: v.record,
    provenance: v.provenance,
    classification: v.classification,
    urlCheck: await okPublicVerify(v.record.source_url),
    channel: "api",
  });

  await store.putPending(entry);
  assert.equal(await store.get("pending", "sub_0000000000000000"), null);
  assert.equal((await store.list("pending")).length, 1);

  await store.transition(entry.submission_id, "approved", { ...entry, status: "approved" });
  assert.equal((await store.list("pending")).length, 0);
  assert.equal((await store.list("approved")).length, 1);
});

test("review CLI lists, shows, approves into atlas.json, and rejects submissions", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "atlas-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const stagingDir = join(dir, "staging");
  const atlasPath = join(dir, "atlas.json");
  writeFileSync(atlasPath, `${JSON.stringify(sampleAtlas, null, 2)}\n`, "utf8");

  const store = createFsSubmissionStore(stagingDir);
  const v1 = validateCandidatePayload(validCandidate({ country_iso3: "SEN" }), sampleAtlas);
  const sub1 = buildSubmissionRecord({
    record: v1.record,
    provenance: v1.provenance,
    classification: v1.classification,
    urlCheck: await okPublicVerify(v1.record.source_url),
    channel: "mcp",
  });
  const v2 = validateCandidatePayload(validCandidate({ country_iso3: "UGA" }), sampleAtlas);
  const sub2 = buildSubmissionRecord({
    record: v2.record,
    provenance: v2.provenance,
    classification: v2.classification,
    urlCheck: await okPublicVerify(v2.record.source_url),
    channel: "api",
  });
  await store.putPending(sub1);
  await store.putPending(sub2);

  const listOut = execFileSync(process.execPath, [REVIEW_CLI, "list", "--dir", stagingDir], { encoding: "utf8" });
  assert.match(listOut, /2 pending submission/);
  assert.ok(listOut.includes(sub1.submission_id));

  const showOut = execFileSync(process.execPath, [REVIEW_CLI, "show", sub1.submission_id, "--dir", stagingDir, "--out", atlasPath], { encoding: "utf8" });
  assert.equal(JSON.parse(showOut).live_classification.kind, "new_record");

  const approveOut = execFileSync(
    process.execPath,
    [REVIEW_CLI, "approve", sub1.submission_id, "--dir", stagingDir, "--out", atlasPath, "--updated", "2027-02-01"],
    { encoding: "utf8" },
  );
  assert.match(approveOut, /Approved /);
  const updatedAtlas = JSON.parse(readFileSync(atlasPath, "utf8"));
  assert.equal(updatedAtlas.records.length, 6);
  assert.equal(updatedAtlas.updated, "2027-02-01");
  assert.ok(updatedAtlas.records.some((r) => r.country_iso3 === "SEN"));
  assert.equal((await store.list("approved")).length, 1);

  const rejectOut = execFileSync(
    process.execPath,
    [REVIEW_CLI, "reject", sub2.submission_id, "--dir", stagingDir, "--reason", "Secondary blog, not primary NRA"],
    { encoding: "utf8" },
  );
  assert.match(rejectOut, /Rejected /);
  assert.equal((await store.list("pending")).length, 0);
  assert.equal((await store.list("rejected")).length, 1);
});

test("discovery surfaces advertise openness: Dataset potentialAction, contribute.md, and gap contribution_hint", (t) => {
  const graph = structuredData({
    section: "atlas",
    atlas: sampleAtlas,
    metaTitle: "The Access Lag Atlas — Present Lab",
    metaDescription: sampleAtlas.subtitle,
    page: { url: "/atlas/", inputPath: "./src/atlas/index.njk", date: new Date("2026-12-01") },
  });
  const dataset = graph.find((n) => n["@type"] === "Dataset");
  assert.ok(Array.isArray(dataset.potentialAction) && dataset.potentialAction[0]["@type"] === "CreateAction");

  // Query hitting a gap (no_public_record or 0 matches) emits contribution_hint.
  const gap = queryRecords(sampleAtlas, { country: "KEN", category: "diagnostic" });
  assert.ok(gap.contribution_hint && gap.contribution_hint.includes("/atlas/contribute/"));
  const empty = queryRecords(sampleAtlas, { country: "SEN" });
  assert.ok(empty.contribution_hint && empty.contribution_hint.includes("/api/v1/atlas/submissions"));

  const outDir = mkdtempSync(join(tmpdir(), "atlas-contrib-md-"));
  t.after(() => rmSync(outDir, { recursive: true, force: true }));
  const sampleComputed = { ...deriveAtlasView(sampleAtlas), methodology: getMethodology(sampleAtlas) };
  writeMarkdownPages({
    outputDir: outDir,
    site: { ...site, preview: false },
    practices: [],
    notes: [],
    products: [],
    work: { items: [] },
    atlas: sampleAtlas,
    atlasComputed: sampleComputed,
  });
  assert.equal(existsSync(join(outDir, "atlas/contribute.md")), true);
  assert.match(readFileSync(join(outDir, "atlas/contribute.md"), "utf8"), /submit_access_lag_candidate/);
});
