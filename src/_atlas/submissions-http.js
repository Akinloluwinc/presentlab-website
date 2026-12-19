// Web-standard HTTP handler for POST /api/v1/atlas/submissions.
// Quarantines schema-validated, source-checked candidate records for human review.
// Never mutates src/_data/atlas.json and never publicly lists submitted entries.
import { timingSafeEqual } from "node:crypto";
import { buildSubmissionRecord, validateCandidatePayload, verifySourceUrl } from "./submissions.js";

const MAX_BODY_BYTES = 16_384;

function verifyBearer(req, expected) {
  if (!expected) return true;
  const match = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const a = Buffer.from(match[1], "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function jsonRes(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      ...extraHeaders,
    },
  });
}

export function createAtlasSubmissionsHandler(
  atlasData,
  {
    submissionStore,
    submissionsEnabled = false,
    allowDraft = false,
    bearerToken = "",
    allowedOrigin = "",
    verifyUrl = verifySourceUrl,
  } = {},
) {
  const corsHeaders = allowedOrigin
    ? {
        "Access-Control-Allow-Origin": allowedOrigin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
      }
    : {};

  return async function handleAtlasSubmissions(req) {
    if (allowedOrigin && req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (!submissionsEnabled || (!atlasData?.published && !allowDraft)) {
      return jsonRes(
        {
          error: "submissions_unavailable",
          message:
            "Automated submissions for The Access Lag Atlas are not currently enabled. See https://presentlab.org/atlas/contribute/ or write to info@presentlab.org.",
        },
        404,
        corsHeaders,
      );
    }

    if (!submissionStore) {
      return jsonRes(
        { error: "staging_unconfigured", message: "Submission staging store is not configured." },
        503,
        corsHeaders,
      );
    }

    if (!verifyBearer(req, bearerToken)) {
      return jsonRes(
        { error: "unauthorized", message: "A valid Bearer token is required." },
        401,
        { "WWW-Authenticate": "Bearer", ...corsHeaders },
      );
    }

    if (req.method !== "POST") {
      return jsonRes(
        { error: "method_not_allowed", message: "Submit candidate records with POST application/json." },
        405,
        { Allow: allowedOrigin ? "POST, OPTIONS" : "POST", ...corsHeaders },
      );
    }

    const contentType = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json") {
      return jsonRes(
        { error: "unsupported_media_type", message: "Send Content-Type: application/json." },
        415,
        corsHeaders,
      );
    }

    let rawText;
    try {
      rawText = await req.text();
    } catch {
      return jsonRes({ error: "invalid_body", message: "Could not read request body." }, 400, corsHeaders);
    }
    if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
      return jsonRes(
        { error: "payload_too_large", message: `Submission exceeds ${MAX_BODY_BYTES} byte limit.` },
        413,
        corsHeaders,
      );
    }

    let payload;
    try {
      payload = JSON.parse(rawText);
    } catch {
      return jsonRes({ error: "invalid_json", message: "Request body must be valid JSON." }, 400, corsHeaders);
    }

    const validation = validateCandidatePayload(payload, atlasData);
    if (!validation.ok) {
      return jsonRes(
        {
          error: "validation_failed",
          message: "Submission did not pass Access Lag Atlas schema checks.",
          errors: validation.errors,
          warnings: validation.warnings,
          contribute_url: "https://presentlab.org/atlas/contribute/",
        },
        400,
        corsHeaders,
      );
    }

    if (validation.classification.kind === "duplicate") {
      return jsonRes(
        {
          error: "duplicate_record",
          message: `An identical record already exists for (${validation.record.product_slug}, ${validation.record.country_iso3}).`,
        },
        409,
        corsHeaders,
      );
    }

    const urlCheck = await verifyUrl(validation.record.source_url);
    if (urlCheck.hard_reject) {
      return jsonRes(
        {
          error: "unverifiable_source_url",
          message: urlCheck.reason || "Submitted source_url could not be verified.",
          url_check: urlCheck,
        },
        422,
        corsHeaders,
      );
    }

    const entry = buildSubmissionRecord({
      record: validation.record,
      provenance: validation.provenance,
      classification: validation.classification,
      urlCheck,
      channel: "api",
    });

    await submissionStore.putPending(entry);
    console.info(
      "[atlas-submissions] queued",
      JSON.stringify({
        submission_id: entry.submission_id,
        kind: entry.classification.kind,
        product: entry.record.product_slug,
        country: entry.record.country_iso3,
        submitter_type: entry.provenance.submitter_type,
      }),
    );

    return jsonRes(
      {
        submission_id: entry.submission_id,
        status: entry.status,
        classification: entry.classification,
        warnings: validation.warnings,
        url_check: entry.url_check,
        next_steps:
          "Candidate quarantined for human review. A Present Lab reviewer will verify the cited primary source before any record enters the published dataset.",
        contribute_url: "https://presentlab.org/atlas/contribute/",
      },
      202,
      corsHeaders,
    );
  };
}
