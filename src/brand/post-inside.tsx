import { useEffect, useMemo, useRef } from "react";
import { project } from "@/project";
import { Mark } from "@/murmur/mark";
import { rng, sheetBirds, type Cam, type V3 } from "./flight";
import { Film, hexRGB, ramp, shoot, type Lens, type Lum } from "./light";
import { Frame, MONO } from "./frame";
import { CAPS } from "./post-open";

// Post 2, option B (not used; /brand/post-tap?v=b, see builds/murmur/post-2-options.jpg): inside the flock. Post 1 shows the market from outside, a ribbon "like a wave about to break". Here
// the camera is inside x402 as it opens: the flock curls over and around you like the barrel of a breaking wave, its
// near birds rushing past out of focus, its walls sharp further in, and at the far end, where you tapped, it opens
// into light. The 12 coins hang in the barrel, sized by market cap; PAYAI carries its ticker.

const W = 1200;
const H = 675;

export interface InsideLook {
  tap: { x: number; y: number };
  hot: string;
  layout: "centre" | "left";
}
export const INSIDE_DEFAULT: InsideLook = { tap: { x: 790, y: 300 }, hot: "#ff5ad6", layout: "centre" };

type P3 = [number, number, number];

export function insideScene(look: InsideLook) {
  const lens: Lens = { f: 900, cx: 600, cy: 337, focus: 11, aperture: 0.06 };
  const cam: Cam = { f: lens.f, cx: lens.cx, cy: lens.cy };
  const rand = rng(77402);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
  const lums: Lum[] = [];
  const DEEP = hexRGB("#231b86");
  const INDIGO = hexRGB("#4b3be6");
  const VIOLET = hexRGB("#a48bff");
  const HOT = hexRGB(look.hot);
  const WHITE = hexRGB("#fff3fb");
  const GREY = hexRGB("#b4b4b4");
  const at = (x: number, y: number, z: number): V3 => [((x - cam.cx) * z) / cam.f, ((cam.cy - y) * z) / cam.f, z];

  // the far market, seen through the barrel's open side
  const far = (path: V3[], width: number, n: number, seed: number, twist: [number, number], alpha: number) =>
    sheetBirds({ path, width, twist, thick: 0.3, curl: 0.6, n, seed, speed: 0.05, size: 15, color: "#b4b4b4", bands: [2, 0.4], alpha }, cam);
  for (const b of [
    ...far([at(930, 520, 40), at(1000, 500, 41), at(1075, 530, 42)], 0.8, 1000, 47, [0.3, 2.9], 0.5),
    ...far([at(1090, 420, 46), at(1130, 404, 46), at(1175, 418, 47)], 0.6, 700, 53, [0.2, 2.6], 0.4),
  ])
    lums.push({ x: b.x, y: b.y, tx: b.px, ty: b.py, sa: 0.3, r: b.d / 2, c: GREY, e: b.a * 0.5 });
  for (let i = 0; i < 200; i++) {
    const x = rand() * W;
    const y = rand() * H;
    lums.push({ x, y, tx: x - 3 - rand() * 4, ty: y + 1, sa: 0.25, r: 0.45 + rand() * 0.3, c: GREY, e: 0.2 + rand() * 0.2 });
  }

  // the barrel: an arc of birds around an axis that runs from just past the camera to the tap, narrowing to it
  const E: P3 = at(look.tap.x, look.tap.y, 15) as P3;
  const N0: P3 = [0.3, 0.4, 0.4];
  const axis = (u: number): P3 => [N0[0] + (E[0] - N0[0]) * u, N0[1] + (E[1] - N0[1]) * u, N0[2] + (E[2] - N0[2]) * u];
  const radius = (u: number) => 1.55 + 1.5 * Math.pow(Math.max(0, 1 - u), 1.6);
  // the wall runs from the bottom round through the right and over the top, and hangs over at the upper left: the
  // open side is the left, where the headline sits. It is made of strands of birds that spiral in to the opening.
  const ARC: [number, number] = [-Math.PI / 2 - 0.35, Math.PI * 0.92];
  const SPIRAL = 0.9;
  const strands = Array.from({ length: 13 }, (_, k) => ({
    th: ARC[0] + ((k + 0.5) / 13) * (ARC[1] - ARC[0]) + (rand() - 0.5) * 0.12,
    width: 0.035 + 0.11 * rand(),
    weight: 0.35 + 0.65 * rand(),
    lift: (rand() - 0.5) * 0.12,
    phase: rand() * 6,
  }));
  const total = strands.reduce((a, s) => a + s.weight, 0);
  for (const st of strands) {
    const n = Math.round((40000 * st.weight) / total);
    for (let i = 0; i < n; i++) {
      // more of them far in, where the barrel is small; few rush past the lens
      const u = 0.06 + 0.94 * Math.pow(rand(), 0.62);
      // each strand thickens and thins along its length
      if (rand() > 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(u * 11 + st.phase), 1.3)) continue;
      const loose = rand() < 0.12;
      const th = st.th + SPIRAL * u + gauss() * st.width * (loose ? 3 : 1) * (1 + 0.6 * Math.sin(u * 7 + st.phase));
      const R = radius(u) * (1 + st.lift + gauss() * 0.025);
      const c = axis(u);
      const p: P3 = [c[0] + Math.cos(th) * R, c[1] + Math.sin(th) * R, c[2] + gauss() * 0.04];
      if (p[2] < 1) continue;
      // a moment ago: further in and less turned, so they fly out of the opening toward you along the curl
      const back = 0.016 * (0.6 + 0.8 * rand());
      const cb = axis(u + back);
      const Rb = radius(u + back) * (R / radius(u));
      const thb = th + SPIRAL * back;
      const q: P3 = [cb[0] + Math.cos(thb) * Rb, cb[1] + Math.sin(thb) * Rb, cb[2]];
      const P = shoot(lens, p);
      if (P.x < -150 || P.x > W + 150 || P.y < -150 || P.y > H + 150) continue;
      const Q = shoot(lens, q);
      const hot = Math.max(0, (u - 0.5) / 0.5);
      const col = u > 0.5 ? ramp([VIOLET, HOT, WHITE], Math.min(1, Math.pow(hot, 1.3) * (0.75 + 0.4 * rand()))) : ramp([DEEP, INDIGO, VIOLET], u / 0.5 + (rand() - 0.5) * 0.2);
      const big = rand() < 0.04 ? 1.9 : rand() < 0.15 ? 1.35 : 1;
      lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.32, r: (8 * big * (0.8 + 0.4 * rand())) / p[2], c: col, e: (0.6 + 0.7 * Math.pow(u, 2)) * (loose ? 0.7 : 1), blur: P.blur });
    }
  }
  // the tap, far in: where it opens, a hot point and a ripple ring of birds
  const T = shoot(lens, E);
  lums.push({ x: T.x, y: T.y, r: 3.2, c: WHITE, e: 3.5 });
  for (const [rad, n] of [[34, 90]] as const)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.04;
      const rr = rad * (1 + gauss() * 0.03);
      const x = T.x + Math.cos(a) * rr;
      const y = T.y + Math.sin(a) * rr * 0.92;
      lums.push({ x, y, tx: x - Math.cos(a) * 5, ty: y - Math.sin(a) * 5, sa: 0.35, r: 0.8, c: ramp([WHITE, HOT], 0.6), e: 1.1 });
    }

  // the 12 coins, hanging in the barrel, sized by market cap (area)
  const coins: { name: string; x: number; y: number; r: number }[] = [];
  // screen offset from the opening (px) and depth: in the barrel, just inside its mouth
  const spots: [number, number, number][] = [
    [-150, 70, 8.2],
    [-112, -78, 9.5],
    [96, 96, 10.5],
    [-60, 118, 11.5],
    [128, -52, 12],
    [-128, 6, 12.5],
    [40, -118, 13],
    [-34, -104, 13.5],
    [150, 20, 13.5],
    [70, 128, 14],
    [-92, 74, 14.2],
    [104, -100, 14.5],
  ];
  CAPS.forEach(([name, cap], k) => {
    const f = Math.sqrt(cap / CAPS[0][1]);
    const [dx, dy, z] = spots[k];
    const p = at(look.tap.x + dx, look.tap.y + dy, z) as P3;
    const P = shoot(lens, p);
    const r = ((1.4 + 9 * f) * 10) / z;
    lums.push({ x: P.x, y: P.y, r, c: hexRGB("#f6f2ff"), e: 1.6 + f, blur: P.blur });
    coins.push({ name, x: P.x, y: P.y, r: Math.max(r, P.blur) });
  });
  return { lums, coins, tap: { x: T.x, y: T.y } };
}

export function PostInside({ look = INSIDE_DEFAULT }: { look?: InsideLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scene = useMemo(() => insideScene(look), [look]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const film = new Film(W, H, 2);
    for (const l of scene.lums) film.add(l);
    film.bloom(0.9, [
      { sigma: 3, strength: 0.5 },
      { sigma: 16, strength: 0.2 },
    ]);
    film.develop(el, { exposure: 1, seed: 9 });
  }, [scene]);
  const lead = scene.coins[0];
  return (
    <Frame w={W} h={H}>
      <canvas ref={ref} style={{ position: "absolute", inset: 0, width: W, height: H }} />
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: W, height: H }}>
        <circle cx={scene.tap.x} cy={scene.tap.y} r={14} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={1.3} />
      </svg>
      <div style={{ position: "absolute", left: lead.x + lead.r + 10, top: lead.y - 9, fontFamily: MONO, fontSize: 18, lineHeight: 1, color: "#ebebeb", whiteSpace: "nowrap" }}>{lead.name}</div>
      <div style={{ position: "absolute", left: 64, top: 60, display: "flex", alignItems: "center", gap: 14 }}>
        <Mark size={40} ink="#ebebeb" />
        <span style={{ fontSize: 20, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      <div style={{ position: "absolute", left: 64, top: 262, fontSize: 84, lineHeight: 0.98, letterSpacing: "-0.04em", fontWeight: 500 }}>
        Tap a flock.
        <br />
        It opens.
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 58, textAlign: "center", fontFamily: MONO, fontSize: 18, lineHeight: 1, color: "#ebebeb", whiteSpace: "nowrap" }}>
        x402 <span style={{ marginLeft: 14 }}>$18.6M</span> <span style={{ color: "#7fd6a2", marginLeft: 8 }}>+0.6%</span> <span style={{ color: "#a8a8a8" }}>1 h</span>
      </div>
    </Frame>
  );
}
