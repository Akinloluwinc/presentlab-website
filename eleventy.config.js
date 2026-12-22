// Builds presentlab.org: turns the templates and note files in src/ into the
// finished site in _site/, which Netlify publishes.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import products from "./src/_data/products.js";
import site from "./src/_data/site.js";
import { deriveAtlasView, getMethodology } from "./src/_atlas/engine.js";
import { toCsv, toDataPackage, toPublicJson } from "./src/_atlas/exports.js";
import { validateAtlas } from "./src/_atlas/schema.js";
import { writeOgCards } from "./src/_og/cards.js";
import { lastModified } from "./src/_seo/last-modified.js";
import { cleanMarkdown, markdownUrlFor, writeMarkdownPages } from "./src/_seo/markdown-pages.js";
import { structuredDataScript } from "./src/_seo/structured-data.js";

const dateFormat = (options) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
const formats = {
  fullDate: dateFormat({ day: "numeric", month: "long", year: "numeric" }),
  weekday: dateFormat({ weekday: "long" }),
  monthYear: dateFormat({ month: "long", year: "numeric" }),
  month: dateFormat({ month: "long" }),
  dayMonth: dateFormat({ day: "numeric", month: "long" }),
};

// An event stays under "Coming up" until its date has passed (judged when the site is built).
const today = new Date();
today.setUTCHours(0, 0, 0, 0);
const isUpcoming = (note) => note.data.type === "event" && note.date >= today;

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const sentence = (text) => (text ? String(text).trim().replace(/[.\s]+$/, "") : "");

export default function (eleventyConfig) {
  // Copied to the site as they are.
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("src/admin");

  const ogState = { practices: [], notes: [] };

  // The four practice pages, in the order set on each page.
  eleventyConfig.addCollection("practices", (api) => {
    ogState.practices = api.getFilteredByGlob("src/practices/*.md").sort((a, b) => a.data.order - b.data.order);
    return ogState.practices;
  });

  // Every note, newest first.
  eleventyConfig.addCollection("notes", (api) => {
    ogState.notes = api
      .getFilteredByGlob("src/notes/*.md")
      .sort((a, b) => b.date - a.date || a.data.title.localeCompare(b.data.title));
    return ogState.notes;
  });

  // Build 1200x630 typographic Open Graph social cards into _site/assets/og/, machine-readable
  // Access Lag Atlas exports into _site/atlas/data/ (when published or in preview), and clean
  // per-page Markdown mirrors (.md) alongside each page for AI agents and Accept: text/markdown.
  eleventyConfig.on("eleventy.after", async ({ dir }) => {
    const work = JSON.parse(readFileSync("src/_data/work.json", "utf8"));
    const atlas = JSON.parse(readFileSync("src/_data/atlas.json", "utf8"));
    const validation = validateAtlas(atlas);
    if (!validation.ok) {
      throw new Error(`Invalid src/_data/atlas.json:\n- ${validation.errors.join("\n- ")}`);
    }
    const atlasComputed = { ...deriveAtlasView(atlas), methodology: getMethodology(atlas) };

    if (atlas.published || site.preview) {
      const dataDir = join(dir.output, "atlas", "data");
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(join(dataDir, "access-lag.csv"), toCsv(atlas), "utf8");
      writeFileSync(join(dataDir, "access-lag.json"), toPublicJson(atlas), "utf8");
      writeFileSync(join(dataDir, "datapackage.json"), toDataPackage(atlas, site.url), "utf8");
    }

    await writeOgCards({
      outputDir: dir.output,
      site,
      practices: ogState.practices,
      notes: ogState.notes,
      atlas,
      atlasComputed,
    });
    writeMarkdownPages({
      outputDir: dir.output,
      site,
      practices: ogState.practices,
      notes: ogState.notes,
      products,
      work,
      atlas,
      atlasComputed,
    });
  });

  // Dates, always in UTC so a note's date never shifts by a day.
  for (const [name, format] of Object.entries(formats)) eleventyConfig.addFilter(name, (date) => format.format(date));
  eleventyConfig.addFilter("isoDate", (date) => date.toISOString().slice(0, 10));
  eleventyConfig.addFilter("isoMonth", (date) => date.toISOString().slice(0, 7));

  // Choosing and grouping notes.
  eleventyConfig.addFilter("ofType", (notes, type) => (type ? notes.filter((n) => n.data.type === type) : notes));
  eleventyConfig.addFilter("upcoming", (notes) => notes.filter(isUpcoming).sort((a, b) => a.date - b.date));
  eleventyConfig.addFilter("archive", (notes) => notes.filter((n) => !isUpcoming(n)));
  eleventyConfig.addFilter("isUpcoming", isUpcoming);
  eleventyConfig.addFilter("byYear", (notes) => {
    const years = new Map();
    for (const note of notes) {
      const year = note.date.getUTCFullYear();
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(note);
    }
    return [...years].map(([year, items]) => ({ year, items }));
  });
  // Home page: three notes. The next event (or the latest one), the latest method and the
  // latest publication; if a kind has none, the next most recent note takes its place.
  eleventyConfig.addFilter("homeNotes", (notes) => {
    const latest = (type) => notes.find((n) => n.data.type === type);
    const next = notes.filter(isUpcoming).sort((a, b) => a.date - b.date)[0];
    const picks = [next || latest("event"), latest("method"), latest("publication")].filter(Boolean);
    for (const note of notes) if (picks.length < 3 && !picks.includes(note)) picks.push(note);
    return picks.sort((a, b) => isUpcoming(b) - isUpcoming(a) || b.date - a.date);
  });
  eleventyConfig.addFilter("others", (notes, url, count = 2) => notes.filter((n) => n.url !== url).slice(0, count));
  eleventyConfig.addFilter("filedUnder", (notes, slug) => notes.filter((n) => n.data.practice === slug));
  eleventyConfig.addFilter("homeWork", (items) => (items || []).filter((w) => w && w.home));
  eleventyConfig.addFilter("workForPractice", (items, slug) => (items || []).filter((w) => w && w.practice === slug));
  eleventyConfig.addFilter("smart", (value) => String(value || "").replace(/(\w)'(\w)/g, "$1’$2"));
  // Puts a block of HTML after the first paragraph of a note's text (at the end if there is none).
  eleventyConfig.addFilter("afterFirstParagraph", (html, block) => {
    const text = String(html || "");
    const end = text.indexOf("</p>");
    return end === -1 ? text + block : text.slice(0, end + 4) + block + text.slice(end + 4);
  });

  const headingSlug = (html) =>
    String(html || "")
      .replace(/<[^>]+>/g, "")
      .toLowerCase()
      .replace(/&[a-z0-9#]+;/gi, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  // Puts a block of HTML at the end of the section under a named <h2> (at the end of the text if no
  // heading has that name).
  eleventyConfig.addFilter("atSectionEnd", (html, targetSlug, block) => {
    const text = String(html || "");
    const headings = [...text.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)];
    const section = headings.findIndex((match) => headingSlug(match[1]) === targetSlug);
    const end = (section !== -1 && headings[section + 1]?.index) || text.length;
    return text.slice(0, end) + block + text.slice(end);
  });

  // Adds stable id attributes to <h2> and <h3> elements so in-page dispatch scroller links jump cleanly.
  eleventyConfig.addFilter("addHeadingIds", (html) =>
    String(html || "").replace(/<(h[23])>([\s\S]*?)<\/\1>/g, (match, tag, inner) => {
      const slug = headingSlug(inner);
      return slug ? `<${tag} id="${slug}">${inner}</${tag}>` : match;
    }),
  );

  // Pairs a named <h2> in a dispatch with its hand-drawn pen sketch inside a chapter header.
  eleventyConfig.addFilter("attachSectionSketch", (html, targetSlug, sketchMarkup) =>
    String(html || "").replace(/<h2(?:\s+id="([^"]+)")?>([\s\S]*?)<\/h2>/g, (match, existingId, inner) => {
      const slug = existingId || headingSlug(inner);
      if (slug !== targetSlug) return match;
      return `<header class="chapter" id="${slug}"><h2 class="chapter-h">${inner}</h2><div class="chapter-art">${sketchMarkup}</div></header>`;
    }),
  );

  // Wraps Markdown blockquotes in hand-drawn pen-ink speech bubbles (refined into freehand curves by site.js).
  eleventyConfig.addFilter("toQuoteBubbles", (html, variants = []) => {
    let idx = 0;
    const fallbackPath = (tail) => {
      if (tail === "right") {
        return "M38 12 Q165 10 292 13 Q418 11 542 12 Q567 13 568 38 Q570 85 567 132 Q566 155 542 156 L508 156 Q504 167 516 176 Q498 168 486 156 Q370 158 260 155 Q150 158 38 156 Q14 155 14 132 Q12 85 15 38 Q16 13 38 12 Z";
      }
      if (tail === "chorus") {
        return "M38 12 Q165 10 292 13 Q418 11 542 12 Q567 13 568 38 Q570 85 567 132 Q566 155 542 156 L354 156 Q360 166 370 171 Q350 166 336 156 L300 156 Q294 168 286 175 Q284 164 278 156 L242 156 Q226 166 208 171 Q218 164 224 156 L38 156 Q14 155 14 132 Q12 85 15 38 Q16 13 38 12 Z";
      }
      return "M38 12 Q165 10 292 13 Q418 11 542 12 Q567 13 568 38 Q570 85 567 132 Q566 155 542 156 L96 156 Q82 167 70 176 Q76 165 72 156 L38 156 Q14 155 14 132 Q12 85 15 38 Q16 13 38 12 Z";
    };

    return String(html || "").replace(/<blockquote>([\s\S]*?)<\/blockquote>/g, (_, inner) => {
      const spec = variants[idx] || (idx % 2 === 0 ? "left" : "right");
      idx += 1;
      const seed = 37 + idx * 11;
      let tail = "left";
      const classes = ["qb"];
      if (spec.includes("chorus")) {
        tail = "chorus";
        classes.push("qb--chorus");
      } else if (spec.includes("right")) {
        tail = "right";
        classes.push("qb--right");
      } else {
        tail = "left";
        classes.push("qb--left");
      }
      if (spec.includes("lead")) classes.push("qb--lead");
      if (spec.includes("reply")) classes.push("qb--reply");

      let body = inner.trim();
      let credit = "";
      const creditMatch = body.match(/<p>(?:—|--|&#8212;)\s*([\s\S]*?)<\/p>\s*$/);
      if (creditMatch) {
        credit = creditMatch[1].trim();
        body = body.slice(0, creditMatch.index).trim();
      }

      return [
        `<figure class="${classes.join(" ")}" data-bubble data-tail="${tail}" data-seed="${seed}">`,
        `<div class="qb-box">`,
        `<svg class="qb-svg" viewBox="0 0 580 186" preserveAspectRatio="none" aria-hidden="true" focusable="false">`,
        `<path class="qb-path" vector-effect="non-scaling-stroke" d="${fallbackPath(tail)}"/>`,
        `</svg>`,
        `<blockquote>${body}</blockquote>`,
        `</div>`,
        credit ? `<figcaption class="qb-credit">${credit}</figcaption>` : "",
        `</figure>`,
      ].join("");
    });
  });

  // Labels.
  eleventyConfig.addFilter("practice", (slug) => site.practices.find((p) => p.slug === slug));
  eleventyConfig.addFilter("typeLabel", (type) => site.typeList.find((t) => t.key === type)?.label || type);

  // The short line under a note in lists: where an event is, or who wrote a publication.
  eleventyConfig.addFilter("noteMeta", (note, variant) => {
    const d = note.data;
    if (d.type === "publication") return d.authors || "";
    if (d.type !== "event") return "";
    if (variant === "next") {
      const known = [d.place, d.capacity].map(sentence).filter(Boolean);
      const pending = [!d.time && "time", !d.reserve && "how to reserve a place"].filter(Boolean).join(" and ");
      const parts = known.map((s) => `${s}.`);
      if (pending) parts.push(`${pending[0].toUpperCase()}${pending.slice(1)} to follow.`);
      return parts.join(" ");
    }
    const parts = [isUpcoming(note) && "Coming up", sentence(d.place)].filter(Boolean);
    return parts.length ? `${parts.join(". ")}.` : "";
  });

  // "How to reserve" can be an email address, a web link or plain words.
  eleventyConfig.addFilter("reserveLink", (value) => {
    const text = String(value).trim();
    const safe = escapeHtml(text);
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return `<a href="mailto:${safe}">${safe}</a>`;
    if (/^https?:\/\/\S+$/.test(text)) return `<a href="${safe}">Reserve a place</a>`;
    return safe;
  });

  // A film's YouTube or Vimeo link, as the address of a player that sets no tracking cookies.
  // Empty for any other link: the film then simply opens where it lives.
  eleventyConfig.addFilter("filmEmbed", (url) => {
    const s = String(url || "").trim();
    let m = s.match(/^https?:\/\/(?:www\.)?youtu\.be\/([\w-]{6,})/) ||
      s.match(/^https?:\/\/(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)([\w-]{6,})/);
    if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0`;
    m = s.match(/^https?:\/\/(?:www\.)?vimeo\.com\/(\d+)/);
    if (m) return `https://player.vimeo.com/video/${m[1]}?autoplay=1&dnt=1`;
    return "";
  });
  // Films to show: those with a video file or link, plus (in previews only) those still waiting for one.
  // Given a language, only the films in it; a film that names no language is in English.
  eleventyConfig.addFilter("filmsToShow", (films, preview, lang) =>
    (films || []).filter(
      (f) => f && f.poster && (f.video || f.url || preview) && (!lang || (f.lang || "en") === lang),
    ),
  );

  // The size of a file in src/, for download links ("8.8 MB"). Empty if the file is missing.
  eleventyConfig.addFilter("fileSize", (path) => {
    try {
      const bytes = statSync(`src${path}`).size;
      return bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
    } catch {
      return "";
    }
  });

  // Proper book quotes, apostrophes and dashes in Markdown notes.
  eleventyConfig.amendLibrary("md", (md) => md.set({ typographer: true }));

  // Full ISO timestamp and absolute URLs for the Atom feed.
  eleventyConfig.addFilter("isoDateTime", (date) => date.toISOString());
  eleventyConfig.addFilter("absUrls", (html) =>
    String(html || "").replace(/\b(href|src|poster)="\/(?!\/)/g, `$1="${site.url}/`),
  );

  // What search engines and AI assistants read about a page: schema.org data for its <head>.
  // See src/_seo/structured-data.js.
  eleventyConfig.addShortcode("structuredData", function () {
    return structuredDataScript(this.ctx);
  });
  // When a page's words last changed (from git), for the sitemap. See src/_seo/last-modified.js.
  eleventyConfig.addFilter("lastModified", (item, notes) => lastModified(item, notes));

  // Plain text for /llms.txt and /llms-full.txt: a note's own Markdown with HTML tags stripped,
  // headings shifted under the note's title, and links to this site written out in full.
  eleventyConfig.addFilter("asPlainMarkdown", (markdown, depth = 2) => cleanMarkdown(markdown, site.url, depth));
  eleventyConfig.addFilter("markdownUrl", (url) => markdownUrlFor(url));

  // Gives static assets a new address whenever they change, so browsers never keep an old copy.
  eleventyConfig.addFilter("version", (path) =>
    createHash("sha1").update(readFileSync(`src${path}`)).digest("hex").slice(0, 10),
  );
}

export const config = {
  dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
  templateFormats: ["njk", "md"],
  // Notes are plain Markdown: braces or other symbols in a note can never break the build.
  markdownTemplateEngine: false,
  htmlTemplateEngine: "njk",
};
