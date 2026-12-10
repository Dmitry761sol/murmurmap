import type { CSSProperties, ReactNode } from "react";

// A fixed-size box for a brand source: black, Geist, like the site.
export function Frame({ w, h, style, children }: { w: number; h: number; style?: CSSProperties; children?: ReactNode }) {
  return <div style={{ position: "relative", width: w, height: h, overflow: "hidden", background: "#000", color: "#ebebeb", fontFamily: '"Geist Variable", system-ui, sans-serif', fontWeight: 400, ...style }}>{children}</div>;
}

export const MONO = '"Geist Mono Variable", ui-monospace, monospace';
export const ACCENT = "#a48bff";

/** a small mono uppercase label with its square, as on the site */
export function Label({ children, size = 18, accent, style }: { children: ReactNode; size?: number; accent?: boolean; style?: CSSProperties }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.7, fontFamily: MONO, fontSize: size, letterSpacing: "0.14em", textTransform: "uppercase", color: "#8f8f8f", ...style }}>
      <span style={{ width: size * 0.42, height: size * 0.42, background: accent ? ACCENT : "#5b5b5b" }} />
      {children}
    </div>
  );
}
