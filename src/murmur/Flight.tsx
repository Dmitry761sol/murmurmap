import { useMemo, useRef } from "react";
import { pct } from "@/kit";
import { coinSize, specksOf, speckUnit } from "./field/layout";
import { approach, driftOf, hash, homesFor, maxCapOf, paintFlock, useCanvas, type Hawk } from "./flock";
import type { MetaBoard } from "./types";

// The board's centrepiece: the hour as a flight line. Every meta on the board is a flock placed by its market cap's
// move in the last hour (left: down, right: up, the line in the middle: no move), so the ranking below is a picture
// first. Each flock is drawn as the field draws it: one bright point per coin, one speck per `unit` USD of 24 h
// volume. Point at a flock (or at its row below) and it comes forward with its name; click it to open its row. The
// pointer is a hawk here too.

interface Spot {
  slug: string;
  name: string;
  h1: number | null;
  x: number;
  y: number;
  r: number;
  ph: number;
  lit: boolean;
  sizes: number[];
  homes: Float32Array;
  speckAlpha: number;
  a: number;
  f: number;
}

export function Flight({ board, focus, setFocus, onPick }: { board: MetaBoard; focus: string | null; setFocus: (slug: string | null) => void; onPick: (slug: string) => void }) {
  const tagsRef = useRef<HTMLDivElement>(null);
  const cache = useRef<{ key: string; spots: Spot[]; ext: number }>({ key: "", spots: [], ext: 1 });
  const hawk = useRef<Hawk>({ x: -999, y: -999, r: 44, k: 0 });
  const hawkTgt = useRef(0);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const metas = useMemo(() => board.metas.filter((m) => m.change.h1 != null), [board]);
  const ext = useMemo(() => {
    const m = Math.max(0.2, ...metas.map((x) => Math.abs(x.change.h1 ?? 0)));
    // a round edge for the scale
    const steps = [0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 500, 1000];
    return steps.find((s) => s >= m * 1.08) ?? m * 1.1;
  }, [metas]);

  const { ref, canvasRef } = useCanvas<HTMLDivElement>(({ ctx, w, h, t, dt, calm, stride }) => {
    const narrow = w < 640;
    const padX = narrow ? 22 : 40;
    const key = `${board.at}|${w}|${h}`;
    if (cache.current.key !== key) {
      const maxMc = Math.max(1, ...metas.map((m) => m.marketCap));
      const maxCap = maxCapOf(board);
      const unit = speckUnit(metas, narrow ? 3000 : 6500, narrow ? 800 : 1500);
      const rMin = narrow ? 19 : 29;
      const rMax = narrow ? 32 : 54;
      const old = new Map(cache.current.spots.map((s) => [s.slug, s]));
      const spots: Spot[] = [...metas]
        .sort((a, b) => b.marketCap - a.marketCap)
        .map((m, i) => {
          const r = rMin + (rMax - rMin) * Math.sqrt(m.marketCap / maxMc);
          const x = w / 2 + ((m.change.h1 ?? 0) / ext) * (w / 2 - padX - r * 0.4);
          const specks = specksOf(m, unit);
          const density = specks / Math.max(1, Math.PI * r * r * 1.6);
          const o = old.get(m.slug);
          return {
            slug: m.slug,
            name: m.name,
            h1: m.change.h1,
            x,
            y: h / 2 + (i % 2 ? 1 : -1) * (h * 0.12) * ((i % 3) / 2 + 0.4),
            r,
            ph: i * 1.731 + 0.4,
            lit: m.slug === board.lit,
            sizes: m.caps.slice(0, 64).map((c) => coinSize(c, maxCap) * 0.85),
            homes: homesFor(hash(m.slug), Math.min(64, m.caps.length), specks),
            speckAlpha: Math.min(0.7, Math.max(0.18, 0.085 / Math.sqrt(Math.max(1e-4, density)))),
            a: o?.a ?? 1,
            f: o?.f ?? 0,
          };
        });
      // only y moves to make room (x is the data)
      for (let it = 0; it < 80; it++)
        for (let i = 0; i < spots.length; i++)
          for (let j = i + 1; j < spots.length; j++) {
            const a = spots[i];
            const b = spots[j];
            const min = (a.r + b.r) * 1.05;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy) || 0.01;
            if (d < min) {
              const s = ((min - d) / 2) * Math.sign(dy || (j % 2 ? 1 : -1));
              a.y -= s;
              b.y += s;
            }
            for (const p of [a, b]) p.y = Math.min(h - 26 - p.r * 0.7, Math.max(22 + p.r * 0.7, p.y));
          }
      cache.current = { key, spots, ext };
    }
    const spots = cache.current.spots;
    const H = hawk.current;
    H.k = approach(H.k, hawkTgt.current, dt, 0.22, calm);

    // the axis: the no-move line, and the scale's two ends
    ctx.strokeStyle = "#2c2c2c";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(Math.round(w / 2) + 0.5, 10);
    ctx.lineTo(Math.round(w / 2) + 0.5, h - 22);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(padX, h - 14.5);
    ctx.lineTo(w - padX, h - 14.5);
    ctx.stroke();

    const f = focusRef.current;
    const tags = tagsRef.current ? (Array.from(tagsRef.current.children) as HTMLElement[]) : [];
    const shownTags = new Set<string>([...spots].sort((a, b) => Math.abs(b.h1 ?? 0) - Math.abs(a.h1 ?? 0)).slice(0, narrow ? 2 : 4).map((s) => s.slug));
    for (const s of spots) {
      s.a = approach(s.a, f && f !== s.slug ? 0.35 : 1, dt, 0.25, calm);
      s.f = approach(s.f, f === s.slug ? 1 : 0, dt, 0.2, calm);
      const [wx, wy] = driftOf(s.ph, s.r, t);
      const fx = s.x + wx * 0.5;
      const fy = s.y + wy;
      paintFlock(ctx, { x: fx, y: fy, R: s.r * (0.85 + 0.15 * s.f), ph: s.ph, homes: s.homes, coins: s.sizes, lit: s.lit ? 1 : 0, alpha: s.a, speckAlpha: s.speckAlpha * (1 + 0.4 * s.f) }, t, { hawk: H, stride });
      const tag = tags.find((el) => el.dataset.slug === s.slug);
      if (tag) {
        const show = s.lit || s.slug === f || (!f && shownTags.has(s.slug));
        const tx = Math.max(4, Math.min(w - tag.offsetWidth - 4, fx - tag.offsetWidth / 2));
        const ty = Math.max(2, fy - s.r * 1.05 - tag.offsetHeight);
        tag.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
        const v = show ? "true" : "false";
        if (tag.dataset.shown !== v) tag.dataset.shown = v;
      }
    }
    ctx.globalAlpha = 1;
  });

  const near = (ev: React.PointerEvent) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const x = ev.clientX - r.left;
    const y = ev.clientY - r.top;
    let best: Spot | null = null;
    let bd = 1e9;
    for (const s of cache.current.spots) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < s.r * 1.4 + 10 && d < bd) {
        bd = d;
        best = s;
      }
    }
    return { x, y, best };
  };

  return (
    <div
      ref={ref}
      className="m-flight relative h-[200px] min-[640px]:h-[260px]"
      data-flight
      onPointerMove={(ev) => {
        const { x, y, best } = near(ev);
        hawk.current.x = x;
        hawk.current.y = y;
        hawkTgt.current = ev.pointerType === "mouse" ? 1 : 0;
        if (ev.pointerType === "mouse") setFocus(best?.slug ?? null);
      }}
      onPointerLeave={() => {
        hawkTgt.current = 0;
        setFocus(null);
      }}
      onClick={(ev) => {
        const { best } = near(ev as unknown as React.PointerEvent);
        if (best) onPick(best.slug);
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <div ref={tagsRef} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {metas.map((m) => (
          <span key={m.slug} className="m-tag" data-slug={m.slug} data-shown="false" data-lit={m.slug === board.lit ? "true" : undefined}>
            {m.name}
            <i>{pct(m.change.h1)}</i>
          </span>
        ))}
      </div>
      <div className="m-flight-scale" aria-hidden="true">
        <span>−{ext}%</span>
        <span>1 h · no move</span>
        <span>+{ext}%</span>
      </div>
      <p className="sr-only">Every meta placed by its market cap's move in the last hour, from −{ext}% on the left to +{ext}% on the right. The table below lists the same numbers.</p>
    </div>
  );
}
