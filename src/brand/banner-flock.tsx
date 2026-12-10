import { useEffect, useMemo, useRef } from "react";
import { rng, sheetPoints, type V3 } from "./flight";
import { birdStamp, Film, hexRGB, ramp, shoot, type Lens, type Lum } from "./light";
import { Frame } from "./frame";

// The X banner (1500×500) as one vast murmuration, in post 1's and post 2's language (flight.ts ribbons, light.ts
// film): it comes from far off at the upper left, fine and dim, and sweeps across the strip toward you, growing, until
// its hottest moment in the right third, then passes the lens at the lower right, out of focus. The left third stays
// calm and dark, because X lays the profile picture over the bottom left. No words. data-keep marks the hottest moment,
// which pnpm brand checks against the phone crop (y 70 to 430) and the profile picture's circle.

const W = 1500;
const H = 500;

// a starling in flight seen from below: curved, swept wings, a small head and body, a short tail (a 100 × 100 box)
const STARLING = "M 50 43 C 52 43 53 45 53 47 C 61 43 74 33 98 29 C 81 37 67 47 57 55 C 56 59 55 63 53 67 L 50 65 L 47 67 C 45 63 44 59 43 55 C 33 47 19 37 2 29 C 26 33 39 43 47 47 C 47 45 48 43 50 43 Z";

export interface BannerLook {
  /** the ribbon's spine: screen points at depth; `hot` indexes the one where it peaks */
  path: [number, number, number][];
  hot: number;
  /** "open": it bursts open there, as in post 2; "fold": it turns edge-on there into one bright fold, as in post 1 */
  moment: "open" | "fold";
  width: number;
  /** total turn of the ribbon (radians) and where along it the face is square to you */
  turn: number;
  /** the hot colour */
  heat: string;
  n: number;
  /** a second, thinner stream of the same flock crossing in front of the first: its spine, its width */
  cross?: { path: [number, number, number][]; width: number; n: number };
  /** a vast, faint flock far off, high on the left: the scale of the sky */
  sky?: boolean;
  /** clearly readable birds near the lens: x, y, wingspan, blur (px) */
  birds?: [number, number, number, number][];
  /** more market: other flocks, smaller and dimmer, each a little twisted ribbon at (x, y, depth), this wide */
  far: [number, number, number, number][];
  seed: number;
}

export const BANNER_LOOKS: Record<string, BannerLook> = {
  // it sweeps in from the far upper left and bursts open in the right third, as in post 2
  a: {
    path: [
      [-80, 110, 36],
      [260, 150, 30],
      [560, 250, 22],
      [820, 260, 16],
      [1085, 228, 11],
      [1280, 280, 7.6],
      [1440, 420, 5],
      [1590, 640, 3.2],
    ],
    hot: 4,
    moment: "open",
    width: 2.0,
    turn: 4.6,
    heat: "#ff4fd2",
    n: 64000,
    far: [],
    seed: 5,
  },
  // the same sweep, no opening: it turns edge-on in the right third into one hot fold, as post 1's wave does
  b: {
    path: [
      [-80, 110, 36],
      [260, 150, 30],
      [560, 250, 22],
      [820, 265, 16],
      [1070, 240, 11],
      [1270, 290, 7.6],
      [1440, 420, 5],
      [1590, 640, 3.2],
    ],
    hot: 4,
    moment: "fold",
    width: 2.0,
    turn: 4.0,
    heat: "#ff4fd2",
    n: 70000,
    cross: {
      path: [
        [700, 470, 13],
        [900, 360, 12],
        [1080, 250, 11.2],
        [1230, 150, 12],
        [1400, 90, 14],
        [1600, 70, 17],
      ],
      width: 0.9,
      n: 16000,
    },
    birds: [
      [1205, 372, 40, 0],
      [1300, 425, 66, 1.4],
      [1385, 338, 50, 0.6],
      [1452, 452, 112, 3.2],
      [1150, 452, 32, 0],
      [1335, 262, 30, 0],
      [1478, 298, 58, 1.6],
      [1098, 398, 24, 0],
      [1232, 478, 86, 2.4],
      [1060, 450, 20, 0],
      [1410, 210, 26, 0],
    ],
    far: [],
    seed: 5,
  },
  // the whole market: flocks in depth across the strip, one lit, opening in the right third
  c: {
    path: [
      [560, 150, 24],
      [760, 175, 18],
      [930, 215, 14],
      [1100, 235, 11],
      [1270, 290, 8],
      [1430, 410, 5.5],
      [1590, 620, 3.6],
    ],
    hot: 3,
    moment: "open",
    width: 1.5,
    turn: 4.2,
    heat: "#ff4fd2",
    n: 46000,
    far: [
      [120, 120, 40, 90],
      [330, 210, 34, 120],
      [520, 330, 30, 110],
      [700, 110, 38, 100],
      [760, 380, 26, 130],
      [900, 90, 44, 70],
      [1290, 90, 36, 90],
      [1010, 420, 22, 120],
    ],
    seed: 7,
  },
};

type P3 = [number, number, number];

function build(look: BannerLook) {
  const lens: Lens = { f: 900, cx: W / 2, cy: H / 2, focus: look.path[look.hot][2], aperture: 0.07 };
  const cam = { f: lens.f, cx: lens.cx, cy: lens.cy };
  const at = (x: number, y: number, z: number): V3 => [((x - cam.cx) * z) / cam.f, ((cam.cy - y) * z) / cam.f, z];
  const rand = rng(look.seed);
  const lums: Lum[] = [];
  const DEEP = hexRGB("#231b86");
  const INDIGO = hexRGB("#5a46f0");
  const VIOLET = hexRGB("#a48bff");
  const HOT = hexRGB(look.heat);
  const WHITE = hexRGB("#fff4fb");
  const GREY = hexRGB("#b4b4b4");

  // dust, and the rest of the market far back: post 1's far flock, small and dim
  for (let i = 0; i < 520; i++) {
    const x = rand() * W;
    const y = rand() * H;
    lums.push({ x, y, tx: x - 4 - rand() * 4, ty: y + 1, sa: 0.25, r: 0.42 + rand() * 0.3, c: GREY, e: 0.2 + rand() * 0.22 });
  }
  look.far.forEach(([x, y, z, wd], k) => {
    const r2 = rng(look.seed * 31 + k);
    const ang = (r2() - 0.5) * 0.8;
    const len = wd * (0.9 + 0.4 * r2());
    const path: V3[] = [-1, -0.35, 0.3, 1].map((u, i) => at(x + Math.cos(ang) * u * len, y + Math.sin(ang) * u * len + (i % 2 ? -1 : 1) * len * 0.12 * r2(), z + u * 1.5));
    for (const pt of sheetPoints({ path, width: (wd * z) / 900 / 3.2, twist: [r2() * 2, 2 + r2() * 3], thick: 0.15, curl: 0.5, n: Math.round(wd * 9), seed: 90 + k, speed: 0.012, spin: 0.01, size: 1, color: "#ffffff", bands: [3, 0.5], lobes: [2, 0.2, r2() * 3], taper: [0.1, 0.1], loose: 0.04 })) {
      const P = shoot(lens, pt.p);
      const Q = shoot(lens, pt.q);
      lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.3, r: (7 * (0.8 + 0.4 * pt.j)) / pt.p[2], c: ramp([GREY, INDIGO], 0.25 + 0.4 * r2()), e: 0.42, blur: Math.min(1.2, P.blur * 0.3) });
    }
  });

  // the flock
  const sHot = look.hot / (look.path.length - 1);
  // "open": square to you at the hot point; "fold": edge-on there
  const phase = look.moment === "open" ? 0 : Math.PI / 2;
  const pts = sheetPoints({
    path: look.path.map(([x, y, z]) => at(x, y, z)),
    width: look.width,
    twist: [phase - look.turn * sHot, phase + look.turn * (1 - sHot)],
    thick: 0.12,
    curl: look.moment === "fold" ? 0.55 : 0.4,
    ripple: [4, 0.14],
    n: look.n,
    seed: 402,
    speed: 0.006,
    spin: 0.01,
    size: 1,
    color: "#ffffff",
    bands: [9, 0.55],
    lobes: [3, 0.16, 1.1],
    taper: [0.2, 0.25],
    loose: 0.03,
  });
  const P0 = at(...look.path[look.hot]) as P3;
  const T = shoot(lens, P0);
  const Rin = 0.78;
  const Rx = 1.9;
  const burst = (p: V3) => {
    if (look.moment !== "open") return { p: p as P3, heat: 0, out: [0, 0] as [number, number] };
    const dx = p[0] - P0[0];
    const dy = p[1] - P0[1];
    const r = Math.hypot(dx, dy);
    const th = Math.atan2(dy, dx);
    const rin = Rin * (1 + 0.11 * Math.sin(3 * th + 1.1) + 0.07 * Math.sin(5 * th + 2.3) + 0.04 * Math.sin(8 * th + 0.4));
    if (r >= Rx || Math.abs(p[2] - P0[2]) > 1.6) return { p: p as P3, heat: 0, out: [0, 0] as [number, number] };
    const nr = rin + (Rx - rin) * Math.pow(r / Rx, 2.0);
    const k = nr / Math.max(1e-6, r);
    const front = Math.exp(-Math.pow((nr - rin) / 0.2, 2));
    return { p: [P0[0] + dx * k, P0[1] + dy * k, p[2] - 0.3 * front] as P3, heat: front, out: [Math.cos(th) * front, Math.sin(th) * front] as [number, number] };
  };
  for (const pt of pts) {
    const now = burst(pt.p);
    const p = now.p;
    const was: P3 = [p[0] - (pt.p[0] - pt.q[0]) - 0.03 * now.out[0], p[1] - (pt.p[1] - pt.q[1]) - 0.03 * now.out[1], p[2] - (pt.p[2] - pt.q[2])];
    const P = shoot(lens, p);
    if (P.x < -120 || P.x > W + 120 || P.y < -120 || P.y > H + 120) continue;
    const Q = shoot(lens, was);
    const z = p[2];
    // how near the hot moment, on screen: the light gathers there
    const near = Math.exp(-Math.pow(Math.hypot(P.x - T.x, (P.y - T.y) * 1.3) / 260, 2));
    const far = Math.max(0, Math.min(1, (z - lens.focus) / 22));
    const close = Math.max(0, Math.min(1, (lens.focus - 1 - z) / 5));
    let c = ramp([HOT, VIOLET, INDIGO, DEEP], Math.min(1, Math.max(0, 0.5 - 0.55 * near + 0.55 * far + 0.25 * close + (pt.j - 0.5) * 0.2)));
    if (now.heat > 0.02) c = ramp([c, HOT, HOT, WHITE], Math.min(1, now.heat * (0.6 + 0.45 * pt.j)));
    const big = pt.r < 0.03 ? 2 : pt.r < 0.16 ? 1.4 : 1;
    // far off, it fades: the left stays calm
    const fade = 1 - 0.75 * far;
    lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.3 - 0.12 * now.heat, r: (7 * big * (0.8 + 0.4 * pt.j)) / z, c, e: ((0.42 + 0.48 * near) * fade + now.heat * 1.1) * (1 - 0.4 * close), blur: P.blur });
  }
  if (look.cross) {
    for (const pt of sheetPoints({ path: look.cross.path.map(([x, y, z]) => at(x, y, z)), width: look.cross.width, twist: [-1.2, 2.6], thick: 0.12, curl: 0.5, ripple: [3, 0.16], n: look.cross.n, seed: 77, speed: 0.006, spin: 0.01, size: 1, color: "#ffffff", bands: [6, 0.5], lobes: [2, 0.2, 0.4], taper: [0.15, 0.2], loose: 0.03 })) {
      const P = shoot(lens, pt.p);
      if (P.x < -120 || P.x > W + 120 || P.y < -120 || P.y > H + 120) continue;
      const Q = shoot(lens, pt.q);
      const z = pt.p[2];
      const near = Math.exp(-Math.pow(Math.hypot(P.x - T.x, (P.y - T.y) * 1.3) / 300, 2));
      const far = Math.max(0, Math.min(1, (z - lens.focus) / 22));
      const c = ramp([HOT, VIOLET, INDIGO, DEEP], Math.min(1, Math.max(0, 0.6 - 0.45 * near + 0.5 * far + (pt.j - 0.5) * 0.2)));
      lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.3, r: (6.5 * (0.8 + 0.4 * pt.j)) / z, c, e: (0.35 + 0.6 * near) * (1 - 0.7 * far), blur: P.blur });
    }
  }
  if (look.sky) {
    // far off and high on the left: another flock, a murmuration's shape, a dense bending ribbon with a sharp edge that
    // folds over once, fine as dust at this distance
    for (const pt of sheetPoints({ path: [at(60, 175, 60), at(190, 105, 62), at(350, 92, 64), at(500, 135, 66)], width: 4.2, twist: [0.9, 3.9], thick: 0.06, curl: 0.6, ripple: [3, 0.2], n: 46000, seed: 61, speed: 0.008, spin: 0.01, size: 1, color: "#ffffff", bands: [4, 0.5], lobes: [2, 0.3, 1.2], taper: [0.1, 0.15], loose: 0.01 })) {
      const P = shoot(lens, pt.p);
      const Q = shoot(lens, pt.q);
      lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.3, r: 0.38, c: ramp([hexRGB("#cfc8ee"), INDIGO], 0.15 + 0.35 * pt.j), e: 0.14 });
    }
  }
  // birds near the lens, and at the hot fold's edges: each a starling (the mark's own wing shape), dark against the
  // light behind it and rimmed in violet, the nearest out of focus
  const birds: { x: number; y: number; span: number; angle: number; lift: number; blur: number; e: number; bank?: number }[] = [];
  if (look.birds) {
    const r3 = rng(look.seed * 7 + 3);
    // three wing-beat poses (up, level, down stroke), and every third one banking
    const POSES = [0.95, 0.42, -0.62];
    look.birds.forEach(([x, y, span, blur], k) => {
      const bank = k % 3 === 1 ? (k % 2 ? 0.7 : -0.6) : 0;
      birds.push({ x, y, span, angle: (r3() - 0.5) * 0.5 + bank * 0.4, lift: POSES[k % 3] * (0.9 + 0.2 * r3()), blur, e: 1, bank });
    });
    // smaller ones on the hot fold itself: dark against its light
    for (let i = 0; i < 44; i++) {
      const t = 0.1 + 0.85 * r3();
      const m = 1 - t;
      const x = m * m * (T.x - 140) + 2 * m * t * (T.x + 80) + t * t * (T.x + 320);
      const y = m * m * (T.y - 5) + 2 * m * t * (T.y - 25) + t * t * (T.y + 60);
      const off = (r3() - 0.5) * 2 * (8 + 26 * r3());
      birds.push({ x: x + off * 0.3, y: y + off, span: 8 + 7 * r3() + 8 * t, angle: (r3() - 0.5) * 0.8, lift: r3() < 0.35 ? -0.55 : 0.55 + 0.4 * r3(), blur: 0, e: 0 });
    }
  }
  return { lums, T, R: (Rin * lens.f) / P0[2], birds };
}

export function BannerFlock({ look }: { look: BannerLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const built = useMemo(() => build(look), [look]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const film = new Film(W, H, 2);
    for (const l of built.lums) film.add(l);
    const rim = hexRGB("#b9a6ff");
    for (const b of built.birds) {
      // each bird is dark against whatever light is behind it; near the lens the edge that faces the hot fold catches
      // a thin lilac rim of its light
      const st = birdStamp(STARLING, b.span, b.angle, b.lift, b.blur, 2, b.bank ?? 0);
      film.stamp(st, b.x, b.y, rim, 0, 0.96);
      if (b.e > 0) {
        const dx = built.T.x - b.x;
        const dy = built.T.y - b.y;
        const l = Math.hypot(dx, dy) || 1;
        film.rim(st, b.x, b.y, dx / l, dy / l, 0.9 + b.span * 0.035, rim, 1.15 - 0.15 * b.blur);
      }
    }
    film.bloom(0.9, [
      { sigma: 2.5, strength: 0.7 },
      { sigma: 12, strength: 0.22 },
    ]);
    film.develop(el, { seed: 5 });
  }, [built]);
  const { T, R } = built;
  // the hot moment and its wave front
  const k = R * 1.6;
  return (
    <Frame w={W} h={H}>
      <canvas ref={ref} style={{ position: "absolute", inset: 0, width: W, height: H }} />
      <div data-keep="the flock's hottest moment" style={{ position: "absolute", left: T.x - k, top: T.y - k, width: 2 * k, height: 2 * k }} />
    </Frame>
  );
}
