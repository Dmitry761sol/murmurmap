import type { ReactNode } from "react";
import { pct } from "@/kit";
import { cn } from "@/lib/utils";

// Small shared pieces: the + marks, a section band, a change figure. (The 24 h path is now a wire: Wire.tsx.)

export const tone = (n: number | null | undefined) => (n == null || Math.abs(n) < 0.05 ? "m-flat" : n > 0 ? "m-up" : "m-down");

export function Change({ value, className }: { value: number | null | undefined; className?: string }) {
  return <span className={cn("m-mono", tone(value), className)}>{pct(value)}</span>;
}

export function Plus({ at }: { at: "l" | "r" }) {
  return <span className="m-plus" data-at={at} aria-hidden="true" />;
}

/** A section between two hairlines, with + marks where its top line crosses the page's verticals. */
export function Band({ id, kind, children, className }: { id?: string; kind: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} data-kind={kind} className={cn("m-band", className)}>
      <Plus at="l" />
      <Plus at="r" />
      {children}
    </section>
  );
}
