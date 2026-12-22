// Generates clean per-page Markdown mirrors (.md) in _site/ at build time from the same
// templates and data that produce the HTML pages. Used both directly (via <link rel="alternate"
// type="text/markdown"> and /llms.txt) and transparently by netlify/edge-functions/markdown-negotiation.js
// when an AI agent requests a page with `Accept: text/markdown`.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const dateFmt = (opts) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts });
const fullDate = dateFmt({ day: "numeric", month: "long", year: "numeric" });
const weekday = dateFmt({ weekday: "long" });
const monthYear = dateFmt({ month: "long", year: "numeric" });

const abs = (path, baseUrl) => {
  if (!path) return "";
  if (/^https?:\/\/|^mailto:|^tel:/i.test(path)) return path;
  return new URL(path, baseUrl).href;
};

const tableCell = (value) => String(value || "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

// Maps a canonical page URL to its sibling .md path ("/" -> "/index.md", "/notes/simex/" -> "/notes/simex.md").
// Returns "" for error pages and non-HTML files that should not have Markdown mirrors.
export function markdownUrlFor(pageUrl) {
  if (!pageUrl || pageUrl === "/404.html") return "";
  const clean = String(pageUrl).replace(/\/+$/, "");
  if (clean === "") return "/index.md";
  const last = clean.split("/").pop() || "";
  if (last.includes(".")) return "";
  return `${clean}.md`;
}

// Normalises raw Markdown for plain-text/agent output: strips inline HTML elements (preserving
// angle-bracket autolinks like <https://...>), optionally shifts heading depth, and resolves
// site-relative links to absolute URLs.
export function cleanMarkdown(markdown, siteUrl, depth = 0) {
  let text = String(markdown || "")
    .trim()
    .replace(/<\/?[a-z][a-z0-9-]*(?:\s+[^>]*)?>/gi, "")
    .replace(/\]\(\/(?!\/)/g, `](${siteUrl}/`);
  if (depth > 0) {
    text = text.replace(/^(#{1,4}) /gm, (_, hashes) => `${"#".repeat(Math.min(6, hashes.length + depth))} `);
  }
  return text;
}

function formatWorkTable(items, site, includePractice = true) {
  if (!items.length) return "";
  const header = includePractice ? "| Where | Work | With | Practice |" : "| Where | Work | With |";
  const sep = includePractice ? "| --- | --- | --- | --- |" : "| --- | --- | --- |";
  const rows = items.map((item) => {
    const workText = item.year ? `${item.work} (${item.year})` : item.work;
    const prac = site.practices.find((p) => p.slug === item.practice);
    if (includePractice) {
      const pracCell = prac ? `[${prac.name}](${abs(prac.url, site.url)})` : "";
      return `| ${tableCell(item.where)} | ${tableCell(workText)} | ${tableCell(item.with)} | ${pracCell} |`;
    }
    return `| ${tableCell(item.where)} | ${tableCell(workText)} | ${tableCell(item.with)} |`;
  });
  return [
    header,
    sep,
    ...rows,
    "",
    "Findings and procedures belong to the institutions we support. We publish them only with their agreement.",
  ].join("\n");
}

function formatExtraFact(item, siteUrl) {
  let value = "";
  if (item.file) {
    value = `[${item.linkText || "Download the PDF"}](${abs(item.file, siteUrl)})`;
  } else if (item.href) {
    value = `[${item.linkText || item.href}](${abs(item.href, siteUrl)})`;
    if (item.meta) value += ` (${item.meta})`;
  } else if (item.text) {
    value = item.text;
  }
  if (!value) return "";
  return `- **${item.label}:** ${value}${item.note ? ` — ${item.note}` : ""}`;
}

function noteSummaryLine(note, site) {
  const d = note.data;
  const kind = site.typeList.find((t) => t.key === d.type)?.label || d.type;
  const when = d.type === "event" ? fullDate.format(note.date) : monthYear.format(note.date);
  const next = d.nextEvening ? ` Next: ${d.nextEvening.when} (${d.nextEvening.date}).` : "";
  const meta = d.type === "publication" && d.authors ? ` Authors: ${d.authors}.` : "";
  return `- [${d.title}](${abs(note.url, site.url)}) (${kind}, ${when}): ${d.dek}${next}${meta}`;
}

function renderHome({ site, practices, products }) {
  const lines = [
    `# ${site.name}`,
    "",
    `Canonical URL: ${site.url}/`,
    "",
    `> ${site.description}`,
    "",
    `${site.tagline} ${site.legal} Based in ${site.location}; working across ${(site.areaServed || []).join(", ")}.`,
    "",
    "## Practices",
    "",
    ...practices.map((item) => {
      const p = item.data;
      return `- **[${p.info.name}](${abs(item.url, site.url)})** (${p.ins}, not ${String(p.del || "").toLowerCase()}): ${p.blurb}`;
    }),
    "",
    "## From the lab",
    "",
    ...(products || []).map((item) => {
      if (item.soon) return `- **${item.name}** (coming soon)${item.line ? `: ${item.line}` : ""}`;
      const status = item.status ? `, ${item.status.toLowerCase()}` : "";
      return `- **[${item.name}](${abs(item.url, site.url)})** (${item.kind}${status}): ${item.line}`;
    }),
    "",
    "## More",
    "",
    `- [About Present Lab](${site.url}/about/) — five-step method, selected work register and contact`,
    `- [Notes](${site.url}/notes/) — events, methods and publications`,
    `- [Guide for AI assistants](${site.url}/llms.txt)`,
    `- [Full site in plain text](${site.url}/llms-full.txt)`,
    `- Contact: ${site.email} · ${site.phone}`,
  ];
  return `${lines.join("\n")}\n`;
}

function selectFeaturedNotes(notes) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const upcoming = (note) => note.data.type === "event" && note.date >= today;
  const latest = (type) => notes.find((n) => n.data.type === type);
  const next = notes.filter(upcoming).sort((a, b) => a.date - b.date)[0];
  const picks = [next || latest("event"), latest("method"), latest("publication")].filter(Boolean);
  for (const note of notes) if (picks.length < 3 && !picks.includes(note)) picks.push(note);
  return picks.sort((a, b) => upcoming(b) - upcoming(a) || b.date - a.date);
}

function renderAbout({ site, notes, work }) {
  const selectedWork = (work?.items || []).filter((w) => w && w.home);
  const recentNotes = selectFeaturedNotes(notes || []);
  const lines = [
    `# About — ${site.name}`,
    "",
    `Canonical URL: ${site.url}/about/`,
    "",
    `> ${site.description}`,
    "",
    `${site.tagline} We work with governments, multilateral bodies, foundations and civil society on the part that comes after the commitment: making it work in practice.`,
    "",
    "## One method",
    "",
    site.method.summary,
    "",
    site.method.note,
  ];

  if (selectedWork.length) {
    lines.push("", "## Where we’ve worked", "", formatWorkTable(selectedWork, site, true));
  }

  if (recentNotes.length) {
    lines.push("", "## Notes", "", ...recentNotes.map((n) => noteSummaryLine(n, site)), "", `[All notes](${site.url}/notes/)`);
  }

  lines.push(
    "",
    "## Contact",
    "",
    `- Write: ${site.email}`,
    `- Call: ${site.phone}`,
    `- Visit: ${site.location}`,
    ...(site.profiles?.length ? [`- Elsewhere: ${site.profiles.join(", ")}`] : []),
  );
  return `${lines.join("\n")}\n`;
}

function renderPractice(item, { site, notes, work }) {
  const d = item.data;
  const info = d.info;
  const slug = item.fileSlug;
  const practiceWork = (work?.items || []).filter((w) => w && w.practice === slug);
  const filedNotes = (notes || []).filter((n) => n.data.practice === slug);
  const body = cleanMarkdown(item.rawInput, site.url, 0);

  const lines = [
    `# ${info.name} — ${site.name}`,
    "",
    `Canonical URL: ${abs(item.url, site.url)}`,
    "",
    `> ${d.ins}, not ${String(d.del || "").toLowerCase()}. ${d.lead}`,
    "",
    d.blurb,
  ];

  if (d.focus?.length) {
    lines.push("", "## What we focus on", "", ...d.focus.map((area) => `- **${area.title}:** ${area.text}`));
  }

  if (body) lines.push("", body);

  if (practiceWork.length) {
    lines.push("", "## Where we’ve worked", "", formatWorkTable(practiceWork, site, false));
  }

  if (filedNotes.length) {
    lines.push("", "## Notes", "", ...filedNotes.map((n) => noteSummaryLine(n, site)));
  }

  lines.push("", "## Contact", "", `To discuss work in ${info.name}, write to ${site.email}.`);
  return `${lines.join("\n")}\n`;
}

function renderNotesIndex({ site, notes, kind }) {
  const filtered = kind ? notes.filter((n) => n.data.type === kind.key) : notes;
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const todayIso = today.toISOString().slice(0, 10);

  const upcoming = filtered.filter(
    (n) =>
      n.data.type === "event" &&
      (n.date >= today || (n.data.nextEvening?.date && n.data.nextEvening.date >= todayIso)),
  );
  const years = new Map();
  for (const note of filtered) {
    const year = note.date.getUTCFullYear();
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(note);
  }

  const canonical = kind ? `${site.url}/notes/${kind.path}/` : `${site.url}/notes/`;
  const heading = kind ? `Notes: ${kind.plural} — ${site.name}` : `Notes — ${site.name}`;
  const lead = kind
    ? kind.description
    : "Dated notes from the studio: the events we host, the methods we are developing, and what we publish.";

  const lines = [`# ${heading}`, "", `Canonical URL: ${canonical}`, "", `> ${lead}`];

  if (upcoming.length) {
    lines.push("", "## Coming up", "", ...upcoming.map((n) => noteSummaryLine(n, site)));
  }

  for (const [year, items] of years) {
    lines.push("", `## ${year}`, "", ...items.map((n) => noteSummaryLine(n, site)));
  }

  lines.push("", `Atom feed: ${site.url}/notes/feed.xml`);
  return `${lines.join("\n")}\n`;
}

function renderNote(note, { site }) {
  const d = note.data;
  const kind = site.typeList.find((t) => t.key === d.type)?.label || d.type;
  const practice = site.practices.find((p) => p.slug === d.practice);
  const publishedFilms = (d.films || []).filter((f) => f && f.poster && (f.video || f.url));

  const facts = [`- **Type:** ${kind}`];
  if (d.type === "event") {
    facts.push(`- **Date:** ${weekday.format(note.date)} ${fullDate.format(note.date)}${d.time ? ` (${d.time})` : ""}`);
    if (d.nextEvening) {
      facts.push(
        `- **Next evening:** ${d.nextEvening.when} (${d.nextEvening.date})${d.nextEvening.time ? `, ${d.nextEvening.time}` : ""}${d.nextEvening.note ? ` — ${d.nextEvening.note}` : ""}`,
      );
    }
    if (d.place) facts.push(`- **Where:** ${d.place}`);
    if (d.capacity) facts.push(`- **Places:** ${d.capacity}`);
    if (d.cost) facts.push(`- **Cost:** ${d.cost}`);
    if (d.hosts) facts.push(`- **Hosts:** ${d.hosts}`);
    if (d.reserve && !d.held) facts.push(`- **Reserve:** ${d.reserve}`);
  } else {
    facts.push(`- **Published:** ${monthYear.format(note.date)}`);
    if (d.version) facts.push(`- **Version:** ${d.version}`);
    if (d.authors) facts.push(`- **Authors:** ${d.authors}`);
    if (d.commissioned_by) facts.push(`- **Commissioned by:** ${d.commissioned_by}`);
    if (d.app) facts.push(`- **Runs at:** ${d.app}`);
    if (d.demo) facts.push(`- **Synthetic demo:** ${d.demo}`);
    if (d.file) facts.push(`- **PDF:** ${abs(d.file, site.url)}`);
    if (d.link) facts.push(`- **Read online:** ${d.link}`);
  }
  if (practice) facts.push(`- **Practice:** [${practice.name}](${abs(practice.url, site.url)})`);
  for (const item of d.extraFacts || []) {
    const line = formatExtraFact(item, site.url);
    if (line) facts.push(line);
  }

  const body = cleanMarkdown(note.rawInput, site.url, 0);
  const lines = [
    `# ${d.title}`,
    "",
    `Canonical URL: ${abs(note.url, site.url)}`,
    "",
    `> ${d.dek}`,
    "",
    ...facts,
  ];

  if (body) lines.push("", body);

  if (publishedFilms.length) {
    lines.push(
      "",
      "## Films",
      "",
      ...publishedFilms.map((f) => {
        const src = f.video ? abs(f.video, site.url) : f.url;
        return `- **${f.title}** (${f.length}${f.lang === "fr" ? ", in French" : ""}): ${src}`;
      }),
    );
  }

  lines.push("", "## Contact", "", `To ask about anything here, write to ${site.email}.`);
  return `${lines.join("\n")}\n`;
}

function writeOut(outputDir, relPath, content) {
  const dest = join(outputDir, relPath.replace(/^\/+/, ""));
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, content, "utf8");
}

function renderAtlasHome({ site, atlas, atlasComputed }) {
  const ov = atlasComputed.overview;
  const lines = [
    `# ${atlas.dataset}`,
    "",
    `Canonical URL: ${site.url}/atlas/`,
    "",
    `> ${atlas.subtitle}`,
    "",
    `- **Status:** ${atlas.published ? `Published (v${atlas.version})` : `Draft scaffold (v${atlas.version})`}`,
    ...(atlas.updated ? [`- **Last updated:** ${atlas.updated}`] : []),
    `- **Scope:** ${atlas.spatial_coverage}${atlas.temporal_coverage ? ` (${atlas.temporal_coverage})` : ""}`,
    `- **Licence:** [${atlas.license}](${atlas.license_url})`,
    ...(atlas.doi ? [`- **DOI:** https://doi.org/${atlas.doi}`] : []),
    `- **Methodology:** ${site.url}/atlas/methodology/`,
    `- **Contribute verified records:** ${site.url}/atlas/contribute/`,
    `- **CSV download:** ${site.url}/atlas/data/access-lag.csv`,
    `- **JSON download:** ${site.url}/atlas/data/access-lag.json`,
    `- **Frictionless schema:** ${site.url}/atlas/data/datapackage.json`,
    `- **JSON API:** ${site.url}/api/v1/atlas`,
    `- **MCP server:** ${site.url}/mcp`,
    "",
    "## Summary",
    "",
    `- Products tracked: ${ov.product_count}`,
    `- Countries covered: ${ov.country_count}`,
    `- Median approval lag: ${ov.approval_lag.median_days !== null ? `${ov.approval_lag.median_days} days (${ov.approval_lag.median_months} months, n=${ov.approval_lag.count})` : "No verified dates yet"}`,
    `- Median introduction lag: ${ov.introduction_lag.median_days !== null ? `${ov.introduction_lag.median_days} days (${ov.introduction_lag.median_months} months, n=${ov.introduction_lag.count})` : "No verified dates yet"}`,
  ];

  if (atlasComputed.products.length) {
    lines.push(
      "",
      "## Products tracked",
      "",
      "| Product | Category | First approval | Median approval lag | Countries |",
      "| --- | --- | --- | --- | --- |",
      ...atlasComputed.products.map(
        (p) =>
          `| [${tableCell(p.name)}](${abs(p.url, site.url)}) | ${tableCell(p.category)} (${tableCell(p.disease_area)}) | ${p.first_approval_date} (${tableCell(p.first_approval_authority)}) | ${p.approval_lag.median_days !== null ? `${p.approval_lag.median_days} days` : "—"} | ${p.record_count} |`,
      ),
    );
  }

  if (atlasComputed.countries.length) {
    lines.push(
      "",
      "## Countries covered",
      "",
      "| Country | ISO-3 | Subregion | Tracked products | Median approval lag |",
      "| --- | --- | --- | --- | --- |",
      ...atlasComputed.countries.map(
        (c) =>
          `| [${tableCell(c.name)}](${abs(c.url, site.url)}) | ${c.iso3} | ${tableCell(c.subregion)} | ${c.record_count} | ${c.approval_lag.median_days !== null ? `${c.approval_lag.median_days} days` : "—"} |`,
      ),
    );
  }

  lines.push("", `Citation: ${atlas.citation}`, "", `Contact: ${site.email}`);
  return `${lines.join("\n")}\n`;
}

function renderAtlasMethodology({ site, atlas, atlasComputed }) {
  const m = atlasComputed.methodology;
  const lines = [
    `# ${m.title}`,
    "",
    `Canonical URL: ${site.url}/atlas/methodology/`,
    "",
    `> ${m.scope}`,
    "",
    `- **Dataset:** [${m.dataset}](${site.url}/atlas/) (v${m.version})`,
    `- **Licence:** [${m.license}](${m.license_url})`,
    `- **Frictionless schema:** ${site.url}/atlas/data/datapackage.json`,
    "",
    "## Metrics and definitions",
    "",
    ...m.metrics.map((metric) => `- **\`${metric.name}\`** (${metric.unit}): ${metric.definition}`),
    "",
    "## Country status vocabulary",
    "",
    "| Status code | Definition |",
    "| --- | --- |",
    ...m.statuses.map((s) => `| \`${s.code}\` | ${tableCell(s.meaning)} |`),
    "",
    "## Evidence grades",
    "",
    "| Grade | Documentary basis |",
    "| --- | --- |",
    ...m.evidence_grades.map((g) => `| \`${g.code}\` | ${tableCell(g.meaning)} |`),
    "",
    "## Known limitations",
    "",
    ...m.limitations.map((item) => `- ${item}`),
    "",
    "## Citation",
    "",
    m.citation,
    "",
    `Contact: ${site.email}`,
  ];
  return `${lines.join("\n")}\n`;
}

function renderAtlasProduct(product, { site, atlas }) {
  const lines = [
    `# ${product.name} — ${atlas.dataset}`,
    "",
    `Canonical URL: ${abs(product.url, site.url)}`,
    "",
    `- **Category:** ${product.category} (${product.disease_area})`,
    `- **First global approval:** ${product.first_approval_date} (${product.first_approval_authority})`,
    ...(product.who_pq_date ? [`- **WHO PQ / EUL:** ${product.who_pq_date}`] : []),
    `- **Median approval lag:** ${product.approval_lag.median_days !== null ? `${product.approval_lag.median_days} days (${product.approval_lag.median_months} months, IQR ${product.approval_lag.iqr_days} days, n=${product.approval_lag.count})` : "No verified dates"}`,
    `- **Median introduction lag:** ${product.introduction_lag.median_days !== null ? `${product.introduction_lag.median_days} days (${product.introduction_lag.median_months} months, IQR ${product.introduction_lag.iqr_days} days, n=${product.introduction_lag.count})` : "No verified dates"}`,
    `- **API query:** ${site.url}/api/v1/atlas?product=${product.slug}`,
    "",
    "## Country records",
    "",
    "| Country | ISO-3 | Status | Approval lag (days) | Introduction lag (days) | Evidence |",
    "| --- | --- | --- | --- | --- | --- |",
    ...product.records.map((r) => {
      const ev = r.source_url ? `[${r.evidence_grade}](${r.source_url})` : r.evidence_grade;
      return `| [${tableCell(r.country_name)}](${site.url}/atlas/countries/${r.country_iso3.toLowerCase()}/) | ${r.country_iso3} | \`${r.country_status}\` | ${r.approval_lag_days ?? "—"} | ${r.introduction_lag_days ?? "—"} | ${ev} |`;
    }),
    "",
    `Back to [${atlas.dataset}](${site.url}/atlas/) · [Methodology](${site.url}/atlas/methodology/)`,
  ];
  return `${lines.join("\n")}\n`;
}

function renderAtlasCountry(country, { site, atlas }) {
  const lines = [
    `# ${country.name} (${country.iso3}) — ${atlas.dataset}`,
    "",
    `Canonical URL: ${abs(country.url, site.url)}`,
    "",
    `- **Subregion:** ${country.subregion}`,
    `- **Tracked products:** ${country.record_count}`,
    `- **Median approval lag:** ${country.approval_lag.median_days !== null ? `${country.approval_lag.median_days} days (${country.approval_lag.median_months} months, n=${country.approval_lag.count})` : "—"}`,
    `- **Median introduction lag:** ${country.introduction_lag.median_days !== null ? `${country.introduction_lag.median_days} days (${country.introduction_lag.median_months} months, n=${country.introduction_lag.count})` : "—"}`,
    `- **API query:** ${site.url}/api/v1/atlas?country=${country.iso3}`,
    "",
    "## Tracked products",
    "",
    "| Product | Category | Status | Approval lag (days) | Introduction lag (days) |",
    "| --- | --- | --- | --- | --- |",
    ...country.records.map(
      (r) =>
        `| [${tableCell(r.product_name)}](${site.url}/atlas/products/${r.product_slug}/) | ${tableCell(r.category)} | \`${r.country_status}\` | ${r.approval_lag_days ?? "—"} | ${r.introduction_lag_days ?? "—"} |`,
    ),
    "",
    `Back to [${atlas.dataset}](${site.url}/atlas/) · [Methodology](${site.url}/atlas/methodology/)`,
  ];
  return `${lines.join("\n")}\n`;
}

function renderAtlasContribute({ site, atlas }) {
  const lines = [
    `# Contribute data — ${atlas.dataset}`,
    "",
    `Canonical URL: ${site.url}/atlas/contribute/`,
    "",
    "> Present Lab welcomes verified regulatory approval and introduction records from human researchers, health institutions, and AI agents. Every submission enters a quarantined review queue and is verified by a human reviewer before entering the published dataset.",
    "",
    `- **Dataset:** [${atlas.dataset}](${site.url}/atlas/) (v${atlas.version})`,
    `- **Methodology:** ${site.url}/atlas/methodology/`,
    `- **Staging API:** \`POST ${site.url}/api/v1/atlas/submissions\` (\`Content-Type: application/json\`)`,
    `- **MCP tool:** \`submit_access_lag_candidate\` at \`${site.url}/mcp\``,
    `- **Licence:** [${atlas.license}](${atlas.license_url})`,
    `- **Email:** ${site.email}`,
    "",
    "## Evidence and verification rules",
    "",
    "- Every submission must cite a live public `source_url` (national regulatory register, official gazette, Ministry of Health, Africa CDC, WHO, Gavi, or peer-reviewed paper) and include a verbatim `source_quote` (15–600 characters).",
    "- Dates must use `YYYY-MM-DD`; countries must use 3-letter African ISO 3166-1 alpha-3 codes (`country_name`, `subregion`, `approval_lag_days`, and `introduction_lag_days` are derived automatically if omitted).",
    "- Automated pre-triage rejects dead (`404`/`410`) or non-public URLs, duplicates (`409`), and schema errors (`400`).",
    "- Submissions never write directly to published data; a human Present Lab reviewer verifies every candidate before approval.",
    "- Submitters must set `submitter_type` (`human` or `ai_agent`), `submitter_name`, and `licence_confirmed: true` (CC-BY-4.0).",
    "",
    `Back to [${atlas.dataset}](${site.url}/atlas/) · [Methodology](${site.url}/atlas/methodology/)`,
  ];
  return `${lines.join("\n")}\n`;
}

export function writeMarkdownPages({ outputDir, site, practices, notes, products, work, atlas, atlasComputed }) {
  writeOut(outputDir, "/index.md", renderHome({ site, practices, products }));
  writeOut(outputDir, "/about.md", renderAbout({ site, notes, work }));

  for (const item of practices || []) {
    const target = markdownUrlFor(item.url);
    if (target) writeOut(outputDir, target, renderPractice(item, { site, notes, work }));
  }

  writeOut(outputDir, "/notes.md", renderNotesIndex({ site, notes, kind: null }));
  for (const kind of site.typeList || []) {
    writeOut(outputDir, `/notes/${kind.path}.md`, renderNotesIndex({ site, notes, kind }));
  }

  for (const note of notes || []) {
    const target = markdownUrlFor(note.url);
    if (target) writeOut(outputDir, target, renderNote(note, { site }));
  }

  if (atlas && atlasComputed && (atlas.published || site.preview)) {
    writeOut(outputDir, "/atlas.md", renderAtlasHome({ site, atlas, atlasComputed }));
    writeOut(outputDir, "/atlas/methodology.md", renderAtlasMethodology({ site, atlas, atlasComputed }));
    writeOut(outputDir, "/atlas/contribute.md", renderAtlasContribute({ site, atlas }));
    for (const product of atlasComputed.products || []) {
      writeOut(outputDir, `/atlas/products/${product.slug}.md`, renderAtlasProduct(product, { site, atlas }));
    }
    for (const country of atlasComputed.countries || []) {
      writeOut(outputDir, `/atlas/countries/${country.slug}.md`, renderAtlasCountry(country, { site, atlas }));
    }
  }
}
