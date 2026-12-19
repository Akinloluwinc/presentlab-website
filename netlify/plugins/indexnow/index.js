// Pings IndexNow after a production deploy succeeds on Netlify so Bing (and downstream AI
// search backends such as Copilot and ChatGPT Search) pick up new or edited pages quickly.
// Never fails a deploy if IndexNow is temporarily unreachable.
const fs = require("node:fs");
const path = require("node:path");

const SITE_HOST = "presentlab.org";
const ENDPOINT = "https://api.indexnow.org/indexnow";

function extractUrls(sitemapXml) {
  const urls = [];
  const re = /<loc>([^<]+)<\/loc>/g;
  let match;
  while ((match = re.exec(sitemapXml)) !== null) {
    const url = match[1].trim();
    if (url.startsWith(`https://${SITE_HOST}/`)) urls.push(url);
  }
  return [...new Set(urls)];
}

module.exports = {
  async onSuccess({ constants, utils }) {
    const context = process.env.CONTEXT || "dev";
    if (context !== "production") {
      console.log(`[indexnow] Skipping ping in "${context}" context.`);
      return;
    }

    const keyFile = path.resolve("src/_data/indexnow.json");
    const sitemapFile = path.join(constants.PUBLISH_DIR || "_site", "sitemap.xml");

    if (!fs.existsSync(keyFile) || !fs.existsSync(sitemapFile)) {
      console.warn("[indexnow] Missing key file or sitemap.xml; skipping.");
      return;
    }

    const { key } = JSON.parse(fs.readFileSync(keyFile, "utf8"));
    if (!key) {
      console.warn("[indexnow] Empty IndexNow key; skipping.");
      return;
    }

    const urlList = extractUrls(fs.readFileSync(sitemapFile, "utf8"));
    if (!urlList.length) {
      console.warn("[indexnow] No URLs found in sitemap.xml; skipping.");
      return;
    }

    const payload = {
      host: SITE_HOST,
      key,
      keyLocation: `https://${SITE_HOST}/${key}.txt`,
      urlList,
    };

    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const summary = `Submitted ${urlList.length} URLs to IndexNow (HTTP ${res.status}).`;
        console.log(`[indexnow] ${summary}`);
        utils.status.show({ title: "IndexNow", summary });
      } else {
        const detail = await res.text().catch(() => "");
        console.warn(`[indexnow] Non-2xx response (HTTP ${res.status}): ${detail.slice(0, 200)}`);
      }
    } catch (err) {
      console.warn(`[indexnow] Request failed (deploy unaffected): ${err.message}`);
    }
  },
};
