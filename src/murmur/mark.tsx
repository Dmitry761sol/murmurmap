import MARKS from "./logo/marks.json";

// The brand mark: solid shapes (the owner, 2026-10-31: "not made out of dots… something more standard").
// Three options live in ./logo/marks.json (Wing, the one in use; Peaks; Block); MARK below picks the one in use everywhere: the
// header, the footer, the favicons, the PFP, the banner and the link preview (re-run `pnpm brand` after a switch).
// `scripts/logo-options.mjs` draws all three side by side at 16, 48 and 400 px.

export type MarkKind = keyof typeof MARKS;
export const MARK: MarkKind = "wing";

interface Part {
  d: string;
  tone: "ink" | "lit";
  rule?: "evenodd" | "nonzero";
}

/** The mark as SVG on a 100 × 100 box. `ink` fills it; `lit` (optional) fills the accent part, if the mark has one. */
export function Mark({ kind = MARK, size = 28, ink = "currentColor", lit, className, title }: { kind?: MarkKind; size?: number; ink?: string; lit?: string; className?: string; title?: string }) {
  const parts = MARKS[kind].parts as Part[];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      {parts.map((p, i) => (
        <path key={i} d={p.d} fill={p.tone === "lit" && lit ? lit : ink} fillRule={p.rule ?? "nonzero"} />
      ))}
    </svg>
  );
}
