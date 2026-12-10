import { useEffect, useRef } from "react";
import { project } from "@/project";
import { Mark } from "@/murmur/mark";
import { drawBirds, hiCanvas, rng, sheetBirds, type Bird, type Cam } from "./flight";
import { Frame } from "./frame";

// Post 1 of 3, the introduction (1200×675): the world before the product. The whole market as one murmuration at
// the moment it turns: a ribbon of thousands of points sweeps up out of the frame's corner and folds over itself,
// and ahead of its head a few points have already turned the other way, lit violet. That's the murmur. No numbers,
// no interface; the line says what the world is.

const W = 1200;
const H = 675;
const cam: Cam = { f: 900, cx: 600, cy: 337 };

function scene(): Bird[] {
  const birds: Bird[] = [];
  const rand = rng(77);
  // far away, upper right: another flock, small with distance
  birds.push(
    ...sheetBirds(
      {
        path: [
          [11.6, 6.6, 26],
          [12.9, 7.2, 27],
          [14.2, 6.9, 28],
        ],
        width: 1.25,
        twist: [1.1, 2.3],
        thick: 0.3,
        curl: 0.6,
        n: 1500,
        seed: 23,
        speed: 0.05,
        size: 15,
        color: "#b4b4b4",
        alpha: 0.8,
        bands: [2, 0.4],
      },
      cam,
    ),
  );
  // dust: loose points through the whole sky
  for (let i = 0; i < 200; i++) {
    const z = 14 + rand() * 20;
    const x = 40 + rand() * (W - 80);
    const y = 30 + rand() * (H - 60);
    const dx = 4 + rand() * 6;
    birds.push({ x, y, px: x + dx, py: y + dx * 0.25, z, d: 1 + rand() * 0.7, a: 0.3 + rand() * 0.3, color: "#9a9a9a" });
  }
  // the market: one ribbon, low at the right, rising and curling over to the left like a wave about to break
  birds.push(
    ...sheetBirds(
      {
        path: [
          [4.4, -2.2, 8.4],
          [3.0, -0.9, 8.6],
          [1.7, 0.5, 9.0],
          [0.9, 1.6, 9.6],
          [-0.3, 2.2, 10.4],
          [-1.6, 2.0, 11.2],
        ],
        width: 1.75,
        twist: [0.15, 2.85],
        thick: 0.12,
        curl: 0.45,
        ripple: [3, 0.18],
        n: 26000,
        seed: 11,
        speed: 0.009,
        spin: 0.008,
        size: 13.5,
        color: "#ebebeb",
        bands: [6, 0.7],
        lobes: [2, 0.2, 0.6],
        taper: [0.1, 0.25],
        loose: 0.025,
        fog: 0.05,
      },
      cam,
    ),
  );
  // the murmur: ahead of the curl, a few points have already turned the other way, lit. They leave the head in a
  // thin stream that turns violet point by point.
  const head = { x: 468, y: 206 };
  const lead = { x: 326, y: 238 };
  const dir = { x: -0.86, y: 0.5 };
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
  for (let i = 0; i < 90; i++) {
    const t = rand();
    const x = head.x + (lead.x + 40 - head.x) * t + gauss() * 5;
    const y = head.y + (lead.y - 18 - head.y) * t - Math.sin(t * Math.PI) * 10 + gauss() * 5;
    const violet = rand() < t * 1.1 - 0.15;
    const len = 6 + rand() * 6;
    birds.push({ x, y, px: x + len * 0.95, py: y + len * 0.1, z: 11, d: 1.3 + rand() * 0.9, a: 0.9, color: violet ? "#a48bff" : "#ebebeb" });
  }
  for (let i = 0; i < 300; i++) {
    const u = gauss() * 30;
    const v = gauss() * 17;
    const x = lead.x + dir.x * u - dir.y * v;
    const y = lead.y + dir.y * u + dir.x * v;
    const len = 5 + rand() * 6;
    const r = rand();
    birds.push({ x, y, px: x - dir.x * len, py: y - dir.y * len, z: 10.9, d: r < 0.05 ? 3.6 : 1.5 + rand() * 1.4, a: 1, color: r < 0.05 ? "#c4b4ff" : "#a48bff", sa: 0.3 });
  }
  return birds;
}

export default function Post() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = hiCanvas(el, W, H);
    drawBirds(ctx, scene(), { streak: 0.3 });
  }, []);
  return (
    <Frame w={W} h={H}>
      <canvas ref={ref} style={{ position: "absolute", inset: 0, width: W, height: H }} />
      <div style={{ position: "absolute", left: 64, top: 60, display: "flex", alignItems: "center", gap: 14 }}>
        <Mark size={40} ink="#ebebeb" />
        <span style={{ fontSize: 20, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      <div style={{ position: "absolute", left: 64, bottom: 64, width: 560, fontSize: 64, lineHeight: 0.95, letterSpacing: "-0.035em", fontWeight: 500 }}>Every narrative starts as a murmur.</div>
    </Frame>
  );
}
