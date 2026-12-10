import { useEffect, useMemo, useRef } from "react";
import { rng, sheetPoints, type V3 } from "./flight";
import { birdStamp, Film, hexRGB, ramp, shoot, type Lens, type Lum, type RGB } from "./light";
import { Frame } from "./frame";
import { WING_D, wingField, wingPoints } from "./wing-flock";

// The PFP (1000×1000) as a murmuration: the Wing mark made of tens of thousands of fine points of light, lit the way
// post 2's flock is (light.ts). The points stream along each wing toward its tip, densest and hottest along the middle
// of each wing and in the join, cooling to indigo at the edges; from each tip a stream peels off as it flies. The mark
// is the real one (wing-flock.ts reads its path). X, Telegram and DexScreener crop it to a circle: the mark's box sits
// inside radius 420 (data-keep, measured by scripts/brand.mjs), and the black ground fills the whole square.

const S = 1000;

export interface PfpLook {
  /** the mark's width on the frame (its box stays inside the safe circle up to about 740) */
  width: number;
  /** colours from the edge of a wing to its core */
  ramp: string[];
  /** light at the edge and at the core */
  light: [number, number];
  /** points in the mark */
  n: number;
  /** birds in each stream peeling off a wing tip */
  peel: number;
  /** how far round the circle the tip streams reach (radians) */
  reach: number;
  /** streak length at the core, px */
  streak: number;
  /** the mark banked in 3D: turn about the vertical and the horizontal axis (radians), seen through a lens */
  bank?: { yaw: number; pitch: number; aperture: number };
  /** where each wing's sheet turns edge-on (0 tip, 1 join): a bright fold across the wing, darker gaps between */
  folds: number[];
  /** a vast, dim murmuration the mark is part of, sweeping through the frame in depth */
  flock: boolean;
  /** draw the mark as post 1's ribbon: one twisted sheet of birds along the stroke, edge-on (a bright fold) at these
   *  spans (0 tip, 1 join), with this much turn (radians) */
  ribbon?: { folds: [number, number][]; curl: number; rim?: boolean };
  /** bloom: threshold and the two halos' strengths */
  bloom: [number, number, number];
  seed: number;
}

export const PFP_LOOKS: Record<string, PfpLook> = {
  // the exact mark as a sheet of fine birds lit from above: a hot band along each wing's top edge, dark indigo below
  e: { width: 730, ramp: ["#140f5c", "#3d2fd0", "#8f74ff", "#ff4fd2", "#fff2fb"], light: [0.05, 0.5], n: 220000, peel: 260, reach: 0.4, streak: 30, folds: [], flock: false, ribbon: { folds: [], curl: 0.35, rim: true }, bloom: [0.85, 0.7, 0.3], seed: 11 },
  // post 1's language: the mark as one twisted sheet of birds, folding edge-on on each flank
  d: { width: 730, ramp: ["#2a20a0", "#5c46f2", "#a48bff", "#ff4fd2", "#fff0fa"], light: [0.32, 1.0], n: 60000, peel: 900, reach: 0.95, streak: 30, folds: [], flock: false, ribbon: { folds: [[0.17, 1.0], [0.66, -0.85]], curl: 0.45 }, bloom: [0.85, 0.7, 0.3], seed: 11 },
  // indigo at the edge, violet, a hot magenta core
  a: { width: 730, ramp: ["#2a20a0", "#5c46f2", "#a48bff", "#ff4fd2", "#fff0fa"], light: [0.3, 0.95], n: 64000, peel: 900, reach: 0.95, streak: 30, folds: [0.24, 0.5, 0.76], flock: true, bloom: [0.85, 0.7, 0.3], seed: 11 },
  // white light inside violet: the mark reads as a light source
  b: { width: 730, ramp: ["#2c22b4", "#7d64ff", "#c9b8ff", "#ffffff"], light: [0.3, 1.25], n: 64000, peel: 900, reach: 0.95, streak: 30, folds: [], flock: false, bloom: [0.8, 0.9, 0.4], seed: 11 },
  // the same as a, banked in flight: the left wing nearer and out of focus, the right one far and sharp
  c: { width: 700, ramp: ["#2a20a0", "#5c46f2", "#a48bff", "#ff4fd2", "#fff0fa"], light: [0.3, 0.95], n: 64000, peel: 900, reach: 0.95, streak: 30, bank: { yaw: 0.5, pitch: -0.32, aperture: 0.09 }, folds: [0.24, 0.5, 0.76], flock: false, bloom: [0.85, 0.7, 0.3], seed: 11 },
};

type Wing = ReturnType<typeof wingField>;

function build(look: PfpLook, f: Wing) {
  const rand = rng(look.seed);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
  const stops: RGB[] = look.ramp.map(hexRGB);
  const lums: Lum[] = [];
  // where a point of the mark's plane lands: flat, or banked in 3D and seen through a lens focused on the mark's
  // middle. dz moves it off the plane toward (−) or away from (+) you.
  const F = 1000;
  const Z = 10;
  const bank = look.bank;
  const place = (x: number, y: number, dz: number) => {
    if (!bank) return { x, y, blur: Math.abs(dz) * (dz < 0 ? 7 : 2.2) };
    let X = (x - 500) / 100;
    let Y = (500 - y) / 100;
    let D = dz;
    // yaw about the vertical, then pitch about the horizontal
    [X, D] = [X * Math.cos(bank.yaw) + D * Math.sin(bank.yaw), -X * Math.sin(bank.yaw) + D * Math.cos(bank.yaw)];
    [Y, D] = [Y * Math.cos(bank.pitch) - D * Math.sin(bank.pitch), Y * Math.sin(bank.pitch) + D * Math.cos(bank.pitch)];
    const z = Z + D;
    return { x: 500 + (X * F) / z, y: 500 - (Y * F) / z, blur: bank.aperture * F * Math.abs(1 / Z - 1 / z) };
  };

  // far behind: a fine dust of the market, inside the circle
  for (let i = 0; i < 420; i++) {
    const a = rand() * Math.PI * 2;
    const r = 405 * Math.sqrt(rand());
    const x = 500 + Math.cos(a) * r;
    const y = 500 + Math.sin(a) * r;
    lums.push({ x, y, tx: x - 3, ty: y + 2, sa: 0.25, r: 0.45 + 0.3 * rand(), c: hexRGB("#8f86c9"), e: 0.16 + 0.2 * rand() });
  }

  // the murmuration the mark belongs to: post 1's ribbons, vast and dim, from right past the lens at the lower left
  // (soft) to far behind at the upper right (fine), and a second, nearer band low across the frame
  if (look.flock) {
    const lens: Lens = { f: 1000, cx: 500, cy: 500, focus: 10, aperture: 0.08 };
    const at = (x: number, y: number, z: number): V3 => [((x - 500) * z) / 1000, ((500 - y) * z) / 1000, z];
    const sweep = (path: V3[], width: number, n: number, seed: number, twist: [number, number], light: number, tone: number) => {
      for (const pt of sheetPoints({ path, width, twist, thick: 0.12, curl: 0.45, ripple: [3, 0.18], n, seed, speed: 0.01, spin: 0.01, size: 1, color: "#ffffff", bands: [5, 0.6], lobes: [2, 0.2, 0.6], taper: [0.15, 0.2], loose: 0.03 })) {
        const P = shoot(lens, pt.p);
        if (Math.hypot(P.x - 500, P.y - 500) > 470) continue;
        const Q = shoot(lens, pt.q);
        const r = (6.5 * (0.8 + 0.4 * pt.j)) / pt.p[2];
        // it fades toward the circle's edge, where the crop cuts
        const edge = Math.max(0, Math.min(1, (465 - Math.hypot(P.x - 500, P.y - 500)) / 80));
        lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.3, r, c: ramp(stops, tone * (0.7 + 0.6 * pt.r)), e: light * edge, blur: P.blur });
      }
    };
    sweep([at(60, 980, 4), at(170, 760, 7), at(330, 560, 11), at(560, 420, 15), at(780, 300, 20), at(960, 180, 26)], 2.2, 30000, 81, [0.4, 4.2], 0.34, 0.3);
    sweep([at(-40, 640, 6), at(260, 820, 7.5), at(620, 860, 8), at(980, 720, 9)], 1.1, 7000, 82, [1.2, 3.6], 0.28, 0.2);
  }

  // the mark: fine points streaming along each wing toward its tip, a little denser where the flow gathers
  const foldAt = (x: number, y: number, core: number) => {
    // the fold leans across the wing, as a turning sheet's does
    const s = f.span(x, y) + 0.07 * (core - 0.5) + 0.012 * Math.sin(x * 0.05);
    let b = 0;
    for (const k of look.folds) b = Math.max(b, Math.exp(-Math.pow((s - k) / 0.03, 2)));
    return b;
  };
  const pts = look.ribbon ? [] : wingPoints(f, look.n, look.seed + 1, (core, x, y) => {
    const d = core * f.max + 7 * Math.sin(x * 0.019 + y * 0.011) + 4 * Math.sin(x * 0.047 - y * 0.031 + 1.3);
    const strand = Math.exp(-Math.pow(((d / 8.5) % 1) - 0.5, 2) / 0.034);
    const fold = look.folds.length ? 0.5 + 0.5 * foldAt(x, y, core) : 1;
    return (0.3 + 0.7 * Math.pow(core, 0.5)) * (0.7 + 0.3 * strand) * fold;
  });
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = (x: number, y: number) => {
    box.x0 = Math.min(box.x0, x);
    box.x1 = Math.max(box.x1, x);
    box.y0 = Math.min(box.y0, y);
    box.y1 = Math.max(box.y1, y);
  };
  if (look.ribbon) {
    // the stroke between its outer and inner edge (the mark's own curves), as a sheet: across it, v from −1 (inner) to
    // 1 (outer). Where the sheet turns edge-on its birds pile up into a bright fold, as in post 1.
    const rb = look.ribbon;
    const bez = (a: number[], b: number[], c: number[], d: number[], t: number) => {
      const m = 1 - t;
      return [0, 1].map((k) => m * m * m * a[k] + 3 * m * m * t * b[k] + 3 * m * t * t * c[k] + t * t * t * d[k]);
    };
    const O = (t: number) => bez([2, 68], [10, 34], [35, 17], [50, 48], t);
    const I = (t: number) => bez([11, 71], [19, 49], [36, 44], [50, 83], t);
    const turn = (t: number) => rb.folds.reduce((acc, [at, amt]) => acc + amt * Math.exp(-Math.pow((t - at) / 0.075, 2)), 0);
    const sheet = (t: number, v: number, side: number) => {
      const o = O(t);
      const i = I(t);
      const w = Math.hypot(o[0] - i[0], o[1] - i[1]) / 2;
      const phi = turn(t);
      const k = 0.5 + 0.5 * v * Math.cos(phi);
      let u = i[0] + (o[0] - i[0]) * k;
      const vv = i[1] + (o[1] - i[1]) * k;
      if (side > 0) u = 100 - u;
      // depth in mark units: the turn, and the sheet's curl toward you
      const d = v * w * Math.sin(phi) * side + rb.curl * (v * v - 0.33) * w * Math.abs(Math.sin(phi));
      return { u, v: vv, d, w, phi };
    };
    const wmax = 18;
    let made = 0;
    let guard = 0;
    while (made < look.n && guard++ < look.n * 20) {
      const t = rand();
      const side = rand() < 0.5 ? -1 : 1;
      const o = O(t);
      const i = I(t);
      const w = Math.hypot(o[0] - i[0], o[1] - i[1]) / 2;
      if (rand() > w / wmax) continue;
      let v = rand() * 2 - 1;
      v = Math.sign(v) * Math.pow(Math.abs(v), 0.9);
      // bands of density along the stroke, like any flock's; lit from above, the underside thins out
      if (rand() > 0.8 + 0.2 * Math.sin(t * 23 + side * 1.7 + v * 1.5)) continue;
      if (rb.rim) {
        // a finer grain gathered into the lit edge; underneath, the birds run in streams along the wing with clean
        // dark between them
        const key0 = Math.exp(-Math.pow((v - 0.5) / 0.38, 2));
        const lane = Math.exp(-Math.pow((((v * 3.1 + 0.9 * Math.sin(t * 6.3 + side * 1.3) + 0.45 * Math.sin(t * 15.7 + v * 2 + 0.8) + 10) % 1) - 0.5) / 0.2, 2));
        if (rand() > Math.max(key0, 0.3 + 0.5 * lane) * (0.75 + 0.25 * (v + 1) * 0.5)) continue;
      }
      const a = sheet(t, v, side);
      // a moment ago: nearer the join, so they stream out toward the tips
      const b = sheet(Math.min(1, t + 0.012 * (0.6 + 0.8 * rand())), v, side);
      const dz = (a.d * f.unit) / 100 + gauss() * 0.06;
      const [x, y] = f.at(a.u, a.v);
      const [qx, qy] = f.at(b.u, b.v);
      const P = place(x, y, dz);
      const Q = place(qx, qy, (b.d * f.unit) / 100);
      grow(P.x, P.y);
      const edgeOn = 1 - Math.abs(Math.cos(a.phi));
      const core = 1 - Math.abs(v);
      // lit from above: a hot band just inside the top (outer) edge, falling off into dark indigo at the inner edge
      const key = rb.rim ? Math.exp(-Math.pow((v - 0.5) / 0.38, 2)) * (0.75 + 0.25 * Math.sin(t * 3.1)) : 0;
      const hot = rb.rim ? Math.min(1, 0.08 + 0.22 * (v + 1) * 0.5 + 0.72 * key + 0.1 * (rand() - 0.5)) : Math.min(1, 0.15 + 0.5 * Math.pow(core, 0.8) + 1.1 * edgeOn * (0.6 + 0.4 * core) + 0.15 * (rand() - 0.5));
      const lit = rb.rim ? 0.32 + 0.22 * (v + 1) * 0.5 + 0.8 * key : Math.min(1, 0.4 * core + edgeOn);
      const big = rb.rim ? 1 : rand() < 0.035 ? 1.9 : rand() < 0.15 ? 1.35 : 1;
      lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.24, r: (rb.rim ? 0.32 + 0.14 * rand() : 0.62 + 0.3 * rand()) * big, c: ramp(stops, hot), e: look.light[0] + (look.light[1] - look.light[0]) * Math.min(1.2, lit), blur: P.blur });
      made++;
    }
  }
  for (const p of look.ribbon ? [] : pts) {
    const [tx, ty] = f.along(p.x, p.y);
    const dz = gauss() * 0.22;
    const len = (0.35 + 0.65 * p.core) * look.streak * (0.7 + 0.6 * rand());
    const fold = look.folds.length ? foldAt(p.x, p.y, p.core) : 0;
    const hot = Math.min(1, Math.pow(p.core, 1.25) * (0.85 + 0.3 * rand()) + 0.3 * fold);
    const big = rand() < 0.035 ? 1.9 : rand() < 0.15 ? 1.35 : 1;
    const P = place(p.x, p.y, dz);
    const Q = place(p.x - tx * len, p.y - ty * len, dz);
    grow(P.x, P.y);
    lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.22, r: (0.62 + 0.3 * rand()) * big, c: ramp(stops, hot), e: (look.light[0] + (look.light[1] - look.light[0]) * Math.pow(p.core, 1.4)) * (1 + 0.5 * fold), blur: P.blur });
  }
  const birds: { x: number; y: number; span: number; angle: number; lift: number; blur: number; c: RGB; e: number }[] = [];
  if (look.ribbon?.rim) {
    // the flock's top edge is loose: a few birds lift off the lit edge, each one a starling (the mark's own wing
    // shape), smaller and dimmer as they climb away
    const O = (t: number) => {
      const m = 1 - t;
      const P = [
        [2, 68],
        [10, 34],
        [35, 17],
        [50, 48],
      ];
      return [0, 1].map((k) => m * m * m * P[0][k] + 3 * m * m * t * P[1][k] + 3 * m * t * t * P[2][k] + t * t * t * P[3][k]);
    };
    for (let i = 0; i < 64; i++) {
      const side = i % 2 ? 1 : -1;
      const t = 0.12 + 0.68 * rand();
      const a = O(t);
      const b = O(t + 0.01);
      // the outward normal of the top edge
      let nx = b[1] - a[1];
      let ny = -(b[0] - a[0]);
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      const up = 8 + 90 * Math.pow(rand(), 2.2);
      let [x, y] = f.at(a[0], a[1]);
      x += nx * up + (rand() - 0.5) * 18;
      y += ny * up;
      if (side > 0) x = 1000 - x;
      if (Math.hypot(x - 500, y - 500) > 400) continue;
      const fade = Math.exp(-up / 90);
      // thin wings, mid-beat: a starling at this size is a tick, not a blob
      birds.push({ x, y, span: 5 + 8 * fade * (0.7 + 0.6 * rand()), angle: (rand() - 0.5) * 0.7 + side * nx * -0.3, lift: rand() < 0.3 ? -0.3 - 0.2 * rand() : 0.32 + 0.35 * rand(), blur: 0, c: ramp([hexRGB("#c9b8ff"), hexRGB("#ffe6f6")], rand()), e: 1.0 * (0.4 + 0.6 * fade) });
    }
  }
  // the edges a little loose: a few birds just outside the line
  for (let i = 0; i < 2400; i++) {
    const x = f.x - 20 + rand() * (f.w + 40);
    const y = f.y - 20 + rand() * (f.h + 40);
    if (f.depth(x, y) > 0) continue;
    let near = false;
    for (const [dx, dy] of [[9, 0], [-9, 0], [0, 9], [0, -9]]) if (f.depth(x + dx, y + dy) > 0) near = true;
    if (!near) continue;
    const P = place(x, y, gauss() * 0.2);
    lums.push({ x: P.x, y: P.y, tx: P.x - 3, ty: P.y + 2, sa: 0.25, r: 0.7, c: ramp(stops, 0.05), e: 0.4, blur: P.blur });
  }
  // peeling off the tips as it flies: from each wing tip a stream sweeps down and in along the circle, thinning out
  // into single birds (it stays inside the safe circle)
  for (const side of [-1, 1]) {
    const [x0, y0] = f.at(side < 0 ? 3 : 97, 69);
    const a0 = Math.atan2(y0 - 500, x0 - 500);
    const r0 = Math.hypot(x0 - 500, y0 - 500);
    for (let i = 0; i < look.peel; i++) {
      const t = Math.pow(rand(), 1.1);
      const a = a0 + side * look.reach * t;
      const r = r0 - 8 - 60 * look.reach * t * t + gauss() * (2 + 16 * t);
      const x = 500 + Math.cos(a) * r + gauss() * 2;
      const y = 500 + Math.sin(a) * r + gauss() * 2;
      // moving along the stream, away from the tip
      const tx = -Math.sin(a) * side;
      const ty = Math.cos(a) * side;
      const len = 8 + 14 * (1 - t);
      const P = place(x, y, gauss() * 0.3);
      const Q = place(x - tx * len, y - ty * len, 0);
      if (Math.hypot(P.x - 500, P.y - 500) > 410) continue;
      lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.3, r: 0.95 - 0.35 * t, c: ramp(stops, 0.4 - 0.34 * t), e: 0.75 - 0.45 * t, blur: Math.max(P.blur, t > 0.55 ? 2 : 0) });
    }
  }
  // a few birds between you and the mark, out of focus
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2;
    const r = 120 + 260 * rand();
    const x = 500 + Math.cos(a) * r;
    const y = 500 + Math.sin(a) * r;
    lums.push({ x, y, r: 1.2, c: ramp(stops, 0.2 + 0.5 * rand()), e: 1.4, blur: 8 + 16 * rand() });
  }
  return { lums, box, birds };
}

export function PfpFlock({ look }: { look: PfpLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const built = useMemo(() => build(look, wingField(S, S, 500, 500, look.width)), [look]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const film = new Film(S, S, 2);
    for (const l of built.lums) film.add(l);
    for (const b of built.birds) film.stamp(birdStamp(WING_D, b.span, b.angle, b.lift, b.blur), b.x, b.y, b.c, b.e);
    film.bloom(look.bloom[0], [
      { sigma: 3, strength: look.bloom[1] },
      { sigma: 18, strength: look.bloom[2] },
    ]);
    film.develop(el, { seed: 3 });
  }, [built, look]);
  const { box } = built;
  return (
    <Frame w={S} h={S}>
      <canvas ref={ref} style={{ position: "absolute", inset: 0, width: S, height: S }} />
      <div data-keep="mark" style={{ position: "absolute", left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 }} />
    </Frame>
  );
}
