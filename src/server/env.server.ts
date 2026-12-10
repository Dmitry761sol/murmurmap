import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

// Server-only settings, read from the environment (.env is loaded by TanStack Start in dev and preview).
// Empty values count as unset. See .env.example.

// Node tries each address of a host for only 250ms before the next one (happy eyeballs); on a slow link every
// attempt times out and fetch fails although curl works. Give each attempt longer. Every server module imports this.
setDefaultAutoSelectFamilyAttemptTimeout(1500);

export const env = (name: string) => {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
};

/** "example" (default: offline, deterministic) or "live" (the default on Vercel, so a deploy never shows example data as real) */
export const dataMode = () => ((env("DATA") ?? (env("VERCEL") ? "live" : "example")) === "live" ? "live" : "example");

/** BlockRun is used only with a wallet key and without AI=off */
export const aiLive = () => env("AI") !== "off" && !!env("SOLANA_WALLET_KEY");

/** The visitor's address as the proxy reports it (for per-visitor limits; can be spoofed, the daily cap can't). */
export const clientIp = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
