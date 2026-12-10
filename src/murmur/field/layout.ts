import type { Meta, MetaBoard } from "../types";
import { COINCAP, type FlockTarget, type Rect } from "./engine";

/** a flock placed on its own (the 2D canvases below the field) */
export interface PlacedFlock {
  slug: string;
  x: number;
  y: number;
  r: number;
  sizes: number[];
  specks: number;
  speckAlpha: number;
  heat: number;
  lit: boolean;
}

// Where each flock sits. Deterministic, from the numbers: the biggest metas near the middle of the open field,
// smaller ones toward the edge, a new one right at the edge (a murmur), metas up this hour drift higher. Flock size
// follows market cap (mostly) and volume. What a flock is made of is the board, exactly: one point per coin, sized by
// its market cap, and one fine speck per `unit` USD the meta traded in 24 h (speckUnit picks the unit). Then a few
// rounds of pushing apart so flocks don't sit on each other or on the words.

export interface FieldArea {
  /** where flock centres may go */
  region: Rect;
  /** the words: no flock centre inside, with a margin of its radius */
  masks: Rect[];
  /** the centre of the open field */
  cx: number;
  cy: number;
  rMin: number;
  rMax: number;
  /** most flocks to draw (the board lists every meta) */
  max: number;
  /** USD of 24 h volume per speck (speckUnit) */
  unit: number;
  /** coin point sizes scale */
  coinScale: number;
  /** how far apart flock centres keep, in sums of radii (1.35: apart; under 1: bodies overlap in depth) */
  spread?: number;
}

const GOLDEN = 2.399963;

/** Which metas get a flock: the biggest by market cap, always including the lit one and new ones. */
export function pickMetas(board: MetaBoard, max: number): Meta[] {
  const metas = board.metas.slice(0, max);
  const must = board.metas.filter((m) => (m.slug === board.lit || m.isNew) && !metas.includes(m));
  for (const m of must) {
    // replace the smallest that isn't itself a must
    for (let i = metas.length - 1; i >= 0; i--)
      if (metas[i].slug !== board.lit && !metas[i].isNew) {
        metas.splice(i, 1);
        break;
      }
    metas.push(m);
  }
  return metas.sort((a, b) => b.marketCap - a.marketCap);
}

/** The dollar ladder a speck can stand for: round numbers a reader can hold. */
const UNITS = [100, 250, 500, 1_000, 2_000, 2_500, 5_000, 10_000, 20_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1e6, 2.5e6, 5e6, 1e7, 2.5e7, 5e7, 1e8];

/** USD of 24 h volume per speck: the smallest round unit that keeps every drawn flock under `flockCap` specks and
 *  all of them under `budget`. */
export function speckUnit(metas: Meta[], budget: number, flockCap: number) {
  const total = metas.reduce((s, m) => s + Math.max(0, m.volume24h), 0);
  const top = Math.max(0, ...metas.map((m) => m.volume24h));
  const need = Math.max(total / budget, top / flockCap, 1);
  return UNITS.find((u) => u >= need) ?? UNITS[UNITS.length - 1];
}

export const specksOf = (m: Meta, unit: number) => Math.max(0, Math.round(m.volume24h / unit));

/** How far up the film's ramp a flock's body may run: the lit meta all the way (white knots), a rising one high, a
 *  cooling one held at indigo and violet. */
export function heatOf(h1: number | null, maxAbs: number, lit: boolean) {
  if (lit) return 1;
  const c = (h1 ?? 0) / Math.max(1e-6, maxAbs);
  return c > 0 ? 0.5 + 0.32 * Math.min(1, c) : 0.26 * Math.max(0, 1 + c);
}

export function coinSize(cap: number, maxCap: number) {
  // log scale from $1K to the biggest coin on the board: 1.7 to 5.2 px
  const lo = 3;
  const hi = Math.max(lo + 1, Math.log10(Math.max(maxCap, 10)));
  const f = (Math.log10(Math.max(cap, 1000)) - lo) / (hi - lo);
  return 1.7 + 3.5 * Math.min(1, Math.max(0, f));
}

export function layoutFlocks(board: MetaBoard, area: FieldArea): PlacedFlock[] {
  const metas = pickMetas(board, area.max);
  if (metas.length === 0) return [];
  const maxMc = Math.max(...metas.map((m) => m.marketCap), 1);
  const maxVol = Math.max(...metas.map((m) => m.volume24h), 1);
  const maxCap = Math.max(...metas.map((m) => m.caps[0] ?? 0), 1);
  const maxAbs1h = Math.max(1, ...metas.map((m) => Math.abs(m.change.h1 ?? 0)));
  const { region: R } = area;
  const w = R.x1 - R.x0;
  const h = R.y1 - R.y0;
  const n = metas.length;

  const placed = metas.map((m, k) => {
    const size = 0.75 * Math.sqrt(m.marketCap / maxMc) + 0.25 * Math.sqrt(m.volume24h / maxVol);
    // the lit flock bigger (nearer): it is the one to look at
    const r = (area.rMin + (area.rMax - area.rMin) * Math.min(1, size)) * (m.slug === board.lit ? 1.5 : 1);
    // a golden-angle spiral by rank, the biggest in the middle; a new meta at the very edge
    const dist = m.isNew ? 1 : Math.sqrt((k + 0.6) / (n + 0.6)) * 0.92;
    const a = k * GOLDEN + 0.9;
    let x = area.cx + Math.cos(a) * dist * w * 0.5;
    let y = area.cy + Math.sin(a) * dist * h * 0.5;
    y -= Math.max(-1, Math.min(1, (m.change.h1 ?? 0) / maxAbs1h)) * h * 0.1;
    if (m.isNew) x = R.x1 - r;
    return { m, x, y, r };
  });

  // push apart, out of the words, inside the region
  for (let it = 0; it < 120; it++) {
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const a = placed[i];
        const b = placed[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = (a.r + b.r) * (area.spread ?? 1.35) + 6;
        if (d < min) {
          const push = (min - d) / 2;
          const wa = b.r / (a.r + b.r);
          a.x -= (dx / d) * push * wa * 2;
          a.y -= (dy / d) * push * wa * 2;
          b.x += (dx / d) * push * (1 - wa) * 2;
          b.y += (dy / d) * push * (1 - wa) * 2;
        }
      }
    for (const p of placed) {
      for (const k of area.masks) {
        const pad = p.r * 1.1 + 8;
        if (p.x > k.x0 - pad && p.x < k.x1 + pad && p.y > k.y0 - pad && p.y < k.y1 + pad) {
          const out = [
            [p.x - (k.x0 - pad), -1, 0],
            [k.x1 + pad - p.x, 1, 0],
            [p.y - (k.y0 - pad), 0, -1],
            [k.y1 + pad - p.y, 0, 1],
          ].sort((u, v) => u[0] - v[0])[0];
          p.x += out[1] * out[0];
          p.y += out[2] * out[0];
        }
      }
      const mx = Math.min(p.r * 1.15, w / 2);
      const my = Math.min(p.r * 1.05, h / 2);
      p.x = Math.min(R.x1 - mx, Math.max(R.x0 + mx, p.x));
      p.y = Math.min(R.y1 - my, Math.max(R.y0 + my, p.y));
    }
  }

  return placed.map(({ m, x, y, r }) => {
    const specks = specksOf(m, area.unit);
    // light per speck: a thin flock's specks read on their own, a dense one's add up without burning out
    const density = specks / Math.max(1, Math.PI * r * r * 0.9);
    return {
      slug: m.slug,
      x,
      y,
      r,
      sizes: m.caps.slice(0, COINCAP).map((c) => coinSize(c, maxCap) * area.coinScale),
      specks,
      speckAlpha: Math.min(0.9, Math.max(0.36, 0.16 / Math.sqrt(Math.max(1e-4, density)))),
      heat: heatOf(m.change.h1, maxAbs1h, m.slug === board.lit),
      lit: m.slug === board.lit,
    };
  });
}

/** The field's one market body: each meta is a lobe along it, ordered by the hour (the most cooling at the tail,
 *  the rising ones toward the head, the lit meta at the very head), each lobe as long as its share of the points
 *  (coins and specks; square root, so small metas stay visible) and as wide as its money allows. Every point is still
 *  a coin or a speck of that meta's money. */
export function layoutLobes(board: MetaBoard, max: number, unit: number, coinScale = 1): FlockTarget[] {
  const metas = pickMetas(board, max);
  if (!metas.length) return [];
  const maxCap = Math.max(...metas.map((m) => m.caps[0] ?? 0), 1);
  const maxAbs1h = Math.max(1, ...metas.map((m) => Math.abs(m.change.h1 ?? 0)));
  const order = [...metas].sort((a, b) => {
    if (a.slug === board.lit) return 1;
    if (b.slug === board.lit) return -1;
    return (a.change.h1 ?? 0) - (b.change.h1 ?? 0);
  });
  const pts = order.map((m) => Math.min(COINCAP, m.caps.length) + specksOf(m, unit));
  const maxPts = Math.max(1, ...pts);
  const weight = pts.map((n) => Math.max(0.05, Math.sqrt(n / maxPts)));
  const span = 2.2;
  const gap = 0;
  const total = weight.reduce((a, b) => a + b, 0);
  const k = (span - gap * (order.length - 1)) / total;
  let at = -span / 2;
  const med = [...pts].sort((a, b) => a - b)[Math.floor(pts.length / 2)] || 1;
  return order.map((m, i) => {
    const len = weight[i] * k;
    const a = at;
    at += len + gap;
    const width = 0.42 + 0.58 * Math.sqrt(pts[i] / maxPts);
    // light per speck: a lobe denser than the middle one gives each bird less, so knots come from folds, not money
    const density = pts[i] / Math.max(0.01, len * width);
    const medDensity = med / Math.max(0.01, (span / order.length) * 0.6);
    return {
      slug: m.slug,
      a,
      b: a + len,
      width,
      sizes: m.caps.slice(0, COINCAP).map((c) => coinSize(c, maxCap) * coinScale),
      specks: specksOf(m, unit),
      speckAlpha: Math.min(0.85, Math.max(0.3, 0.55 * Math.sqrt(medDensity / Math.max(1e-3, density)))),
      heat: heatOf(m.change.h1, maxAbs1h, m.slug === board.lit),
      lit: m.slug === board.lit,
    };
  });
}
