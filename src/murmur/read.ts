import { useEffect, useState } from "react";
import { readInput } from "@/ai";
import { useAiLine } from "@/kit";
import type { Meta } from "./types";

/** The one-line read of a meta (src/ai.ts): BlockRun on the server when it's connected, otherwise the same read
 *  written from the numbers. With a delay it waits a moment after the meta changes, so sweeping across flocks asks
 *  once. */
export function useRead(meta: Meta | null, delay = 220) {
  const input = meta
    ? readInput({
        name: meta.name,
        h1: meta.change.h1,
        h24: meta.change.h24,
        coins: meta.coins,
        cap: meta.marketCap,
        lead: meta.leaders[0]?.symbol ?? null,
        share: meta.leaders[0]?.marketCap && meta.marketCap ? meta.leaders[0].marketCap / meta.marketCap : null,
        isNew: meta.isNew,
      })
    : null;
  const [settled, setSettled] = useState(input);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(input), delay);
    return () => window.clearTimeout(id);
  }, [input, delay]);
  // a tap or a let-go asks at once; only a sweep of the pointer waits, and while it waits the line is blank (never
  // the previous meta's line under the new name)
  const line = useAiLine("read", delay === 0 ? input : settled);
  if (delay !== 0 && settled !== input) return { ...line, status: "thinking" as const, text: "" };
  return line;
}
