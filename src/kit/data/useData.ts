import { useCallback, useEffect, useRef, useState } from "react";
import type { Balance, DataEnvelope, DataSource, Holders, TokenStats } from "./types";

// Client side of the data adapter: reads the site's own /api/data/* (never a third party from the browser).
// States: loading, ready, error ("soon" before launch comes back as an error with reason "prelaunch").

export type DataStatus = "loading" | "ready" | "error";

export interface DataView<T> {
  status: DataStatus;
  data: T | null;
  source: DataSource | null;
  error: string | null;
  reason: string | null;
  stale: boolean;
  refresh: () => void;
}

/** GET /api/data/<path>. `every` refreshes while the tab is visible. Pass null to wait (no request). */
export function useData<T>(path: string | null, opts: { every?: number } = {}): DataView<T> {
  const [view, setView] = useState<Omit<DataView<T>, "refresh">>({ status: "loading", data: null, source: null, error: null, reason: null, stale: false });
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    fetch(`/api/data/${path}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<DataEnvelope<T>>)
      .then((env) => {
        if (!live.current) return;
        if (env.ok) setView({ status: "ready", data: env.data, source: env.source, error: null, reason: null, stale: !!env.stale });
        else setView((v) => ({ ...v, status: "error", source: env.source, error: env.error, reason: env.reason ?? null }));
      })
      .catch((e) => {
        if (ctrl.signal.aborted || !live.current) return;
        setView((v) => ({ ...v, status: "error", error: String(e?.message ?? e), reason: "upstream" }));
      });
    return () => ctrl.abort();
  }, [path, tick]);
  useEffect(() => {
    if (!path || !opts.every) return;
    let id = 0;
    const start = () => {
      window.clearInterval(id);
      if (!document.hidden) id = window.setInterval(refresh, opts.every);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", start);
    };
  }, [path, opts.every, refresh]);
  return { ...view, refresh };
}

/** Price, market cap, volume, liquidity (DexScreener). `mint` defaults to the site's own contract. */
export const useToken = (mint?: string) => useData<TokenStats>(mint ? `token?mint=${mint}` : "token", { every: 60_000 });
/** Holder count (Helius). */
export const useHolders = () => useData<Holders>("holders", { every: 300_000 });
/** How much of the coin a wallet holds (Helius). Waits until there is an owner. */
export const useBalance = (owner: string | null) => useData<Balance>(owner ? `balance?owner=${owner}` : null, { every: 60_000 });
