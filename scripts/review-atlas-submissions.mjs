// Human review CLI for quarantined Access Lag Atlas submissions.
// Reads from Netlify Blobs when NETLIFY_SITE_ID + NETLIFY_AUTH_TOKEN are set (store: "atlas-submissions"),
// or from a local staging directory (--dir <path>, default .atlas-staging) for local testing.
//
// Usage:
//   npm run atlas:review -- list [--bucket pending|approved|rejected] [--dir .atlas-staging]
//   npm run atlas:review -- show <submission_id> [--dir .atlas-staging]
//   npm run atlas:review -- approve <submission_id> [--out src/_data/atlas.json] [--updated today] [--grade verified_regulatory]
//   npm run atlas:review -- reject <submission_id> --reason "Dead source / unverified date"
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateAtlas } from "../src/_atlas/schema.js";
import {
  classifyCandidate,
  createBlobsSubmissionStore,
  createFsSubmissionStore,
  mergeApprovedRecord,
} from "../src/_atlas/submissions.js";

const USAGE = `Usage:
  npm run atlas:review -- list [--bucket pending|approved|rejected] [--dir <path>] [--store <name>]
  npm run atlas:review -- show <submission_id> [--bucket pending] [--out src/_data/atlas.json] [--dir <path>]
  npm run atlas:review -- approve <submission_id> [--out src/_data/atlas.json] [--updated YYYY-MM-DD|today] [--grade <evidence_grade>] [--reviewer <name>] [--dir <path>]
  npm run atlas:review -- reject <submission_id> --reason "<text>" [--reviewer <name>] [--dir <path>]

Environment for Netlify Blobs (production staging store):
  NETLIFY_SITE_ID       Netlify site ID (e.g. 32cb1813-8fc2-4703-949b-9202a7ac838b)
  NETLIFY_AUTH_TOKEN    Netlify personal access token
`;

function parseArgs(argv) {
  const opts = {
    command: null,
    id: null,
    bucket: "pending",
    out: "src/_data/atlas.json",
    dir: null,
    storeName: "atlas-submissions",
    updated: undefined,
    grade: undefined,
    reason: "",
    reviewer: process.env.USER || "reviewer",
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (["--bucket", "--out", "--dir", "--store", "--updated", "--grade", "--reason", "--reviewer"].includes(arg)) {
      const val = argv[i + 1];
      if (!val || val.startsWith("-")) throw new Error(`Option ${arg} requires a value.`);
      i += 1;
      if (arg === "--bucket") opts.bucket = val;
      if (arg === "--out") opts.out = val;
      if (arg === "--dir") opts.dir = val;
      if (arg === "--store") opts.storeName = val;
      if (arg === "--updated") opts.updated = val === "today" ? new Date().toISOString().slice(0, 10) : val;
      if (arg === "--grade") opts.grade = val;
      if (arg === "--reason") opts.reason = val;
      if (arg === "--reviewer") opts.reviewer = val;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!opts.command) {
      opts.command = arg;
    } else if (!opts.id) {
      opts.id = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }
  return opts;
}

async function openStore(opts) {
  if (opts.dir) {
    return { label: `local:${resolve(opts.dir)}`, store: createFsSubmissionStore(resolve(opts.dir)) };
  }
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_AUTH_TOKEN;
  if (siteID && token) {
    const { getStore } = await import("@netlify/blobs");
    const blobs = getStore({ name: opts.storeName, siteID, token, consistency: "strong" });
    return { label: `netlify-blobs:${opts.storeName}`, store: createBlobsSubmissionStore(blobs) };
  }
  const fallback = resolve(".atlas-staging");
  return { label: `local:${fallback}`, store: createFsSubmissionStore(fallback) };
}

function readAtlas(path) {
  const full = resolve(path);
  if (!existsSync(full)) throw new Error(`Atlas file not found: ${full}`);
  return { full, data: JSON.parse(readFileSync(full, "utf8")) };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.command) {
    console.log(USAGE);
    process.exit(opts.help ? 0 : 1);
  }

  const { label, store } = await openStore(opts);

  if (opts.command === "list") {
    const items = await store.list(opts.bucket);
    console.log(`[atlas:review] ${items.length} ${opts.bucket} submission(s) in ${label}`);
    for (const item of items) {
      const r = item.record;
      const p = item.provenance;
      const u = item.url_check || {};
      const urlState = u.reachable === true ? `URL:${u.status}` : u.needs_manual_url_check ? `URL:CHECK(${u.status ?? "err"})` : "URL:unknown";
      console.log(
        `  ${item.submission_id}  [${item.classification?.kind || "?"}]  ${r.product_slug} / ${r.country_iso3} (${r.country_status})  by ${p.submitter_type}:${p.submitter_name}  ${urlState}  ${item.received_at}`,
      );
    }
    return;
  }

  if (!opts.id) throw new Error(`Command "${opts.command}" requires a <submission_id>.`);

  if (opts.command === "show") {
    const entry = await store.get(opts.bucket, opts.id);
    if (!entry) throw new Error(`Submission "${opts.id}" not found in "${opts.bucket}" (${label}).`);
    const { data: currentAtlas } = readAtlas(opts.out);
    const liveDiff = classifyCandidate(entry.record, currentAtlas);
    console.log(JSON.stringify({ ...entry, live_classification: liveDiff }, null, 2));
    return;
  }

  if (opts.command === "approve") {
    const entry = await store.get("pending", opts.id);
    if (!entry) throw new Error(`Pending submission "${opts.id}" not found (${label}).`);
    const { full, data: currentAtlas } = readAtlas(opts.out);
    const nextAtlas = mergeApprovedRecord(currentAtlas, entry.record, {
      updated: opts.updated,
      evidenceGrade: opts.grade,
    });
    const validation = validateAtlas(nextAtlas);
    if (!validation.ok) {
      throw new Error(`Approved merge failed schema validation:\n- ${validation.errors.join("\n- ")}`);
    }
    writeFileSync(full, `${JSON.stringify(nextAtlas, null, 2)}\n`, "utf8");
    const archived = {
      ...entry,
      status: "approved",
      reviewed_at: new Date().toISOString(),
      reviewed_by: opts.reviewer,
      ...(opts.grade ? { verified_evidence_grade: opts.grade } : {}),
    };
    await store.transition(opts.id, "approved", archived);
    console.log(
      `[atlas:review] Approved ${opts.id} (${entry.record.product_slug} / ${entry.record.country_iso3}) -> ${full} (records=${nextAtlas.records.length}).`,
    );
    return;
  }

  if (opts.command === "reject") {
    if (!opts.reason.trim()) throw new Error('Command "reject" requires --reason "<text>".');
    const entry = await store.get("pending", opts.id);
    if (!entry) throw new Error(`Pending submission "${opts.id}" not found (${label}).`);
    const archived = {
      ...entry,
      status: "rejected",
      reviewed_at: new Date().toISOString(),
      reviewed_by: opts.reviewer,
      rejection_reason: opts.reason.trim(),
    };
    await store.transition(opts.id, "rejected", archived);
    console.log(`[atlas:review] Rejected ${opts.id}: ${opts.reason.trim()}`);
    return;
  }

  throw new Error(`Unknown command "${opts.command}". Use list, show, approve, or reject.`);
}

main().catch((err) => {
  console.error(`[atlas:review] ${err.message}`);
  process.exit(1);
});
