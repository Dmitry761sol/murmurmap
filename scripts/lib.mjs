// Shared by qa.mjs, brand.mjs and shot.mjs: the project, its ports, the lock check, servers and Chromium.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const project = JSON.parse(readFileSync(join(root, "project.json"), "utf8"));
export const PORT = Number(project.port);
export const DEV_BASE = `http://127.0.0.1:${PORT}`;
export const PREVIEW_BASE = `http://127.0.0.1:${PORT + 100}`;
export const CHROMIUM = process.env.CHROMIUM ?? "/usr/bin/chromium";

/** Chromium runs one at a time across every Tonka app (15 GB shared by several builders). The npm scripts take
 *  /tmp/tonka-chromium.lock with flock and set TONKA_LOCK; running the script directly is refused. */
export function requireLock(name = "chromium") {
  if (process.env.TONKA_LOCK === name) return;
  console.error(`Run this through its npm script (pnpm qa, pnpm brand, pnpm shot): the script holds /tmp/tonka-${name}.lock.`);
  process.exit(2);
}

/** What answers on `base`: "ours" (this project), "other" (something else holds the port) or null. */
export async function whoIsOn(base) {
  try {
    const r = await fetch(`${base}/`, { signal: AbortSignal.timeout(4000) });
    const html = await r.text();
    return html.includes(`<meta name="tonka:slug" content="${project.slug}"`) ? "ours" : "other";
  } catch {
    return null;
  }
}

const children = new Set();
const killAll = () => {
  for (const c of children) {
    try {
      process.kill(-c.pid, "SIGTERM");
    } catch {
      /* gone */
    }
  }
  children.clear();
};
process.on("exit", killAll);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => (killAll(), process.exit(130)));

function startVite(args, env = {}) {
  const child = spawn(join(root, "node_modules", ".bin", "vite"), args, { cwd: root, stdio: ["ignore", "ignore", "pipe"], detached: true, env: { ...process.env, ...env } });
  let err = "";
  child.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
  children.add(child);
  return {
    stop() {
      children.delete(child);
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        /* gone */
      }
    },
    err: () => err,
  };
}

async function waitFor(base, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((await whoIsOn(base)) === "ours") return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

/** The dev server on `port`: reuse the builder's own when it runs, otherwise start one and stop it afterwards. */
export async function ensureDev() {
  const who = await whoIsOn(DEV_BASE);
  if (who === "ours") return { base: DEV_BASE, stop: () => {} };
  if (who === "other") throw new Error(`port ${PORT} answers but it isn't ${project.slug}. Check: ss -ltnp | grep ${PORT}`);
  const s = startVite(["dev"]);
  if (!(await waitFor(DEV_BASE, 60_000))) {
    s.stop();
    throw new Error(`vite dev did not start on ${PORT}:\n${s.err()}`);
  }
  return { base: DEV_BASE, stop: s.stop };
}

/** A fresh `vite preview` of dist/ on port + 100 with the given env (QA: DATA=example, AI=off). */
export async function startPreview(env) {
  if (await whoIsOn(PREVIEW_BASE)) throw new Error(`port ${PORT + 100} is busy (an old preview?). Stop it first: ss -ltnp | grep ${PORT + 100}`);
  const s = startVite(["preview"], env);
  if (!(await waitFor(PREVIEW_BASE, 30_000))) {
    s.stop();
    throw new Error(`vite preview did not start on ${PORT + 100}:\n${s.err()}`);
  }
  return { base: PREVIEW_BASE, stop: s.stop };
}

/** Chromium flags that keep every request on this machine: anything not on loopback goes to a dead proxy and
 *  fails, and no host name but localhost resolves. */
export const LOCAL_ONLY_ARGS = ["--proxy-server=http://127.0.0.1:9", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"];

export async function launchChromium(chromium, { localOnly = true } = {}) {
  return chromium.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage", ...(localOnly ? LOCAL_ONLY_ARGS : [])] });
}

/** Call onRemote for every request that tries to leave this machine (the flags above make it fail). */
export function watchRemote(ctx, base, onRemote) {
  const origin = new URL(base).origin;
  ctx.on("request", (r) => {
    const u = r.url();
    if (!(u.startsWith(origin) || /^(data|blob|about):/.test(u))) onRemote(u);
  });
}

/** "/" → "home", "/kit?launch=live" → "kit-launch-live" */
export const routeName = (route) =>
  (route.replace(/^\/|\/$/g, "").replace(/[/?&=]+/g, "-").replace(/[^a-z0-9-]/gi, "") || "home").replace(/^-/, "home-");
