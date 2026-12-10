import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount, WalletIcon } from "@wallet-standard/base";
import type { StandardConnectFeature, StandardDisconnectFeature, StandardEventsFeature, StandardEventsListeners } from "@wallet-standard/features";
import { EXAMPLE_WALLET } from "../data/example";

// An example wallet that registers through the wallet standard like a real one, so the whole connect flow can be
// tried and tested without an extension. It can't sign anything. Only registered by a URL switch:
//   ?wallet=example    connects after a short wait
//   ?wallet=connected  already connected when the page loads
//   ?wallet=fail       says no (the failed state and its retry)
//   ?wallet=slow       never answers (the connecting state; tap the button to give up)

export type ExampleMode = "example" | "connected" | "fail" | "slow";
export const EXAMPLE_WALLET_NAME = "Example wallet";

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#737373"/><rect x="7" y="10" width="18" height="13" rx="3" fill="#f5f5f5"/></svg>`;

export function registerExampleWallet(mode: ExampleMode) {
  const listeners = new Set<StandardEventsListeners["change"]>();
  const account: WalletAccount = { address: EXAMPLE_WALLET, publicKey: new Uint8Array(32), chains: ["solana:mainnet"], features: [] };
  let accounts: readonly WalletAccount[] = [];
  const emit = () => listeners.forEach((l) => l({ accounts }));
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const connect: StandardConnectFeature["standard:connect"]["connect"] = async (input) => {
    if (input?.silent) {
      if (mode === "connected") accounts = [account];
      return { accounts };
    }
    if (mode === "slow") await new Promise(() => {});
    await wait(700);
    if (mode === "fail") throw new Error("The wallet said no.");
    accounts = [account];
    emit();
    return { accounts };
  };

  const wallet: Wallet = {
    version: "1.0.0",
    name: EXAMPLE_WALLET_NAME,
    icon: `data:image/svg+xml;base64,${btoa(ICON_SVG)}` as WalletIcon,
    chains: ["solana:mainnet"],
    get accounts() {
      return accounts;
    },
    features: {
      "standard:connect": { version: "1.0.0", connect },
      "standard:disconnect": {
        version: "1.0.0",
        disconnect: async () => {
          accounts = [];
          emit();
        },
      },
      "standard:events": {
        version: "1.0.0",
        on: (_event, listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    } satisfies StandardConnectFeature & StandardDisconnectFeature & StandardEventsFeature,
  };
  return getWallets().register(wallet);
}
