// Facts used across the site. Change them here and every page follows.
export default {
  name: "Present Lab",
  alternateName: "PresentLab",
  url: "https://presentlab.org",
  tagline: "Building a world that works today for more of us.",
  email: "info@presentlab.org",
  phone: "+234 818 332 7178",
  phoneHref: "tel:+2348183327178",
  location: "Abuja, Nigeria",
  legal: "Registered health research and social-justice consulting institution.",
  year: new Date().getUTCFullYear(),

  // The plain sentence that search engines and AI assistants quote about Present Lab: the home
  // page's description, the summary at the top of /llms.txt and the description in every page's
  // schema.org data. Keep it factual: who, where, with whom, on what.
  description:
    "Present Lab is an evidence-led design studio in Abuja, Nigeria, working with governments, multilateral bodies, foundations and civil society on health security, AI and digital transformation, social and economic justice, and philanthropy.",

  // The five-step method described on /about/, reused in /llms-full.txt and per-page Markdown mirrors.
  method: {
    summary:
      "We understand what is in place and which gaps matter most, design fixes sized to the institution that has to run them, test them before anything is relied on, embed procedures, training and ownership inside the institution, and review on a set date, measuring only what the evidence can support.",
    note: "We take the five steps in order, and each one leaves the institution with something it keeps.",
  },

  // Where Present Lab is, as written in every page's schema.org data. City only, no street.
  address: { locality: "Abuja", region: "Federal Capital Territory", country: "NG" },

  // Geographic scope and working languages, used in schema.org data and plain-text guides.
  areaServed: ["Nigeria", "West Africa", "Africa"],
  languages: ["en", "fr"],

  // What Present Lab works on, in the words of the practice pages: schema.org's "knowsAbout",
  // which helps search engines and AI assistants match Present Lab to questions on these subjects.
  topics: [
    "Health security",
    "Health emergency preparedness",
    "Points of entry (airports, seaports and land crossings)",
    "International Health Regulations (2005)",
    "WHO Pandemic Agreement",
    "Biosecurity",
    "Simulation exercises",
    "Artificial intelligence in public institutions",
    "Institutional AI orchestration",
    "Digital transformation",
    "Human-centred service design",
    "Locally led development",
    "Localisation and shifting power",
    "Inclusive facilitation",
    "Philanthropy advisory",
    "Human rights philanthropy",
    "Trust-based philanthropy",
    "Market research for diagnostics and other health products",
  ],

  // Present Lab's own pages on other sites, as full addresses: its LinkedIn page, YouTube
  // channel, Wikidata item and so on. Every page's schema.org data lists them as the same
  // organisation ("sameAs"), which tells search engines and AI assistants that they and this
  // site are one Present Lab, and not another organisation with a similar name.
  profiles: [
    "https://www.linkedin.com/company/106882253/",
    "https://www.youtube.com/@PresentLabOrg",
  ],

  // True everywhere except the live site (Netlify sets CONTEXT=production for presentlab.org).
  // Deploy previews use it to show what a page will look like before every link is in place.
  preview: process.env.CONTEXT !== "production",

  // Seasonal: the advent doors at the top of the footer. Off since Christmas 2026, so no page
  // carries them. To bring them back next December, set `on: true` and move `year` and `until` on
  // a year: browsers then show them from 1 December to `until` (Abuja time). One word sits behind
  // each door, 1 to 24.
  advent: {
    on: false,
    year: 2026,
    until: "2027-01-06",
    words: [
      "Rest", "Chin chin", "Thanks", "Zobo", "Light", "Jollof", "Kindness", "Harmattan",
      "Carols", "Puff-puff", "Patience", "Family", "Laughter", "Small chops", "Quiet", "Friends",
      "Generosity", "Suya", "Home", "Stories", "Calm", "Welcome", "Peace", "Happy Christmas",
    ],
  },

  // One line under the headline on /about/ (not shown on the one-screen home page), linking to a note. Delete this block to remove it.
  announcement: {
    lead: "SIMEX is",
    del: "coming soon",
    ins: "open for testing",
    url: "/notes/simex/",
    link: "Read about SIMEX",
  },

  nav: [
    { label: "Practices", url: "/#practices", section: "practices" },
    { label: "About", url: "/about/", section: "about" },
    { label: "Notes", url: "/notes/", section: "notes" },
    { label: "Contact", url: "/about/#contact" },
  ],

  // The four practices: names and addresses. Each page's words live in src/practices/.
  practices: [
    {
      slug: "ai-digital",
      name: "AI and Digital Transformation",
      shortName: "AI and digital",
      url: "/ai-digital/",
    },
    {
      slug: "health-security",
      name: "Health Security",
      shortName: "Health security",
      url: "/health-security/",
    },
    {
      slug: "social-economic-justice",
      name: "Social and Economic Justice",
      shortName: "Social and economic justice",
      url: "/social-economic-justice/",
    },
    {
      slug: "philanthropy",
      name: "Philanthropy Advisory",
      shortName: "Philanthropy",
      url: "/philanthropy/",
    },
  ],

  // Kinds of note. Keys match the "type" field the editor writes into each note.
  // "description" is the short line printed on each list page's social card. "searchDescription" is
  // the fuller sentence search engines quote for that page: keep it between 100 and 160 characters,
  // because Bing reports shorter ones as too short.
  typeList: [
    {
      key: "event",
      label: "Event",
      plural: "Events",
      path: "events",
      description: "Gatherings hosted by Present Lab in Abuja and online, coming up and in the archive.",
      searchDescription:
        "Gatherings hosted by Present Lab in Abuja and online, including our AI Evenings: the ones coming up, and an archive of those already held.",
    },
    {
      key: "method",
      label: "Method",
      plural: "Methods",
      path: "methods",
      description: "Diagnostic tools, simulation platforms and working methods developed by Present Lab.",
      searchDescription:
        "Diagnostic tools, simulation platforms and working methods developed by Present Lab, including SIMEX and a rapid preparedness diagnostic for airports.",
    },
    {
      key: "publication",
      label: "Publication",
      plural: "Publications",
      path: "publications",
      description: "Research papers, reports and co-design toolkits published by Present Lab.",
      searchDescription:
        "Research papers, reports and co-design toolkits published by Present Lab, on subjects including locally led development, power in philanthropy and AI.",
    },
  ],
};
