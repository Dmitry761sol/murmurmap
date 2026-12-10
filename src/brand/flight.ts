// A murmuration in depth, for the post images: thousands of points on a twisted 3D ribbon, seen through a pinhole
// camera, each drawn as a long-exposure streak that ends in a sharp point (rear-curtain flash). Where the ribbon
// turns edge-on to the camera the points pile into a dense fold, which is what gives a real murmuration its body.
// Same points, ink and accent as the site's field (src/murmur/field/engine.ts); no glow, no blur, no gradient ground.

export type V3 = [number, number, number];

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** a Catmull-Rom curve through the points, s from 0 to 1 */
export function curve(p: V3[], s: number): V3 {
  const n = p.length - 1;
  const x = Math.min(n - 1e-6, Math.max(0, s * n));
  const i = Math.floor(x);
  const t = x - i;
  const p0 = p[Math.max(0, i - 1)];
  const p1 = p[i];
  const p2 = p[i + 1];
  const p3 = p[Math.min(n, i + 2)];
  const out = [0, 0, 0] as V3;
  for (let k = 0; k < 3; k++) out[k] = 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t);
  return out;
}

export interface Cam {
  /** focal length, px */
  f: number;
  cx: number;
  cy: number;
}

export interface Bird {
  x: number;
  y: number;
  /** where the streak starts (the point a moment earlier) */
  px: number;
  py: number;
  z: number;
  /** dot diameter, px */
  d: number;
  /** 0..1 */
  a: number;
  color: string;
  /** the streak's own opacity (defaults to the sheet's) */
  sa?: number;
}

export interface Sheet {
  path: V3[];
  /** half width of the ribbon, world units */
  width: number;
  /** cross-direction angle around the tangent at s = 0 and s = 1 (radians); edge-on at ±π/2 gives the fold */
  twist: [number, number];
  /** thickness as a share of the width */
  thick?: number;
  n: number;
  seed: number;
  /** streak length along the ribbon (s units) */
  speed: number;
  /** how far the ribbon turned during the exposure (radians), so streaks curve */
  spin?: number;
  /** base dot diameter (px at focal distance 1 world unit = f px) */
  size: number;
  color: string;
  /** density bands along the ribbon (count) and their strength */
  bands?: [number, number];
  /** width bulges along the ribbon (count, strength, phase) */
  lobes?: [number, number, number];
  /** the ribbon's width at its ends, as a share (tail, head) */
  taper?: [number, number];
  /** only part of the ribbon: s from..to */
  range?: [number, number];
  /** the cross-section bends into a C by this share of the width, so a twist folds it like cloth */
  curl?: number;
  /** the two edges wave along the ribbon: (count, strength) */
  ripple?: [number, number];
  /** stragglers outside the edge, share of n */
  loose?: number;
  /** brightness falloff with depth (0 none) */
  fog?: number;
  alpha?: number;
}

function frame(path: V3[], s: number) {
  const e = 0.002;
  const T = norm(sub(curve(path, Math.min(1, s + e)), curve(path, Math.max(0, s - e))));
  const up: V3 = Math.abs(T[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
  const N0 = norm(cross(T, up));
  const B0 = cross(N0, T);
  return { T, N0, B0 };
}

export function project(cam: Cam, p: V3) {
  const k = cam.f / p[2];
  return { x: cam.cx + p[0] * k, y: cam.cy - p[1] * k, k };
}

/** the ribbon's points in 3D: where each is now (p), where it was a moment ago (q), and two numbers for its size */
export function sheetPoints(sh: Sheet): { p: V3; q: V3; r: number; j: number }[] {
  const rand = rng(sh.seed);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
  const [s0, s1] = sh.range ?? [0, 1];
  const [bandN, bandK] = sh.bands ?? [0, 0];
  const [lobeN, lobeK, lobeP] = sh.lobes ?? [0, 0, 0];
  const [tail, head] = sh.taper ?? [0, 0];
  const W = (s: number) => {
    // rounded ends (a flock has no cut edge); taper > 0 keeps some width at that end
    const base = Math.pow(Math.sin(Math.PI * s), 0.5);
    const env = s < 0.5 ? tail + (1 - tail) * base : head + (1 - head) * base;
    return sh.width * env * (1 + lobeK * Math.sin(lobeN * Math.PI * 2 * s + lobeP));
  };
  const at = (s: number, v: number, w: number, spin: number): V3 => {
    const { N0, B0 } = frame(sh.path, s);
    const phi = sh.twist[0] + (sh.twist[1] - sh.twist[0]) * s - spin;
    const X: V3 = [Math.cos(phi) * B0[0] + Math.sin(phi) * N0[0], Math.cos(phi) * B0[1] + Math.sin(phi) * N0[1], Math.cos(phi) * B0[2] + Math.sin(phi) * N0[2]];
    const Y: V3 = [-Math.sin(phi) * B0[0] + Math.cos(phi) * N0[0], -Math.sin(phi) * B0[1] + Math.cos(phi) * N0[1], -Math.sin(phi) * B0[2] + Math.cos(phi) * N0[2]];
    const c = curve(sh.path, s);
    const wd = W(s);
    const th = (sh.thick ?? 0.08) * wd;
    const off = w * th + (sh.curl ?? 0) * (v * v - 0.33) * wd;
    return [c[0] + X[0] * v * wd + Y[0] * off, c[1] + X[1] * v * wd + Y[1] * off, c[2] + X[2] * v * wd + Y[2] * off];
  };
  const out: { p: V3; q: V3; r: number; j: number }[] = [];
  const maxW = sh.width * (1 + lobeK);
  let guard = 0;
  while (out.length < sh.n && guard++ < sh.n * 30) {
    const s = s0 + (s1 - s0) * rand();
    // area-uniform along the ribbon, with density bands
    const keep = (W(s) / maxW) * (1 - bandK + bandK * (0.5 + 0.5 * Math.sin(bandN * Math.PI * 2 * s + 1.3)));
    if (rand() > keep) continue;
    let v = rand() * 2 - 1;
    v = Math.sign(v) * Math.pow(Math.abs(v), 0.85);
    if (sh.ripple) v *= 1 + sh.ripple[1] * Math.sin(sh.ripple[0] * Math.PI * 2 * s + (v > 0 ? 0.7 : 2.9));
    if (rand() < (sh.loose ?? 0.04)) v = Math.sign(v) * (1 + Math.abs(gauss()) * 0.4);
    const w = gauss() * 0.6;
    const ds = sh.speed * (0.65 + 0.7 * rand());
    const p = at(s, v, w, 0);
    const q = at(Math.max(0, s - ds), v, w, sh.spin ?? 0);
    if (p[2] <= 0.2 || q[2] <= 0.2) continue;
    out.push({ p, q, r: rand(), j: rand() });
  }
  return out;
}

/** the ribbon's birds, projected */
export function sheetBirds(sh: Sheet, cam: Cam): Bird[] {
  const fog = sh.fog ?? 0;
  return sheetPoints(sh).map(({ p, q, r, j }) => {
    const P = project(cam, p);
    const Q = project(cam, q);
    const big = r < 0.03 ? 2.1 : r < 0.18 ? 1.45 : 1;
    const depth = P.k / cam.f;
    return { x: P.x, y: P.y, px: Q.x, py: Q.y, z: p[2], d: sh.size * depth * big * (0.75 + 0.5 * j), a: (sh.alpha ?? 1) * Math.max(0.12, 1 - fog * (p[2] - 1)), color: sh.color };
  });
}

const rgbCache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let c = rgbCache.get(hex);
  if (!c) {
    const h = hex.replace("#", "");
    c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    rgbCache.set(hex, c);
  }
  return c;
}
export const rgba = (hex: string, a: number) => {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
};

/** far birds first; each a streak fading in from its start, then a crisp dot */
export function drawBirds(ctx: CanvasRenderingContext2D, birds: Bird[], { streak = 0.32, minDot = 0.9 }: { streak?: number; minDot?: number } = {}) {
  const list = [...birds].sort((a, b) => b.z - a.z);
  ctx.lineCap = "round";
  for (const b of list) {
    const len = Math.hypot(b.x - b.px, b.y - b.py);
    const d = Math.max(minDot, b.d);
    const sa = (b.sa ?? streak) * b.a;
    if (len > d * 0.8 && sa > 0.004) {
      const g = ctx.createLinearGradient(b.px, b.py, b.x, b.y);
      g.addColorStop(0, rgba(b.color, 0));
      g.addColorStop(1, rgba(b.color, sa));
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(0.6, d * 0.42);
      ctx.beginPath();
      ctx.moveTo(b.px, b.py);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.fillStyle = rgba(b.color, b.a);
    ctx.beginPath();
    ctx.arc(b.x, b.y, d / 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** a canvas at 2× the design size, scaled so drawing uses design px */
export function hiCanvas(el: HTMLCanvasElement, w: number, h: number, ss = 2) {
  el.width = w * ss;
  el.height = h * ss;
  const ctx = el.getContext("2d")!;
  ctx.setTransform(ss, 0, 0, ss, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}
