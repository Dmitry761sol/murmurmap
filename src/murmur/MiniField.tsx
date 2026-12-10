import { useMemo, useRef } from "react";
import { layoutFlocks, pickMetas, specksOf, speckUnit, type FieldArea } from "./field/layout";
import { ACCENT, approach, coinsOf, driftOf, ease, hash, homesFor, maxCapOf, paintFlock, useCanvas, type Hawk } from "./flock";
import type { Meta, MetaBoard } from "./types";

// A small field of the board's flocks, for the sections below the hero: the coin's own corner and the FAQ. Drawn as
// the field draws them (flock.ts paintFlock): one bright point per coin, one fine speck per `unit` USD of 24 h volume,
// each flock a folding sheet in depth; the pointer is a hawk the flocks open around. A `mode` says what the field is showing (each flock eases to it), and `ring` adds
// $MURMURMAP's own point: a hollow violet ring at the edge, since it doesn't trade yet. Each `tries` change sends
// the ring on a flight toward the nearest flock and back to the edge, because it can't join before launch.

export type MiniMode = "all" | "named" | "lit" | "down" | "ring";

interface Props {
  board: MetaBoard | null;
  mode: MiniMode;
  /** flocks to draw at most */
  max?: number;
  /** draw the lit meta in the accent (off where the accent belongs to the ring) */
  litAccent?: boolean;
  ring?: boolean;
  /** bump to send the ring toward the flock */
  tries?: number;
  /** the coin trades: the ring is filled and flies inside its meta's flock */
  live?: boolean;
  className?: string;
  label?: string;
  /** every coin on the board as one murmuration (the market before it splits into metas) */
  one?: boolean;
}

interface Slot {
  meta: Meta;
  x: number;
  y: number;
  r: number;
  ph: number;
  homes: Float32Array;
  sizes: number[];
  speckAlpha: number;
  a: number;
  dy: number;
  hot: number;
}

export function MiniField({ board, mode, max = 7, litAccent = true, ring = false, tries = 0, live = false, className, label, one = false }: Props) {
  const tagsRef = useRef<HTMLDivElement>(null);
  const metas = useMemo(() => (board?.metas.length ? pickMetas(board, max) : []), [board, max]);
  const cache = useRef<{ key: string; slots: Slot[] }>({ key: "", slots: [] });
  // the one murmuration: every coin of every meta on the board, and all of their trading
  const all = useMemo(() => {
    if (!board || !one) return null;
    const capMax = maxCapOf(board);
    const sizes = board.metas.flatMap((m) => coinsOf(m, capMax).map((c) => c.d * 0.9)).sort((a, b) => b - a);
    const unit = speckUnit(board.metas, 3400, 3400);
    const specks = board.metas.reduce((n, m) => n + specksOf(m, unit), 0);
    return { sizes, homes: homesFor(7, sizes.length, specks), unit };
  }, [board, one]);
  const hawk = useRef<Hawk>({ x: -999, y: -999, r: 46, k: 0 });
  const hawkTgt = useRef(0);
  const fly = useRef({ tries, q: 1 });
  if (fly.current.tries !== tries) {
    fly.current.tries = tries;
    fly.current.q = 0;
  }

  const { ref, canvasRef } = useCanvas<HTMLDivElement>(({ ctx, w, h, t, dt, calm, stride }) => {
    if (!board || !metas.length) return;
    const narrow = w < 420;
    const H = hawk.current;
    H.k = approach(H.k, hawkTgt.current, dt, 0.22, calm);
    if (one && all) {
      const R = Math.min(w - 120, h) * 0.34;
      const cx = (w - 70) / 2 + R * 0.15;
      const cy = h / 2;
      // the ring flies at the flock: the flock opens a gap around it (as for a hawk) and won't let it in
      const ring = ringAt(w, h, t, dt, calm, { x: cx, y: cy, r: R * 0.55 }, null);
      const near = ring.flying ? { x: ring.x, y: ring.y, r: 52, k: 1 } : H;
      paintFlock(ctx, { x: cx, y: cy, R, ph: 0.7, homes: all.homes, coins: all.sizes, lit: 0.45, alpha: 1, speckAlpha: 0.32 }, t * 0.85, { hawk: near, stride });
      drawRing(ctx, ring.x, ring.y);
      ctx.globalAlpha = 1;
      return;
    }
    const key = `${board.at}|${w}|${h}|${metas.length}|${ring}`;
    if (cache.current.key !== key) {
      const area: FieldArea = {
        region: { x0: 16, y0: 22, x1: w - (ring ? 74 : 16), y1: h - 18 },
        masks: [],
        cx: (w - (ring ? 58 : 0)) / 2,
        cy: h / 2,
        rMin: narrow ? 16 : 20,
        rMax: narrow ? 40 : 52,
        spread: 1,
        max,
        unit: 1e12,
        coinScale: 1.0,
      };
      area.unit = speckUnit(metas, narrow ? 1800 : 2600, narrow ? 700 : 950);
      const old = new Map(cache.current.slots.map((s) => [s.meta.slug, s]));
      const by = new Map(metas.map((m) => [m.slug, m]));
      cache.current = {
        key,
        slots: layoutFlocks(board, area).map((f, i) => {
          const m = by.get(f.slug)!;
          const o = old.get(f.slug);
          return { meta: m, x: f.x, y: f.y, r: f.r, ph: i * 1.731 + 0.4, homes: homesFor(hash(m.slug), f.sizes.length, f.specks), sizes: f.sizes, speckAlpha: f.speckAlpha, a: o?.a ?? 1, dy: o?.dy ?? 0, hot: o?.hot ?? 0 };
        }),
      };
    }
    const slots = cache.current.slots;
    ctx.lineCap = "round";
    const top3 = new Set([...slots].sort((a, b) => b.meta.coins - a.meta.coins).slice(0, 3).map((s) => s.meta.slug));
    const tags = tagsRef.current ? (Array.from(tagsRef.current.children) as HTMLElement[]) : [];
    let near: Slot | null = null;
    const rx = w - 34;
    const ry = h * 0.5;
    for (const s of slots) {
      const lit = s.meta.slug === board.lit;
      const down = (s.meta.change.h24 ?? 0) < 0;
      const want = {
        a: mode === "named" ? (top3.has(s.meta.slug) ? 1 : 0.18) : mode === "lit" ? (lit ? 1 : 0.42) : mode === "down" ? (down ? 0.16 : 1) : mode === "ring" ? 0.5 : 1,
        dy: mode === "down" && down ? h * 0.12 : 0,
        hot: (mode === "lit" || (litAccent && mode !== "ring")) && lit ? 1 : 0,
      };
      s.a = approach(s.a, want.a, dt, 0.35, calm);
      s.dy = approach(s.dy, want.dy, dt, 0.6, calm);
      s.hot = approach(s.hot, want.hot, dt, 0.3, calm);
      const [wx, wy] = driftOf(s.ph, s.r, t);
      const fx = s.x + wx;
      const fy = s.y + wy + s.dy;
      const grow = 1 + 0.2 * s.hot;
      paintFlock(ctx, { x: fx, y: fy, R: s.r * grow * 0.82, ph: s.ph, homes: s.homes, coins: s.sizes, lit: s.hot, alpha: s.a, speckAlpha: s.speckAlpha }, t, { hawk: H, stride });
      if (!near || Math.hypot(s.x - rx, s.y - ry) < Math.hypot(near.x - rx, near.y - ry)) near = s;
      // the flock's name, for "named" (and the lit one in "lit")
      const tag = tags.find((el) => el.dataset.slug === s.meta.slug);
      if (tag) {
        const show = (mode === "named" && top3.has(s.meta.slug)) || (mode === "lit" && lit);
        const tx = Math.max(4, Math.min(w - tag.offsetWidth - 4, fx - tag.offsetWidth / 2));
        const ty = Math.max(2, fy - s.r * 1.25 - tag.offsetHeight);
        tag.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
        const v = show ? "true" : "false";
        if (tag.dataset.shown !== v) tag.dataset.shown = v;
      }
    }
    if (ring || mode === "ring") {
      const home = live ? (slots.find((x) => x.meta.slug === board.self?.slug) ?? near) : null;
      const p = ringAt(w, h, t, dt, calm, near ? { x: near.x, y: near.y, r: near.r * 1.25 } : null, home ? { x: home.x, y: home.y, r: home.r } : null);
      drawRing(ctx, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  });

  /** $MURMURMAP's bird: a hollow ring at the edge (filled and flying inside its flock once it trades). After a
   *  press it flies at the flock, once around inside the gap the flock opens, and back out. */
  function ringAt(w: number, h: number, t: number, dt: number, calm: boolean, to: { x: number; y: number; r: number } | null, home: { x: number; y: number; r: number } | null) {
    const F = fly.current;
    F.q = calm ? 1 : Math.min(1, F.q + dt / 2.8);
    const rx = w - 34;
    const ry = h * 0.5;
    let x = rx;
    let y = ry;
    let flying = false;
    if (live && home) {
      x = home.x + Math.cos(t * 0.4) * home.r * 0.3;
      y = home.y + Math.sin(t * 0.4) * home.r * 0.3;
    } else if (!live && F.q < 1 && to) {
      flying = true;
      const q = F.q;
      const out = ease(q / 0.35);
      const back = ease((q - 0.7) / 0.3);
      const ang = Math.atan2(ry - to.y, rx - to.x) + Math.max(0, Math.min(1, (q - 0.3) / 0.45)) * Math.PI * 2;
      const ox = to.x + Math.cos(ang) * to.r;
      const oy = to.y + Math.sin(ang) * to.r;
      x = rx + (ox - rx) * out;
      y = ry + (oy - ry) * out;
      x += (rx - x) * back;
      y += (ry - y) * back;
    }
    return { x, y, flying };
  }
  function drawRing(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = ACCENT;
    ctx.fillStyle = ACCENT;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.stroke();
    if (live) {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return (
    <div
      ref={ref}
      className={`relative ${className ?? ""}`}
      onPointerMove={(ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        hawk.current.x = ev.clientX - r.left;
        hawk.current.y = ev.clientY - r.top;
        hawkTgt.current = ev.pointerType === "mouse" || ev.buttons > 0 ? 1 : 0;
      }}
      onPointerLeave={() => (hawkTgt.current = 0)}
      onPointerUp={(ev) => ev.pointerType !== "mouse" && (hawkTgt.current = 0)}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" data-mini={mode} />
      <div ref={tagsRef} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {metas.map((m) => (
          <span key={m.slug} className="m-tag" data-slug={m.slug} data-shown="false" data-lit={m.slug === board?.lit && litAccent ? "true" : undefined}>
            {m.name}
          </span>
        ))}
      </div>
      {label && <span className="sr-only">{label}</span>}
    </div>
  );
}
