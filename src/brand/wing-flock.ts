import MARKS from "@/murmur/logo/marks.json";
import { MARK } from "@/murmur/mark";
import { rng } from "./flight";

// The brand mark (Wing) as a field a flock can fill: where the mark is, how deep inside it each pixel sits, and which
// way the shape runs there, so points can stream along each wing toward its tip. Read from the mark's own path in
// src/murmur/logo/marks.json, so the flock is always the real mark. 2D canvas only (no WebGL).

export interface WingField {
  /** the mark's box on the frame */
  x: number;
  y: number;
  w: number;
  h: number;
  /** inside test and depth (px from the edge, 0 outside) at a frame point */
  depth: (x: number, y: number) => number;
  /** the deepest point's depth */
  max: number;
  /** a unit vector along the wing at a frame point (pointing away from the centre line) */
  along: (x: number, y: number) => [number, number];
  /** frame px per mark unit (the path is drawn on a 100 × 100 box) */
  unit: number;
  /** a mark-unit point on the frame */
  at: (u: number, v: number) => [number, number];
  /** a frame point in mark units */
  mark: (x: number, y: number) => [number, number];
  /** how far along its wing a frame point sits: 0 at the tip, 1 at the join in the middle */
  span: (x: number, y: number) => number;
}

/** the mark's path (one starling): also the shape of a single bird */
export const WING_D = MARKS[MARK].parts[0].d;

// the mark's extent in its 100 × 100 box (the path's own bounds)
const BOX = { x0: 2, x1: 98, y0: 31.73, y1: 83 };

/** the mark drawn `width` px wide, its box centred on (cx, cy) of a frame W × H */
export function wingField(W: number, H: number, cx: number, cy: number, width: number): WingField {
  const unit = width / (BOX.x1 - BOX.x0);
  const h = (BOX.y1 - BOX.y0) * unit;
  const ox = cx - width / 2 - BOX.x0 * unit;
  const oy = cy - h / 2 - BOX.y0 * unit;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.setTransform(unit, 0, 0, unit, ox, oy);
  for (const p of MARKS[MARK].parts) g.fill(new Path2D(p.d));
  const px = g.getImageData(0, 0, W, H).data;
  // a two-pass chamfer distance from the edge, inside the mark
  const D = new Float32Array(W * H);
  const BIG = 1e9;
  for (let i = 0; i < W * H; i++) D[i] = px[i * 4 + 3] > 127 ? BIG : 0;
  const a = 1;
  const b = Math.SQRT2;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!D[i]) continue;
      let v = D[i];
      if (x > 0) v = Math.min(v, D[i - 1] + a);
      if (y > 0) {
        v = Math.min(v, D[i - W] + a);
        if (x > 0) v = Math.min(v, D[i - W - 1] + b);
        if (x < W - 1) v = Math.min(v, D[i - W + 1] + b);
      }
      D[i] = v;
    }
  let max = 0;
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (!D[i]) continue;
      let v = D[i];
      if (x < W - 1) v = Math.min(v, D[i + 1] + a);
      if (y < H - 1) {
        v = Math.min(v, D[i + W] + a);
        if (x < W - 1) v = Math.min(v, D[i + W + 1] + b);
        if (x > 0) v = Math.min(v, D[i + W - 1] + b);
      }
      D[i] = v;
      if (v > max) max = v;
    }
  const depth = (x: number, y: number) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= W || iy >= H) return 0;
    return D[iy * W + ix];
  };
  const along = (x: number, y: number): [number, number] => {
    const s = 3;
    const gx = depth(x + s, y) - depth(x - s, y);
    const gy = depth(x, y + s) - depth(x, y - s);
    const l = Math.hypot(gx, gy) || 1;
    let tx = -gy / l;
    let ty = gx / l;
    if (tx * (x - cx) < 0) {
      tx = -tx;
      ty = -ty;
    }
    return [tx, ty];
  };
  const mark = (x: number, y: number): [number, number] => [(x - ox) / unit, (y - oy) / unit];
  // each wing is an arch round a centre below it; the angle round that centre runs from the tip to the join
  const span = (x: number, y: number) => {
    const [u, v] = mark(x, y);
    const uu = u < 50 ? u : 100 - u;
    const a = Math.atan2(v - 75, uu - 27);
    const tip = Math.atan2(68 - 75, 2 - 27);
    const join = Math.atan2(65 - 75, 50 - 27);
    let t = a - tip;
    if (t < 0) t += Math.PI * 2;
    return Math.min(1, t / (join - tip));
  };
  return { x: cx - width / 2, y: cy - h / 2, w: width, h, depth, max, along, unit, at: (u, v) => [ox + u * unit, oy + v * unit], mark, span };
}

/** uniform random points inside the mark, with a keep chance from their depth (0 at the edge, 1 at the deepest) */
export function wingPoints(f: WingField, n: number, seed: number, keep: (core: number, x: number, y: number) => number) {
  const rand = rng(seed);
  const out: { x: number; y: number; core: number }[] = [];
  let guard = 0;
  while (out.length < n && guard++ < n * 60) {
    const x = f.x + rand() * f.w;
    const y = f.y + rand() * f.h;
    const d = f.depth(x, y);
    if (d <= 0) continue;
    const core = Math.min(1, d / f.max);
    if (rand() > keep(core, x, y)) continue;
    out.push({ x, y, core });
  }
  return out;
}
