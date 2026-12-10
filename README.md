# Murmur Map ($MURMURMAP)

Every narrative starts as a murmur.

The whole Solana meme market as one live murmuration: every coin a point, flocking into the metas that are moving right now.

## Run it

Needs Node 22 or newer and pnpm (`corepack enable` gives you pnpm).

```sh
pnpm install
pnpm dev                 # development, http://127.0.0.1:5303
pnpm build               # production build into dist/
pnpm start               # production server on PORT (default 3000), HOST (default 0.0.0.0)
```

`pnpm start` serves the build with a small Node server (`serve.mjs`): static files from `dist/client` and everything
else (pages and `/api/*`) through the app's server entry. Put it behind any reverse proxy (Caddy, nginx) or on any
host that runs Node. The site has server routes, so it needs Node; it isn't a static-only site.

## Deploy on Vercel

1. Put this folder in a Git repository and import it at https://vercel.com/new (or run `npx vercel` inside it).
   Keep the settings Vercel picks: it installs with pnpm and runs `pnpm build`, and on Vercel the build writes
   Vercel's own output (`.vercel/output`: the static files plus one server function for pages and `/api/*`). Don't
   override the build command or the output directory.
2. Add the environment variables (Project Settings, Environment Variables), the same ones `.env.example` explains:
   - `SESSION_SECRET`: **required** for wallet sign-in; any long random string (`openssl rand -hex 32`). Without it
     sign-in answers "not set up" and the rest of the site works.
   - `DATA=live` with `HELIUS_API_KEY` for live numbers; `SOLANA_RPC_URL` if you have your own RPC.
   - AI lines (optional): `SOLANA_WALLET_KEY` and the `AI_*` settings. For one daily spending cap across Vercel's
     instances, connect Upstash Redis from the Vercel Marketplace (it sets `KV_REST_API_URL` and
     `KV_REST_API_TOKEN`); without it the cap counts per instance.
3. Add the domain under Project Settings, Domains, then redeploy after any variable change.

`pnpm vercel-check` builds the site the way Vercel does and tests it locally (pages, assets, data, and wallet sign-in
across separate instances) before you deploy.

## Settings

Copy `.env.example` to `.env` and fill what you need; every value is optional, and the file explains each one.
`DATA=example` (the default) runs on built-in example data; set `DATA=live` with a `HELIUS_API_KEY` for live holder
counts and balances. Never commit `.env`.

## Set the coin's contract address

```sh
pnpm ca <mint address>   # writes it into project.json everywhere it's needed
pnpm test:ca
pnpm build
```

The CA is set: `A7UUbj5vEfiMzeH4kyr3rfY9MeXhXZHf77zBGFLKpump`. `pnpm ca` prints it; `pnpm ca --clear` takes the site back to pre-launch.

## On-chain

The site never holds a key. Visitors sign their own transactions (see src/kit/onchain),
each simulated and described in plain words before the wallet opens. `pnpm test:onchain` runs the checks.

Features that need the team to control the coin (snapshots, payouts) are not in the site. Their ready-to-run code is
in `team/`, and `HOLDER-FEATURES.md` explains each one, the keys it needs and how to run it (dry run by default).

## What's where

- `src/`: the site (TanStack Start, React, Tailwind). `project.json`: names, links, the on-chain settings.
- `public/kit/`: the brand kit: PFP, banner, post images, OG image, favicons, stickers.
- `launch/`: `murmurmap-launch.txt` (what to fill in on pump.fun and the launch post), `murmurmap-pfp.png`, `murmurmap-launch.png`, `murmurmap-banner.png`, the launch video and the X texts.
- `team/`: team-run holder features (outside the site bundle).
- `scripts/`: the art step that runs before every build, the CA switch, test hooks.
