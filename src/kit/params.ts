import { useRouterState } from "@tanstack/react-router";

/** One search param, the same on the server and in the browser (so SSR and hydration agree). */
export function useParam(name: string): string | null {
  return useRouterState({
    select: (s) => {
      const v = (s.location.search as Record<string, unknown>)[name];
      return v == null ? null : String(v);
    },
  });
}

/** Browser-only read, for effects and event handlers. */
export const readParam = (name: string) => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get(name));
