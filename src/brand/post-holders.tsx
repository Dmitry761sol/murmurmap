import { project, ticker } from "@/project";
import { Mark } from "@/murmur/mark";
import { Cross, FieldArt } from "./field-art";
import { Frame, Label, MONO } from "./frame";

// Post image: the ticker flies in the field as a point of its own; what the site says is planned for holders.
const FLOCKS = [
  { x: 900, y: 300, r: 70, coins: 30, dust: 300, lit: true },
  { x: 1090, y: 150, r: 34, coins: 12, dust: 100 },
  { x: 1060, y: 470, r: 40, coins: 14, dust: 130 },
];

export default function PostHolders() {
  return (
    <Frame w={1200} h={675}>
      <svg width={1200} height={675} viewBox="0 0 1200 675" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <FieldArt flocks={FLOCKS} t={17} seed={27} />
        <line x1={0} y1={590} x2={1200} y2={590} stroke="#2c2c2c" />
        <Cross x={64} y={590} />
        <Cross x={1136} y={590} />
      </svg>
      <div style={{ position: "absolute", left: 64, top: 64, display: "flex", alignItems: "center", gap: 16 }}>
        <Mark size={44} ink="#ebebeb" />
        <span style={{ fontSize: 22, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      <div style={{ position: "absolute", left: 64, top: 190, width: 560 }}>
        <Label accent>Planned for holders</Label>
        <div style={{ marginTop: 24, fontSize: 60, lineHeight: 1, letterSpacing: "-0.03em", fontWeight: 500 }}>A longer replay. A ping for new metas.</div>
        <div style={{ marginTop: 32, fontFamily: MONO, fontSize: 20, letterSpacing: "0.14em", color: "#8f8f8f", lineHeight: 1.7 }}>
          REPLAY: 6 H, 24 H, 7 D
          <br />
          PING: WHEN A NEW META FORMS
        </div>
      </div>
      <div style={{ position: "absolute", left: 64, right: 64, top: 612, display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 18, letterSpacing: "0.14em", color: "#8f8f8f" }}>
        <span>PLANNED, NOT BUILT YET</span>
        <span style={{ color: "#ebebeb" }}>{ticker}</span>
      </div>
    </Frame>
  );
}
