// When each page's words last changed, for the sitemap and the pages' schema.org data.
//
// The date is the last commit that touched the page's own files: its template or Markdown file,
// a note's .11tydata.js file, and the data a page lists (the notes on a notes page, the work
// register on About and the practice pages, the flagship strip on the home page). Changes to the
// design (layouts, stylesheet, scripts) don't count: search engines only want to know when what a
// page says has changed. Netlify builds from a clone with the full history, so git can answer;
// where it can't (a copy of the site without its history), a page falls back to its own date.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

// Every file's last commit, read from git once per build: file path -> date.
let commits = null;

function lastCommit(path) {
  if (!commits) {
    commits = new Map();
    try {
      const log = execFileSync("git", ["log", "--relative", "--name-only", "--format=%x00%cI", "--", "src"], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      });
      let date = null;
      for (const line of log.split("\n")) {
        if (line.startsWith("\0")) date = new Date(line.slice(1));
        else if (line && date && !(commits.get(line) > date)) commits.set(line, date);
      }
    } catch {
      // No git, or not a repository: pages fall back to their own dates below.
    }
  }
  return commits.get(path) || null;
}

const newest = (dates) => dates.filter(Boolean).reduce((a, b) => (b > a ? b : a), null);

// A Markdown or template file, plus its .11tydata.js file if it has one.
function ownFiles(inputPath) {
  const file = String(inputPath || "").replace(/^\.\//, "");
  const data = file.replace(/\.(md|njk)$/, ".11tydata.js");
  return data !== file && existsSync(data) ? [file, data] : [file];
}

const practiceFiles = () =>
  readdirSync("src/practices")
    .filter((name) => name.endsWith(".md"))
    .map((name) => `src/practices/${name}`);

export function lastModified(item, notes = []) {
  if (!item) return null;
  const data = item.data || {};
  const files = ownFiles(item.inputPath);
  let listed = [];

  if (item.url === "/") files.push("src/_data/products.js", ...practiceFiles());
  if (item.url === "/about/") {
    files.push("src/_data/work.json");
    listed = notes;
  }
  if (data.info && data.section === "practices") {
    files.push("src/_data/work.json");
    listed = notes.filter((n) => n.data.practice === data.info.slug);
  }
  if (typeof data.filterType === "string") {
    listed = data.filterType ? notes.filter((n) => n.data.type === data.filterType) : notes;
  }
  if (typeof item.url === "string" && item.url.startsWith("/atlas/")) {
    files.push("src/_data/atlas.json", "src/_atlas/engine.js");
  }

  const fromGit = newest([...files.map(lastCommit), ...listed.map((n) => lastModified(n))]);
  return fromGit || item.date;
}
