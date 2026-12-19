// Web-standard HTTP handler for GET /api/v1/atlas.
// Shared between netlify/functions/atlas-api.mts and local unit tests.
import { deriveAtlasView, getMethodology, queryRecords } from "./engine.js";
import { CATEGORIES, COUNTRY_STATUSES } from "./schema.js";

const BASE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Content-Signal": "search=yes, ai-input=yes, ai-train=yes",
  Link: '<https://presentlab.org/atlas/>; rel="canonical", <https://presentlab.org/atlas/methodology/>; rel="describedby"',
};

function jsonResponse(body, status, extraHeaders = {}, headOnly = false) {
  const payload = JSON.stringify(body);
  return new Response(headOnly ? null : payload, {
    status,
    headers: {
      ...BASE_HEADERS,
      ...extraHeaders,
    },
  });
}

function parseIntParam(raw, fallback, min, max, name) {
  if (raw === null || raw === "") return { value: fallback };
  if (!/^\d+$/.test(raw)) return { error: `Query parameter "${name}" must be an integer between ${min} and ${max}.` };
  const parsed = Number.parseInt(raw, 10);
  if (parsed < min || parsed > max) {
    return { error: `Query parameter "${name}" must be between ${min} and ${max}.` };
  }
  return { value: parsed };
}

export function createAtlasApiHandler(atlasData, { allowDraft = false } = {}) {
  return async function handleAtlasApi(req) {
    if (!atlasData?.published && !allowDraft) {
      return jsonResponse(
        { error: "atlas_not_published", message: "The Access Lag Atlas is not yet published." },
        404,
        { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
        req.method === "HEAD",
      );
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return jsonResponse(
        { error: "method_not_allowed", message: "Use GET or HEAD." },
        405,
        { Allow: "GET, HEAD", "Cache-Control": "no-store" },
      );
    }

    const headOnly = req.method === "HEAD";
    const cacheHeaders = {
      "Cache-Control": atlasData.published ? "public, max-age=300" : "no-store",
      ...(atlasData.published ? {} : { "X-Robots-Tag": "noindex, nofollow" }),
    };

    const url = new URL(req.url);
    const view = url.searchParams.get("view");

    if (view === "methodology") {
      return jsonResponse(getMethodology(atlasData), 200, cacheHeaders, headOnly);
    }

    if (view === "summary") {
      const derived = deriveAtlasView(atlasData);
      return jsonResponse(
        {
          ...derived.meta,
          overview: derived.overview,
          products: derived.products.map(({ records: _r, ...summary }) => summary),
          countries: derived.countries.map(({ records: _r, ...summary }) => summary),
        },
        200,
        cacheHeaders,
        headOnly,
      );
    }

    if (view && view !== "records") {
      return jsonResponse(
        { error: "invalid_view", message: 'Parameter "view" must be "records", "summary", or "methodology".' },
        400,
        { "Cache-Control": "no-store" },
        headOnly,
      );
    }

    const category = url.searchParams.get("category") || undefined;
    if (category && !CATEGORIES.includes(category)) {
      return jsonResponse(
        { error: "invalid_category", message: `Parameter "category" must be one of: ${CATEGORIES.join(", ")}.` },
        400,
        { "Cache-Control": "no-store" },
        headOnly,
      );
    }

    const status = url.searchParams.get("status") || undefined;
    if (status && !COUNTRY_STATUSES.includes(status)) {
      return jsonResponse(
        { error: "invalid_status", message: `Parameter "status" must be one of: ${COUNTRY_STATUSES.join(", ")}.` },
        400,
        { "Cache-Control": "no-store" },
        headOnly,
      );
    }

    const limitParsed = parseIntParam(url.searchParams.get("limit"), 25, 1, 200, "limit");
    if (limitParsed.error) {
      return jsonResponse({ error: "invalid_limit", message: limitParsed.error }, 400, { "Cache-Control": "no-store" }, headOnly);
    }
    const offsetParsed = parseIntParam(url.searchParams.get("offset"), 0, 0, 100_000, "offset");
    if (offsetParsed.error) {
      return jsonResponse({ error: "invalid_offset", message: offsetParsed.error }, 400, { "Cache-Control": "no-store" }, headOnly);
    }

    const result = queryRecords(atlasData, {
      country: url.searchParams.get("country") || undefined,
      product: url.searchParams.get("product") || undefined,
      category,
      subregion: url.searchParams.get("subregion") || undefined,
      status,
      disease_area: url.searchParams.get("disease_area") || undefined,
      limit: limitParsed.value,
      offset: offsetParsed.value,
    });

    return jsonResponse(result, 200, cacheHeaders, headOnly);
  };
}
