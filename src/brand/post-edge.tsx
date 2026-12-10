import { project, ticker } from "@/project";
import { Mark } from "@/murmur/mark";
import { Cross, FieldArt } from "./field-art";
import { Frame, Label, MONO } from "./frame";

// Post image: a new meta shows up at the edge of the field first.
const FLOCKS = [
  { x: 560, y: 320, r: 90, coins: 40, dust: 420 },
  { x: 840, y: 250, r: 60, coins: 24, dust: 240 },
  { x: 1120, y: 560, r: 18, coins: 5, dust: 40, lit: true },
];

export default function PostEdge() {
  return (
    <Frame w={1200} h={675}>
      <svg width={1200} height={675} viewBox="0 0 1200 675" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <FieldArt flocks={FLOCKS} t={31} seed={13} />
        <line x1={0} y1={590} x2={1200} y2={590} stroke="#2c2c2c" />
        <Cross x={64} y={590} />
        <Cross x={1136} y={590} />
      </svg>
      <div style={{ position: "absolute", left: 64, top: 64, display: "flex", alignItems: "center", gap: 16 }}>
        <Mark size={44} ink="#ebebeb" />
        <span style={{ fontSize: 22, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      <div style={{ position: "absolute", left: 64, top: 440, width: 1000 }}>
        <Label accent>At the edge</Label>
        <div style={{ marginTop: 24, fontSize: 56, lineHeight: 1, letterSpacing: "-0.03em", fontWeight: 500 }}>New metas show up here first.</div>
      </div>
      <div style={{ position: "absolute", left: 64, right: 64, top: 612, display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 18, letterSpacing: "0.14em", color: "#8f8f8f" }}>
        <span>EVERY POINT IS A COIN</span>
        <span style={{ color: "#ebebeb" }}>{ticker}</span>
      </div>
    </Frame>
  );
}
