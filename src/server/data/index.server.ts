import { project } from "@/project";
import { EXAMPLE_CONTRACT, exampleBalance, exampleHolders, exampleToken } from "@/kit/data/example";
import type { DataEnvelope, DataSource } from "@/kit/data/types";
import { isAddress } from "@/kit/format";
import { TtlCache } from "../cache.server";
import { dataMode } from "../env.server";
import { SourceError, dexscreenerToken, heliusBalance, heliusHolders } from "./sources.server";
import { exampleMetas, liveMetas } from "./metas.server";

// /api/data/<kind>: one adapter per kind, cached. DATA=example (the default) answers from example data with no
// network at all, so the site works offline and QA is deterministic; DATA=live reads DexScreener and Helius.
// Add a kind: one entry in ADAPTERS (the example answer and the live one). The browser reads it with
// useData("<kind>") from src/kit.

type Envelope = DataEnvelope<unknown>;
interface Adapter {
  /** seconds a live answer stays fresh */
  ttl: number;
  source: DataSource;
  example: (q: Query) => unknown;
  live: (q: Query) => Promise<unknown>;
  /** needs the coin's contract (before launch: answers "prelaunch" in live mode) */
  needsMint?: boolean;
  /** query params that must be a Solana address */
  addressParams?: string[];
}
interface Query {
  mint: string;
  params: URLSearchParams;
}

export const ADAPTERS: Record<string, Adapter> = {
  // Murmur's own: DexScreener's trending metas, Solana coins only (./metas.server.ts)
  metas: { ttl: 60, source: "dexscreener", example: () => exampleMetas(project.contract), live: () => liveMetas(project.contract) },
  token: { ttl: 60, source: "dexscreener", needsMint: true, example: (q) => exampleToken(q.mint), live: (q) => dexscreenerToken(q.mint) },
  holders: { ttl: 600, source: "helius", needsMint: true, example: (q) => exampleHolders(q.mint), live: (q) => heliusHolders(q.mint) },
  balance: {
    ttl: 30,
    source: "helius",
    needsMint: true,
    addressParams: ["owner"],
    example: (q) => exampleBalance(q.params.get("owner")!, q.mint),
    live: (q) => heliusBalance(q.params.get("owner")!, q.mint),
  },
};

const cache = new TtlCache<unknown>(1000);

// Browsers never cache; Vercel's CDN may hold a good live answer for its ttl (the header is ignored off Vercel). On
// Vercel each instance has its own memory cache and the egress IPs are shared, so without this every visitor could
// reach DexScreener or Helius and run into their rate limits.
const json = (body: Envelope, status = 200, cdnTtl = 0) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...(cdnTtl ? { "vercel-cdn-cache-control": `s-maxage=${cdnTtl}, stale-while-revalidate=${cdnTtl}` } : {}) },
  });

export async function dataResponse(kind: string, url: URL): Promise<Response> {
  const a = Object.hasOwn(ADAPTERS, kind) ? ADAPTERS[kind] : null;
  if (!a) return json({ ok: false, error: `No data kind "${kind}". Kinds: ${Object.keys(ADAPTERS).join(", ")}`, source: "none", reason: "bad-input" }, 404);
  const params = url.searchParams;
  for (const p of a.addressParams ?? []) if (!isAddress(params.get(p))) return json({ ok: false, error: `${p} must be a Solana address`, source: a.source, reason: "bad-input" }, 400);
  const asked = params.get("mint");
  if (asked && !isAddress(asked)) return json({ ok: false, error: "mint must be a Solana address", source: a.source, reason: "bad-input" }, 400);
  const at = new Date().toISOString();

  if (dataMode() === "example") return json({ ok: true, data: a.example({ mint: asked ?? project.contract ?? EXAMPLE_CONTRACT, params }), source: "example", at });

  const mint = asked ?? project.contract;
  if (a.needsMint && !mint) return json({ ok: false, error: "The coin isn't live yet.", source: a.source, reason: "prelaunch" });
  const key = `${kind}?${[...params].sort().map(([k, v]) => `${k}=${v}`).join("&")}|${mint}`;
  try {
    const r = await cache.wrap(key, a.ttl * 1000, () => a.live({ mint: mint ?? "", params }));
    return json({ ok: true, data: r.value, source: a.source, at, stale: r.stale || undefined }, 200, r.stale ? 0 : a.ttl);
  } catch (e) {
    const reason = e instanceof SourceError ? e.reason : "upstream";
    return json({ ok: false, error: String((e as Error)?.message ?? e), source: a.source, reason }, reason === "not-found" ? 404 : 502);
  }
}
