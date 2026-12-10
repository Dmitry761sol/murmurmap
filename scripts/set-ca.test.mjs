// Tests for pnpm ca (scripts/set-ca.mjs), on copies of project.json only (never the real one), plus the proof that
// project.json's `contract` is the one source of the CA in this app. Run: pnpm test:ca
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { addressProblem, withContract } from "./set-ca.mjs";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(APP, "scripts", "set-ca.mjs");
const REAL = join(APP, "project.json");
const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // any real-looking mint for the copies (BONK's)
const realBefore = readFileSync(REAL, "utf8");

function copy() {
  const dir = mkdtempSync(join(tmpdir(), "set-ca-test-"));
  const p = join(dir, "project.json");
  copyFileSync(REAL, p);
  return p;
}
function run(args, env = {}) {
  // async, so a local test RPC in this process can answer
  return new Promise((done) => {
    const c = spawn(process.execPath, [SCRIPT, ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env }, cwd: APP });
    let out = "";
    let err = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (err += d));
    c.on("close", (code) => done({ code, out, err }));
  });
}
const read = (p) => JSON.parse(readFileSync(p, "utf8"));

/** a local JSON-RPC that answers getAccountInfo from a map of answers */
async function fakeRpc(table) {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const { id, params } = JSON.parse(body);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ jsonrpc: "2.0", id, result: { context: { slot: 1 }, value: table[params[0]] ?? null } }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}/?api-key=SECRET123`, close: () => server.close() };
}
const mintAccount = (over = {}) => ({ owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", lamports: 1, data: { parsed: { type: "mint", info: { decimals: 6, supply: "999999999000000", mintAuthority: null, freezeAuthority: null, ...over } } } });

describe("pnpm ca", () => {
  test("addresses: base58 of 32 bytes, nothing else", () => {
    assert.equal(addressProblem(MINT), null);
    assert.equal(addressProblem("So11111111111111111111111111111111111111112"), null);
    assert.match(addressProblem("0x6b175474e89094c44da98b954eedeac495271d0f"), /EVM/);
    assert.match(addressProblem("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB26O"), /characters/);
    assert.match(addressProblem("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1p"), /bytes, not 32/);
    assert.match(addressProblem(""), /empty/);
  });

  test("sets contract (offline), keeps everything else byte for byte, and onchain.mint null", async () => {
    const p = copy();
    const before = readFileSync(p, "utf8");
    const r = await run(["--project", p, "--offline", MINT]);
    assert.equal(r.code, 0, r.err);
    const after = readFileSync(p, "utf8");
    const obj = read(p);
    assert.equal(obj.contract, MINT);
    if (obj.onchain && "mint" in obj.onchain) assert.equal(obj.onchain.mint, null);
    // only the contract line changed
    const a = before.split("\n");
    const b = after.split("\n");
    assert.equal(a.length, b.length);
    const changed = a.map((l, i) => (l === b[i] ? null : i)).filter((i) => i !== null);
    assert.equal(changed.length, 1);
    assert.match(b[changed[0]], new RegExp(`"contract": "${MINT}"`));
    assert.match(r.out, /Next:/);
  });

  test("a disagreeing onchain.mint is set back to null", async () => {
    const p = copy();
    const o = read(p);
    writeFileSync(p, JSON.stringify({ ...o, onchain: { ...(o.onchain ?? {}), mint: "So11111111111111111111111111111111111111112" } }, null, 2) + "\n");
    const r = await run(["--project", p, "--offline", MINT]);
    assert.equal(r.code, 0, r.err);
    assert.equal(read(p).onchain.mint, null);
    assert.deepEqual(withContract({ contract: null }, MINT), { contract: MINT }, "no onchain block: nothing added");
  });

  test("refuses a bad address and changes nothing", async () => {
    const p = copy();
    const before = readFileSync(p, "utf8");
    for (const bad of ["0x6b175474e89094c44da98b954eedeac495271d0f", "not-an-address", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1p"]) {
      const r = await run(["--project", p, bad]);
      assert.equal(r.code, 1, bad);
      assert.match(r.err, /isn't a Solana address/);
    }
    assert.equal(readFileSync(p, "utf8"), before);
  });

  test("on-chain: prints decimals, supply and authorities; refuses a missing account or a non-mint; never prints the RPC key", async () => {
    const wallet = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
    const missing = "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9";
    const rpc = await fakeRpc({ [MINT]: mintAccount({ mintAuthority: "2ojv9BAiHUrvsm9gxDe7fJSzbNZSJcxZvf8dqmWGHG8S" }), [wallet]: { owner: "11111111111111111111111111111111", lamports: 5, data: ["", "base64"] } });
    try {
      const p = copy();
      const ok = await run(["--project", p, MINT], { SOLANA_RPC_URL: rpc.url });
      assert.equal(ok.code, 0, ok.err);
      assert.match(ok.out, /SPL Token mint, 6 decimals, supply 999,999,999/);
      assert.match(ok.out, /still has a mint authority/);
      assert.match(ok.out, /Freeze authority: none/);
      assert.equal(read(p).contract, MINT);
      const before = readFileSync(p, "utf8");
      const notMint = await run(["--project", p, wallet], { SOLANA_RPC_URL: rpc.url });
      assert.equal(notMint.code, 1);
      assert.match(notMint.err, /isn't a token mint/);
      const gone = await run(["--project", p, missing], { SOLANA_RPC_URL: rpc.url });
      assert.equal(gone.code, 1);
      assert.match(gone.err, /doesn't exist/);
      assert.equal(readFileSync(p, "utf8"), before, "a refused address changes nothing");
      for (const r of [ok, notMint, gone]) assert.equal((r.out + r.err).includes("SECRET123"), false, "the key never shows");
    } finally {
      rpc.close();
    }
  });

  test("an unreachable RPC changes nothing unless --offline", async () => {
    const p = copy();
    const before = readFileSync(p, "utf8");
    const r = await run(["--project", p, MINT], { SOLANA_RPC_URL: "http://127.0.0.1:9/" });
    assert.equal(r.code, 1);
    assert.match(r.err, /Couldn't reach/);
    assert.equal(readFileSync(p, "utf8"), before);
  });

  test("--clear goes back to pre-launch; no argument prints the CA", async () => {
    const p = copy();
    await run(["--project", p, "--offline", MINT]);
    const shown = await run(["--project", p]);
    assert.match(shown.out, new RegExp(`CA: ${MINT}`));
    const c = await run(["--project", p, "--clear"]);
    assert.equal(c.code, 0, c.err);
    assert.equal(read(p).contract, null);
    const none = await run(["--project", p]);
    assert.match(none.out, /no CA yet/);
  });

  test("the real project.json was never touched", () => {
    assert.equal(readFileSync(REAL, "utf8"), realBefore);
  });
});

/* ---------------------------------------------------------------- one source */

function files(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(f)) out.push(p);
  }
  return out;
}

describe("one source for the CA", () => {
  const src = files(join(APP, "src"));
  const runtime = src.filter((f) => !/\.test\.tsx?$/.test(f));

  test("only src/project.ts imports project.json, and it reads contract from it", () => {
    const importers = src.filter((f) => /from\s+["'][^"']*project\.json["']|require\(["'][^"']*project\.json["']\)/.test(readFileSync(f, "utf8")));
    assert.deepEqual(importers.map((f) => relative(APP, f)), ["src/project.ts"]);
    assert.match(readFileSync(join(APP, "src/project.ts"), "utf8"), /contract:\s*\(raw as Raw\)\.contract/);
  });

  test("nothing reads a mint or contract from the environment", () => {
    const hits = runtime.filter((f) => /process\.env\.[A-Z_]*(MINT|CONTRACT|TOKEN_ADDRESS)\b|env\(\s*["'][A-Z_]*(MINT|CONTRACT)["']\s*\)/.test(readFileSync(f, "utf8")));
    assert.deepEqual(hits.map((f) => relative(APP, f)), []);
  });

  test("the launch state and the server's data read project.contract", () => {
    assert.match(readFileSync(join(APP, "src/kit/launch.ts"), "utf8"), /launchFrom\(project\.contract/);
    const data = join(APP, "src/server/data/index.server.ts");
    if (existsSync(data)) assert.match(readFileSync(data, "utf8"), /project\.contract/);
  });

  test("the CA, once set, is hard-coded nowhere else", () => {
    const ca = read(REAL).contract;
    if (!ca) return; // pre-launch: nothing to look for
    const hits = [...runtime, ...files(join(APP, "scripts"))].filter((f) => !f.endsWith("set-ca.test.mjs") && readFileSync(f, "utf8").includes(ca));
    assert.deepEqual(hits.map((f) => relative(APP, f)), []);
  });

  test("set on a copy, the on-chain config's mint is that CA (onchain.mint ?? contract)", () => {
    const config = join(APP, "src/kit/onchain/config.ts");
    const hooks = join(APP, "scripts/ts-hooks.mjs");
    if (!existsSync(config) || !existsSync(hooks)) return; // no on-chain kit in this app
    const p = copy();
    const project = withContract(read(p), MINT);
    const code = `import { resolveOnchain } from ${JSON.stringify(config)}; const p = ${JSON.stringify(project)}; const r = resolveOnchain(p); console.log(JSON.stringify({ mint: r.mintAddress }));`;
    const r = spawnSync(process.execPath, ["--import", hooks, "--input-type=module", "-e", code], { cwd: APP, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout.trim().split("\n").pop()).mint, MINT);
  });
});
