// Stateless read-only Model Context Protocol (MCP) server for The Access Lag Atlas at /mcp.
// Set ATLAS_ALLOW_DRAFT=true (and optionally ATLAS_MCP_BEARER_TOKEN) in Netlify env vars to
// test privately before setting published: true in src/_data/atlas.json.
import type { Config, Context } from "@netlify/functions";
import atlasData from "../../src/_data/atlas.json";
import { createAtlasMcpHandler } from "../../src/_atlas/mcp.js";

export default async (req: Request, _context: Context) => {
  const allowDraft = Netlify.env.get("ATLAS_ALLOW_DRAFT") === "true";
  const bearerToken = Netlify.env.get("ATLAS_MCP_BEARER_TOKEN") ?? "";
  const allowedOrigin = Netlify.env.get("MCP_ALLOWED_ORIGIN") ?? "";
  const handler = createAtlasMcpHandler(atlasData, { allowDraft, bearerToken, allowedOrigin });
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
