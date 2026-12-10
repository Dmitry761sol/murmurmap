import * as raw from "../project.json";

// The site's identity, read from project.json (written by scripts/new-site.mjs from apps/ideas.json).
// Name, ticker, contract and links come from here and nowhere else: paste the contract into project.json at launch.

export interface ProjectLinks {
  x: string | null;
  telegram: string | null;
  site: string | null;
}

export interface Project {
  slug: string;
  name: string;
  ticker: string;
  hook: string;
  oneLiner: string;
  art?: unknown;
  port: number;
  /** where the project is: "building", "ready" or "live" (free text, the Studio reads it) */
  status: string;
  /** the token's mint address; null until launch */
  contract: string | null;
  links: ProjectLinks;
  /** the browser bar colour on phones; match the top of the page */
  themeColor?: string;
  [key: string]: unknown;
}

// Only these fields reach the browser. project.json also holds the owner's notes, the approval, name history and the
// name checks; a whole-file import shipped all of that in the public JavaScript (Chalk Calls' final review,
// 2026-11-02). Every read below is a static `raw.key` on the namespace import, so the bundler keeps those keys and
// drops the rest. Never import project.json anywhere else in src/, never pass `raw` around or spread it, and never
// read it with a computed key: any of those ships the whole file again (`pnpm qa` checks the built client).
type Raw = Record<string, any>;
const x = (raw as Raw).x as { name?: string; displayName?: string; username?: string; bio?: string } | undefined;
export const project: Project = {
  slug: (raw as Raw).slug,
  name: (raw as Raw).name,
  ticker: (raw as Raw).ticker,
  hook: (raw as Raw).hook,
  oneLiner: (raw as Raw).oneLiner,
  art: (raw as Raw).art,
  port: (raw as Raw).port,
  status: (raw as Raw).status,
  contract: (raw as Raw).contract ?? null,
  links: (raw as Raw).links,
  themeColor: (raw as Raw).themeColor,
  domain: (raw as Raw).domain,
  // the on-chain block is public site config (the memo tag, the pieces, the stated plans): src/kit/onchain/site.ts reads it
  onchain: (raw as Raw).onchain,
  x: x ? { name: x.name, displayName: x.displayName, username: x.username, bio: x.bio } : null,
};

/** "$COIN": the ticker with its dollar sign (the only all-caps word the taste rules allow). */
export const ticker = `$${String(project.ticker).replace(/^\$/, "")}`;
