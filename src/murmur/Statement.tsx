import { pct } from "@/kit";
import { useMemo, useRef } from "react";
import { Band } from "./bits";
import { ACCENT, INK, approach, bird, clamp01, coinsOf, ease, guard, hash, maxCapOf, rng, useCanvas, type Coin } from "./flock";
import { specksOf, speckUnit } from "./field/layout";
import type { Meta, MetaBoard } from "./types";

// Why a flock: every coin on the board flies as one murmuration in depth (post 1's look, drawn live: a twisted
// ribbon seen through a pinhole camera, each coin a point with a short streak). It turns as you scroll, and as you
// read down, the coins of the meta up most this hour peel off and turn the other way, lit: "a few coins moving
// together". The bright points are the board's coins, sized by market cap; the fine specks are their trading, one per
// `unit` USD of 24 h volume, each flying with its own meta (the lit meta's specks peel off with its coins). Under
// reduced motion: one still frame, the story's end (the few coins already turned).

type V3 = [number, number, number];

// the ribbon's spine: low on the left, rising and curling away to the right (world units, camera at the origin)
const PATH: V3[] = [
  [-5.2, -2.0, 11.2],
  [-3.2, -1.45, 10.1],
  [-1.1, -0.75, 9.5],
  [1.0, 0.15, 9.6],
  [2.5, 1.25, 10.3],
  [2.35, 2.35, 11.3],
  [1.0, 2.75, 12.2],
];
const C: V3 = [-0.6, 0.3, 10.3];
const SAMPLES = 160;

function curve(p: V3[], s: number): V3 {
  const n = p.length - 1;
  const x = Math.min(n - 1e-6, Math.max(0, s * n));
  const i = Math.floor(x);
  const t = x - i;
  const p0 = p[Math.max(0, i - 1)];
  const p1 = p[i];
  const p2 = p[i + 1];
  const p3 = p[Math.min(n, i + 2)];
  const out: V3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) out[k] = 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t);
  return out;
}

// the spine and its frame, sampled once (the path never changes; only the twist and the camera do)
const FRAMES = (() => {
  const c: V3[] = [];
  const nx: V3[] = [];
  const bx: V3[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const s = i / SAMPLES;
    const a = curve(PATH, Math.max(0, s - 0.004));
    const b = curve(PATH, Math.min(1, s + 0.004));
    const T: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...T) || 1;
    T[0] /= l;
    T[1] /= l;
    T[2] /= l;
    // N0 = T × up, B0 = N0 × T
    const N0: V3 = [T[1] * 0 - T[2] * 1, T[2] * 0 - T[0] * 0, T[0] * 1 - T[1] * 0];
    const ln = Math.hypot(...N0) || 1;
    N0[0] /= ln;
    N0[1] /= ln;
    N0[2] /= ln;
    const B0: V3 = [N0[1] * T[2] - N0[2] * T[1], N0[2] * T[0] - N0[0] * T[2], N0[0] * T[1] - N0[1] * T[0]];
    c.push(curve(PATH, s));
    nx.push(N0);
    bx.push(B0);
  }
  return { c, nx, bx };
})();

const HALF = 1.15; // ribbon half width
const width = (s: number) => HALF * (0.18 + 0.82 * Math.pow(Math.sin(Math.PI * s), 0.5)) * (1 + 0.18 * Math.sin(4 * Math.PI * s + 0.6));

interface Pose {
  tw0: number;
  tw1: number;
  yaw: number;
  pitch: number;
}

/** a point on the ribbon: s along it, v across it (-1..1), w through its thickness */
function onRibbon(s: number, v: number, w: number, spin: number, pose: Pose, out: V3) {
  const x = Math.min(SAMPLES, Math.max(0, s * SAMPLES));
  const i = Math.min(SAMPLES - 1, Math.floor(x));
  const f = x - i;
  const { c, nx, bx } = FRAMES;
  const phi = pose.tw0 + (pose.tw1 - pose.tw0) * s - spin;
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const wd = width(s);
  const off = w * 0.12 * wd + 0.42 * (v * v - 0.33) * wd;
  for (let k = 0; k < 3; k++) {
    const ck = c[i][k] + (c[i + 1][k] - c[i][k]) * f;
    const N = nx[i][k] + (nx[i + 1][k] - nx[i][k]) * f;
    const B = bx[i][k] + (bx[i + 1][k] - bx[i][k]) * f;
    const X = cp * B + sp * N;
    const Y = -sp * B + cp * N;
    out[k] = ck + X * v * wd + Y * off;
  }
  return out;
}

/** turn the world about its centre: yaw (around up), then pitch */
function turn(p: V3, pose: Pose) {
  const x = p[0] - C[0];
  const y = p[1] - C[1];
  const z = p[2] - C[2];
  const cy = Math.cos(pose.yaw);
  const sy = Math.sin(pose.yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cp = Math.cos(pose.pitch);
  const sp = Math.sin(pose.pitch);
  p[0] = x1 + C[0];
  p[1] = y * cp - z1 * sp + C[1];
  p[2] = y * sp + z1 * cp + C[2];
  return p;
}

interface Flyer extends Coin {
  lit: boolean;
  s0: number;
  v: number;
  w: number;
}

// specks by depth: far indigo to near mist; the lit meta's in its violet
const BUCKETS = 5;
const mix3 = (a: number[], b: number[], f: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * f)).join(",")})`;
const SPECK = Array.from({ length: BUCKETS }, (_, i) => mix3([44, 35, 120], [164, 139, 255], (i / (BUCKETS - 1)) ** 1.4));
const SPECK_LIT = Array.from({ length: BUCKETS }, (_, i) => (i < BUCKETS - 1 ? mix3([120, 80, 230], [230, 140, 255], i / (BUCKETS - 2)) : "rgb(255,244,255)"));
const bins = Array.from({ length: BUCKETS * 2 }, () => ({ xs: [] as number[], n: 0 }));

export function Statement({ board }: { board: MetaBoard | null }) {
  const lit: Meta | null = board?.lit ? (board.metas.find((m) => m.slug === board.lit) ?? null) : null;
  const flyers = useMemo<Flyer[]>(() => {
    if (!board) return [];
    const max = maxCapOf(board);
    const out: Flyer[] = [];
    for (const m of board.metas)
      for (const c of coinsOf(m, max)) {
        const g = Math.sqrt(-2 * Math.log(Math.max(1e-6, c.r[2]))) * Math.cos(2 * Math.PI * c.r[3]);
        let v = c.r[1] * 2 - 1;
        v = Math.sign(v) * Math.pow(Math.abs(v), 0.85);
        if (c.r[0] < 0.04) v = Math.sign(v) * (1 + Math.abs(g) * 0.3);
        out.push({ ...c, lit: m.slug === board.lit, s0: (c.r[0] * 7.31 + c.r[3]) % 1, v, w: g * 0.6 });
      }
    return out;
  }, [board]);
  // the trading: one speck per unit of each meta's 24 h volume, on the same ribbon
  const specks = useMemo<Flyer[]>(() => {
    if (!board) return [];
    const unit = speckUnit(board.metas, 3600, 3600);
    const out: Flyer[] = [];
    for (const m of board.metas) {
      const rand = rng(hash(m.slug) ^ 0x5eed);
      const n = specksOf(m, unit);
      for (let k = 0; k < n; k++) {
        const r: [number, number, number, number] = [rand(), rand(), rand(), rand()];
        const a = rand() * Math.PI * 2;
        const rr = Math.sqrt(rand());
        const g = Math.sqrt(-2 * Math.log(Math.max(1e-6, r[2]))) * Math.cos(2 * Math.PI * r[3]);
        let v = r[1] * 2 - 1;
        v = Math.sign(v) * Math.pow(Math.abs(v), 0.8);
        out.push({ slug: m.slug, k, cap: 0, d: 0, hx: Math.cos(a) * rr, hy: Math.sin(a) * rr, r, lit: m.slug === board.lit, s0: (r[0] * 5.17 + r[3] * 0.71) % 1, v, w: g * 0.9 });
      }
    }
    return out;
  }, [board]);

  const copyA = useRef<HTMLDivElement>(null);
  const copyB = useRef<HTMLParagraphElement>(null);
  const tagRef = useRef<HTMLSpanElement>(null);
  const live = useRef({ p: 0.5, peel: 0, yaw: 0 });
  const P: V3 = [0, 0, 0];
  const Q: V3 = [0, 0, 0];
  const Q2: V3 = [0, 0, 0];

  const { ref, canvasRef } = useCanvas<HTMLDivElement>(({ ctx, w, h, t, dt, calm, stride }) => {
    const el = ref.current;
    if (!el || !flyers.length) return;
    // scroll: 0 as the band enters at the bottom, 1 as it leaves at the top
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const pTgt = calm ? 0.62 : clamp01((vh - r.top) / (vh + r.height));
    const L = live.current;
    L.p = approach(L.p, pTgt, dt, 0.35, calm || dt === 0);
    const p = L.p;
    L.peel = ease((p - 0.27) / 0.23);
    const pose: Pose = {
      tw0: 0.2 + 0.35 * Math.sin(t * 0.13),
      tw1: 3.3 + 0.4 * Math.sin(t * 0.09 + 1.2) + 0.8 * p,
      yaw: -0.55 + p * 1.1 + 0.06 * Math.sin(t * 0.07),
      pitch: 0.16 - 0.22 * p,
    };
    // camera: the spine spans most of the width; on a narrow canvas the rise is stretched to fill the height
    const narrow = w < 700;
    const f = (narrow ? 0.98 : 0.72) * w;
    const ys = narrow ? Math.min(2.4, Math.max(1, (h / w) * 1.5)) : 1;
    const cx = w * (narrow ? 0.5 : 0.6);
    const cy = h * 0.5;
    const sizeK = narrow ? 1.15 : 1.6;
    // the words: points passing behind them dim
    const masks: [number, number, number, number][] = [];
    for (const m of [copyA.current, copyB.current]) {
      if (!m) continue;
      const b = m.getBoundingClientRect();
      if (b.height > 0) masks.push([b.left - r.left - 18, b.top - r.top - 14, b.right - r.left + 18, b.bottom - r.top + 14]);
    }
    const dim = (x: number, y: number) => {
      let a = 1;
      for (const [x0, y0, x1, y1] of masks) {
        const q = Math.max(x0 - x, x - x1, y0 - y, y - y1);
        if (q < 24) a = Math.min(a, 0.12 + 0.88 * clamp01(q / 24));
      }
      return a;
    };
    const proj = (p3: V3): [number, number, number] => {
      const k = f / p3[2];
      return [cx + p3[0] * k, cy - p3[1] * k * ys, k / f];
    };
    // where the few coins go: past the head, higher and nearer, turned back the other way
    const crest = curve(PATH, 0.7);
    const G: V3 = [crest[0] + (narrow ? 0.55 : 0.85), crest[1] - (narrow ? 0.8 : 0.45) + 0.08 * Math.sin(t * 0.3), crest[2] - 1.5];
    const dir: V3 = [0.9, -0.3, -0.3];
    const sumP = [0, 0, 0];
    const litXY: number[] = [];
    ctx.lineCap = "round";
    // the specks first, added as light, batched by depth (a few thousand points, a handful of strokes)
    for (const b of bins) b.n = 0;
    for (let si = 0; si < specks.length; si += stride) {
      const b = specks[si];
      const s = (b.s0 + t * 0.006) % 1;
      const fade = ease(s / 0.07) * ease((1 - s) / 0.07);
      if (fade < 0.02) continue;
      const v = b.v + 0.05 * Math.sin(t * 0.9 + b.r[0] * 20);
      onRibbon(s, v, b.w, 0, pose, P);
      onRibbon(Math.max(0, s - 0.016), v, b.w, 0.014, pose, Q);
      if (b.lit) {
        const e = ease(L.peel * 1.5 - b.r[2] * 0.5);
        if (e > 0) {
          const u = b.hx * 0.8 + 0.06 * Math.sin(t * 1.1 + b.r[1] * 30);
          const vv = b.hy * 0.36 + 0.05 * Math.cos(t * 0.9 + b.r[0] * 30);
          const T: V3 = [G[0] + dir[0] * u - 0.2 * vv, G[1] + dir[1] * u + vv, G[2] + dir[2] * u + 0.15 * vv];
          for (let k = 0; k < 3; k++) {
            P[k] = P[k] + (T[k] - P[k]) * e;
            Q[k] = Q[k] + (T[k] - dir[k] * 0.25 - Q[k]) * e;
          }
        }
      }
      turn(P, pose);
      turn(Q, pose);
      if (P[2] < 1 || Q[2] < 1) continue;
      const [x, y] = proj(P);
      const [qx0, qy0] = proj(Q);
      const [qx, qy] = guard(x, y, qx0, qy0, 6);
      const fog = clamp01(1.25 - (P[2] - 8.5) * 0.12);
      const dm = dim(x, y);
      if (dm < 0.5) continue;
      const k = Math.min(BUCKETS - 1, Math.floor(fog * fade * BUCKETS));
      const bin = bins[k + (b.lit ? BUCKETS : 0)];
      bin.xs[bin.n++] = qx;
      bin.xs[bin.n++] = qy;
      bin.xs[bin.n++] = x;
      bin.xs[bin.n++] = y;
    }
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < BUCKETS * 2; k++) {
      const bin = bins[k];
      if (!bin.n) continue;
      const near = ((k % BUCKETS) + 0.5) / BUCKETS;
      ctx.strokeStyle = k < BUCKETS ? SPECK[k] : SPECK_LIT[k - BUCKETS];
      ctx.lineWidth = (narrow ? 0.9 : 1.1) * (0.7 + 0.7 * near);
      ctx.globalAlpha = Math.min(1, (k < BUCKETS ? 0.34 : 0.55) * (0.45 + 0.55 * near) * Math.sqrt(stride));
      ctx.beginPath();
      for (let j = 0; j < bin.n; j += 4) {
        ctx.moveTo(bin.xs[j], bin.xs[j + 1]);
        ctx.lineTo(bin.xs[j + 2], bin.xs[j + 3]);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    for (let pass = 0; pass < 2; pass++) {
      // grey first, then the lit coins on top
      for (const b of flyers) {
        if ((pass === 1) !== b.lit) continue;
        const s = (b.s0 + t * 0.006) % 1;
        const fade = ease(s / 0.07) * ease((1 - s) / 0.07);
        const v = b.v + 0.05 * Math.sin(t * 0.9 + b.r[0] * 20);
        onRibbon(s, v, b.w, 0, pose, P);
        // a long exposure: two steps back along the ribbon, so each coin draws a short curved trail
        onRibbon(Math.max(0, s - 0.012), v, b.w, 0.01, pose, Q);
        onRibbon(Math.max(0, s - 0.03), v, b.w, 0.026, pose, Q2);
        let e = 0;
        if (b.lit) {
          e = ease(L.peel * 1.5 - b.r[2] * 0.5);
          if (e > 0) {
            const u = b.hx * 0.75 + 0.06 * Math.sin(t * 1.1 + b.r[1] * 30);
            const vv = b.hy * 0.32 + 0.05 * Math.cos(t * 0.9 + b.r[0] * 30);
            const T: V3 = [G[0] + dir[0] * u - 0.2 * vv, G[1] + dir[1] * u + vv, G[2] + dir[2] * u + 0.15 * vv];
            for (let k = 0; k < 3; k++) {
              P[k] = P[k] + (T[k] - P[k]) * e;
              Q[k] = Q[k] + (T[k] - dir[k] * 0.2 - Q[k]) * e;
              Q2[k] = Q2[k] + (T[k] - dir[k] * 0.45 - Q2[k]) * e;
            }
          }
        }
        turn(P, pose);
        turn(Q, pose);
        turn(Q2, pose);
        if (P[2] < 1 || Q[2] < 1 || Q2[2] < 1) continue;
        const [x, y, depth] = proj(P);
        const [qx, qy] = proj(Q);
        const [rx, ry] = proj(Q2);
        const fog = clamp01(1.25 - (P[2] - 8.5) * 0.12);
        const a = (b.lit ? Math.max(fade, e) : fade) * (0.35 + 0.65 * fog) * dim(x, y);
        const d = b.d * depth * 10 * sizeK * (1 + 0.25 * e);
        ctx.fillStyle = ctx.strokeStyle = e > 0.5 ? ACCENT : INK;
        if (a > 0.01) {
          // the trail: faint from two steps back, stronger near the coin, then the coin itself
          ctx.lineWidth = Math.max(0.6, d * 0.4);
          ctx.globalAlpha = a * 0.12;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(qx, qy);
          ctx.stroke();
        }
        bird(ctx, x, y, qx, qy, d, a, 0.3);
        if (b.lit) {
          sumP[0] += x;
          sumP[1] += y;
          sumP[2] += 1;
          litXY.push(x, y, e);
        }
      }
    }
    // the starling's rule (post 4): the lead coin of the turning few watches its seven nearest neighbours, and the
    // turn passes along those links
    if (litXY.length >= 6 && L.peel > 0.05) {
      const n = litXY.length / 3;
      const lead = 0;
      const lx = litXY[0];
      const ly = litXY[1];
      const others = Array.from({ length: n - 1 }, (_, i) => i + 1).sort((i, j) => Math.hypot(litXY[i * 3] - lx, litXY[i * 3 + 1] - ly) - Math.hypot(litXY[j * 3] - lx, litXY[j * 3 + 1] - ly));
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1.5;
      others.slice(0, 7).forEach((i, k) => {
        const reach = clamp01(L.peel * 9 - k * 0.9 - 0.4) * litXY[i * 3 + 2];
        if (reach <= 0.01) return;
        ctx.globalAlpha = 0.8 * reach;
        ctx.beginPath();
        ctx.moveTo(litXY[lead], litXY[lead + 1]);
        ctx.lineTo(lx + (litXY[i * 3] - lx) * reach, ly + (litXY[i * 3 + 1] - ly) * reach);
        ctx.stroke();
      });
    }
    ctx.globalAlpha = 1;
    // the tag rides with the few coins once they have turned
    const tag = tagRef.current;
    if (tag && sumP[2] > 0) {
      const show = L.peel > 0.8;
      const tx = Math.min(w - tag.offsetWidth - 12, sumP[0] / sumP[2] + 34);
      const ty = Math.max(12, sumP[1] / sumP[2] - 46);
      tag.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
      const want = show ? "true" : "false";
      if (tag.dataset.shown !== want) tag.dataset.shown = want;
    }
  });

  const fmt1h = pct;

  return (
    <Band id="why" kind="statement" className="m-why">
      <div ref={ref} className="relative">
        <canvas ref={canvasRef} className="m-why-canvas" aria-hidden="true" data-murmuration />
        {lit && (
          <span ref={tagRef} className="m-tag" data-lit="true" data-shown="false" aria-hidden="true">
            {lit.name} · {lit.coins} coins
            <i>{fmt1h(lit.change.h1)}</i>
          </span>
        )}
        <div className="m-col m-pad relative min-h-[min(820px,108svh)] py-24 min-[900px]:min-h-[780px] min-[900px]:py-28">
          <div ref={copyA} className="m-reveal max-w-[31rem]">
            <p className="m-label">Why a flock</p>
            <p className="mt-9 text-[clamp(1.375rem,0.95rem+1.6vw,2.125rem)] leading-[1.27] tracking-[-0.018em] text-ink">A narrative never starts on the timeline. It starts as a few coins moving together.</p>
            <p ref={copyB} className="mt-6 max-w-[27rem] text-[1.0625rem] leading-relaxed text-soft">
              Murmur Map draws every coin and its money as one flock, so you see a move while it's still a murmur.
            </p>
          </div>
        </div>
      </div>
    </Band>
  );
}
