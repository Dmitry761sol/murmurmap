// Production server for this site: `pnpm build`, then `pnpm start` (Node 20.6 or newer).
// Serves the built files in dist/client, and hands every other request (pages, /api/*) to the app's server entry
// (dist/server/server.js, a standard fetch handler). Put it behind any reverse proxy or host that runs Node.
//   PORT=3000 HOST=0.0.0.0 pnpm start
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const client = join(root, "dist", "client");
const { default: app } = await import(new URL("./dist/server/server.js", import.meta.url).href);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".avif": "image/avif", ".gif": "image/gif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
  ".ttf": "font/ttf", ".otf": "font/otf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav",
  ".mp4": "video/mp4", ".webm": "video/webm", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
};

/** A file under dist/client for this path, or null. Never leaves dist/client. */
async function staticFile(pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return null; }
  const file = normalize(join(client, p));
  if (!file.startsWith(client + sep)) return null;
  try {
    const s = await stat(file);
    return s.isFile() ? { file, size: s.size } : null;
  } catch { return null; }
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (req.method === "GET" || req.method === "HEAD") {
      const hit = url.pathname !== "/" && (await staticFile(url.pathname));
      if (hit) {
        const hashed = url.pathname.startsWith("/assets/");
        res.writeHead(200, {
          "content-type": TYPES[extname(hit.file).toLowerCase()] || "application/octet-stream",
          "content-length": hit.size,
          "cache-control": hashed ? "public, max-age=31536000, immutable" : "public, max-age=3600",
        });
        if (req.method === "HEAD") return res.end();
        return createReadStream(hit.file).pipe(res);
      }
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
      else if (v != null) headers.set(k, v);
    }
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const request = new Request(url, { method: req.method, headers, body: hasBody ? Readable.toWeb(req) : undefined, duplex: hasBody ? "half" : undefined });
    const response = await app.fetch(request);
    const out = {};
    response.headers.forEach((v, k) => { if (k !== "set-cookie") out[k] = v; });
    const cookies = response.headers.getSetCookie?.() ?? [];
    if (cookies.length) out["set-cookie"] = cookies;
    res.writeHead(response.status, out);
    if (!response.body || req.method === "HEAD") return res.end();
    Readable.fromWeb(response.body).pipe(res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain" });
    res.end("Server error");
  }
}).listen(PORT, HOST, () => console.log(`listening on http://${HOST}:${PORT}`));
