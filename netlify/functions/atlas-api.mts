// Filtered read-only JSON API for The Access Lag Atlas at /api/v1/atlas.
// Static JSON import ensures the dataset is bundled with the function (no runtime fs.readFile).
import type { Config, Context } from "@netlify/functions";
import atlasData from "../../src/_data/atlas.json";
import { createAtlasApiHandler } from "../../src/_atlas/http.js";

export default async (req: Request, _context: Context) => {
  const allowDraft = Netlify.env.get("ATLAS_ALLOW_DRAFT") === "true";
  const handler = createAtlasApiHandler(atlasData, { allowDraft });
  return handler(req);
};

export const config: Config = {
  path: "/api/v1/atlas",
  method: ["GET", "HEAD"],
  rateLimit: {
    windowSize: 60,
    windowLimit: 60,
    aggregateBy: ["ip"],
  },
};
