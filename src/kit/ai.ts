import { useCallback, useEffect, useState } from "react";
import { AI, type AiKind, type AiKindName } from "@/ai";

// The browser side of /api/ai: one line for one input. The server calls BlockRun when it has a key and answers from
// the site's fallback lines otherwise (src/ai.ts), so a line always arrives. States:
//   idle      nothing asked yet (input is null)
//   thinking  waiting
//   done      a line; `source` is "blockrun" or "fallback"
//   failed    the site's own server didn't answer (offline); `text` is the first fallback line

export type AiStatus = "idle" | "thinking" | "done" | "failed";
export interface AiResult {
  text: string;
  source: "blockrun" | "fallback";
  cached: boolean;
}

export async function askAi(kind: AiKindName, input: string, signal?: AbortSignal): Promise<AiResult> {
  const r = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, input }), signal });
  if (!r.ok) throw new Error(`AI route answered ${r.status}`);
  return r.json();
}

export function useAiLine(kind: AiKindName, input: string | null) {
  const [s, setS] = useState<{ status: AiStatus; text: string; source: AiResult["source"] | null }>({ status: "idle", text: "", source: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!input) return;
    const ctrl = new AbortController();
    setS({ status: "thinking", text: "", source: null });
    askAi(kind, input, ctrl.signal).then(
      (r) => setS({ status: "done", text: r.text, source: r.source }),
      () => !ctrl.signal.aborted && setS({ status: "failed", text: (AI[kind] as AiKind).fallbackFor?.(input) ?? AI[kind].fallback[0], source: null }),
    );
    return () => ctrl.abort();
  }, [kind, input, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...s, retry };
}
