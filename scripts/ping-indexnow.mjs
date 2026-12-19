// Manually submit every URL in _site/sitemap.xml to IndexNow.
// Run `npm run build` first, then `npm run indexnow` once the deploy is live on presentlab.org.
import { existsSync, readFileSync } from "node:fs";

const SITE_HOST = "presentlab.org";
const ENDPOINT = "https://api.indexnow.org/indexnow";

const keyFile = "src/_data/indexnow.json";
const sitemapFile = "_site/sitemap.xml";

if (!existsSync(sitemapFile)) {
  console.error("Missing _site/sitemap.xml — run `npm run build` first.");
  process.exit(1);
}

const { key } = JSON.parse(readFileSync(keyFile, "utf8"));
const xml = readFileSync(sitemapFile, "utf8");
const urlList = [...new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()))].filter((u) =>
  u.startsWith(`https://${SITE_HOST}/`),
);

const payload = {
  host: SITE_HOST,
  key,
  keyLocation: `https://${SITE_HOST}/${key}.txt`,
  urlList,
};

const res = await fetch(ENDPOINT, {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(payload),
});

if (!res.ok) {
  console.error(`IndexNow returned HTTP ${res.status}: ${await res.text()}`);
  process.exit(1);
}

console.log(`Submitted ${urlList.length} URLs to IndexNow (HTTP ${res.status}).`);
