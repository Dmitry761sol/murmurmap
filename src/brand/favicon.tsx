import MARKS from "@/murmur/logo/marks.json";
import { MARK } from "@/murmur/mark";

// The TAB favicon (48×48, also 16 and 32): the mark on a transparent ground (owner, 2026-11-01), the way every tab favicon is
// now. The violet fill with a near-black edge reads on a light tab bar (#f1f3f4) and a dark one (#202124); pnpm brand
// measures that. Drawn as one plain <svg> from the same marks.json parts as <Mark />, so switching MARK in
// src/murmur/mark.tsx still flows through, and brand.mjs writes the same markup as public/kit/favicon.svg.
// The solid favicons for the share kit are src/brand/favicon-solid.tsx (what the share folders already carry).
const FILL = "#a48bff";
const EDGE = "#0f0b1f";

export default function Favicon() {
  const parts = MARKS[MARK].parts as { d: string; rule?: string }[];
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width={48} height={48}>
      <defs>
        <filter id="edge" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feMorphology in="SourceAlpha" operator="dilate" radius={5} result="grown" />
          <feFlood floodColor={EDGE} />
          <feComposite in2="grown" operator="in" result="rim" />
          <feMerge>
            <feMergeNode in="rim" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter="url(#edge)" transform="translate(50 50) scale(0.88) translate(-50 -50)">
        {parts.map((p, i) => (
          <path key={i} d={p.d} fill={FILL} fillRule={p.rule === "evenodd" ? "evenodd" : "nonzero"} />
        ))}
      </g>
    </svg>
  );
}
