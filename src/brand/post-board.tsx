import { project, ticker } from "@/project";
import { Mark } from "@/murmur/mark";
import { Cross } from "./field-art";
import { Frame, Label, MONO, ACCENT } from "./frame";

// Post image: the board ranks metas by the last hour; the top one is lit. Names are DexScreener metas, order is an example.
const ROWS = ["Cat", "Brainrot", "x402", "TikTok"];

export default function PostBoard() {
  return (
    <Frame w={1200} h={675}>
      <svg width={1200} height={675} viewBox="0 0 1200 675" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <line x1={0} y1={590} x2={1200} y2={590} stroke="#2c2c2c" />
        <Cross x={64} y={590} />
        <Cross x={1136} y={590} />
      </svg>
      <div style={{ position: "absolute", left: 64, top: 64, display: "flex", alignItems: "center", gap: 16 }}>
        <Mark size={44} ink="#ebebeb" />
        <span style={{ fontSize: 22, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      <div style={{ position: "absolute", left: 64, top: 200, width: 460 }}>
        <Label accent>The board</Label>
        <div style={{ marginTop: 28, fontSize: 68, lineHeight: 0.98, letterSpacing: "-0.035em", fontWeight: 500 }}>Metas, ranked by the hour.</div>
      </div>
      <div style={{ position: "absolute", left: 640, top: 150, width: 496 }}>
        <div style={{ fontFamily: MONO, fontSize: 16, letterSpacing: "0.14em", color: "#8f8f8f", paddingBottom: 14, borderBottom: "1px solid #3a3a3a" }}>EXAMPLE ORDER</div>
        {ROWS.map((r, i) => (
          <div key={r} style={{ display: "flex", alignItems: "center", gap: 20, height: 82, borderBottom: "1px solid #2c2c2c", fontSize: 34, letterSpacing: "-0.01em", color: i === 0 ? "#ebebeb" : "#8f8f8f" }}>
            <span style={{ width: 14, height: 14, background: i === 0 ? ACCENT : "transparent" }} />
            {r}
          </div>
        ))}
      </div>
      <div style={{ position: "absolute", left: 64, right: 64, top: 612, display: "flex", justifyContent: "space-between", fontFamily: MONO, fontSize: 18, letterSpacing: "0.14em", color: "#8f8f8f" }}>
        <span>VIOLET = UP MOST THIS HOUR</span>
        <span style={{ color: "#ebebeb" }}>{ticker}</span>
      </div>
    </Frame>
  );
}
