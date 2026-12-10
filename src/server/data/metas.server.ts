import type { Change, Meta, MetaBoard, MetaCoin } from "@/murmur/types";
import { TtlCache } from "../cache.server";
import { SourceError } from "./sources.server";
import snapshot from "./metas.snapshot.json";

// The metas: DexScreener's trending list (https://api.dexscreener.com/metas/trending/v1) plus the coins in each meta
// (https://api.dexscreener.com/metas/meta/v1/<slug>). The API is multi-chain; Murmur keeps Solana only, so every
// figure (market cap, volume, liquidity, the change over 5 m, 1 h, 6 h and 24 h) is summed again from the Solana
// coins. Read on the server, cached 60 s (src/server/data/index.server.ts), never from the browser.
// Example data (DATA=example): a real read from 2026-10-31 in metas.snapshot.json (scripts/snapshot-metas.mjs).

const API = "https://api.dexscreener.com/metas";
const TIMEOUT = 8000;
const MAX_POINTS = 64;
const HOUR = 3_600_000;

export interface RawMeta {
  slug: string;
  name: string;
  description?: string;
  marketCap?: number;
  tokenCount?: number;
}
export interface RawPair {
  chainId?: string;
  url?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  priceChange?: Partial<Record<"m5" | "h1" | "h6" | "h24", number>>;
  volume?: { h24?: number };
  liquidity?: { usd?: number };
  marketCap?: number | null;
  fdv?: number | null;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The change of a sum of market caps, from each coin's own change (a coin with no trades in the window: 0). */
function sumChange(pairs: { cap: number; pc: RawPair["priceChange"] }[], k: keyof Change): number | null {
  let now = 0;
  let then = 0;
  let any = false;
  for (const { cap, pc } of pairs) {
    const c = num(pc?.[k]);
    if (c != null) any = true;
    now += cap;
    then += cap / (1 + (c ?? 0) / 100);
  }
  return any && then > 0 ? ((now - then) / then) * 100 : null;
}

export function buildMeta(m: RawMeta, rawPairs: RawPair[], isNew: boolean): Meta | null {
  const seen = new Set<string>();
  const pairs = rawPairs
    .filter((p) => p.chainId === "solana" && p.baseToken?.address)
    .filter((p) => (seen.has(p.baseToken!.address!) ? false : (seen.add(p.baseToken!.address!), true)))
    .map((p) => ({ p, cap: num(p.marketCap) ?? num(p.fdv) ?? 0, pc: p.priceChange }))
    .sort((a, b) => b.cap - a.cap);
  if (pairs.length === 0) return null;
  const marketCap = pairs.reduce((s, x) => s + x.cap, 0);
  const change: Change = { m5: sumChange(pairs, "m5"), h1: sumChange(pairs, "h1"), h6: sumChange(pairs, "h6"), h24: sumChange(pairs, "h24") };
  const back = (c: number | null) => marketCap / (1 + (c ?? 0) / 100);
  const coin = ({ p, cap }: (typeof pairs)[number]): MetaCoin => ({
    mint: p.baseToken!.address!,
    symbol: String(p.baseToken?.symbol ?? "?").trim().slice(0, 16),
    name: String(p.baseToken?.name ?? "").trim().slice(0, 48),
    marketCap: cap || null,
    change1h: num(p.priceChange?.h1),
    url: typeof p.url === "string" && p.url.startsWith("https://dexscreener.com/") ? p.url : null,
  });
  return {
    slug: m.slug,
    name: m.name,
    description: String(m.description ?? "").slice(0, 80),
    coins: pairs.length,
    marketCap,
    volume24h: pairs.reduce((s, x) => s + (num(x.p.volume?.h24) ?? 0), 0),
    liquidity: pairs.reduce((s, x) => s + (num(x.p.liquidity?.usd) ?? 0), 0),
    change,
    path: [back(change.h24), back(change.h6), back(change.h1), back(change.m5), marketCap],
    leaders: pairs.slice(0, 3).map(coin),
    caps: pairs.slice(0, MAX_POINTS).map((x) => Math.round(x.cap)),
    isNew,
  };
}

export function buildBoard(trending: RawMeta[], details: Record<string, RawPair[] | undefined>, at: string, isNew: (slug: string) => boolean, contract: string | null): MetaBoard {
  const metas = trending
    .map((m) => (details[m.slug] ? buildMeta(m, details[m.slug]!, isNew(m.slug)) : null))
    .filter((m): m is Meta => m != null)
    .sort((a, b) => b.marketCap - a.marketCap);
  const ranked = metas.filter((m) => m.coins >= 3 && m.change.h1 != null).sort((a, b) => b.change.h1! - a.change.h1!);
  let self: MetaBoard["self"] = null;
  if (contract)
    for (const m of metas) {
      const pairs = (details[m.slug] ?? []).filter((p) => p.chainId === "solana").sort((a, b) => (num(b.marketCap) ?? 0) - (num(a.marketCap) ?? 0));
      const rank = pairs.findIndex((p) => p.baseToken?.address === contract);
      if (rank >= 0 && rank < MAX_POINTS) self = { slug: m.slug, rank };
    }
  return { metas, lit: ranked[0] && ranked[0].change.h1! > 0 ? ranked[0].slug : null, at, self };
}

/* -------------------------------------------------------------------- example */

const snap = snapshot as unknown as { at: string; trending: RawMeta[]; details: Record<string, RawPair[]> };
/** In the example, the smallest meta plays the new one, so the "murmur at the edge" state shows. */
const EXAMPLE_NEW = [...snap.trending].sort((a, b) => (a.marketCap ?? 0) - (b.marketCap ?? 0))[0]?.slug;

export const exampleMetas = (contract: string | null): MetaBoard => buildBoard(snap.trending, snap.details, snap.at, (s) => s === EXAMPLE_NEW, contract);

/* -------------------------------------------------------------------- live */

const started = Date.now();
const firstSeen = new Map<string, number>();
const metaCache = new TtlCache<RawPair[]>(200);

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { accept: "application/json" } });
  if (!r.ok) throw new SourceError(`DexScreener answered ${r.status}`, "upstream");
  return (await r.json()) as T;
}

/** Four at a time, so a refresh is about 19 calls spread over a second or two. */
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array(items.length).fill(null);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]).catch(() => null);
      }
    }),
  );
  return out;
}

export async function liveMetas(contract: string | null): Promise<MetaBoard> {
  const trending = await get<RawMeta[]>(`${API}/trending/v1`);
  if (!Array.isArray(trending)) throw new SourceError("DexScreener sent no metas.", "upstream");
  const now = Date.now();
  for (const m of trending) if (!firstSeen.has(m.slug)) firstSeen.set(m.slug, now);
  const lists = await pool(trending, 4, (m) =>
    metaCache.wrap(m.slug, 55_000, async () => (await get<{ pairs?: RawPair[] }>(`${API}/meta/v1/${encodeURIComponent(m.slug)}`)).pairs ?? []).then((r) => r.value),
  );
  const details: Record<string, RawPair[]> = {};
  trending.forEach((m, k) => {
    if (lists[k]) details[m.slug] = lists[k]!;
  });
  if (trending.length > 0 && Object.keys(details).length === 0) throw new SourceError("DexScreener didn't answer for any meta.", "upstream");
  // new: first seen after the server's first few minutes, and within the hour
  const isNew = (slug: string) => {
    const t = firstSeen.get(slug) ?? 0;
    return t - started > 5 * 60_000 && now - t < HOUR;
  };
  return buildBoard(trending, details, new Date(now).toISOString(), isNew, contract);
}
