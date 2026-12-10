import { WALLET_INSTALL } from "../buy";

// The three wallets a coin site names when the visitor has none: where to get each, and (on phones) how to open this
// page inside the wallet's own browser, where it can connect.

export interface KnownWallet {
  id: "phantom" | "solflare" | "backpack";
  name: string;
  install: string;
  /** a link that opens `url` in the wallet app's browser (phones) */
  browse?: (url: string) => string;
}

export const KNOWN_WALLETS: KnownWallet[] = [
  {
    id: "phantom",
    name: "Phantom",
    install: WALLET_INSTALL.phantom,
    browse: (url) => `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`,
  },
  {
    id: "solflare",
    name: "Solflare",
    install: WALLET_INSTALL.solflare,
    browse: (url) => `https://solflare.com/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`,
  },
  { id: "backpack", name: "Backpack", install: WALLET_INSTALL.backpack },
];
