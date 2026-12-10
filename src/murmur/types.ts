// What /api/data/metas answers: DexScreener's trending metas, Solana coins only, with the numbers the field and the
// board draw. Shared by the server (src/server/data/metas.server.ts) and the page.

export interface Change {
  m5: number | null;
  h1: number | null;
  h6: number | null;
  h24: number | null;
}

export interface MetaCoin {
  mint: string;
  symbol: string;
  name: string;
  marketCap: number | null;
  /** percent over the last hour */
  change1h: number | null;
  /** the coin's main pair on DexScreener */
  url: string | null;
}

export interface Meta {
  slug: string;
  name: string;
  /** DexScreener's one-line description of the meta */
  description: string;
  /** Solana coins in the meta */
  coins: number;
  /** summed over the Solana coins, USD */
  marketCap: number;
  volume24h: number;
  liquidity: number;
  /** the market cap's change in percent, Solana coins only */
  change: Change;
  /** market cap at 24 h, 6 h, 1 h and 5 m ago, then now (from the change figures) */
  path: number[];
  /** the three biggest coins */
  leaders: MetaCoin[];
  /** every coin's market cap, biggest first (at most 64): one point each in the field */
  caps: number[];
  /** first seen on the trending list in the last hour: a murmur at the edge */
  isNew: boolean;
}

export interface MetaBoard {
  /** ranked by market cap, biggest first */
  metas: Meta[];
  /** the meta up most this hour (at least three coins), lit in the accent */
  lit: string | null;
  /** when DexScreener was read */
  at: string;
  /** the meta and rank of this project's own coin, once it trades and DexScreener files it under a meta */
  self: { slug: string; rank: number } | null;
}
