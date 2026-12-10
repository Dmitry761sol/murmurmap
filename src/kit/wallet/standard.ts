import { useSyncExternalStore } from "react";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { StandardConnect } from "@wallet-standard/features";

// Wallet discovery through the wallet standard: Phantom, Solflare, Backpack and any other Solana wallet that
// registers itself. No adapters, no wallet SDKs, nothing fetched.

const EMPTY: readonly Wallet[] = [];
let wallets: readonly Wallet[] = EMPTY;
let started = false;
const subs = new Set<() => void>();

export const isSolanaWallet = (w: Wallet) => w.chains.some((c) => c.startsWith("solana:")) && StandardConnect in w.features;

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  const api = getWallets();
  const update = () => {
    wallets = api.get().filter(isSolanaWallet);
    subs.forEach((f) => f());
  };
  api.on("register", update);
  api.on("unregister", update);
  update();
}

/** Every Solana wallet in this browser, live (wallets can register after the page loads). */
export function useStandardWallets() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      start();
      return () => subs.delete(cb);
    },
    () => wallets,
    () => EMPTY,
  );
}

/** The first Solana account a wallet shared. */
export const solanaAccount = (accounts: readonly WalletAccount[]) => accounts.find((a) => a.chains.length === 0 || a.chains.some((c) => c.startsWith("solana:"))) ?? null;
