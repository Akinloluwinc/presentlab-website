// Candidate submission validator, conflict classifier, SSRF-hardened URL reachability verifier,
// and staging store adapters (Netlify Blobs, local filesystem, and in-memory) for
// third-party and AI agent contributions to The Access Lag Atlas.
//
// Hard rule: nothing in this module ever mutates src/_data/atlas.json directly.
import { randomUUID } from "node:crypto";
import { lookup as dnsLookup } from "node:dns/promises";
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { isIP } from "node:net";
import { join } from "node:path";
import { AFRICAN_COUNTRIES, CATEGORIES, COUNTRY_STATUSES, EVIDENCE_GRADES, diffDays, isIsoDate, validateAtlas } from "./schema.js";
import { normaliseRecord } from "./engine.js";

export const SUBMITTER_TYPES = Object.freeze(["human", "ai_agent"]);

const STATUS_RANK = Object.freeze({
  no_public_record: 0,
  not_approved: 1,
  pending: 2,
  approved: 3,
  introduced: 4,
});

const GRADE_RANK = Object.freeze({
  unverified: 0,
  secondary_report: 1,
  official_ministry_or_who: 2,
  verified_regulatory: 3,
});

const MAX_LENGTHS = Object.freeze({
  product_slug: 100,
  product_name: 200,
  disease_area: 120,
  first_approval_authority: 160,
  country_name: 120,
  source_url: 2048,
  source_quote: 600,
  submitter_name: 120,
  submitter_contact: 200,
  notes: 1000,
});

const VERIFIER_USER_AGENT = "PresentLab-Atlas-Verifier/1.0 (+https://presentlab.org/atlas/contribute/)";

function trimStr(value) {
  return typeof value === "string" ? value.trim() : "";
}

function checkMaxLen(value, field, errors) {
  const max = MAX_LENGTHS[field];
  if (max && typeof value === "string" && value.length > max) {
    errors.push(`Field "${field}" exceeds maximum length of ${max} characters.`);
  }
}

// ---------------------------------------------------------------------------
// SSRF-safe IP and URL checks
// ---------------------------------------------------------------------------
function isPrivateIpv4(ip) {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isPrivateIp(address) {
  const ip = String(address || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  const version = isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) {
    if (ip === "::" || ip === "::1") return true;
    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (ip.startsWith("::ffff:")) {
      const mapped = ip.slice("::ffff:".length);
      if (isIP(mapped) === 4) return isPrivateIpv4(mapped);
      const hex = mapped.split(":");
      if (hex.length === 2) {
        const hi = Number.parseInt(hex[0], 16);
        const lo = Number.parseInt(hex[1], 16);
        if (Number.isInteger(hi) && Number.isInteger(lo)) {
          return isPrivateIpv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
        }
      }
      return true;
    }
    const firstHextet = Number.parseInt(ip.split(":")[0] || "0", 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (ip.startsWith("2001:db8:")) return true; // documentation range
    return false;
  }
  return true;
}

function validatePublicUrlSyntax(urlString) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return { ok: false, reason: "source_url is not a valid URL." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: "source_url must use https:// or http://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "source_url must not contain embedded credentials." };
  }
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    return { ok: false, reason: "source_url must use standard HTTP/HTTPS ports only." };
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    return { ok: false, reason: "source_url hostname is not a public internet host." };
  }
  const stripped = host.replace(/^\[|\]$/g, "");
  if (isIP(stripped) && isPrivateIp(stripped)) {
    return { ok: false, reason: "source_url must not point to a private, loopback, or link-local IP address." };
  }
  return { ok: true, url: parsed };
}

/**
 * Verifies that a candidate's source_url resolves only to public IPs and does not 404/410.
 * - hardReject: true for SSRF violations, DNS NXDOMAIN, or HTTP 404/410 (blocks hallucinated links)
 * - reachable: true for 2xx, false for hard failures, null for 403/429/5xx/timeout (flagged for human check)
 */
export async function verifySourceUrl(
  urlString,
  { fetchImpl = globalThis.fetch, lookupImpl = dnsLookup, timeoutMs = 5000, maxRedirects = 3 } = {},
) {
  const checkedAt = new Date().toISOString();
  let current = String(urlString || "").trim();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const syntax = validatePublicUrlSyntax(current);
    if (!syntax.ok) {
      return {
        reachable: false,
        hard_reject: true,
        status: null,
        final_url: current,
        content_type: null,
        checked_at: checkedAt,
        reason: syntax.reason,
      };
    }

    const hostname = syntax.url.hostname.replace(/^\[|\]$/g, "");
    if (!isIP(hostname)) {
      let addresses;
      try {
        addresses = await lookupImpl(hostname, { all: true });
      } catch (err) {
        const code = err?.code || "";
        const hard = code === "ENOTFOUND" || code === "EAI_NONAME";
        return {
          reachable: hard ? false : null,
          hard_reject: hard,
          needs_manual_url_check: !hard,
          status: null,
          final_url: current,
          content_type: null,
          checked_at: checkedAt,
          reason: hard ? `Domain "${hostname}" did not resolve (DNS not found).` : `DNS lookup error (${code || err.message}).`,
        };
      }
      if (!Array.isArray(addresses) || !addresses.length) {
        return {
          reachable: false,
          hard_reject: true,
          status: null,
          final_url: current,
          content_type: null,
          checked_at: checkedAt,
          reason: `Domain "${hostname}" returned no DNS records.`,
        };
      }
      for (const entry of addresses) {
        if (isPrivateIp(entry.address)) {
          return {
            reachable: false,
            hard_reject: true,
            status: null,
            final_url: current,
            content_type: null,
            checked_at: checkedAt,
            reason: "source_url resolved to a non-public IP address.",
          };
        }
      }
    }

    const requestOnce = async (method) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchImpl(current, {
          method,
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "User-Agent": VERIFIER_USER_AGENT,
            Accept: "text/html,application/pdf,application/json,*/*;q=0.8",
            ...(method === "GET" ? { Range: "bytes=0-0" } : {}),
          },
        });
        try {
          await res.body?.cancel?.();
        } catch {
          /* ignore stream cancel errors */
        }
        return res;
      } finally {
        clearTimeout(timer);
      }
    };

    let res;
    try {
      res = await requestOnce("HEAD");
      if (res.status === 405 || res.status === 501) {
        res = await requestOnce("GET");
      }
    } catch (err) {
      return {
        reachable: null,
        hard_reject: false,
        needs_manual_url_check: true,
        status: null,
        final_url: current,
        content_type: null,
        checked_at: checkedAt,
        reason: err?.name === "AbortError" ? "URL check timed out; manual verification required." : `Network error: ${err.message}`,
      };
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) {
        return {
          reachable: null,
          hard_reject: false,
          needs_manual_url_check: true,
          status: res.status,
          final_url: current,
          content_type: res.headers.get("content-type"),
          checked_at: checkedAt,
          reason: "Redirect without Location header.",
        };
      }
      try {
        current = new URL(loc, current).href;
      } catch {
        return {
          reachable: false,
          hard_reject: true,
          status: res.status,
          final_url: current,
          content_type: null,
          checked_at: checkedAt,
          reason: "Invalid redirect Location URL.",
        };
      }
      continue;
    }

    const contentType = res.headers.get("content-type");
    if (res.status >= 200 && res.status < 300) {
      return {
        reachable: true,
        hard_reject: false,
        needs_manual_url_check: false,
        status: res.status,
        final_url: current,
        content_type: contentType,
        checked_at: checkedAt,
      };
    }
    if (res.status === 404 || res.status === 410) {
      return {
        reachable: false,
        hard_reject: true,
        needs_manual_url_check: false,
        status: res.status,
        final_url: current,
        content_type: contentType,
        checked_at: checkedAt,
        reason: `source_url returned HTTP ${res.status} (page not found).`,
      };
    }
    return {
      reachable: null,
      hard_reject: false,
      needs_manual_url_check: true,
      status: res.status,
      final_url: current,
      content_type: contentType,
      checked_at: checkedAt,
      reason: `source_url returned HTTP ${res.status}; queued for manual reviewer check.`,
    };
  }

  return {
    reachable: null,
    hard_reject: false,
    needs_manual_url_check: true,
    status: null,
    final_url: current,
    content_type: null,
    checked_at: checkedAt,
    reason: `Exceeded maximum of ${maxRedirects} redirects.`,
  };
}

// ---------------------------------------------------------------------------
// Candidate validation and conflict classification
// ---------------------------------------------------------------------------
const COMPARE_FIELDS = [
  "product_name",
  "category",
  "disease_area",
  "first_approval_date",
  "first_approval_authority",
  "who_pq_date",
  "country_status",
  "country_approval_date",
  "country_introduction_date",
  "approval_lag_days",
  "introduction_lag_days",
  "source_url",
  "evidence_grade",
  "notes",
];

export function classifyCandidate(record, existingAtlas = {}) {
  const existing = (existingAtlas?.records || [])
    .map(normaliseRecord)
    .find((r) => r.product_slug === record.product_slug && r.country_iso3 === record.country_iso3);

  if (!existing) {
    return { kind: "new_record", changes: [] };
  }

  const changes = [];
  for (const field of COMPARE_FIELDS) {
    const before = existing[field] ?? null;
    const after = record[field] ?? null;
    if (before !== after) {
      changes.push({ field, before, after });
    }
  }

  if (!changes.length) {
    return { kind: "duplicate", changes: [] };
  }

  const statusAdvanced = (STATUS_RANK[record.country_status] ?? 0) > (STATUS_RANK[existing.country_status] ?? 0);
  const gradeUpgraded = (GRADE_RANK[record.evidence_grade] ?? 0) > (GRADE_RANK[existing.evidence_grade] ?? 0);
  const kind = statusAdvanced || gradeUpgraded ? "status_upgrade" : "correction";
  return { kind, changes };
}

/**
 * Validates and normalises a candidate submission payload (from REST or MCP).
 * Returns { ok, record, provenance, classification, errors, warnings }.
 */
export function validateCandidatePayload(payload, existingAtlas = {}) {
  const errors = [];
  const warnings = [];

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, errors: ["Submission body must be a JSON object."], warnings };
  }

  // Provenance & anti-spam requirements
  const sourceUrl = trimStr(payload.source_url);
  const sourceQuote = trimStr(payload.source_quote);
  const submitterType = trimStr(payload.submitter_type).toLowerCase();
  const submitterName = trimStr(payload.submitter_name);
  const submitterContact = trimStr(payload.submitter_contact);
  const licenceConfirmed = payload.licence_confirmed === true;

  if (!sourceUrl) {
    errors.push('Field "source_url" is required: every submission must cite a primary public document.');
  } else {
    checkMaxLen(sourceUrl, "source_url", errors);
    const syntax = validatePublicUrlSyntax(sourceUrl);
    if (!syntax.ok) errors.push(syntax.reason);
    else if (syntax.url.protocol === "http:") {
      warnings.push("source_url uses http:// rather than https://.");
    }
  }

  if (sourceQuote.length < 15) {
    errors.push('Field "source_quote" is required (15-600 characters): include a short verbatim excerpt from the cited source.');
  } else {
    checkMaxLen(sourceQuote, "source_quote", errors);
  }

  if (!SUBMITTER_TYPES.includes(submitterType)) {
    errors.push(`Field "submitter_type" must be one of: ${SUBMITTER_TYPES.join(", ")}.`);
  }
  if (submitterName.length < 2) {
    errors.push('Field "submitter_name" is required (2-120 characters): provide researcher/organisation name or AI agent identifier.');
  } else {
    checkMaxLen(submitterName, "submitter_name", errors);
  }
  checkMaxLen(submitterContact, "submitter_contact", errors);

  if (!licenceConfirmed) {
    errors.push('Field "licence_confirmed" must be true to confirm factual public data cleared for CC-BY-4.0 publication.');
  }

  // Record fields + safe auto-fill for African country metadata and lag days
  const countryIso3 = trimStr(payload.country_iso3).toUpperCase();
  const countryRef = AFRICAN_COUNTRIES[countryIso3];
  const firstApprovalDate = trimStr(payload.first_approval_date);
  const whoPqDate = trimStr(payload.who_pq_date) || null;
  const countryApprovalDate = trimStr(payload.country_approval_date) || null;
  const countryIntroDate = trimStr(payload.country_introduction_date) || null;

  const productSlug = trimStr(payload.product_slug).toLowerCase();
  const productName = trimStr(payload.product_name);
  const category = trimStr(payload.category).toLowerCase();
  const diseaseArea = trimStr(payload.disease_area);
  const firstApprovalAuthority = trimStr(payload.first_approval_authority);
  const countryStatus = trimStr(payload.country_status).toLowerCase();
  const evidenceGrade = trimStr(payload.evidence_grade).toLowerCase();
  const notes = trimStr(payload.notes);

  for (const [k, v] of [
    ["product_slug", productSlug],
    ["product_name", productName],
    ["disease_area", diseaseArea],
    ["first_approval_authority", firstApprovalAuthority],
    ["notes", notes],
  ]) {
    checkMaxLen(v, k, errors);
  }

  let approvalLag = payload.approval_lag_days ?? null;
  if (approvalLag === "" || approvalLag === undefined) approvalLag = null;
  if (approvalLag === null && countryApprovalDate && isIsoDate(firstApprovalDate) && isIsoDate(countryApprovalDate)) {
    approvalLag = diffDays(firstApprovalDate, countryApprovalDate);
  }

  let introLag = payload.introduction_lag_days ?? null;
  if (introLag === "" || introLag === undefined) introLag = null;
  if (introLag === null && countryIntroDate && isIsoDate(firstApprovalDate) && isIsoDate(countryIntroDate)) {
    introLag = diffDays(firstApprovalDate, countryIntroDate);
  }

  const candidateRecord = {
    product_slug: productSlug,
    product_name: productName,
    category,
    disease_area: diseaseArea,
    first_approval_date: firstApprovalDate,
    first_approval_authority: firstApprovalAuthority,
    who_pq_date: whoPqDate,
    country_iso3: countryIso3,
    country_name: trimStr(payload.country_name) || countryRef?.name || "",
    subregion: trimStr(payload.subregion) || countryRef?.subregion || "",
    country_status: countryStatus,
    country_approval_date: countryApprovalDate,
    country_introduction_date: countryIntroDate,
    approval_lag_days: approvalLag,
    introduction_lag_days: introLag,
    source_url: sourceUrl,
    evidence_grade: evidenceGrade,
    notes,
  };

  // Validate candidate record through the canonical Atlas schema (checking consistency with any
  // existing product-level metadata in existingAtlas without mutating existingAtlas).
  const existingProductRows = (existingAtlas?.records || []).filter(
    (r) => r.product_slug === productSlug && r.country_iso3 !== countryIso3,
  );
  const syntheticAtlas = {
    dataset: existingAtlas?.dataset || "The Access Lag Atlas",
    version: existingAtlas?.version || "0.1.0-draft",
    published: false,
    updated: existingAtlas?.updated ?? null,
    license: existingAtlas?.license || "CC-BY-4.0",
    license_url: existingAtlas?.license_url || "https://creativecommons.org/licenses/by/4.0/",
    methodology_url: existingAtlas?.methodology_url || "https://presentlab.org/atlas/methodology/",
    records: [...existingProductRows, candidateRecord],
  };

  const schemaCheck = validateAtlas(syntheticAtlas);
  for (const e of schemaCheck.errors) errors.push(e);
  for (const w of schemaCheck.warnings) warnings.push(w);

  if (errors.length) {
    return { ok: false, record: null, provenance: null, classification: null, errors, warnings };
  }

  const normalised = normaliseRecord(candidateRecord);
  const classification = classifyCandidate(normalised, existingAtlas);
  const provenance = {
    source_quote: sourceQuote,
    submitter_type: submitterType,
    submitter_name: submitterName,
    ...(submitterContact ? { submitter_contact: submitterContact } : {}),
    licence_confirmed: true,
  };

  return {
    ok: true,
    record: normalised,
    provenance,
    classification,
    errors: [],
    warnings,
  };
}

export function buildSubmissionRecord({ record, provenance, classification, urlCheck, channel }) {
  return {
    submission_id: `sub_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
    received_at: new Date().toISOString(),
    channel: channel || "api",
    status: "pending_review",
    classification,
    record,
    provenance,
    url_check: urlCheck,
  };
}

export function mergeApprovedRecord(existingAtlas, record, { updated, evidenceGrade } = {}) {
  const nextRecord = normaliseRecord({
    ...record,
    ...(evidenceGrade && EVIDENCE_GRADES.includes(evidenceGrade) ? { evidence_grade: evidenceGrade } : {}),
  });
  const byKey = new Map();
  for (const r of existingAtlas?.records || []) {
    byKey.set(`${r.product_slug}::${r.country_iso3}`, normaliseRecord(r));
  }
  byKey.set(`${nextRecord.product_slug}::${nextRecord.country_iso3}`, nextRecord);
  const records = [...byKey.values()].sort(
    (a, b) => a.product_slug.localeCompare(b.product_slug) || a.country_iso3.localeCompare(b.country_iso3),
  );

  const years = [];
  for (const r of records) {
    for (const d of [r.first_approval_date, r.who_pq_date, r.country_approval_date, r.country_introduction_date]) {
      if (isIsoDate(d)) years.push(Number.parseInt(d.slice(0, 4), 10));
    }
  }
  const temporalCoverage = years.length
    ? Math.min(...years) === Math.max(...years)
      ? String(Math.min(...years))
      : `${Math.min(...years)}/${Math.max(...years)}`
    : existingAtlas?.temporal_coverage || "";

  return {
    ...existingAtlas,
    updated: updated !== undefined ? updated : existingAtlas?.updated ?? null,
    temporal_coverage: temporalCoverage,
    records,
  };
}

// ---------------------------------------------------------------------------
// Staging store adapters: Netlify Blobs, local filesystem, and in-memory
// ---------------------------------------------------------------------------
const VALID_SUB_ID = /^sub_[a-f0-9]{16}$/;
const VALID_BUCKETS = new Set(["pending", "approved", "rejected"]);

function assertBucketId(bucket, id) {
  if (!VALID_BUCKETS.has(bucket)) throw new Error(`Invalid submission bucket: ${bucket}`);
  if (!VALID_SUB_ID.test(String(id || ""))) throw new Error(`Invalid submission_id: ${id}`);
}

export function createBlobsSubmissionStore(blobsStore) {
  const keyOf = (bucket, id) => {
    assertBucketId(bucket, id);
    return `${bucket}/${id}.json`;
  };

  return {
    async putPending(entry) {
      const key = keyOf("pending", entry.submission_id);
      const res = await blobsStore.setJSON(key, entry, {
        onlyIfNew: true,
        metadata: {
          status: entry.status,
          product: entry.record.product_slug,
          country: entry.record.country_iso3,
          submitter_type: entry.provenance.submitter_type,
        },
      });
      if (!res?.modified) throw new Error(`Submission key already exists: ${entry.submission_id}`);
      return entry;
    },
    async get(bucket, id) {
      const entry = await blobsStore.get(keyOf(bucket, id), { type: "json" });
      return entry === null ? null : entry;
    },
    async list(bucket = "pending") {
      if (!VALID_BUCKETS.has(bucket)) throw new Error(`Invalid submission bucket: ${bucket}`);
      const { blobs } = await blobsStore.list({ prefix: `${bucket}/` });
      const items = [];
      for (const b of blobs || []) {
        const entry = await blobsStore.get(b.key, { type: "json" });
        if (entry !== null) items.push(entry);
      }
      return items.sort((a, b) => String(a.received_at || "").localeCompare(String(b.received_at || "")));
    },
    async transition(id, toBucket, updatedEntry) {
      assertBucketId(toBucket, id);
      await blobsStore.setJSON(keyOf(toBucket, id), updatedEntry);
      await blobsStore.delete(keyOf("pending", id));
      return updatedEntry;
    },
  };
}

export function createFsSubmissionStore(rootDir) {
  const pathOf = (bucket, id) => {
    assertBucketId(bucket, id);
    return join(rootDir, bucket, `${id}.json`);
  };

  return {
    async putPending(entry) {
      const file = pathOf("pending", entry.submission_id);
      mkdirSync(join(rootDir, "pending"), { recursive: true });
      if (existsSync(file)) throw new Error(`Submission key already exists: ${entry.submission_id}`);
      writeFileSync(file, `${JSON.stringify(entry, null, 2)}\n`, "utf8");
      return entry;
    },
    async get(bucket, id) {
      const file = pathOf(bucket, id);
      if (!existsSync(file)) return null;
      return JSON.parse(readFileSync(file, "utf8"));
    },
    async list(bucket = "pending") {
      if (!VALID_BUCKETS.has(bucket)) throw new Error(`Invalid submission bucket: ${bucket}`);
      const dir = join(rootDir, bucket);
      if (!existsSync(dir)) return [];
      return readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")))
        .sort((a, b) => String(a.received_at || "").localeCompare(String(b.received_at || "")));
    },
    async transition(id, toBucket, updatedEntry) {
      assertBucketId(toBucket, id);
      mkdirSync(join(rootDir, toBucket), { recursive: true });
      writeFileSync(pathOf(toBucket, id), `${JSON.stringify(updatedEntry, null, 2)}\n`, "utf8");
      const old = pathOf("pending", id);
      if (existsSync(old)) unlinkSync(old);
      return updatedEntry;
    },
  };
}

export function createMemorySubmissionStore() {
  const buckets = { pending: new Map(), approved: new Map(), rejected: new Map() };
  return {
    async putPending(entry) {
      assertBucketId("pending", entry.submission_id);
      if (buckets.pending.has(entry.submission_id)) throw new Error(`Duplicate submission_id: ${entry.submission_id}`);
      buckets.pending.set(entry.submission_id, structuredClone(entry));
      return entry;
    },
    async get(bucket, id) {
      assertBucketId(bucket, id);
      return buckets[bucket].has(id) ? structuredClone(buckets[bucket].get(id)) : null;
    },
    async list(bucket = "pending") {
      if (!VALID_BUCKETS.has(bucket)) throw new Error(`Invalid submission bucket: ${bucket}`);
      return [...buckets[bucket].values()]
        .map((e) => structuredClone(e))
        .sort((a, b) => String(a.received_at || "").localeCompare(String(b.received_at || "")));
    },
    async transition(id, toBucket, updatedEntry) {
      assertBucketId(toBucket, id);
      buckets[toBucket].set(id, structuredClone(updatedEntry));
      buckets.pending.delete(id);
      return updatedEntry;
    },
  };
}

export { CATEGORIES, COUNTRY_STATUSES, EVIDENCE_GRADES };
