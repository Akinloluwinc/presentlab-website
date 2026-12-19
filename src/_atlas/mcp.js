// Stateless read-only Model Context Protocol (MCP) server for The Access Lag Atlas.
// Shared between netlify/functions/atlas-mcp.mts and local unit tests.
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { compareCountries, getMethodology, queryRecords, summarizeProduct } from "./engine.js";
import { CATEGORIES, COUNTRY_STATUSES, EVIDENCE_GRADES } from "./schema.js";
import {
  SUBMITTER_TYPES,
  buildSubmissionRecord,
  validateCandidatePayload,
  verifySourceUrl,
} from "./submissions.js";

function verifyBearer(req, expected) {
  if (!expected) return true;
  const match = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const a = Buffer.from(match[1], "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createAtlasMcpServer(
  atlasData,
  { submissionsEnabled = false, submissionStore = null, verifyUrl = verifySourceUrl } = {},
) {
  const server = new McpServer({
    name: "presentlab-access-lag-atlas",
    version: atlasData?.version || "0.1.0-draft",
  });

  server.tool(
    "query_access_lag",
    "Query Present Lab's Access Lag Atlas for how long vaccines, diagnostics and medicines took to reach African countries after first global approval. Read-only. Always report the returned dataset version, citation, and methodology_url.",
    {
      country: z.string().optional().describe("ISO-3 country code (e.g. NGA, GHA) or country name (e.g. Nigeria)"),
      product: z.string().optional().describe("Product slug or partial product name"),
      category: z.enum([...CATEGORIES]).optional().describe("Health product category: vaccine, diagnostic, or medicine"),
      subregion: z.string().optional().describe("African subregion (North Africa, West Africa, Central Africa, East Africa, Southern Africa)"),
      status: z.enum([...COUNTRY_STATUSES]).optional().describe("Country status code (approved, introduced, pending, not_approved, no_public_record)"),
      disease_area: z.string().optional().describe("Disease area filter, e.g. Malaria or Tuberculosis"),
      limit: z.number().int().min(1).max(100).default(25).describe("Maximum records to return (1-100)"),
      offset: z.number().int().min(0).default(0).describe("Pagination offset"),
    },
    async (args) => {
      console.info("[atlas-mcp] tool=query_access_lag", JSON.stringify({ ...args }));
      const result = queryRecords(atlasData, args);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    },
  );

  server.tool(
    "summarize_product",
    "Return continental summary statistics (first approval date, median/IQR/min/max approval and introduction lag in days and months, status counts, fastest and slowest approvals) for one product in The Access Lag Atlas. Read-only.",
    {
      product: z.string().min(1).describe("Product slug (e.g. r21-matrix-m) or product name"),
    },
    async ({ product }) => {
      console.info("[atlas-mcp] tool=summarize_product", JSON.stringify({ product }));
      const result = summarizeProduct(atlasData, product);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    },
  );

  server.tool(
    "compare_countries",
    "Compare 1 to 10 African countries side by side on median approval lag, median introduction lag, tracked product counts, and fastest/slowest products in The Access Lag Atlas. Read-only.",
    {
      countries: z.array(z.string().min(1)).min(1).max(10).describe("List of ISO-3 country codes or country names to compare"),
      category: z.enum([...CATEGORIES]).optional().describe("Optional filter to vaccine, diagnostic, or medicine"),
    },
    async ({ countries, category }) => {
      console.info("[atlas-mcp] tool=compare_countries", JSON.stringify({ countries, category }));
      const result = compareCountries(atlasData, { countries, category });
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    },
  );

  server.tool(
    "get_atlas_methodology",
    "Return exact metric definitions, country status vocabulary, documentary evidence grades, limitations, licence, and citation format for The Access Lag Atlas. Call this before quoting definitions or comparing lags. Read-only.",
    {},
    async () => {
      console.info("[atlas-mcp] tool=get_atlas_methodology");
      const result = getMethodology(atlasData);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    },
  );

  if (submissionsEnabled && submissionStore) {
    server.tool(
      "submit_access_lag_candidate",
      "Submit one candidate product-country record to Present Lab's quarantined human-review staging queue for The Access Lag Atlas. Does NOT modify published data. Requires a live public primary source_url, a verbatim source_quote (15-600 chars), YYYY-MM-DD dates, and licence_confirmed=true (CC-BY-4.0). Never invent URLs or dates.",
      {
        product_slug: z.string().min(1).max(100).describe("Lowercase hyphenated product slug (e.g. r21-matrix-m)"),
        product_name: z.string().min(1).max(200).describe("Canonical health product name"),
        category: z.enum([...CATEGORIES]).describe("vaccine, diagnostic, or medicine"),
        disease_area: z.string().min(1).max(120).describe("Disease or clinical area"),
        first_approval_date: z.string().describe("Earliest global regulatory approval date (YYYY-MM-DD)"),
        first_approval_authority: z.string().min(1).max(160).describe("Authority granting first global approval"),
        who_pq_date: z.string().nullable().optional().describe("WHO PQ/EUL date (YYYY-MM-DD) or null"),
        country_iso3: z.string().length(3).describe("3-letter African ISO 3166-1 alpha-3 code (e.g. NGA, GHA, KEN)"),
        country_status: z.enum([...COUNTRY_STATUSES]).describe("approved, introduced, pending, not_approved, or no_public_record"),
        country_approval_date: z.string().nullable().optional().describe("National regulatory approval date (YYYY-MM-DD) or null"),
        country_introduction_date: z.string().nullable().optional().describe("National introduction date (YYYY-MM-DD) or null"),
        source_url: z.string().url().max(2048).describe("Live public primary source URL (NRA register, MoH, WHO, Gavi, peer-reviewed paper)"),
        source_quote: z.string().min(15).max(600).describe("Short verbatim excerpt from source_url supporting the date or status"),
        evidence_grade: z.enum([...EVIDENCE_GRADES]).describe("verified_regulatory, official_ministry_or_who, secondary_report, or unverified"),
        submitter_type: z.enum([...SUBMITTER_TYPES]).default("ai_agent").describe("human or ai_agent"),
        submitter_name: z.string().min(2).max(120).describe("Researcher/organisation name or AI agent identifier"),
        submitter_contact: z.string().max(200).optional().describe("Optional private contact email or URL for verification follow-up"),
        notes: z.string().max(1000).optional().describe("Optional contextual notes or caveats"),
        licence_confirmed: z.boolean().describe("Must be true to confirm factual public data cleared for CC-BY-4.0 publication"),
      },
      async (args) => {
        console.info(
          "[atlas-mcp] tool=submit_access_lag_candidate",
          JSON.stringify({ product: args.product_slug, country: args.country_iso3, submitter_type: args.submitter_type }),
        );
        const validation = validateCandidatePayload(args, atlasData);
        if (!validation.ok) {
          return {
            isError: true,
            content: [{ type: "text", text: JSON.stringify({ error: "validation_failed", errors: validation.errors, warnings: validation.warnings }) }],
          };
        }
        if (validation.classification.kind === "duplicate") {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  error: "duplicate_record",
                  message: `An identical record already exists for (${validation.record.product_slug}, ${validation.record.country_iso3}).`,
                }),
              },
            ],
          };
        }
        const urlCheck = await verifyUrl(validation.record.source_url);
        if (urlCheck.hard_reject) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  error: "unverifiable_source_url",
                  message: urlCheck.reason || "Submitted source_url could not be verified.",
                  url_check: urlCheck,
                }),
              },
            ],
          };
        }
        const entry = buildSubmissionRecord({
          record: validation.record,
          provenance: validation.provenance,
          classification: validation.classification,
          urlCheck,
          channel: "mcp",
        });
        await submissionStore.putPending(entry);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                submission_id: entry.submission_id,
                status: entry.status,
                classification: entry.classification,
                warnings: validation.warnings,
                url_check: entry.url_check,
                next_steps:
                  "Candidate quarantined for human review. A Present Lab reviewer will verify the cited primary source before any record enters the published dataset.",
              }),
            },
          ],
        };
      },
    );
  }

  return server;
}

export function createAtlasMcpHandler(
  atlasData,
  {
    allowDraft = false,
    bearerToken = "",
    allowedOrigin = "",
    submissionsEnabled = false,
    submissionStore = null,
    verifyUrl = verifySourceUrl,
  } = {},
) {
  const corsHeaders = allowedOrigin
    ? {
        "Access-Control-Allow-Origin": allowedOrigin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id",
      }
    : null;

  return async function handleAtlasMcp(req) {
    if (corsHeaders && req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (!atlasData?.published && !allowDraft) {
      return new Response(
        JSON.stringify({ error: "atlas_not_published", message: "The Access Lag Atlas MCP endpoint is not yet published." }),
        {
          status: 404,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex, nofollow",
            "X-Content-Type-Options": "nosniff",
            ...(corsHeaders || {}),
          },
        },
      );
    }

    if (!verifyBearer(req, bearerToken)) {
      return new Response("Unauthorized", {
        status: 401,
        headers: {
          "WWW-Authenticate": "Bearer",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          ...(corsHeaders || {}),
        },
      });
    }

    // Stateless JSON server: reject non-POST methods so GET never opens a hanging SSE stream.
    if (req.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405,
        headers: {
          Allow: corsHeaders ? "POST, OPTIONS" : "POST",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          ...(corsHeaders || {}),
        },
      });
    }

    const server = createAtlasMcpServer(atlasData, { submissionsEnabled, submissionStore, verifyUrl });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    await server.connect(transport);
    const response = await transport.handleRequest(req);
    const headers = new Headers(response.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Signal", "search=yes, ai-input=yes, ai-train=yes");
    if (!atlasData.published) headers.set("X-Robots-Tag", "noindex, nofollow");
    if (corsHeaders) {
      for (const [k, v] of Object.entries(corsHeaders)) headers.set(k, v);
    }
    return new Response(response.body, { status: response.status, headers });
  };
}
