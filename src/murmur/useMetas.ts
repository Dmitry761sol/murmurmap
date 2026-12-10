import { useCallback, useEffect, useState } from "react";
import { useData, useParam } from "@/kit";
import type { MetaBoard } from "./types";

// The board's data: /api/data/metas (the site's own server, which reads DexScreener and caches 60 s), refreshed every
// minute while the tab is visible. States:
//   loading  nothing yet          slow   still nothing after 2.5 s
//   ready    metas to draw        empty  DexScreener lists no Solana metas right now
//   error    the server couldn't read DexScreener (with the last good board, if there is one: `stale`)
// ?data=loading|slow|empty|error previews a state (error: until Try again).

export type MetasState = "loading" | "slow" | "ready" | "empty" | "error";

export function useMetas() {
  const forced = useParam("data");
  const view = useData<MetaBoard>(forced === "loading" ? null : "metas", { every: 60_000 });
  const [retried, setRetried] = useState(false);
  const [held, setHeld] = useState(forced === "slow");
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (forced !== "slow") return setHeld(false);
    setHeld(true);
    const id = window.setTimeout(() => setHeld(false), 7000);
    return () => window.clearTimeout(id);
  }, [forced]);

  const waiting = view.status === "loading" || held;
  useEffect(() => {
    if (!waiting) return setSlow(false);
    const id = window.setTimeout(() => setSlow(true), 2500);
    return () => window.clearTimeout(id);
  }, [waiting]);

  const retry = useCallback(() => {
    setRetried(true);
    view.refresh();
  }, [view.refresh]);

  let state: MetasState;
  let board: MetaBoard | null = view.data;
  if (forced === "error" && !retried) {
    state = "error";
    board = null;
  } else if (waiting) {
    state = slow ? "slow" : "loading";
    board = null;
  } else if (view.status === "error") state = "error";
  else if (forced === "empty" || !board || board.metas.length === 0) {
    state = "empty";
    board = board ? { ...board, metas: [], lit: null, self: null } : null;
  } else state = "ready";

  return { state, board, example: view.source === "example", retry };
}
