// Facts used across the site. Change them here and every page follows.
export default {
  name: "Present Lab",
  url: "https://presentlab.org",
  tagline: "Building a world that works today for more of us.",
  email: "info@presentlab.org",
  phone: "+234 818 332 7178",
  phoneHref: "tel:+2348183327178",
  location: "Abuja, Nigeria",
  legal: "Registered health research and social-justice consulting institution.",
  year: new Date().getUTCFullYear(),

  // True everywhere except the live site (Netlify sets CONTEXT=production for presentlab.org).
  // Deploy previews use it to show what a page will look like before every link is in place.
  preview: process.env.CONTEXT !== "production",

  // Seasonal: the advent doors at the top of the footer, on every page. Browsers show them from
  // 1 December to `until` (Abuja time); outside those dates they stay hidden. Set `on: false`, or
  // delete this block, to take them off the site. One word sits behind each door, 1 to 24.
  advent: {
    on: true,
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
      name: "Health Security and Biosecurity",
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
  typeList: [
    {
      key: "event",
      label: "Event",
      plural: "Events",
      path: "events",
      description: "Gatherings hosted by Present Lab in Abuja and online, coming up and in the archive.",
    },
    {
      key: "method",
      label: "Method",
      plural: "Methods",
      path: "methods",
      description: "Diagnostic tools, simulation platforms and working methods developed by Present Lab.",
    },
    {
      key: "publication",
      label: "Publication",
      plural: "Publications",
      path: "publications",
      description: "Research papers, reports and co-design toolkits published by Present Lab.",
    },
  ],
};
