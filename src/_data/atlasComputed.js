// Precomputes derived continental, product, country, and methodology views from src/_data/atlas.json
// once per Eleventy build so every Atlas template, Markdown mirror, and llms.txt reads the same numbers.
import { readFileSync } from "node:fs";
import { deriveAtlasView, getMethodology } from "../_atlas/engine.js";

const atlas = JSON.parse(readFileSync(new URL("./atlas.json", import.meta.url), "utf8"));

export default {
  ...deriveAtlasView(atlas),
  methodology: getMethodology(atlas),
};
