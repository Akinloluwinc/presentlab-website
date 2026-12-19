// Stateless Model Context Protocol (MCP) server for The Access Lag Atlas at /mcp.
// Read-only by default; set ATLAS_SUBMISSIONS_ENABLED=true in Netlify env vars to also expose
// the quarantined `submit_access_lag_candidate` staging tool backed by Netlify Blobs.
import type { Config, Context } from "@netlify/functions";
import { getDeployStore, getStore } from "@netlify/blobs";
import atlasData from "../../src/_data/atlas.json";
import { createAtlasMcpHandler } from "../../src/_atlas/mcp.js";
import { createBlobsSubmissionStore } from "../../src/_atlas/submissions.js";

function openStagingStore(context: Context) {
  const isProd = context.deploy?.context === "production";
  const blobs = isProd
    ? getStore({ name: "atlas-submissions", consistency: "strong" })
    : getDeployStore("atlas-submissions");
  return createBlobsSubmissionStore(blobs);
}

export default async (req: Request, context: Context) => {
  const allowDraft = Netlify.env.get("ATLAS_ALLOW_DRAFT") === "true";
  const bearerToken = Netlify.env.get("ATLAS_MCP_BEARER_TOKEN") ?? "";
  const allowedOrigin = Netlify.env.get("MCP_ALLOWED_ORIGIN") ?? "";
  const submissionsEnabled = Netlify.env.get("ATLAS_SUBMISSIONS_ENABLED") === "true";
  const submissionStore = submissionsEnabled ? openStagingStore(context) : null;

  const handler = createAtlasMcpHandler(atlasData, {
    allowDraft,
    bearerToken,
    allowedOrigin,
    submissionsEnabled,
    submissionStore,
  });
  return handler(req);
};

export const config: Config = {
  path: "/mcp",
  rateLimit: {
    windowSize: 60,
    windowLimit: 60,
    aggregateBy: ["ip"],
  },
};
