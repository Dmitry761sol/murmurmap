// Number and address formatting for coin sites. Never prints NaN or a raw float.

const nf = new Intl.NumberFormat("en-US");
const cf = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** 1,284 */
export const fmt = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : nf.format(Math.round(n)));

/** 1.3M, for tight spots (put the exact value in a title) */
export const compact = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : cf.format(n));

/** $1.3M for big values, $0.00004213 for a meme coin's price (4 significant digits) */
export function usd(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "–";
  if (Math.abs(n) >= 1000) return `$${cf.format(n)}`;
  if (Math.abs(n) >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(4).replace(/0+$/, "").replace(/\.$/, "")}`;
}

/** +3.2% or −1.4% */
export const pct = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "–" : Math.abs(n) < 0.05 ? "0.0%" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`);

/** 7kQm…pump: Solana addresses differ at both ends, so cut the middle */
export const midTrunc = (s: string, head = 4, tail = 4) => (s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`);

/** A base58 Solana address (32 to 44 characters). */
export const isAddress = (s: unknown): s is string => typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
