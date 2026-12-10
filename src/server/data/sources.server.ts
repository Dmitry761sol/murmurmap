import type { Balance, Holders, TokenStats } from "@/kit/data/types";
import { env } from "../env.server";

// Live sources. DexScreener needs no key; Helius needs HELIUS_API_KEY (the free plan is enough).
// Every call has a timeout. Add a site's own sources here and wire them in ./index.server.ts.

const TIMEOUT = 8000;
const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export class SourceError extends Error {
  constructor(
    message: string,
    public reason: "not-found" | "no-key" | "upstream",
  ) {
    super(message);
  }
}

/* -------------------------------------------------------------------- DexScreener */

interface DexPair {
  dexId?: string;
  url?: string;
  priceUsd?: string;
  marketCap?: number;
  fdv?: number;
  volume?: { h24?: number };
  liquidity?: { usd?: number };
  priceChange?: { h24?: number };
}

export async function dexscreenerToken(mint: string): Promise<TokenStats> {
  const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, { signal: AbortSignal.timeout(TIMEOUT), headers: { accept: "application/json" } });
  if (!r.ok) throw new SourceError(`DexScreener answered ${r.status}`, "upstream");
  const pairs = (await r.json()) as DexPair[];
  if (!Array.isArray(pairs) || pairs.length === 0) throw new SourceError("No trading pair yet.", "not-found");
  const p = [...pairs].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  return {
    mint,
    priceUsd: num(p.priceUsd),
    marketCap: num(p.marketCap),
    fdv: num(p.fdv),
    volume24h: num(p.volume?.h24),
    liquidityUsd: num(p.liquidity?.usd),
    change24h: num(p.priceChange?.h24),
    pairUrl: p.url ?? null,
    dex: p.dexId ?? null,
  };
}

/* -------------------------------------------------------------------- Helius */

async function helius<T>(method: string, params: unknown): Promise<T> {
  const key = env("HELIUS_API_KEY");
  if (!key) throw new SourceError("Set HELIUS_API_KEY for live holder data.", "no-key");
  const r = await fetch(`https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: method, method, params }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!r.ok) throw new SourceError(`Helius answered ${r.status}`, "upstream");
  const j = (await r.json()) as { result?: T; error?: { message?: string } };
  if (j.error || j.result === undefined) throw new SourceError(`Helius: ${j.error?.message ?? "no result"}`, "upstream");
  return j.result;
}

/** Holders with a balance above zero. Pages through token accounts (1,000 a page) up to HELIUS_MAX_PAGES. */
export async function heliusHolders(mint: string): Promise<Holders> {
  const maxPages = Number(env("HELIUS_MAX_PAGES") ?? 20);
  const owners = new Set<string>();
  let page = 1;
  for (; page <= maxPages; page++) {
    const res = await helius<{ token_accounts?: { owner: string; amount: number | string }[] }>("getTokenAccounts", { mint, page, limit: 1000, options: { showZeroBalance: false } });
    const list = res.token_accounts ?? [];
    for (const a of list) if (Number(a.amount) > 0) owners.add(a.owner);
    if (list.length < 1000) break;
  }
  return { mint, count: owners.size, capped: page > maxPages };
}

/** How much of `mint` a wallet holds, in whole tokens. */
export async function heliusBalance(owner: string, mint: string): Promise<Balance> {
  const res = await helius<{ value: { account: { data: { parsed?: { info?: { tokenAmount?: { uiAmount?: number | null } } } } } }[] }>("getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed" }]);
  const amount = res.value.reduce((sum, a) => sum + (a.account.data.parsed?.info?.tokenAmount?.uiAmount ?? 0), 0);
  return { owner, mint, amount };
}
