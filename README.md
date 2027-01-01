# presentlab.org

The Present Lab website. A small static site built with [Eleventy](https://www.11ty.dev/) and hosted on
Netlify, with a notes editor at `/admin/` ([Decap CMS](https://decapcms.org/)).

## How it works

- Every push to `main` is built and deployed by Netlify within a couple of minutes. Netlify keeps
  every previous deploy, so any change can be rolled back from the Netlify dashboard.
- Pull requests get a private deploy preview (Netlify team login required). Building a
  preview uses none of the Pro plan's monthly credits; each successful production deploy uses 15.
- The build turns the templates and Markdown files in `src/` into the finished site in `_site/`.

## What lives where

| What | Where |
| --- | --- |
| Home page | `src/index.njk` |
| Notes (events, methods, publications), one file each | `src/notes/*.md` |
| Notes list and the Events, Methods, Publications views | `src/notes.njk`, `src/notes-by-type.njk` |
| Practice pages, one file each | `src/practices/*.md` (file name = address, e.g. `health-security.md` → `/health-security/`) |
| Practice sketches (home page boxes and the top of each practice page) and their small motion | the drawings in `src/_includes/partials/sketch.njk`; the motion under "Practice sketches" in `src/assets/css/site.css` (an 18-second round, off for readers who ask for less motion); the slow clock that runs it in section 10 of `src/assets/js/site.js` |
| Register of work (home selection and practice pages) | `src/_data/work.json`, `src/_includes/partials/work-table.njk` |
| Page layouts and the note row | `src/_includes/` |
| Names, contact details, navigation, practice names and addresses | `src/_data/site.js` |
| Stylesheet, client script, fonts, logos | `src/assets/` |
| Open Graph social card generator (`1200×630` PNGs) | `src/_og/cards.js` (written to `_site/assets/og/`) |
| Atom feed, sitemap, robots.txt | `src/feed.njk`, `src/sitemap.njk`, `src/robots.njk` |
| What search engines and AI assistants read (see below): schema.org data on every page, the sitemap's dates, `/llms.txt`, `/llms-full.txt`, per-page `.md` mirrors, `Accept: text/markdown` negotiation and IndexNow deploy pings | `src/_seo/`, `src/llms.njk`, `src/llms-full.njk`, `src/indexnow-key.njk`, `src/_data/indexnow.json`, `netlify/edge-functions/markdown-negotiation.js`, `netlify/plugins/indexnow/`; Present Lab's description, address, geographic scope, subjects and profile links in `src/_data/site.js` |
| *The Access Lag Atlas* scaffold (kept unpublished in production while `published: false` in `src/_data/atlas.json`) | `src/_data/atlas.json`, `src/_atlas/` (schema validator, query engine, CSV importer, submission pre-triage & Netlify Blobs staging store, CSV/JSON/Frictionless exports, HTTP & MCP handlers), `src/atlas/` (index, methodology, contribute policy, product & country pages), `data/` (`atlas-template.csv` + researcher guide), `netlify/functions/atlas-*.mts` (`/api/v1/atlas`, `/api/v1/atlas/submissions`, `/mcp`), `scripts/{validate-atlas,import-atlas-csv,review-atlas-submissions}.mjs`, `.github/workflows/atlas-validate.yml`, `test/atlas*.test.js` |
| Files uploaded through the editor (PDFs) | `src/assets/uploads/` |
| Looping animations on a note (only the airports methodology note has them) | `src/notes/<note>.11tydata.js`: `animation` goes under the first paragraph, and `sectionAnimations` at the end of the sections they name. With `fromFilm: true`, the note's first film plays in the place of `animation`. Videos and posters in `src/assets/uploads/` |
| Films on a note (self-hosted MP4s or YouTube/Vimeo links; the SIMEX note and the airports methodology note have them) | the note's `films` (Methods → Films in the editor; for the airports note, its `.11tydata.js` file), videos, posters and captions (`.vtt`) in `src/assets/uploads/`. A film without a video file or link shows only on deploy previews |
| Seasonal advent doors at the top of the footer (off since Christmas 2026; when on, shown 1 December to 6 January, Abuja time) | `advent` in `src/_data/site.js` (the 24 words, the year, the last day; `on` puts them up or takes them down), `src/_includes/partials/advent.njk`, section 7 of `src/assets/js/site.js`. Add `?advent=2026-12-24` to any address to preview another day |
| The editor: settings and preview | `src/admin/config.yml`, `src/admin/preview.js` |
| Build settings | `eleventy.config.js`, `netlify.toml` |

## Search engines and AI assistants

- Every page carries schema.org data (JSON-LD) in its `<head>`: who Present Lab is, the page, and on
  practice pages and notes what they describe (a service, an event, SIMEX as software, an article).
  It is built from each page's own words in `src/_seo/structured-data.js`, so new notes are covered
  without extra work. Check a page with Google's [Rich Results Test](https://search.google.com/test/rich-results)
  or the [Schema Markup Validator](https://validator.schema.org/).
- `/llms.txt` is a short guide to the site for AI tools, and `/llms-full.txt` gives the method,
  practice pages, work register and notes as plain text in one file. Both are built from the same
  data as the pages.
- Every page also builds a clean Markdown mirror (`.md`, e.g. `/about.md`, `/notes/simex.md`) in
  `src/_seo/markdown-pages.js`, advertised via `<link rel="alternate" type="text/markdown">` and
  served automatically when an AI agent requests a page with `Accept: text/markdown`
  (`netlify/edge-functions/markdown-negotiation.js`).
- The sitemap gives each page the day its words last changed, read from git when the site is built.
- After every production deploy on Netlify, `netlify/plugins/indexnow` submits the sitemap's URLs to IndexNow (verified via `/<key>.txt` from `src/_data/indexnow.json`) so Bing and downstream AI search tools pick up updates quickly. Run `npm run indexnow` to trigger a manual ping.
- `robots.txt` and HTTP `Content-Signal` headers welcome search engines and AI assistants to read
  everything except `/admin/`.
- When Present Lab has a page elsewhere (a LinkedIn page, a YouTube channel, a Wikidata item), add
  its address to `profiles` in `src/_data/site.js`: it tells search engines and AI assistants that
  it is the same Present Lab.

## The editor

Open `presentlab.org/admin/` and sign in with GitHub. Anyone who publishes needs a GitHub account with
write access to this repository (repository Settings → Collaborators). Sign-in goes through the GitHub
provider installed on the Netlify project (Project configuration → Security → OAuth).

- **Events, Methods, Publications**: each is a note. Save keeps a draft (off the site); set the status
  to Ready, then Publish. An event stays under "Coming up" until its date has passed, as of the last build.
- **Practice pages**: the edit, introduction, focus areas and home-page description of each practice.
  A practice's name and address are fixed in `src/_data/site.js`.
- **Work register**: every entry appears under "Where we've worked" on its practice page; entries with
  "Show on the home page" turned on also appear in the register on `/`.
- The editor is pinned to one Decap CMS version in `src/admin/index.html`. Upgrade on a preview first.

The editor publishes to `main`, so a published note is live a couple of minutes later. Drafts live on
their own `cms/...` branches until they are published.

## Before publishing

- Findings and procedures belong to the institutions we support. Publish them only with their agreement.
- Never publish airport-level scores or other site-level assessment results.
- Practice leads are not named on the site until January 2027.

## Working on it locally

```sh
npm install
npm start          # site at http://localhost:8080, rebuilds on save
npm run cms        # in a second terminal: lets /admin/ edit local files instead of GitHub
npm run build      # one-off build into _site/
```

## Type and colour

Source Serif 4 only, self-hosted (SIL Open Font License; licence in `src/assets/fonts/`). Ink `#000000`,
paper `#FFFFFF`, secondary text `#4B4B47`, struck text `#8C8C87`, rules `#E2E2DD`, signal green `#00FF00`
for insertions and text selection only. The tracked change (struck word, written-in word) appears in
titles only: the home page headline, practice names and section titles, never in running text or notes.
