import type { Balance, Holders, TokenStats } from "./types";

// Example data: what the site shows with DATA=example (the default), on /kit and with ?launch=live before launch.
// Deterministic, so QA screenshots stay the same. The addresses are made up and start with "Exmp1e".

export const EXAMPLE_CONTRACT = "Exmp1eMX9ZKmmmwd7bTwXDoyTB3FDdqbfsV1uu1Zpump";
export const EXAMPLE_WALLET = "Exmp1eWaFmP5fKhPKHdDHbhj3fZqHVjbsuhKRKbFKFbF";

export function exampleToken(mint: string): TokenStats {
  return {
    mint,
    priceUsd: 0.00004213,
    marketCap: 421_300,
    fdv: 421_300,
    volume24h: 96_480,
    liquidityUsd: 38_200,
    change24h: 12.4,
    pairUrl: `https://dexscreener.com/solana/${mint}`,
    dex: "pumpswap",
  };
}

export function exampleHolders(mint: string): Holders {
  return { mint, count: 1284, capped: false };
}

export function exampleBalance(owner: string, mint: string): Balance {
  // a different, stable amount per wallet
  let h = 0;
  for (const c of owner) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { owner, mint, amount: owner === EXAMPLE_WALLET ? 128_400 : h % 50_000 };
}
