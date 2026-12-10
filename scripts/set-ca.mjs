#!/usr/bin/env node
// pnpm ca <mint>    set the coin's contract address (CA): checks it, writes project.json, says what's next
// pnpm ca --clear   back to pre-launch (contract null)
// pnpm ca           print the current CA
//
// project.json's `contract` is the one source of truth: the site (footer, contract box, buy links, holder count,
// perks, burn, the Blink, the server's data) and the team scripts all read it, through src/project.ts and the
// on-chain config (`onchain.mint ?? contract`). This script sets `contract` and keeps `onchain.mint` null, so the
// two can't disagree. It reads the chain (one getAccountInfo) and never sends anything.
//
// Options: --project <path> (another project.json, e.g. a copy), --offline (skip the chain check),
//          --cluster mainnet|devnet (default: project.json onchain.cluster, else mainnet).
// RPC: SOLANA_RPC_URL, else project.json onchain.rpc, else HELIUS_API_KEY, else the public RPC. Never printed.

import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const APP = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const PUBLIC_RPC = { mainnet: "https://api.mainnet-beta.solana.com", devnet: "https://api.devnet.solana.com" };
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** base58 → bytes, or null when it isn't base58 */
export function decodeBase58(s) {
  if (typeof s !== "string" || !s.length) return null;
  let n = 0n;
  for (const ch of s) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    n = n * 58n + BigInt(v);
  }
  const bytes = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const ch of s) {
    if (ch !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

/** why an address is wrong, or null when it is a Solana address (base58 of exactly 32 bytes) */
export function addressProblem(s) {
  if (typeof s !== "string" || !s.trim()) return "it's empty";
  const t = s.trim();
  if (/^0x/i.test(t)) return "it looks like an EVM address (0x…), not a Solana one";
  if (/[^1-9A-HJ-NP-Za-km-z]/.test(t)) return "it has characters base58 doesn't use (0, O, I, l, spaces or punctuation)";
  const b = decodeBase58(t);
  if (!b || b.length !== 32) return `it decodes to ${b ? b.length : 0} bytes, not 32`;
  return null;
}

function loadEnvFiles() {
  for (const f of [join(APP, ".env"), join(APP, "team", ".env")]) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !line.trimStart().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
}

function rpcUrl(project, cluster) {
  const e = (k) => (process.env[k] ? process.env[k] : undefined);
  if (e("SOLANA_RPC_URL")) return e("SOLANA_RPC_URL");
  if (project.onchain?.rpc) return project.onchain.rpc;
  if (e("HELIUS_API_KEY")) return `https://${cluster === "devnet" ? "devnet" : "mainnet"}.helius-rpc.com/?api-key=${encodeURIComponent(e("HELIUS_API_KEY"))}`;
  return PUBLIC_RPC[cluster];
}
const hostOf = (u) => {
  try {
    return new URL(u).host;
  } catch {
    return "(rpc)";
  }
};

/** Reads the mint from the chain: its program, decimals, supply and authorities. */
export async function readMint(url, mint) {
  let j;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "jsonParsed", commitment: "confirmed" }] }),
      signal: AbortSignal.timeout(20_000),
    });
    j = await r.json();
  } catch (e) {
    return { reach: false, why: String(e?.cause?.code ?? e?.name ?? "no answer") };
  }
  if (j.error) return { reach: false, why: `the RPC said ${String(j.error.message ?? "an error").replace(/api[-_]?key=[^&\s]+/gi, "api-key=…").slice(0, 120)}` };
  const v = j.result?.value;
  if (!v) return { reach: true, exists: false };
  const isToken = v.owner === TOKEN || v.owner === TOKEN_2022;
  const parsed = v.data?.parsed;
  if (!isToken || parsed?.type !== "mint") return { reach: true, exists: true, mint: false, owner: v.owner, type: parsed?.type ?? null };
  const i = parsed.info;
  return { reach: true, exists: true, mint: true, program: v.owner === TOKEN ? "SPL Token" : "Token-2022", decimals: i.decimals, supply: String(i.supply), mintAuthority: i.mintAuthority ?? null, freezeAuthority: i.freezeAuthority ?? null, extensions: (i.extensions ?? []).map((x) => x.extension) };
}

const grouped = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
function units(raw, decimals) {
  const a = BigInt(raw);
  const u = 10n ** BigInt(decimals);
  const f = decimals ? (a % u).toString().padStart(decimals, "0").replace(/0+$/, "") : "";
  return grouped((a / u).toString()) + (f ? `.${f.slice(0, 4)}` : "");
}

/** The project.json change: contract set (or null), onchain.mint null when present. Pure. */
export function withContract(project, mint) {
  const next = { ...project, contract: mint };
  if (project.onchain && typeof project.onchain === "object" && "mint" in project.onchain && project.onchain.mint !== null) next.onchain = { ...project.onchain, mint: null };
  return next;
}

function writeProject(file, obj) {
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n");
  renameSync(tmp, file);
}

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "--") continue;
    if (t === "--project" || t === "--cluster") a[t.slice(2)] = argv[++i];
    else if (t.startsWith("--project=") || t.startsWith("--cluster=")) a[t.slice(2, t.indexOf("="))] = t.slice(t.indexOf("=") + 1);
    else if (t.startsWith("--")) a[t.slice(2)] = true;
    else a._.push(t);
  }
  return a;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  const say = (s = "") => console.log(s);
  if (a.help) {
    say("pnpm ca <mint> | pnpm ca --clear | pnpm ca   [--project <project.json>] [--offline] [--cluster mainnet|devnet]");
    return 0;
  }
  const file = resolve(a.project ?? join(APP, "project.json"));
  if (!existsSync(file)) {
    console.error(`No project.json at ${file}.`);
    return 1;
  }
  const text = readFileSync(file, "utf8");
  const project = JSON.parse(text);
  const name = `$${String(project.ticker ?? project.name ?? "COIN").replace(/^\$/, "")}`;
  const where = relative(process.cwd(), file) || file;
  const ocMint = project.onchain && typeof project.onchain === "object" ? (project.onchain.mint ?? null) : null;

  if (!a._.length && !a.clear) {
    if (project.contract) say(`${name}'s CA: ${project.contract}`);
    else say(`${name} has no CA yet (pre-launch). Set it with: pnpm ca <mint>`);
    if (ocMint && ocMint !== project.contract) say(`Note: onchain.mint is ${ocMint}, which overrides contract for the on-chain pieces. pnpm ca <mint> sets both to agree.`);
    return 0;
  }

  if (a.clear) {
    if (a._.length) {
      console.error("Use either pnpm ca <mint> or pnpm ca --clear, not both.");
      return 2;
    }
    writeProject(file, withContract(project, null));
    say(`Cleared: ${where} has no CA (contract null), so the site is pre-launch again ("soon" where the CA would be).`);
    say("Next: rebuild (pnpm build or pnpm qa) and redeploy.");
    return 0;
  }

  if (a._.length > 1) {
    console.error("Give one address: pnpm ca <mint>");
    return 2;
  }
  const mint = a._[0].trim();
  const bad = addressProblem(mint);
  if (bad) {
    console.error(`"${mint}" isn't a Solana address: ${bad}. Nothing was changed.`);
    return 1;
  }

  loadEnvFiles();
  const cluster = a.cluster === "devnet" || (!a.cluster && project.onchain?.cluster === "devnet") ? "devnet" : "mainnet";
  if (a.offline) say(`Not checked on-chain (--offline). Make sure ${mint} is ${name}'s mint.`);
  else {
    const url = rpcUrl(project, cluster);
    const m = await readMint(url, mint);
    if (!m.reach) {
      console.error(`Couldn't reach ${cluster} (${hostOf(url)}: ${m.why}). Nothing was changed. Try again, or pass --offline to set it without the check.`);
      return 1;
    }
    if (!m.exists) {
      console.error(`${mint} doesn't exist on ${cluster} (checked via ${hostOf(url)}). Nothing was changed. Is it the right address, and the right cluster?`);
      return 1;
    }
    if (!m.mint) {
      console.error(`${mint} exists on ${cluster} but isn't a token mint (${m.type ? `it's a ${m.type} account` : `its owner is ${m.owner}`}). Nothing was changed. A CA is the mint address (on pump.fun, the one ending in "pump").`);
      return 1;
    }
    say(`Checked on ${cluster} (${hostOf(url)}): a ${m.program} mint, ${m.decimals} decimals, supply ${units(m.supply, m.decimals)}.`);
    say(m.mintAuthority ? `Note: it still has a mint authority (${m.mintAuthority}): more tokens can be made. Information only.` : "Mint authority: none (no more can be made).");
    say(m.freezeAuthority ? `Note: it has a freeze authority (${m.freezeAuthority}): token accounts can be frozen. Information only.` : "Freeze authority: none.");
    if (m.extensions?.length) say(`Token-2022 extensions: ${m.extensions.join(", ")}.`);
  }

  if (project.contract === mint && (ocMint === null || ocMint === mint)) say(`${where} already has this CA.`);
  writeProject(file, withContract(project, mint));
  say(`Written: ${where} contract = ${mint}${ocMint && ocMint !== mint ? ` (onchain.mint was ${ocMint}; now null, so everything uses contract)` : ""}.`);
  say("");
  say("Next:");
  say("  1. Rebuild and redeploy the site: pnpm qa (or pnpm build), then deploy as usual.");
  say("     Everything that shows or uses the CA reads it from project.json: the contract box and footer, the buy links,");
  say("     the holder count and the server's data, and (where the site has them) perks, burn and the Blink.");
  if (existsSync(join(APP, "team"))) say("  2. The team scripts read it too: pnpm team snapshot (see HOLDER-FEATURES.md).");
  if (existsSync(join(APP, "HOLDER-FEATURES.md"))) say(`  ${existsSync(join(APP, "team")) ? 3 : 2}. The guide: HOLDER-FEATURES.md.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => (process.exitCode = code),
    (e) => {
      console.error(`Error: ${e?.message ?? e}`);
      process.exitCode = 1;
    },
  );
}
