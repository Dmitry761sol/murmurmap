import { AI, type AiKind, type AiKindName } from "@/ai";
import { project } from "@/project";
import { TtlCache } from "./cache.server";
import { aiLive, env } from "./env.server";

// /api/ai on the server. With SOLANA_WALLET_KEY set (and AI not "off") it asks BlockRun
// (https://sol.blockrun.ai/api, @blockrun/llm, paid per call in USDC from that wallet); otherwise, past the daily cap,
// over the per-visitor limit, or when the call fails, it answers with one of the site's own fallback lines
// (src/ai.ts). Answers are cached by input, so the same question costs once. The key never leaves the server.

export interface AiAnswer {
  text: string;
  source: "blockrun" | "fallback";
  cached: boolean;
}

const DAY = 86_400_000;
const cache = new TtlCache<string>(2000);
const usage = { day: "", paid: 0 };
const visitors = new Map<string, number[]>();

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
};
const pick = (lines: string[], key: string) => lines[hash(key) % lines.length];

// The daily cap has to hold across server instances (Vercel runs many, each with its own memory). With a Redis REST
// store connected (Upstash from the Vercel Marketplace sets KV_REST_API_URL and KV_REST_API_TOKEN;
// UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN work too), every paid call takes one slot from one shared
// counter, and if the store can't be reached no paid call is made, so spend stays capped. Without a store the count
// is per process: exact for one long-running server, per instance on Vercel.
const store = () => {
  const url = env("KV_REST_API_URL") ?? env("UPSTASH_REDIS_REST_URL");
  const token = env("KV_REST_API_TOKEN") ?? env("UPSTASH_REDIS_REST_TOKEN");
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
};
let warned = false;

/** Takes one paid call from today's cap; false when the cap is reached or can't be checked. */
async function takePaidSlot(): Promise<boolean> {
  const cap = Number(env("AI_DAILY_CAP") ?? 300);
  const today = new Date().toISOString().slice(0, 10);
  const s = store();
  if (!s) {
    if (env("VERCEL") && !warned) {
      warned = true;
      console.warn("[ai] no shared store, so the daily cap counts per instance. Connect Upstash Redis (Vercel Marketplace) for one cap.");
    }
    if (usage.day !== today) Object.assign(usage, { day: today, paid: 0 });
    if (usage.paid >= cap) return false;
    usage.paid++;
    return true;
  }
  const key = `ai-paid:${project.slug}:${today}`;
  try {
    const r = await fetch(`${s.url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${s.token}`, "content-type": "application/json" },
      body: JSON.stringify([["INCR", key], ["EXPIRE", key, 2 * 86_400]]),
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const [count] = (await r.json()) as { result?: unknown; error?: string }[];
    if (typeof count?.result !== "number") throw new Error(count?.error ?? "no count in the answer");
    return count.result <= cap;
  } catch (e) {
    console.error(`[ai] couldn't read the shared daily cap, so no paid call: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    return false;
  }
}

function visitorAllowed(ip: string) {
  const now = Date.now();
  const recent = (visitors.get(ip) ?? []).filter((t) => now - t < 60_000);
  const ok = recent.length < Number(env("AI_PER_MINUTE") ?? 6);
  if (ok) recent.push(now);
  visitors.set(ip, recent);
  if (visitors.size > 5000) visitors.clear();
  return ok;
}

type Client = { chat: (model: string, prompt: string, o: object) => Promise<string>; smartChat: (prompt: string, o: object) => Promise<{ response: string }> };
let client: Promise<Client> | null = null;
function blockrun(): Promise<Client> {
  // loaded only when a key is set, so a site without AI never loads the SDK
  client ??= import("@blockrun/llm").then(
    ({ SolanaLLMClient }) =>
      new SolanaLLMClient({ privateKey: env("SOLANA_WALLET_KEY"), apiUrl: env("BLOCKRUN_API_URL") ?? "https://sol.blockrun.ai/api", timeout: 20_000 }) as unknown as Client,
  );
  return client;
}

async function ask(kind: AiKind, input: string) {
  const c = await blockrun();
  const opts = { system: kind.system, maxTokens: kind.maxTokens ?? 80 };
  const model = env("BLOCKRUN_MODEL");
  const raw = model ? await c.chat(model, kind.prompt(input), opts) : (await c.smartChat(kind.prompt(input), { ...opts, routingProfile: env("BLOCKRUN_PROFILE") ?? "eco" })).response;
  const text = String(raw ?? "")
    .replace(/\s+/g, " ")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim()
    .slice(0, 280);
  if (!text) throw new Error("empty answer");
  return text;
}

export async function aiLine(kindName: unknown, rawInput: unknown, ip: string): Promise<{ status: number; body: AiAnswer | { error: string } }> {
  const kind = typeof kindName === "string" && Object.hasOwn(AI, kindName) ? AI[kindName as AiKindName] : null;
  if (!kind) return { status: 400, body: { error: `unknown kind; add it to src/ai.ts` } };
  const input = String(rawInput ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  if (!input) return { status: 400, body: { error: "input is empty" } };
  const key = `${kindName}\n${input.toLowerCase()}`;
  const fallback = (): AiAnswer => ({ text: (kind as AiKind).fallbackFor?.(input) ?? pick(kind.fallback, key), source: "fallback", cached: false });

  if (!aiLive()) return { status: 200, body: fallback() };
  const hit = cache.get(key);
  if (hit) return { status: 200, body: { text: hit, source: "blockrun", cached: true } };
  if (!visitorAllowed(ip) || !(await takePaidSlot())) return { status: 200, body: fallback() };
  try {
    const text = await ask(kind, input);
    cache.set(key, text, 7 * DAY);
    return { status: 200, body: { text, source: "blockrun", cached: false } };
  } catch (e) {
    console.error(`[ai] BlockRun call failed, using a fallback line: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    return { status: 200, body: fallback() };
  }
}
