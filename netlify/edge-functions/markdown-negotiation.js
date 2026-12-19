// Serves pre-built per-page Markdown mirrors (.md) when an AI agent or HTTP client requests a
// canonical page URL with `Accept: text/markdown`. Normal browser requests do not match
// `config.header` and never invoke this function.
const CANONICAL_ORIGIN = "https://presentlab.org";
const CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=yes";

function parseAcceptQuality(acceptHeader, targetType) {
  let best = -1;
  for (const rawPart of String(acceptHeader || "").split(",")) {
    const [typePart, ...params] = rawPart.trim().toLowerCase().split(";");
    if (!typePart || typePart.trim() !== targetType) continue;
    let q = 1;
    for (const param of params) {
      const [k, v] = param.trim().split("=");
      if (k === "q" && v !== undefined) {
        const parsed = Number.parseFloat(v);
        if (!Number.isNaN(parsed)) q = Math.max(0, Math.min(1, parsed));
      }
    }
    if (q > best) best = q;
  }
  return best;
}

function prefersMarkdown(acceptHeader) {
  const mdQ = parseAcceptQuality(acceptHeader, "text/markdown");
  if (mdQ <= 0) return false;
  const htmlQ = parseAcceptQuality(acceptHeader, "text/html");
  return htmlQ < 0 || mdQ >= htmlQ;
}

export default async (request) => {
  // Netlify’s edge manifest rejects HEAD in a declared method list.
  if (request.method !== "GET" && request.method !== "HEAD") return;

  const url = new URL(request.url);
  // Let the 301 redirect in netlify.toml forward the default Netlify hostname to presentlab.org.
  if (url.hostname === "presentlab-org.netlify.app") return;

  const accept = request.headers.get("accept") || "";
  if (!prefersMarkdown(accept)) return;

  const cleanPath = url.pathname.replace(/\/+$/, "");
  const lastSegment = cleanPath.split("/").pop() || "";

  // Leave direct file requests (.md, .xml, .txt, .html, .pdf, etc.) to static hosting.
  if (lastSegment.includes(".")) return;

  const mdPath = cleanPath === "" ? "/index.md" : `${cleanPath}.md`;
  const mdUrl = new URL(mdPath, url.origin);

  // Use Accept: text/plain so the same-origin lookup does not re-trigger this edge function.
  // Forward credentials on same origin so team-protected Deploy Previews resolve cleanly.
  const fetchHeaders = new Headers({ accept: "text/plain" });
  const cookie = request.headers.get("cookie");
  if (cookie) fetchHeaders.set("cookie", cookie);
  const auth = request.headers.get("authorization");
  if (auth) fetchHeaders.set("authorization", auth);

  const upstream = await fetch(mdUrl, {
    method: request.method,
    headers: fetchHeaders,
    redirect: "manual",
  });

  // If no Markdown mirror exists (e.g. a redirect such as /simex, or a 404), continue the normal chain.
  if (!upstream.ok) return;
  const upstreamType = (upstream.headers.get("content-type") || "").toLowerCase();
  if (upstreamType.includes("text/html")) return;

  const canonicalPath = cleanPath === "" ? "/" : `${cleanPath}/`;
  const headers = new Headers({
    "Content-Type": "text/markdown; charset=utf-8",
    Vary: "Accept",
    "Content-Signal": CONTENT_SIGNAL,
    Link: `<${CANONICAL_ORIGIN}${canonicalPath}>; rel="canonical", <${CANONICAL_ORIGIN}/llms.txt>; rel="alternate"; type="text/plain"`,
    "Cache-Control": "public, max-age=0, must-revalidate",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  });

  if (request.method === "HEAD") {
    const bytes = Number.parseInt(upstream.headers.get("content-length") || "", 10);
    if (Number.isFinite(bytes) && bytes > 0) {
      headers.set("X-Markdown-Tokens", String(Math.ceil(bytes / 4)));
    }
    return new Response(null, { status: 200, headers });
  }

  const body = await upstream.text();
  const byteLength = new TextEncoder().encode(body).length;
  headers.set("X-Markdown-Tokens", String(Math.ceil(byteLength / 4)));
  return new Response(body, { status: 200, headers });
};

export const config = {
  path: "/*",
  excludedPath: ["/assets/*", "/admin/*", "/api/*", "/mcp"],
  header: { accept: "text/markdown" },
  onError: "bypass",
};
