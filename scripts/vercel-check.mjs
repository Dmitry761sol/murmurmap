// Proves the site deploys on Vercel (owner, 2026-11-03: every site must be compatible with a Vercel deploy).
//
//   pnpm vercel-check
//
// 1. Builds the site the way Vercel does: Nitro's vercel preset writes .vercel/output (the Build Output API: static
//    files, routes and one Node server function).
// 2. Checks those files: version 3, filesystem-first routing, a supported Node runtime, the handler present.
// 3. Runs the server function in three separate processes, as Vercel runs separate instances that share no memory,
//    each behind the same public origin. Static files are served first and everything else goes to the function, as
//    in config.json. Then it drives:
//    - the home page and one built asset;
//    - the data API;
//    - a full Sign In With Solana with a fresh ed25519 key: the nonce comes from instance A, instance B verifies the
//      signed message, and the session cookie works on both; a replay on B is refused;
//    - instance C, with no SESSION_SECRET: sign-in answers 503 with the fix, never a random failure.
// No Vercel account, CLI or network is needed. `--serve <port>` is the per-instance server it starts for itself.
import { spawn, spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { createReadStream, existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { project, root } from "./lib.mjs";

const OUT = join(root, ".vercel", "output");
const FUNC = join(OUT, "functions", "__server.func");
const ORIGIN = "https://check.vercel.app"; // every instance sits behind one public origin, as on Vercel

if (process.argv[2] === "--serve") await serve(Number(process.argv[3]));
else await check();

async function serve(port) {
  const vc = JSON.parse(readFileSync(join(FUNC, ".vc-config.json"), "utf8"));
  const fn = (await import(pathToFileURL(join(FUNC, vc.handler)).href)).default;
  const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp", ".avif": "image/avif", ".woff2": "font/woff2", ".json": "application/json", ".txt": "text/plain", ".jpg": "image/jpeg", ".mp4": "video/mp4" };
  createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, ORIGIN).pathname));
      if (path === "/__ready") return res.end("ok");
      const file = join(OUT, "static", path);
      if (file.startsWith(join(OUT, "static")) && existsSync(file) && statSync(file).isFile()) {
        res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
        return createReadStream(file).pipe(res);
      }
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (k !== "host") headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      headers.set("x-forwarded-for", "203.0.113.7");
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks);
      const r = await fn.fetch(new Request(ORIGIN + req.url, { method: req.method, headers, body }), { waitUntil() {} });
      const out = {};
      r.headers.forEach((v, k) => { if (k !== "set-cookie") out[k] = v; });
      const cookies = r.headers.getSetCookie();
      if (cookies.length) out["set-cookie"] = cookies;
      res.writeHead(r.status, out);
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      res.writeHead(500, { "content-type": "text/plain" });
      res.end(`harness error: ${e?.stack ?? e}`);
    }
  }).listen(port, "127.0.0.1");
}

async function check() {
  const fails = [];
  const ok = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) fails.push(what); return cond; };

  // 1. build as Vercel does
  rmSync(join(root, ".vercel"), { recursive: true, force: true });
  const env = { ...process.env, NITRO_PRESET: "vercel" };
  for (const [cmd, args] of [["node", ["scripts/art.mjs"]], [join(root, "node_modules", ".bin", "vite"), ["build", "--logLevel", "error"]]]) {
    const r = spawnSync(cmd, args, { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] });
    if (r.status !== 0) { console.error(`FAIL ${cmd} ${args.join(" ")} exited ${r.status}`); process.exit(1); }
  }

  // 2. the Build Output API files
  const cfg = existsSync(join(OUT, "config.json")) ? JSON.parse(readFileSync(join(OUT, "config.json"), "utf8")) : {};
  ok(cfg.version === 3, ".vercel/output/config.json is Build Output API version 3");
  ok((cfg.routes ?? []).some((r) => r.handle === "filesystem"), "routing serves static files first");
  const vc = existsSync(join(FUNC, ".vc-config.json")) ? JSON.parse(readFileSync(join(FUNC, ".vc-config.json"), "utf8")) : {};
  ok(/^nodejs(22|24)\.x$/.test(vc.runtime ?? ""), `the server function runs on a supported Node (${vc.runtime ?? "none"})`);
  ok(!!vc.handler && existsSync(join(FUNC, vc.handler)), "the function's handler file exists");
  if (fails.length) return finish(fails);

  // 3. three instances that share nothing
  const base = 4700 + Math.floor(Math.random() * 200);
  const start = (port, extra) =>
    spawn(process.execPath, [join(root, "scripts", "vercel-check.mjs"), "--serve", String(port)], {
      cwd: root,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, VERCEL: "1", DATA: "example", AI: "off", ...extra },
      stdio: ["ignore", "ignore", "inherit"],
    });
  const A = `http://127.0.0.1:${base}`, B = `http://127.0.0.1:${base + 1}`, C = `http://127.0.0.1:${base + 2}`;
  const procs = [start(base, { SESSION_SECRET: "vercel-check-secret" }), start(base + 1, { SESSION_SECRET: "vercel-check-secret" }), start(base + 2, {})];
  try {
    for (const u of [A, B, C]) {
      let up = false;
      for (let i = 0; i < 60 && !up; i++) {
        await new Promise((r) => setTimeout(r, 250));
        up = await fetch(`${u}/__ready`).then((r) => r.ok, () => false);
      }
      if (!ok(up, `instance ${u} started`)) return finish(fails);
    }

    const home = await fetch(`${A}/`);
    const html = await home.text();
    ok(home.status === 200 && html.includes(project.name), `GET / renders the page (${home.status})`);
    const asset = html.match(/\/assets\/[^"']+\.(?:js|css)/)?.[0];
    ok(!!asset && (await fetch(A + asset)).status === 200, `a built asset is served as a static file (${asset ?? "none found"})`);
    if (existsSync(join(root, "src", "routes", "api", "data"))) {
      // the first data kind the site has (the error for an unknown kind lists them), answered by the function
      const kinds = await fetch(`${A}/api/data/__none`).then((r) => r.json(), () => ({}));
      const kind = /Kinds: ([^,\s]+)/.exec(kinds.error ?? "")?.[1] ?? "token";
      const data = await fetch(`${A}/api/data/${kind}`).then(async (r) => ({ status: r.status, body: await r.json() }), () => null);
      ok(!!data && data.status < 500 && typeof data.body?.source === "string", `GET /api/data/${kind} answers through the function (${data?.status ?? "no answer"})`);
    }

    const hasAuth = existsSync(join(root, "src", "routes", "api", "auth"));
    if (!hasAuth) console.log("skip the site has no wallet sign-in");
    // Sign In With Solana across instances
    if (hasAuth) {
      const fields = await fetch(`${A}/api/auth/nonce`).then((r) => r.json(), () => ({}));
      ok(/^[0-9a-f]{60}$/.test(fields.nonce ?? ""), "instance A issues a self-checking nonce");
      const { publicKey, privateKey } = generateKeyPairSync("ed25519");
      const address = base58(Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url"));
      let message = `${fields.domain} wants you to sign in with your Solana account:\n${address}`;
      if (fields.statement) message += `\n\n${fields.statement}`;
      const lines = [["URI", fields.uri], ["Version", fields.version], ["Chain ID", fields.chainId], ["Nonce", fields.nonce], ["Issued At", fields.issuedAt], ["Expiration Time", fields.expirationTime]];
      message += `\n\n${lines.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}`;
      const body = JSON.stringify({ address, message: Buffer.from(message).toString("base64"), signature: sign(null, Buffer.from(message), privateKey).toString("base64") });
      const post = (u) => fetch(`${u}/api/auth/verify`, { method: "POST", headers: { "content-type": "application/json" }, body });
      const v = await post(B);
      const vBody = await v.json().catch(() => ({}));
      ok(v.status === 200 && vBody.address === address, `instance B verifies A's nonce and the signature (${v.status}${vBody.error ? `: ${vBody.error}` : ""})`);
      const cookie = v.headers.getSetCookie().find((c) => c.startsWith("kit_session="))?.split(";")[0];
      ok(!!cookie, "B sets the session cookie");
      for (const [name, u] of [["A", A], ["B", B]]) {
        const me = await fetch(`${u}/api/auth/me`, { headers: { cookie: cookie ?? "" } }).then((r) => r.json(), () => ({}));
        ok(me.address === address, `the session works on instance ${name}`);
      }
      ok((await post(B)).status === 401, "a replay on the same instance is refused");

      const c = await fetch(`${C}/api/auth/nonce`);
      const cBody = await c.json().catch(() => ({}));
      ok(c.status === 503 && /SESSION_SECRET/.test(cBody.error ?? ""), "without SESSION_SECRET sign-in answers 503 and names the fix");
    }
  } finally {
    for (const p of procs) p.kill();
  }
  finish(fails);
}

function finish(fails) {
  console.log(fails.length ? `\nvercel-check: ${fails.length} failed` : "\nvercel-check: the site deploys on Vercel (.vercel/output is the build)");
  process.exit(fails.length ? 1 : 0);
}

function base58(bytes) {
  const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let n = BigInt("0x" + (Buffer.from(bytes).toString("hex") || "0"));
  let s = "";
  while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; s = "1" + s; }
  return s;
}
