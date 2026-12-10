// The site's AI line: a one-line read of one meta, from the site's server (BlockRun when the owner connects a wallet
// key, src/server/ai.server.ts). Without a key, past the daily cap or when the call fails, the read is written from
// the same numbers by `fallbackFor`, so it is always factual. Server and browser both read this file: never put a
// secret here (the key lives in .env as SOLANA_WALLET_KEY).

export interface AiKind {
  /** the model's brief: voice, length, what never to say */
  system: string;
  /** the user message for one input (input is trimmed and at most 200 characters) */
  prompt: (input: string) => string;
  /** fixed lines, used when there is no fallbackFor */
  fallback: string[];
  /** a fallback written from the input itself */
  fallbackFor?: (input: string) => string;
  maxTokens?: number;
}

/** One meta as the AI input: short keys, so it fits the 200-character input. */
export interface ReadInput {
  name: string;
  h1: number | null;
  h24: number | null;
  coins: number;
  cap: number;
  lead: string | null;
  /** the leader's share of the meta's market cap, 0 to 1 */
  share: number | null;
  isNew: boolean;
}

export const readInput = (r: ReadInput) =>
  [`n=${r.name}`, `h1=${r.h1?.toFixed(4) ?? ""}`, `h24=${r.h24?.toFixed(4) ?? ""}`, `c=${r.coins}`, `m=${Math.round(r.cap)}`, `l=${r.lead ?? ""}`, `s=${r.share?.toFixed(2) ?? ""}`, `new=${r.isNew ? 1 : 0}`]
    .join("|")
    .replace(/\s+/g, " ")
    .slice(0, 200);

export function parseRead(input: string): ReadInput {
  const kv = Object.fromEntries(input.split("|").map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]));
  const n = (v: string | undefined) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  return { name: kv.n || "This meta", h1: n(kv.h1), h24: n(kv.h24), coins: n(kv.c) ?? 0, cap: n(kv.m) ?? 0, lead: kv.l || null, share: n(kv.s), isNew: kv.new === "1" };
}

const p = (v: number) => (Math.abs(v) < 0.05 ? "0.0%" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`);
const money = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v)}`);

/** A plain read from the numbers: which way it moves on both clocks, and who carries it. */
export function plainRead(r: ReadInput): string {
  const h1 = r.h1 ?? 0;
  const h24 = r.h24 ?? 0;
  let move: string;
  if (r.isNew) move = `${r.name} just joined the board: ${r.coins} coins, ${money(r.cap)} so far.`;
  else if (Math.abs(h1) < 0.1 && Math.abs(h24) < 0.5) move = `${r.name} is holding still: ${p(h1)} this hour, ${p(h24)} on the day.`;
  else if (Math.abs(h1) < 0.05) move = `${r.name} is flat this hour, ${p(h24)} on the day.`;
  else if (h1 >= 0 && h24 < 0) move = `${r.name} is bouncing: ${p(h1)} this hour after ${p(h24)} on the day.`;
  else if (h1 >= 0) move = `${r.name} is climbing on both clocks: ${p(h1)} this hour, ${p(h24)} on the day.`;
  else if (h24 > 0) move = `${r.name} is cooling this hour (${p(h1)}) but still ${p(h24)} on the day.`;
  else move = `${r.name} is drifting down: ${p(h1)} this hour, ${p(h24)} on the day.`;
  if (!r.lead || r.share == null) return move;
  if (r.share >= 0.6) return `${move} ${r.lead} is ${Math.round(r.share * 100)}% of it.`;
  return `${move} ${r.coins} coins share it; ${r.lead} leads.`;
}

export const AI = {
  // a general line (the kit's demo on /kit uses it)
  line: {
    system: "You write one short, calm line for Murmur Map, a live map of the Solana meme market as flocks of coins. Plain words. No hashtags, no financial advice, no price predictions, under 18 words.",
    prompt: (input) => `Write one line about: ${input}`,
    fallback: ["Every narrative starts as a murmur.", "Watch the flock, not the timeline.", "One point per coin. One flock per meta."],
    maxTokens: 60,
  },
  read: {
    system:
      "You write a one-line read of a Solana meme-coin meta for a market radar called Murmur Map. Plain, calm and factual, like a trader's note. Use only the numbers given. No advice, no predictions, no hype words, no emojis, no hashtags, no quotes. One sentence, under 22 words.",
    prompt: (input) => {
      const r = parseRead(input);
      const f = (v: number | null) => (v == null ? "unknown" : p(v));
      return `Meta: ${r.name}${r.isNew ? " (new on the trending list this hour)" : ""}. Market cap change, last hour: ${f(r.h1)}; last 24 hours: ${f(r.h24)}. Solana coins: ${r.coins}. Market cap: ${money(r.cap)}. Biggest coin: ${r.lead ?? "unknown"}${r.share != null ? `, ${Math.round(r.share * 100)}% of the meta's market cap` : ""}. Write the read.`;
    },
    fallback: ["No read right now. The numbers above are live."],
    fallbackFor: (input) => plainRead(parseRead(input)),
    maxTokens: 60,
  },
} satisfies Record<string, AiKind>;

export type AiKindName = keyof typeof AI;
