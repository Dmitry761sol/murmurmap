# Murmur Map: the holder features the team runs

For the person who will run $MURMURMAP. The site holds no key and signs nothing, and nothing here changes it.

## First: set the CA

```sh
pnpm ca <mint>      # checks the address and writes it into project.json
pnpm ca             # prints the current CA
pnpm ca --clear     # back to pre-launch (no CA)
```

`pnpm ca <mint>` checks that the address is a Solana address (base58 of 32 bytes), reads it from the chain (one read,
nothing sent) and refuses anything that isn't a token mint. It prints the decimals and the supply, and says if a mint
or freeze authority is still set (information only; pump.fun coins have neither). Then it writes `contract` in
`project.json`, the one source of truth.

Then rebuild and redeploy the site (`pnpm qa`, then deploy). Everything that shows or uses the CA reads it from
`project.json`: the contract box in the $MURMURMAP section (it shows "Soon" until then), the buy steps and links,
$MURMURMAP's own point in the field (found in its flock by its mint) and the server's data.

Options: `--offline` skips the chain check; `--cluster devnet` checks on devnet; `--project <path>` works on another
`project.json`. It reads `SOLANA_RPC_URL` or `HELIUS_API_KEY` if set (never printed), else the public RPC.

## What the site offers holders, and who runs it

The $MURMURMAP section says, under "Planned for holders":

> A longer replay: 6 h, 24 h, 7 d.
> A ping when a new meta forms.

Both would be **holder perks**: unlocked by a balance read of the visitor's own wallet. Neither needs your keys or
your wallet, so neither is a job for the team. They aren't built yet: Murmur Map has no on-chain kit and no wallet
connect (no `src/kit/onchain/`, no `onchain` block in `project.json`), so they are words today. Building them is a
site change (the template's wallet and `HolderPerks`), not team code.

**The site states no team-run holder feature** (no share-out, no payout, no airdrop, no keepsake), so there is no
team code in this app. Nothing should be added to the site's words for one unless the owner decides to.

## If the owner wants one: options that would fit (no code here)

1. **Early murmur:** holders who call a forming meta on-chain (a memo from the page, before it trends) share part of
   the creator fees when that meta becomes a top flock. Rewards for taking part, the safer kind legally.
2. **The flock's share:** part of the creator fees to every holder, pro rata, by hand, like Keeper's "The light is
   shared". Passive "hold to earn" is the riskiest kind legally; say "a plan, not a promise" if it's ever stated.
3. **A keepsake:** a compressed NFT of the field at a milestone (the day $MURMURMAP's point joins a flock, say), sent
   to holders at a snapshot. Needs a Merkle tree, a collection and a signer of the team's.

For 1 or 2, the ready-made kit in `apps/diggy/team/` or `apps/keeper/team/` drops in: copy the folder, write
`team/config.json` (option 1: `rule.participation` on, with the memo kind the site writes), and add the `team`
scripts to `package.json`. Option 3 needs new code.

## Checks

```sh
pnpm test:ca    # pnpm ca on copies of project.json, and the proof that contract is the one source of the CA
```

## Files

- `scripts/set-ca.mjs`, `scripts/set-ca.test.mjs`: `pnpm ca` and its tests
