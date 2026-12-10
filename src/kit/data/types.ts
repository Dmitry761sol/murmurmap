// What /api/data/* answers. Every response is an envelope: { ok, data, source, at, stale? } or { ok: false, error }.

export interface TokenStats {
  mint: string;
  priceUsd: number | null;
  marketCap: number | null;
  fdv: number | null;
  volume24h: number | null;
  liquidityUsd: number | null;
  /** percent over 24 hours */
  change24h: number | null;
  pairUrl: string | null;
  dex: string | null;
}

export interface Holders {
  mint: string;
  count: number;
  /** true when the count stopped at the page limit (HELIUS_MAX_PAGES) */
  capped: boolean;
}

export interface Balance {
  owner: string;
  mint: string;
  /** whole tokens (decimals applied) */
  amount: number;
}

export type DataSource = "example" | "dexscreener" | "helius" | "none";

export type DataEnvelope<T> =
  | { ok: true; data: T; source: DataSource; at: string; stale?: boolean }
  | { ok: false; error: string; source: DataSource; reason?: "prelaunch" | "not-found" | "no-key" | "bad-input" | "upstream" };
