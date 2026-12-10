import { project, ticker } from "@/project";
import { midTrunc } from "@/kit/format";
import { FieldArt } from "./field-art";
import { Frame, Label, MONO } from "./frame";

// The launch card (1200×675): the ticker, live, the contract. Render it again after launch, once project.json has
// the contract.
const FLOCKS = [
  { x: 880, y: 230, r: 60, coins: 28, dust: 300, lit: true },
  { x: 1060, y: 400, r: 52, coins: 22, dust: 240 },
  { x: 760, y: 470, r: 38, coins: 14, dust: 140 },
];

export default function LaunchCard() {
  return (
    <Frame w={1200} h={675}>
      <svg width={1200} height={675} viewBox="0 0 1200 675" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <FieldArt flocks={FLOCKS} t={9} seed={21} />
      </svg>
      <div style={{ position: "absolute", left: 72, top: 96 }}>
        <Label accent size={20}>
          {project.contract ? "Now live on pump.fun" : "Launching soon"}
        </Label>
        <div style={{ marginTop: 40, fontSize: 132, lineHeight: 0.9, letterSpacing: "-0.04em", fontWeight: 500 }}>{ticker}</div>
        <div style={{ marginTop: 28, fontSize: 34, color: "#cacaca", width: 700, lineHeight: 1.2 }}>Every narrative starts as a murmur.</div>
      </div>
      <div style={{ position: "absolute", left: 72, bottom: 72, border: "1px solid #2c2c2c", padding: "18px 24px", fontFamily: MONO, fontSize: 24, letterSpacing: "0.06em" }}>
        <span style={{ color: "#8f8f8f" }}>CA </span>
        {project.contract ? midTrunc(project.contract, 8, 8) : "soon"}
      </div>
    </Frame>
  );
}
