// How search engines and AI assistants are told about SIMEX the software (schema.org; see
// src/_seo/structured-data.js). Kept here rather than in front matter so saving or publishing the
// note from /admin/ never drops it.
export default {
  software: {
    name: "SIMEX",
    category: "Simulation exercise platform",
    languages: ["en", "fr"],
    help: "https://simex.presentlab.org/help",
    features: [
      "WHO Simulation Exercise Manual and ECDC exercise design workflow",
      "Seven synthetic scenario templates and six 30-minute coordination exercises",
      "Branching decision paths and automated pre-build design verification",
      "SOP drill and stress-test builder with side-by-side repeat comparison",
      "Live facilitator console, room projector view, scribe screen and paper fallback kit",
      "No-account participant and evaluator links with after-action report drafting",
      "Cryptographically signed, browser-verifiable exercise records",
      "English (UK/US) and French interface and guides",
      "Optional AI assistance that can be switched off per session or workspace",
    ],
  },
};
