// Quarantined staging endpoint for third-party and AI agent Access Lag Atlas submissions.
// Never mutates src/_data/atlas.json. Stores passing candidates in a context-isolated
// Netlify Blobs store for human verification via `npm run atlas:review`.
import type { Config, Context } from "@netlify/functions";
import { getDeployStore, getStore } from "@netlify/blobs";
import atlasData from "../../src/_data/atlas.json";
import { createBlobsSubmissionStore } from "../../src/_atlas/submissions.js";
import { createAtlasSubmissionsHandler } from "../../src/_atlas/submissions-http.js";

function openStagingStore(context: Context) {
  // Isolate Deploy Previews from production staging data (never share a site-wide store with previews).
  const isProd = context.deploy?.context === "production";
  const blobs = isProd
    ? getStore({ name: "atlas-submissions", consistency: "strong" })
    : getDeployStore("atlas-submissions");
  return createBlobsSubmissionStore(blobs);
}

export default async (req: Request, context: Context) => {
  const submissionsEnabled = Netlify.env.get("ATLAS_SUBMISSIONS_ENABLED") === "true";
  const allowDraft = Netlify.env.get("ATLAS_ALLOW_DRAFT") === "true";
  const bearerToken = Netlify.env.get("ATLAS_SUBMISSIONS_BEARER_TOKEN") ?? "";
  const allowedOrigin = Netlify.env.get("ATLAS_ALLOWED_ORIGIN") ?? "";

  const submissionStore = submissionsEnabled ? openStagingStore(context) : null;
  const handler = createAtlasSubmissionsHandler(atlasData, {
    submissionStore,
    submissionsEnabled,
    allowDraft,
    bearerToken,
    allowedOrigin,
  });
  return handler(req);
};

export const config: Config = {
  path: "/api/v1/atlas/submissions",
  rateLimit: {
    windowSize: 180,
    windowLimit: 10,
    aggregateBy: ["ip"],
  },
};
