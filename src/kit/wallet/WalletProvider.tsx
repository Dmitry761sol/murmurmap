import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Wallet } from "@wallet-standard/base";
import { StandardConnect, StandardDisconnect, StandardEvents, type StandardConnectFeature, type StandardDisconnectFeature, type StandardEventsFeature } from "@wallet-standard/features";
import { readParam } from "../params";
import { EXAMPLE_WALLET_NAME, registerExampleWallet, type ExampleMode } from "./example";
import { KNOWN_WALLETS, type KnownWallet } from "./known";
import { solanaAccount, useStandardWallets } from "./standard";

// Wallet state for the whole site, headless. Five states plus one condition:
//   idle        not connected
//   picking     the picker is open (with no wallet in the browser it shows install links: `noWallet`)
//   connecting  waiting for the wallet; the page stays usable, and opening the picker again gives up on it
//   connected   an address, a menu (copy, disconnect)
//   failed      the wallet said no or never answered; `error` says which, retry() asks again
// The last wallet is remembered and reconnected silently on the next visit (when the wallet allows it).
// Nothing here signs or sends anything: a coin site only needs the address.

export type WalletStatus = "idle" | "picking" | "connecting" | "connected" | "failed";

export interface WalletApi {
  status: WalletStatus;
  /** Solana wallets found in this browser */
  wallets: readonly Wallet[];
  /** true when no Solana wallet is installed: show install links */
  noWallet: boolean;
  /** known wallets that are not installed */
  missing: KnownWallet[];
  wallet: Wallet | null;
  walletName: string | null;
  address: string | null;
  error: string | null;
  open: () => void;
  close: () => void;
  connect: (name: string) => void;
  retry: () => void;
  disconnect: () => void;
}

const Ctx = createContext<WalletApi | null>(null);

export function useWallet(): WalletApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet needs <WalletProvider> (it is in src/routes/__root.tsx)");
  return v;
}

const KEY = "kit:last-wallet";
const remember = (name: string | null) => {
  try {
    if (name) localStorage.setItem(KEY, name);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
};
const recall = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

function friendly(e: unknown, name: string) {
  const msg = String((e as Error)?.message ?? e ?? "");
  if (/reject|denied|declin|cancel|closed|user/i.test(msg)) return `You closed the request in ${name}.`;
  if (msg && msg.length <= 80) return msg;
  return `Couldn't connect to ${name}.`;
}

const TIMEOUT_MS = 60_000;

interface State {
  status: WalletStatus;
  walletName: string | null;
  address: string | null;
  error: string | null;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const wallets = useStandardWallets();
  const [s, setS] = useState<State>({ status: "idle", walletName: null, address: null, error: null });
  const attempt = useRef(0);
  const triedSilent = useRef(false);

  // the example wallet, only with ?wallet=example|connected|fail|slow (testing and /kit)
  useEffect(() => {
    const mode = readParam("wallet") as ExampleMode | null;
    if (mode !== "example" && mode !== "connected" && mode !== "fail" && mode !== "slow") return;
    if (mode === "connected") remember(EXAMPLE_WALLET_NAME);
    return registerExampleWallet(mode);
  }, []);

  const find = useCallback((name: string | null) => wallets.find((w) => w.name === name) ?? null, [wallets]);

  const connect = useCallback(
    (name: string) => {
      const w = find(name);
      const id = ++attempt.current;
      if (!w) {
        setS({ status: "failed", walletName: name, address: null, error: `${name} isn't in this browser any more.` });
        return;
      }
      setS({ status: "connecting", walletName: name, address: null, error: null });
      let timer = 0;
      const timeout = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(`No answer from ${name}.`)), TIMEOUT_MS);
      });
      const feature = (w.features as StandardConnectFeature)[StandardConnect];
      Promise.race([feature.connect(), timeout])
        .then(({ accounts }) => {
          if (id !== attempt.current) return;
          const acc = solanaAccount(accounts);
          if (!acc) throw new Error(`${name} shared no Solana account.`);
          setS({ status: "connected", walletName: name, address: acc.address, error: null });
          remember(name);
        })
        .catch((e) => {
          if (id !== attempt.current) return;
          setS({ status: "failed", walletName: name, address: null, error: friendly(e, name) });
        })
        .finally(() => window.clearTimeout(timer));
    },
    [find],
  );

  // reconnect the last wallet without a prompt, once, as soon as it registers
  useEffect(() => {
    if (triedSilent.current || s.status !== "idle") return;
    const w = find(recall());
    if (!w) return;
    triedSilent.current = true;
    const id = ++attempt.current;
    (w.features as StandardConnectFeature)[StandardConnect]
      .connect({ silent: true })
      .then(({ accounts }) => {
        const acc = solanaAccount(accounts);
        if (id === attempt.current && acc) setS({ status: "connected", walletName: w.name, address: acc.address, error: null });
      })
      .catch(() => {});
  }, [find, s.status]);

  // follow account changes in the wallet (switched account, disconnected from the wallet's side)
  const wallet = find(s.walletName);
  useEffect(() => {
    if (s.status !== "connected" || !wallet) return;
    const events = (wallet.features as Partial<StandardEventsFeature>)[StandardEvents];
    return events?.on("change", ({ accounts }) => {
      if (!accounts) return;
      const acc = solanaAccount(accounts);
      if (acc) setS((v) => ({ ...v, address: acc.address }));
      else setS({ status: "idle", walletName: null, address: null, error: null });
    });
  }, [s.status, wallet]);

  const open = useCallback(() => {
    attempt.current++; // gives up on a connect in progress
    setS((v) => (v.status === "connected" ? v : { ...v, status: "picking", error: null }));
  }, []);
  const close = useCallback(() => setS((v) => (v.status === "picking" || v.status === "failed" ? { ...v, status: "idle", error: null } : v)), []);
  const retry = useCallback(() => {
    if (s.walletName && find(s.walletName)) connect(s.walletName);
    else open();
  }, [s.walletName, find, connect, open]);
  const disconnect = useCallback(() => {
    attempt.current++;
    const feature = (wallet?.features as Partial<StandardDisconnectFeature> | undefined)?.[StandardDisconnect];
    feature?.disconnect().catch(() => {});
    remember(null);
    setS({ status: "idle", walletName: null, address: null, error: null });
  }, [wallet]);

  const api = useMemo<WalletApi>(
    () => ({
      ...s,
      wallets,
      noWallet: wallets.length === 0,
      missing: KNOWN_WALLETS.filter((k) => !wallets.some((w) => w.name.toLowerCase().startsWith(k.name.toLowerCase()))),
      wallet,
      open,
      close,
      connect,
      retry,
      disconnect,
    }),
    [s, wallets, wallet, open, close, connect, retry, disconnect],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
