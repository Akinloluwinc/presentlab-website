// Builds presentlab.org: turns the templates and note files in src/ into the
// finished site in _site/, which Netlify publishes.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import site from "./src/_data/site.js";
import { writeOgCards } from "./src/_og/cards.js";
import { dispatch } from "./lib/dispatch.js";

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

  // Build 1200x630 typographic Open Graph social cards into _site/assets/og/.
  eleventyConfig.on("eleventy.after", async ({ dir }) => {
    await writeOgCards({ outputDir: dir.output, site, practices: ogState.practices, notes: ogState.notes });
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

  // Sketches and hand-drawn quote bubbles for notes written as dispatches (lib/dispatch.js).
  eleventyConfig.addFilter("dispatch", (html) => dispatch(html));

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
  eleventyConfig.addFilter("filmsToShow", (films, preview) =>
    (films || []).filter((f) => f && f.poster && (f.video || f.url || preview)),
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
