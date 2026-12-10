import { useCallback, useEffect, useRef } from "react";
import { useIdleLoop, useReducedMotion } from "@/kit";
import { coinSize } from "./field/layout";
import type { Meta, MetaBoard } from "./types";

// Shared by the section pieces below the field: the coins of a meta as points (one per Solana coin, sized by its
// market cap, the same sizes as the field), a flock's moving shape, and a canvas that draws only while it is on
// screen and motion is on (a still frame otherwise). Every point drawn with these is the board: a coin, or a speck of its money.

export const INK = "#ebebeb";
export const ACCENT = "#a48bff";
export const ACCENT_HI = "#c4b4ff";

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

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface Coin {
  slug: string;
  /** rank by market cap inside its meta */
  k: number;
  cap: number;
  /** dot diameter, CSS px, from the field's coin sizes */
  d: number;
  /** home in the unit disk */
  hx: number;
  hy: number;
  /** four seeds, 0..1 */
  r: [number, number, number, number];
}

export const maxCapOf = (board: MetaBoard) => Math.max(1, ...board.metas.map((m) => m.caps[0] ?? 0));

/** one point per coin of the meta (the board carries at most 64 caps per meta) */
export function coinsOf(meta: Meta, maxCap: number): Coin[] {
  const rand = rng(hash(meta.slug));
  return meta.caps.map((cap, k) => {
    const a = rand() * Math.PI * 2;
    const rr = Math.pow(rand(), 0.62);
    return { slug: meta.slug, k, cap, d: coinSize(cap, maxCap), hx: Math.cos(a) * rr, hy: Math.sin(a) * rr, r: [rand(), rand(), rand(), rand()] };
  });
}

/** A flock's body at time t, as the field draws it (src/murmur/field/engine.ts): a ribbon that stretches, ripples and
 *  bends. Returns the offset from the flock's centre in px. */
export function shape(c: Coin, R: number, ph: number, t: number, loose = 0): [number, number] {
  const ang = ph + t * 0.045 + 0.55 * Math.sin(t * 0.083 + ph * 2);
  const ax = Math.cos(ang);
  const ay = Math.sin(ang);
  let u = c.hx * ax + c.hy * ay;
  let v = -c.hx * ay + c.hy * ax;
  const st = 1.4 + 0.38 * Math.sin(t * 0.17 + ph * 3.1);
  u *= st;
  v /= st;
  v *= 1 + 0.5 * Math.sin(u * 2.4 - t * 0.85 + ph);
  u += 0.1 * Math.sin(v * 5 + t * 0.6 + ph);
  v += 0.22 * u * u * Math.sin(t * 0.12 + ph * 1.7);
  const k = R * (1 + loose);
  const jx = Math.sin(t * (0.55 + c.r[1] * 0.5) + c.r[0] * 40) * 0.035 * (1 + 2.5 * loose);
  const jy = Math.cos(t * (0.5 + c.r[0] * 0.5) + c.r[1] * 40) * 0.035 * (1 + 2.5 * loose);
  return [(u * ax - v * ay) * k + jx * R, (u * ay + v * ax) * k + jy * R];
}

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ease = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
/** ease a value toward its target, frame-rate independent (tau in seconds); calm jumps */
export const approach = (cur: number, tgt: number, dt: number, tau: number, calm: boolean) => (calm ? tgt : cur + (tgt - cur) * (1 - Math.exp(-dt / tau)));

export interface Paint {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** this canvas's own clock, seconds; it only runs while the canvas animates */
  t: number;
  dt: number;
  calm: boolean;
  /** draw every n-th speck (1, 2 or 4): raised when this canvas's paints run long on a slow device */
  stride: number;
}

/** A canvas that paints every frame while its section is on screen (useIdleLoop), and paints one still frame when it
 *  isn't, under reduced motion, on resize, and on redraw(). Put `ref` on the section wrapper, `canvasRef` on the
 *  canvas. The canvas is sized from its layout box (clientWidth), so a CSS transform on it doesn't change it. */
export function useCanvas<T extends HTMLElement = HTMLDivElement>(paint: (p: Paint) => void, { dpr: dprCap = 2, scale = 1 }: { dpr?: number; scale?: number } = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const calm = useReducedMotion();
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const calmRef = useRef(calm);
  calmRef.current = calm;
  const st = useRef({ ctx: null as CanvasRenderingContext2D | null, w: 0, h: 0, dpr: 1, t: 0, cost: 0, stride: 1 });
  const draw = useCallback((dtMs: number) => {
    const s = st.current;
    if (!s.ctx || s.w < 2 || s.h < 2) return;
    const dt = Math.min(Math.max(dtMs, 0), 100) / 1000;
    s.t += dt;
    s.ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    s.ctx.clearRect(0, 0, s.w, s.h);
    const t0 = performance.now();
    paintRef.current({ ctx: s.ctx, w: s.w, h: s.h, t: s.t, dt, calm: calmRef.current, stride: s.stride });
    // keep each canvas's paint near 3 ms: thin the specks when it runs long, restore them when there's room
    s.cost = s.cost * 0.85 + (performance.now() - t0) * 0.15;
    if (s.cost > 4 && s.stride < 4) {
      s.stride *= 2;
      s.cost = 3;
    } else if (s.cost < 1.2 && s.stride > 1) {
      s.stride /= 2;
      s.cost = 3;
    }
  }, []);
  const { ref, active } = useIdleLoop<T>(draw);
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const fit = () => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap) * scale;
      const s = st.current;
      s.w = w;
      s.h = h;
      s.dpr = dpr;
      const bw = Math.max(1, Math.round(w * dpr));
      const bh = Math.max(1, Math.round(h * dpr));
      if (c.width !== bw || c.height !== bh) {
        c.width = bw;
        c.height = bh;
      }
      s.ctx ??= c.getContext("2d");
      draw(0);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    fit();
    return () => ro.disconnect();
  }, [draw, dprCap, scale]);
  useEffect(() => {
    if (!active) draw(0);
  }, [active, calm, draw]);
  // a still canvas (reduced motion, off screen) redraws after every render, so a new mode, new numbers or a press
  // still shows; a running canvas picks them up on its next frame
  useEffect(() => {
    if (!activeRef.current) draw(0);
  });
  const redraw = useCallback(() => {
    if (!activeRef.current) draw(0);
  }, [draw]);
  return { ref, canvasRef, active, redraw };
}

/** a coin: a short streak behind it (its flight in the last moment), then a crisp dot */
export function bird(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, py: number, d: number, a: number, streak = 0.3) {
  if (a < 0.01) return;
  const len = Math.hypot(x - px, y - py);
  if (len > d * 0.9 && len < 40 && streak > 0) {
    ctx.globalAlpha = a * streak;
    ctx.lineWidth = Math.max(0.6, d * 0.42);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, d / 2), 0, Math.PI * 2);
  ctx.fill();
}

/* --------------------------------------------------------------- dense flocks (the field's body, on a 2D canvas) */

// The sections below the field draw the same murmurations as the field (src/murmur/field/engine.ts): a meta's coins
// as bright points and its trading as fine specks (one per `unit` USD of 24 h volume), each flock a sheet in 3D that
// twists and folds, through a pinhole camera, points adding up as light. This is the engine's body() in JavaScript,
// batched by depth so a few thousand specks are a handful of strokes.

export { home } from "./field/engine";
import { home as homeOf } from "./field/engine";

const CAM = 3.6;

/** The engine's body(), in body radii: [x, y, z]. Keep in step with VERT in field/engine.ts. */
export function body3(u: number, v: number, w: number, sd: number, ph: number, t: number, out: Float64Array) {
  u += 0.045 * Math.sin(u * 9.4 - t * 1.9 + ph) + 0.08 * Math.sin(u * 3.0 - t * 0.8 + ph * 1.7);
  const st = 1 + 0.2 * Math.sin(t * 0.19 + ph * 2.1);
  u *= 1.25 * st;
  v *= (0.62 / st) * (1 + 0.35 * Math.sin(t * 0.23 + ph + u * 1.2));
  const tw = 1.1 * u * Math.sin(t * 0.13 + ph) + 1.4 * Math.sin(u * 1.1 - t * 0.33 + ph * 1.3);
  const c = Math.cos(tw);
  const s = Math.sin(tw);
  let x = u;
  let y = v * c - w * s;
  let z = v * s + w * c;
  y += 0.3 * Math.sin(u * 1.7 + t * 0.33 + ph);
  z += 0.42 * Math.cos(u * 1.3 - t * 0.27 + ph * 0.7);
  x += 0.012 * Math.sin(t * (0.9 + sd) + sd * 40);
  y += 0.012 * Math.cos(t * (0.8 + sd * 0.7) + sd * 53);
  z += 0.012 * Math.sin(t * (0.7 + sd * 0.4) + sd * 61);
  const yaw = ph * 2 + t * 0.06 + 0.75 * Math.sin(t * 0.07 + ph);
  const pit = 0.5 * Math.sin(t * 0.09 + ph * 1.3);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cp = Math.cos(pit);
  const sp = Math.sin(pit);
  out[0] = x1;
  out[1] = y * cp - z1 * sp;
  out[2] = y * sp + z1 * cp;
  return out;
}

/** homes for a flock: n points (coins first, then specks), deterministic per seed */
export function homesFor(seed: number, coins: number, specks: number) {
  const a = new Float32Array((coins + specks) * 4);
  for (let k = 0; k < coins; k++) {
    homeOf(seed, k, a, k * 4);
    a[k * 4] *= 0.85;
  }
  for (let k = 0; k < specks; k++) homeOf(seed, 1000 + k, a, (coins + k) * 4);
  return a;
}

export interface DenseFlock {
  x: number;
  y: number;
  /** body radius, px */
  R: number;
  ph: number;
  homes: Float32Array;
  /** coin dot diameters, biggest first (the first homes) */
  coins: number[];
  /** 0..1: in the accent */
  lit: number;
  /** 0..1 */
  alpha: number;
  /** light per speck (thin flocks brighter per speck) */
  speckAlpha?: number;
}

export interface Hawk {
  x: number;
  y: number;
  r: number;
  k: number;
}

// depth buckets: far (indigo) to near (mist), and the lit flock's own
const DEEP = [78, 60, 196];
const MIST = [206, 196, 255];
const LIT_DEEP = [126, 92, 255];
const LIT = [236, 170, 255];
const HOT = "#f3c8ff";
const BUCKETS = 5;
const mixc = (a: number[], b: number[], f: number) => `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
const COL = Array.from({ length: BUCKETS }, (_, i) => mixc(DEEP, MIST, (i / (BUCKETS - 1)) ** 2));
const COL_LIT = Array.from({ length: BUCKETS }, (_, i) => mixc(LIT_DEEP, LIT, i / (BUCKETS - 1)));

const P0 = new Float64Array(3);
const P1 = new Float64Array(3);
const paths: { xs: number[]; n: number }[] = Array.from({ length: BUCKETS }, () => ({ xs: [], n: 0 }));

function push(h: Hawk | null | undefined, x: number, y: number): [number, number] {
  if (!h || h.k < 0.01) return [x, y];
  const dx = x - h.x;
  const dy = y - h.y;
  const d = Math.hypot(dx, dy) || 0.001;
  const f = Math.exp(-(d * d) / (h.r * h.r));
  return [x + (dx / d) * h.k * h.r * 0.95 * f, y + (dy / d) * h.k * h.r * 0.95 * f];
}

/** Paint one dense flock at time t: specks as streaks added as light, then the coins as crisp dots on top. */
export function paintFlock(ctx: CanvasRenderingContext2D, f: DenseFlock, t: number, opt: { expo?: number; hawk?: Hawk | null; speck?: number; ink?: string; stride?: number } = {}) {
  if (f.alpha < 0.01) return;
  const expo = opt.expo ?? 0.32;
  const speckD = opt.speck ?? 1;
  const n = f.homes.length / 4;
  const nc = f.coins.length;
  for (const p of paths) p.n = 0;
  const coinAt: number[] = [];
  const stride = Math.max(1, opt.stride ?? 1);
  for (let i = 0; i < n; i += i < nc ? 1 : stride) {
    const o = i * 4;
    const u = f.homes[o];
    const v = f.homes[o + 1];
    const w = f.homes[o + 2];
    const sd = f.homes[o + 3];
    body3(u, v, w, sd, f.ph, t, P0);
    const k0 = CAM / (CAM + P0[2]);
    let [x, y] = push(opt.hawk, f.x + P0[0] * f.R * k0, f.y + P0[1] * f.R * k0);
    if (i < nc) {
      coinAt.push(x, y, k0);
      continue;
    }
    body3(u - 0.06, v, w, sd, f.ph, t - expo, P1);
    const k1 = CAM / (CAM + P1[2]);
    let [px, py] = push(opt.hawk, f.x + P1[0] * f.R * k1, f.y + P1[1] * f.R * k1);
    ;[px, py] = guard(x, y, px, py, 4);
    const near = Math.min(1, Math.max(0, (1.5 - P0[2]) / 3));
    const b = Math.min(BUCKETS - 1, Math.floor(near * BUCKETS));
    const p = paths[b];
    p.xs[p.n++] = px;
    p.xs[p.n++] = py;
    p.xs[p.n++] = x;
    p.xs[p.n++] = y;
  }
  const prev = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const sa = f.speckAlpha ?? 0.4;
  for (let b = 0; b < BUCKETS; b++) {
    const p = paths[b];
    if (!p.n) continue;
    const near = (b + 0.5) / BUCKETS;
    ctx.lineWidth = speckD * (0.9 + 0.7 * near);
    ctx.globalAlpha = Math.min(1, f.alpha * sa * 1.9 * (0.55 + 0.45 * near) * Math.sqrt(stride));
    for (const [cols, a] of [
      [COL, 1 - f.lit],
      [COL_LIT, f.lit],
    ] as const) {
      if (a < 0.02) continue;
      ctx.strokeStyle = cols[b];
      const ga = ctx.globalAlpha;
      ctx.globalAlpha = ga * a;
      ctx.beginPath();
      for (let j = 0; j < p.n; j += 4) {
        ctx.moveTo(p.xs[j], p.xs[j + 1]);
        ctx.lineTo(p.xs[j + 2], p.xs[j + 3]);
      }
      ctx.stroke();
      ctx.globalAlpha = ga;
    }
  }
  ctx.globalCompositeOperation = prev;
  // the coins: one crisp point each
  ctx.fillStyle = f.lit > 0.5 ? HOT : (opt.ink ?? "#f2efff");
  ctx.globalAlpha = f.alpha * 0.95;
  ctx.beginPath();
  for (let j = 0, c = 0; j < coinAt.length; j += 3, c++) {
    const r = Math.max(0.6, (f.coins[c] * (0.8 + 0.2 * coinAt[j + 2])) / 2);
    ctx.moveTo(coinAt[j] + r, coinAt[j + 1]);
    ctx.arc(coinAt[j], coinAt[j + 1], r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** The streak's tail, kept honest: at most `max` px behind the bird, and a bird that jumped (a hawk, a turn) is a dot,
 *  never a straight chord across the gap. Never zero length (a round cap draws it as a dot). */
export function guard(x: number, y: number, px: number, py: number, max: number): [number, number] {
  const dx = px - x;
  const dy = py - y;
  const len = Math.hypot(dx, dy);
  if (len > max * 3 || len < 0.3) return [x - 0.3, y];
  if (len > max) return [x + (dx / len) * max, y + (dy / len) * max];
  return [px, py];
}

/** Where a flock's body drifts at time t (the field's drift), px */
export const driftOf = (ph: number, R: number, t: number): [number, number] => [(Math.sin(t * 0.21 + ph) * 0.6 + Math.sin(t * 0.1 + ph * 2.3) * 0.3) * R * 0.32, Math.cos(t * 0.17 + ph * 1.3) * 0.5 * R * 0.32];
