import { project, ticker } from "@/project";
import { Mark } from "@/murmur/mark";
import { FieldArt } from "./field-art";
import { Frame, MONO } from "./frame";

// The link preview (1200×630): name, one line, the field.
const FLOCKS = [
  { x: 820, y: 210, r: 56, coins: 26, dust: 260 },
  { x: 1010, y: 330, r: 64, coins: 30, dust: 320, lit: true },
  { x: 800, y: 440, r: 46, coins: 18, dust: 200 },
  { x: 1100, y: 150, r: 34, coins: 12, dust: 120 },
];

export default function Og() {
  return (
    <Frame w={1200} h={630}>
      <svg width={1200} height={630} viewBox="0 0 1200 630" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <FieldArt flocks={FLOCKS} t={30} seed={13} />
      </svg>
      <div style={{ position: "absolute", left: 72, top: 72, display: "flex", alignItems: "center", gap: 18 }}>
        <Mark size={52} ink="#ebebeb" />
        <span style={{ fontSize: 26, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      <div style={{ position: "absolute", left: 72, top: 230, width: 560, fontSize: 64, lineHeight: 0.98, letterSpacing: "-0.03em", fontWeight: 500 }}>The Solana meme market as one live flock.</div>
      <div style={{ position: "absolute", left: 72, bottom: 64, fontFamily: MONO, fontSize: 20, letterSpacing: "0.14em", color: "#8f8f8f" }}>
        {ticker} · {project.links.site?.replace(/^https?:\/\//, "").replace(/\/$/, "").toUpperCase() ?? "LIVE SOLANA METAS"}
      </div>
    </Frame>
  );
}
