import { useEffect, useMemo, useRef } from "react";
import { project } from "@/project";
import { Mark } from "@/murmur/mark";
import { rng, sheetPoints, type V3 } from "./flight";
import { birdStamp, Film, hexRGB, ramp, shoot, type Lens, type Lum, type RGB, type Stamp } from "./light";
import { WING_D } from "./wing-flock";
import { Frame } from "./frame";

// Post 4 (1200×675), "Seven neighbours": murmuration season. At bird scale, at the edge of the flock as it turns:
// one starling and its seven nearest neighbours, tightly grouped, bank through the turn in sequence (the first fully
// turned, the rest lagging a beat each), and the last of the seven still flies level on the old heading. Behind them
// the whole flock carries the turn away into a hot fold. Drawn in the kit's language: flight.ts ribbons of points on
// light.ts's film (light added up, depth of field, a film shoulder, tight bloom). The near birds are the banner's
// near-lens starlings in 3D (slim swept wings bent at the wrist, a short square tail), dark against the light, their
// edges lit only where bright light is behind them. No generated image, no labels in the world.

const W = 1200;
const H = 675;
const LENS_F = 900;

type Pt = [number, number];
type V = [number, number, number];

// a starling, half span 1 (x out along the wing, y forward): slim pointed wings swept back from the wrist, a slim body,
// a wedge head with the beak, a short square tail with its corners just spread
const LE: Pt[] = [[0.03, 0.09], [0.22, 0.12], [0.45, 0.09], [0.7, -0.02], [1.0, -0.2]];
const TE: Pt[] = [[1.0, -0.2], [0.78, -0.14], [0.55, -0.11], [0.4, -0.1], [0.2, -0.12], [0.03, -0.1]];
const BODY: [number, number][] = [[-0.26, 0.03], [-0.18, 0.048], [-0.07, 0.06], [0.05, 0.058], [0.14, 0.045], [0.2, 0.032]];
const HEAD: Pt[] = [[-0.028, 0.19], [0, 0.3], [0.028, 0.19]];
const TAIL: Pt[] = [[-0.035, -0.2], [-0.062, -0.37], [-0.03, -0.36], [0, -0.345], [0.03, -0.36], [0.062, -0.37], [0.035, -0.2]];

function catmull(p: Pt[], n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t * t * t)) as Pt);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
const WING2D = [...catmull(LE, 14), ...catmull(TE, 14).slice(1)];

/** one wing in 3D: the arm hinges up or down at the shoulder (d1), the hand bends at the wrist (d2) and sweeps back */
function wing(side: 1 | -1, d1: number, d2: number, sweep: number): V[] {
  return WING2D.map(([x0, y0]): V => {
    let x = x0, y = y0, z = 0;
    if (x > 0.42) {
      const dx = x - 0.42, c = Math.cos(-sweep), s = Math.sin(-sweep);
      x = 0.42 + dx * c - y * s;
      y = dx * s + y * c;
      const hx = x - 0.42;
      z = hx * Math.sin(d2);
      x = 0.42 + hx * Math.cos(d2);
    }
    const rx = x - 0.03;
    return [side * (0.03 + rx * Math.cos(d1) - z * Math.sin(d1)), y, rx * Math.sin(d1) + z * Math.cos(d1)];
  });
}

const nrm = (v: V): V => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const crs = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export interface Bird {
  /** where it is on screen and how wide it looks there (design px) */
  x: number;
  y: number;
  span: number;
  /** its heading in camera space (x right, y down, z away from us) */
  heading: V;
  /** the bank: positive lifts the right wing (a left turn) */
  roll: number;
  d1: number;
  d2: number;
  sweep: number;
  /** out of focus (design px) */
  blur: number;
  /** how far the wings moved this instant (radians at the shoulder): the tips smear */
  beat: number;
}

/** the bird's coverage on the film, centred on (x, y): projected through the same pinhole as the flock */
function starlingStamp(b: Bird, ss = 2): Stamp {
  const HALF = 0.2;
  const Z = (LENS_F * HALF * 2) / b.span;
  const P: V = [((b.x - W / 2) * Z) / LENS_F, ((b.y - H / 2) * Z) / LENS_F, Z];
  const f = nrm(b.heading);
  const U: V = [0, -1, 0];
  const ud = U[0] * f[0] + U[1] * f[1] + U[2] * f[2];
  const u0 = nrm([U[0] - ud * f[0], U[1] - ud * f[1], U[2] - ud * f[2]]);
  let r0 = crs(f, u0);
  if (r0[0] < 0) r0 = [-r0[0], -r0[1], -r0[2]];
  const c = Math.cos(b.roll), s = Math.sin(b.roll);
  const r: V = [r0[0] * c + u0[0] * s, r0[1] * c + u0[1] * s, r0[2] * c + u0[2] * s];
  const u: V = [u0[0] * c - r0[0] * s, u0[1] * c - r0[1] * s, u0[2] * c - r0[2] * s];
  const world = (p: V): V => [P[0] + HALF * (p[0] * r[0] + p[1] * f[0] + p[2] * u[0]), P[1] + HALF * (p[0] * r[1] + p[1] * f[1] + p[2] * u[1]), P[2] + HALF * (p[0] * r[2] + p[1] * f[2] + p[2] * u[2])];
  const proj = (p: V): Pt => {
    const w = world(p);
    return [(W / 2 + (w[0] * LENS_F) / w[2] - b.x) * ss, (H / 2 + (w[1] * LENS_F) / w[2] - b.y) * ss];
  };
  const pad = Math.ceil(b.blur * ss * 3 + 8);
  const size = Math.ceil(b.span * ss * 1.4) + pad * 2;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  if (b.blur > 0.15) g.filter = `blur(${(b.blur * ss).toFixed(2)}px)`;
  g.translate(size / 2, size / 2);
  g.fillStyle = "#fff";
  const poly = (pts: Pt[]) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fill();
  };
  const wings = (d1: number) => {
    poly(wing(1, d1, b.d2, b.sweep).map(proj));
    poly(wing(-1, d1, b.d2, b.sweep).map(proj));
  };
  // the wingbeat: where the wings were a moment ago, fading; the arm barely moves, the tips smear
  for (let i = 4; i >= 1; i--) {
    g.globalAlpha = 0.16 * (1 - i / 5);
    wings(b.d1 - (b.beat * i) / 4);
  }
  g.globalAlpha = 1;
  wings(b.d1);
  poly(TAIL.map(([x, y]): V => [x, y, 0]).map(proj));
  poly(HEAD.map(([x, y]): V => [x, y, 0]).map(proj));
  for (const [y, rad] of BODY) {
    const [sx, sy] = proj([0, y, 0]);
    const w = world([0, y, 0]);
    g.beginPath();
    g.arc(sx, sy, (HALF * rad * LENS_F * ss) / w[2], 0, Math.PI * 2);
    g.fill();
  }
  const px = g.getImageData(0, 0, size, size).data;
  const a = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) a[i] = px[i * 4 + 3] / 255;
  return { w: size, h: size, a };
}

export interface SevenLook {
  /** the flock's spine: screen points at depth; `hot` indexes where it turns edge-on into the fold */
  path: [number, number, number][];
  hot: number;
  width: number;
  turn: number;
  n: number;
  /** a thinner stream of the same flock crossing behind the group, above the fold */
  cross: [number, number, number][];
  /** the ribbon's underside under the fold (from, bend, to), where the braided streams run */
  under: [Pt, Pt, Pt];
  /** light per 6 px cell above which the core gives a little less (its shoulder) */
  cap: number;
  /** the old heading and the new one, and the bank of a fully turned bird */
  oldHeading: V;
  newHeading: V;
  roll: number;
  /** the eight: x, y, wingspan, how far through the turn (1 fully turned, 0 not yet), shoulder, wrist, sweep, blur */
  eight: [number, number, number, number, number, number, number, number][];
  seed: number;
}

export const SEVEN_A: SevenLook = {
  path: [
    [1350, 700, 3.8],
    [1110, 550, 5.6],
    [875, 430, 8],
    [640, 350, 10.5],
    [420, 300, 13.5],
    [230, 240, 18],
    [80, 160, 25],
    [-40, 80, 33],
  ],
  hot: 3,
  width: 2.75,
  turn: 4.0,
  n: 76000,
  cross: [
    [150, 250, 17],
    [380, 215, 14],
    [620, 222, 12],
    [850, 262, 11],
    [1080, 300, 10],
    [1300, 320, 9],
  ],
  under: [
    [300, 486],
    [640, 352],
    [990, 522],
  ],
  cap: 13,
  oldHeading: [0.1, -0.75, 0.7],
  newHeading: [-0.6, -0.5, 0.7],
  roll: 1.1,
  eight: [
    // the first fully turned, at the front of the turn (nearer the lens, softer); then each a beat behind, all steeply
    // banked and parallel; the last, the late one, level on the old heading, mid-upstroke
    [495, 338, 140, 1.0, 0.1, -0.3, 0.48, 1.6],
    [572, 290, 104, 0.97, 0.1, -0.28, 0.5, 0.5],
    [660, 344, 118, 0.94, 0.18, -0.4, 0.45, 0],
    [596, 384, 100, 0.91, 0.03, -0.3, 0.52, 0.4],
    [748, 314, 108, 0.88, 0.22, -0.26, 0.42, 0.4],
    [804, 400, 110, 0.85, 0.05, -0.32, 0.5, 0.4],
    [866, 336, 102, 0.82, 0.2, -0.34, 0.42, 0.4],
    [946, 388, 138, 0, 0.5, -0.52, 0.4, 0],
  ],
  seed: 7,
};

const LOOKS: Record<string, SevenLook> = { a: SEVEN_A };

type P3 = [number, number, number];

function build(look: SevenLook) {
  const lens: Lens = { f: LENS_F, cx: W / 2, cy: H / 2, focus: 2.6, aperture: 0.003 };
  const at = (x: number, y: number, z: number): V3 => [((x - lens.cx) * z) / lens.f, ((lens.cy - y) * z) / lens.f, z];
  const lums: Lum[] = [];
  const DEEP = hexRGB("#231b86");
  const INDIGO = hexRGB("#5a46f0");
  const VIOLET = hexRGB("#a48bff");
  const HOT = hexRGB("#ff4fd2");
  const LILAC = hexRGB("#c9b8ff");
  const GREY = hexRGB("#6f6a80");

  // the flock: one ribbon carrying the turn away from us, edge-on at the fold
  const sHot = look.hot / (look.path.length - 1);
  const phase = Math.PI / 2;
  const pts = sheetPoints({
    path: look.path.map(([x, y, z]) => at(x, y, z)),
    width: look.width,
    twist: [phase - look.turn * sHot, phase + look.turn * (1 - sHot)],
    thick: 0.11,
    curl: 0.55,
    ripple: [4, 0.12],
    n: look.n,
    seed: 702,
    speed: 0.006,
    spin: 0.012,
    size: 1,
    color: "#ffffff",
    bands: [9, 0.55],
    lobes: [3, 0.16, 1.1],
    taper: [0.2, 0.25],
    loose: 0.012,
  });
  const T = shoot(lens, at(...look.path[look.hot]) as P3);
  const fz = look.path[look.hot][2];
  for (const pt of pts) {
    const P = shoot(lens, pt.p);
    if (P.x < -120 || P.x > W + 120 || P.y < -120 || P.y > H + 120) continue;
    const Q = shoot(lens, pt.q);
    const z = pt.p[2];
    const near = Math.exp(-Math.pow(Math.hypot(P.x - T.x, (P.y - T.y) * 1.4) / 360, 2));
    const far = Math.max(0, Math.min(1, (z - fz) / 20));
    const close = Math.max(0, Math.min(1, (fz - 1 - z) / 5));
    const c = ramp([HOT, VIOLET, INDIGO, DEEP], Math.min(1, Math.max(0, 0.5 - 0.55 * near + 0.55 * far + 0.25 * close + (pt.j - 0.5) * 0.2)));
    const big = pt.r < 0.03 ? 2 : pt.r < 0.16 ? 1.4 : 1;
    // the far arm's lower side thins out well above the bottom of the frame, so the dark under the fold opens out as
    // sky instead of closing into a dome
    const thin = P.x < 700 && P.y > 420 ? Math.exp(-Math.pow((P.y - 420) / (60 + Math.max(0, P.x - 450) * 0.5), 2)) : 1;
    const fade = (1 - 0.45 * far) * thin;
    // the core a little less dense in light than before, so its white keeps grain
    lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.3, r: (7 * big * (0.8 + 0.4 * pt.j)) / z, c, e: (0.55 + 0.5 * near) * fade * (1 - 0.3 * close), blur: Math.min(1.1, P.blur) });
  }
  // a thinner stream of the same flock crossing behind the group, above the fold, as the banner's does
  for (const pt of sheetPoints({ path: look.cross.map(([x, y, z]) => at(x, y, z)), width: 0.62, twist: [-0.9, 2.4], thick: 0.1, curl: 0.5, ripple: [3, 0.16], n: 15000, seed: 77, speed: 0.006, spin: 0.012, size: 1, color: "#ffffff", bands: [6, 0.5], lobes: [2, 0.2, 0.4], taper: [0.12, 0.2], loose: 0.01 })) {
    const P = shoot(lens, pt.p);
    if (P.x < -120 || P.x > W + 120 || P.y < -120 || P.y > H + 120) continue;
    const Q = shoot(lens, pt.q);
    const z = pt.p[2];
    const near = Math.exp(-Math.pow(Math.hypot(P.x - T.x, (P.y - T.y) * 1.3) / 320, 2));
    const c = ramp([HOT, VIOLET, INDIGO, DEEP], Math.min(1, Math.max(0, 0.62 - 0.4 * near + (pt.j - 0.5) * 0.2)));
    lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.3, r: (6.5 * (0.8 + 0.4 * pt.j)) / z, c, e: 0.42 + 0.45 * near, blur: Math.min(1.0, P.blur) });
  }

  // the flock's shadowed underside: braided streams under the fold, two by two with clean dark between them, running
  // down through the whole hollow and thinning into single birds and then dust; streaks along the flow
  const rb = rng(look.seed * 17 + 5);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rb()))) * Math.cos(2 * Math.PI * rb());
  const [U0, UC, U1] = look.under;
  const uAt = (t: number): Pt => {
    const m = 1 - t;
    return [m * m * U0[0] + 2 * m * t * UC[0] + t * t * U1[0], m * m * U0[1] + 2 * m * t * UC[1] + t * t * U1[1]];
  };
  const STREAMS: [number, number, number, number, number, number][] = [
    // just under the fold: a few streams along the flow, then the sheet thins to dust
    [12, 4, 0.0, 900, 3.0, 0.34],
    [26, 5, 0.8, 700, 3.2, 0.3],
    [44, 6, 2.2, 500, 3.6, 0.27],
  ];
  for (const [off, amp, ph, n, spread, light] of STREAMS) {
    for (let k = 0; k < n; k++) {
      const t = 0.03 + 0.94 * rb();
      const env = Math.sin(Math.PI * t);
      const [bx, by] = uAt(t);
      const [cx, cy] = uAt(Math.min(1, t + 0.002));
      let tx = cx - bx;
      let ty = cy - by;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const d = off * (0.45 + 0.55 * env) + amp * Math.sin(t * (6 + (off % 7)) * Math.PI + ph) * env + gauss() * spread;
      const x = bx - ty * d;
      const y = by + tx * d;
      const len = 6 + rb() * 9;
      const c = ramp([VIOLET, INDIGO, DEEP], Math.min(1, 0.2 + off / 300 + rb() * 0.3));
      lums.push({ x, y, tx: x + tx * len, ty: y + ty * len, sa: 0.38, r: 0.5 + rb() * 0.4, c, e: light * (0.7 + 0.6 * rb()) * Math.pow(env, 1.3) });
    }
  }
  // below them the shadowed underside thins to dust: no lines, the density simply falls off, so the dark below reads
  // as sky
  for (let k = 0; k < 3200; k++) {
    const t = 0.04 + 0.92 * rb();
    const env = Math.sin(Math.PI * t);
    const [bx, by] = uAt(t);
    const [cx, cy] = uAt(Math.min(1, t + 0.002));
    let tx = cx - bx;
    let ty = cy - by;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const d = 30 + -Math.log(Math.max(1e-6, rb())) * 55 * env;
    const x = bx - ty * d + (rb() - 0.5) * 24;
    const y = by + tx * d;
    if (y > H - 4) continue;
    const fall = Math.exp(-(d - 30) / 90);
    const len = 3 + rb() * 5;
    lums.push({ x, y, tx: x + tx * len, ty: y + ty * len, sa: 0.3, r: 0.45 + rb() * 0.35, c: ramp([VIOLET, INDIGO, DEEP], 0.35 + 0.5 * rb()), e: (0.25 + 0.35 * rb()) * fall * Math.pow(env, 0.8) });
  }

  // the far flock inside the fold, dark against its white, carrying the new bank
  const far: Bird[] = [];
  const r3 = rng(look.seed * 7 + 3);
  for (let i = 0; i < 70; i++) {
    const s = sHot + (r3() - 0.5) * 0.22;
    const sp = look.path.length - 1;
    const i0 = Math.min(sp - 1, Math.floor(s * sp));
    const fr = s * sp - i0;
    const a = look.path[i0];
    const b = look.path[i0 + 1];
    const x = a[0] + (b[0] - a[0]) * fr + (r3() - 0.5) * 70;
    const y = a[1] + (b[1] - a[1]) * fr + (r3() - 0.5) * 34;
    far.push({ x, y, span: 8 + 8 * r3(), heading: look.newHeading, roll: look.roll * (0.8 + 0.3 * r3()), d1: 0.1 + 0.35 * r3(), d2: -0.3, sweep: 0.45, blur: 0.25, beat: 0 });
  }

  // strays at the flock's edges: the PFP's arched birds, lit by how near they are to the fold (pale lilac close to
  // it, dim grey further out, gone far off); one stamp each, no trails
  const strays: { x: number; y: number; span: number; angle: number; lift: number; c: RGB; e: number; dark: boolean }[] = [];
  // how much of the flock's light is behind a spot: a stray over the lit sheet is dark against it, not lit
  const LB = 12;
  const lbw = Math.ceil(W / LB), lbh = Math.ceil(H / LB);
  const lightGrid = new Float32Array(lbw * lbh);
  for (const l of lums) {
    const gx = Math.floor(l.x / LB), gy = Math.floor(l.y / LB);
    if (gx >= 0 && gy >= 0 && gx < lbw && gy < lbh) lightGrid[gy * lbw + gx] += l.e * Math.max(0.35, l.r) ** 2;
  }
  const lightAt = (x: number, y: number) => {
    const gx = Math.min(lbw - 1, Math.max(0, Math.floor(x / LB))), gy = Math.min(lbh - 1, Math.max(0, Math.floor(y / LB)));
    return lightGrid[gy * lbw + gx];
  };
  const foldDist = (x: number, y: number) => {
    // distance to the fold's line on screen, from the far arm to the near one
    // the hot part of the fold only: the far arm is too dim to light anything
    const ax = 540, ay = 320, bx = 930, by = 420;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
  };
  const SPOTS: [number, number, number][] = [
    [360, 150, 2], [455, 150, 3], [560, 160, 2], [610, 180, 1], [400, 200, 2], [520, 185, 2],
    [905, 215, 2], [1010, 235, 3], [1120, 262, 2], [860, 205, 1], [1170, 300, 1],
    [120, 300, 2], [180, 380, 3], [70, 420, 1], [250, 420, 2], [200, 250, 1],
    [330, 470, 2], [880, 540, 2], [960, 600, 1], [300, 545, 1], [60, 240, 1], [240, 330, 1], [330, 210, 1], [1060, 300, 1],
    [470, 228, 2], [640, 222, 2], [700, 252, 1], [820, 240, 2], [1030, 285, 2], [1140, 330, 1], [350, 380, 2], [410, 440, 1],
    [540, 240, 1], [905, 262, 1], [390, 330, 1], [1090, 268, 1],
  ];
  for (const [gx, gy, cnt] of SPOTS) {
    for (let k = 0; k < cnt; k++) {
      const x = gx + (r3() - 0.5) * 22;
      const y = gy + (r3() - 0.5) * 14;
      const d = foldDist(x, y);
      const lit = Math.exp(-Math.pow(d / 230, 2));
      // far from the fold nothing lights them: they are gone
      if (lit < 0.3) continue;
      strays.push({ x, y, span: 8 + 5 * lit + r3() * 3, angle: (r3() - 0.5) * 0.6, lift: r3() < 0.3 ? -0.35 : 0.35 + 0.35 * r3(), c: ramp([LILAC, VIOLET, GREY], 1 - lit), e: 0.3 + 1.8 * lit, dark: lightAt(x, y) > 7 });
    }
  }

  // the eight: each heading and bank somewhere between the old and the new, by how far through the turn it is
  const eight: Bird[] = look.eight.map(([x, y, span, t, d1, d2, sweep, blur]) => {
    const o = look.oldHeading;
    const n = look.newHeading;
    const heading: V = [o[0] + (n[0] - o[0]) * t, o[1] + (n[1] - o[1]) * t, o[2] + (n[2] - o[2]) * t];
    return { x, y, span, heading, roll: look.roll * t, d1, d2, sweep, blur, beat: 0.22 };
  });

  // near the lens, a few of the flock's points out of focus, beside and in front of the nearest bird
  const front: { x: number; y: number; R: number; c: RGB; e: number }[] = [];
  const rf = rng(look.seed * 29 + 11);
  for (let i = 0; i < 9; i++) {
    const x = 690 + rf() * 330;
    const y = 470 + rf() * 170;
    front.push({ x, y, R: 5 + rf() * 7, c: ramp([LILAC, VIOLET, INDIGO], rf()), e: 0.08 + 0.1 * rf() });
  }
  // where light piles up most (the fold's core), each point gives a little less, by how much the pile exceeds the
  // film's comfortable white: the core keeps its grain and the dark birds inside it stay visible
  {
    const B = 6;
    const bw = Math.ceil(W / B), bh = Math.ceil(H / B);
    const pile = new Float32Array(bw * bh);
    const cell = (l: Lum) => {
      const gx = Math.floor(l.x / B), gy = Math.floor(l.y / B);
      return gx >= 0 && gy >= 0 && gx < bw && gy < bh ? gy * bw + gx : -1;
    };
    for (const l of lums) {
      const i = cell(l);
      if (i >= 0) pile[i] += l.e * Math.max(0.35, l.r) ** 2;
    }
    const soft = blur2(pile, bw, bh, 1, 1);
    for (const l of lums) {
      const i = cell(l);
      if (i >= 0 && soft[i] > look.cap) l.e *= Math.pow(look.cap / soft[i], 0.9);
    }
  }
  return { lums, T, far, strays, eight, front };
}

/** the film's light under a stamp's box, before the bird is laid on it */
function patch(film: Film, st: Stamp, x: number, y: number) {
  const out = new Float32Array(st.w * st.h * 3);
  const x0 = Math.round(x * film.ss - st.w / 2);
  const y0 = Math.round(y * film.ss - st.h / 2);
  for (let j = 0; j < st.h; j++) {
    const yy = y0 + j;
    if (yy < 0 || yy >= film.H) continue;
    for (let i = 0; i < st.w; i++) {
      const xx = x0 + i;
      if (xx < 0 || xx >= film.W) continue;
      const o = (yy * film.W + xx) * 3;
      const p = (j * st.w + i) * 3;
      out[p] = film.buf[o];
      out[p + 1] = film.buf[o + 1];
      out[p + 2] = film.buf[o + 2];
    }
  }
  return out;
}

/** a box blur, twice (close to a gaussian), of `ch` interleaved channels */
function blur2(src: Float32Array, w: number, h: number, ch: number, r: number) {
  const a = src.slice();
  const b = new Float32Array(a.length);
  const R = Math.max(1, Math.round(r));
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++)
      for (let c = 0; c < ch; c++) {
        let s = 0;
        for (let x = -R; x <= R; x++) s += a[(y * w + Math.min(w - 1, Math.max(0, x))) * ch + c];
        for (let x = 0; x < w; x++) {
          b[(y * w + x) * ch + c] = s / (2 * R + 1);
          s += a[(y * w + Math.min(w - 1, x + R + 1)) * ch + c] - a[(y * w + Math.max(0, x - R)) * ch + c];
        }
      }
    for (let x = 0; x < w; x++)
      for (let c = 0; c < ch; c++) {
        let s = 0;
        for (let y = -R; y <= R; y++) s += b[(Math.min(h - 1, Math.max(0, y)) * w + x) * ch + c];
        for (let y = 0; y < h; y++) {
          a[(y * w + x) * ch + c] = s / (2 * R + 1);
          s += b[(Math.min(h - 1, y + R + 1) * w + x) * ch + c] - b[(Math.max(0, y - R) * w + x) * ch + c];
        }
      }
  }
  return a;
}

/** the light directly behind a silhouette spills over its edge, as strong as that light: over the white fold a lilac
 *  edge, over dim dust or black nothing */
function wrap(film: Film, st: Stamp, x: number, y: number, behind: Float32Array, tint: RGB, k: number, width: number) {
  const ss = film.ss;
  const A = blur2(st.a, st.w, st.h, 1, width * ss * 0.6);
  const L = blur2(behind, st.w, st.h, 3, width * ss * 1.4);
  const x0 = Math.round(x * ss - st.w / 2);
  const y0 = Math.round(y * ss - st.h / 2);
  for (let j = 0; j < st.h; j++) {
    const yy = y0 + j;
    if (yy < 0 || yy >= film.H) continue;
    for (let i = 0; i < st.w; i++) {
      const xx = x0 + i;
      if (xx < 0 || xx >= film.W) continue;
      const q = j * st.w + i;
      const e = st.a[q] * Math.max(0, 1 - A[q]) * 2;
      if (e <= 0.004) continue;
      const p = q * 3;
      const lum = 0.3 * L[p] + 0.5 * L[p + 1] + 0.2 * L[p + 2];
      // only bright light wraps: below this the edge stays dark
      const gate = Math.min(1, Math.max(0, (lum - 0.22) / 0.5));
      if (gate <= 0) continue;
      const o = (yy * film.W + xx) * 3;
      for (let c = 0; c < 3; c++) film.buf[o + c] += (0.5 * L[p + c] + 0.5 * tint[c] * lum) * e * k * gate;
    }
  }
}

/** a point far out of focus: a filled soft disc, brightest at its centre and fading to its edge */
function softDisc(film: Film, x: number, y: number, R: number, c: RGB, e: number) {
  const ss = film.ss;
  const cx = x * ss, cy = y * ss, Rs = R * ss;
  for (let yy = Math.floor(cy - Rs); yy <= Math.ceil(cy + Rs); yy++)
    for (let xx = Math.floor(cx - Rs); xx <= Math.ceil(cx + Rs); xx++) {
      if (xx < 0 || yy < 0 || xx >= film.W || yy >= film.H) continue;
      const q = Math.hypot(xx + 0.5 - cx, yy + 0.5 - cy) / Rs;
      if (q >= 1) continue;
      const k = e * Math.pow(1 - q * q, 1.4);
      const o = (yy * film.W + xx) * 3;
      film.buf[o] += c[0] * k;
      film.buf[o + 1] += c[1] * k;
      film.buf[o + 2] += c[2] * k;
    }
}

export function PostSeven({ look = SEVEN_A }: { look?: SevenLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const built = useMemo(() => build(look), [look]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const film = new Film(W, H, 2);
    for (const l of built.lums) {
      // far out of focus a point is a filled disc (Film.add draws those with a brighter rim, which reads as a ring)
      const r = Math.max(0.35, l.r);
      const bl = l.blur ?? 0;
      if (bl > r * 1.5) softDisc(film, l.x, l.y, bl, l.c, (l.e * r * r * 2.4) / (bl * bl));
      else film.add(l);
    }
    const tint: RGB = hexRGB("#b9a6ff");
    for (const b of built.far) film.stamp(starlingStamp(b), b.x, b.y, tint, 0, 0.95);
    for (const s of built.strays) film.stamp(birdStamp(WING_D, s.span, s.angle, s.lift, 0), s.x, s.y, s.c, s.dark ? 0 : s.e, s.dark ? 0.9 : 0);
    // the eight, farthest first: each hides the light behind it; that light wraps the edge where it is bright
    for (const b of [...built.eight].sort((a, c) => a.span - c.span)) {
      const st = starlingStamp(b);
      const behind = patch(film, st, b.x, b.y);
      film.stamp(st, b.x, b.y, tint, 0, 0.99);
      wrap(film, st, b.x, b.y, behind, tint, 0.7, 0.45 + b.span * 0.002 + b.blur * 0.5);
    }
    for (const d of built.front) softDisc(film, d.x, d.y, d.R, d.c, d.e);
    film.bloom(0.9, [
      { sigma: 2.5, strength: 0.6 },
      { sigma: 12, strength: 0.2 },
    ]);
    // a softer shoulder than the kit's default, so the fold's white keeps its grain and the birds inside it
    film.develop(el, { seed: 11, exposure: 0.94, knee: 0.66, whiteOver: 0.12 });
  }, [built]);
  const headStyle = { fontSize: 56, lineHeight: 1.04, letterSpacing: "-0.035em", fontWeight: 500, whiteSpace: "nowrap" } as const;
  return (
    <Frame w={W} h={H}>
      <canvas ref={ref} style={{ position: "absolute", inset: 0, width: W, height: H }} />
      <div style={{ position: "absolute", left: 64, top: 60, display: "flex", alignItems: "center", gap: 14 }}>
        <Mark size={40} ink="#ebebeb" />
        <span style={{ fontSize: 20, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      <div style={{ position: "absolute", right: 64, top: 52, textAlign: "right", ...headStyle }}>
        Seven neighbours.
        <br />
        One <span style={{ color: "#a48bff" }}>turn.</span>
      </div>
    </Frame>
  );
}

export default function PostSevenRoute() {
  const v = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("v");
  return <PostSeven look={LOOKS[v ?? ""] ?? SEVEN_A} />;
}
