// Cloudflare Pages, advanced mode. Runs for /l/* only (_routes.json): puts the line's title, words and
// picture into index.html so chat apps can show a preview. Anything goes wrong: the plain page.
const DEFAULT_API = "https://the-reading-room-api.azurewebsites.net";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const code = url.pathname.match(/^\/l\/([A-Za-z0-9_-]{16,64})\/?$/)?.[1];
    if (!url.pathname.startsWith("/l/")) return env.ASSETS.fetch(request);
    const page = await env.ASSETS.fetch(new URL("/", url));
    if (!code || request.method !== "GET") return page;
    try {
      const api = (env.API_URL || DEFAULT_API).replace(/\/+$/, "");
      const res = await fetch(`${api}/public/lines/${code}`, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return page;
      const line = await res.json();
      // a spoiler shows neither the line nor the message
      const title = `${line.from} sent you a line from ${line.title}`;
      const words = line.spoiler ? `From chapter ${line.chapter}. Open to see the line.` : [`“${line.quote}”`, line.message].filter(Boolean).join(" ");
      const tags = [
        ["property", "og:type", "website"],
        ["property", "og:title", title],
        ["property", "og:description", words],
        ["property", "og:image", `${api}/public/lines/${code}.png`],
        ["property", "og:url", `${url.origin}/l/${code}`],
        ["name", "twitter:card", "summary_large_image"],
        ["name", "robots", "noindex"],
      ]
        .map(([k, n, v]) => `<meta ${k}="${n}" content="${esc(v)}">`)
        .join("");
      const html = (await page.clone().text()).replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${esc(title)}</title>`).replace("</head>", () => `${tags}</head>`);
      const headers = new Headers(page.headers);
      for (const h of ["content-length", "content-encoding", "etag"]) headers.delete(h);
      headers.set("cache-control", "public, max-age=60");
      headers.set("x-robots-tag", "noindex");
      return new Response(html, { status: 200, headers });
    } catch {
      return page;
    }
  },
};
