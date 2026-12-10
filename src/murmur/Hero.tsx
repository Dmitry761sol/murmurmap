import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIdleLoop, useReducedMotion, usd, fmt, pct } from "@/kit";
import { readParam } from "@/kit/params";
import { ticker } from "@/project";
import { tone } from "./bits";
import { FieldEngine, type Rect } from "./field/engine";
import { layoutLobes, pickMetas, speckUnit, type FieldArea } from "./field/layout";
import { useRead } from "./read";
import type { Meta, MetaBoard } from "./types";
import type { MetasState } from "./useMetas";

// The hero: the live murmuration (src/murmur/field/) across the whole frame, the line, and the read of one flock,
// which rides on the field beside its flock (no stat strip). Hover or tap a flock to read it; tap again or tap the
// open field to let go. The canvas is decoration for screen readers: the list of metas below it (sr-only) and the
// board further down carry the same numbers as text.

const PHONE = 900;
/** specks over every flock together, and in the biggest flock (one speck per `unit` USD of 24 h volume) */
const BUDGET = { desk: { all: 95000, flock: 40000 }, phone: { all: 36000, flock: 14000 } };
const BIG = { desk: 40000, phone: 16000 };
/** tags on the field besides the read: the top movers */
const TAGS = { desk: 4, phone: 2 };
/** the market body's lobes, from the board */
const lobes = (board: MetaBoard, a: FieldArea) => layoutLobes(board, a.max, a.unit, a.coinScale);

interface Props {
  board: MetaBoard | null;
  state: MetasState;
  retry: () => void;
  pinned: string | null;
  setPinned: (slug: string | null) => void;
  example: boolean;
}

const inflate = (r: DOMRect, base: DOMRect, pad: number): Rect => ({ x0: r.left - base.left - pad, y0: r.top - base.top - pad, x1: r.right - base.left + pad, y1: r.bottom - base.top + pad });
const hits = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** USD per speck for this board at this width */
export function unitFor(board: MetaBoard | null, phone: boolean, light = false) {
  if (!board || !board.metas.length) return 1e12;
  const b = phone ? BUDGET.phone : BUDGET.desk;
  // no GPU (software WebGL): a tenth of the points, at a bigger unit, so the page stays responsive
  const k = light ? 0.1 : 1;
  return speckUnit(pickMetas(board, phone ? 8 : 16), b.all * k, b.flock * k);
}

export function Hero({ board, state, retry, pinned, setPinned, example }: Props) {
  const calm = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const engine = useRef<FieldEngine | null>(null);
  const area = useRef<FieldArea | null>(null);
  const masks = useRef<Rect[]>([]);
  const size = useRef({ w: 0, h: 0 });
  const [drawn, setDrawn] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [phone, setPhone] = useState(false);

  const metas = useMemo(() => (board ? pickMetas(board, 99) : []), [board]);
  const bySlug = useMemo(() => new Map(board?.metas.map((m) => [m.slug, m]) ?? []), [board]);
  const lit = board?.lit ? bySlug.get(board.lit) ?? null : null;
  const focus = hover ?? pinned;
  const shown: Meta | null = (focus && bySlug.get(focus)) || lit || board?.metas[0] || null;
  // the lobe the read is about: it brightens and draws in, and its tag lights in the accent
  const readSlug = state === "ready" ? (shown?.slug ?? null) : null;
  const [light, setLight] = useState(false);
  const unit = board && board.metas.length ? unitFor(board, phone, light) : null;

  // the frame loop runs only on screen, in a visible tab, without reduced motion
  const placeRef = useRef(() => {});
  const placeTags = () => placeRef.current();
  const tick = useCallback(() => {
    const e = engine.current;
    if (!e) return;
    const t0 = performance.now();
    e.frame();
    placeRef.current();
    // main-thread cost of a frame, for measuring on a slow phone (window.__fieldPerf)
    const cost = performance.now() - t0;
    const w = window as unknown as { __fieldPerf?: number[] };
    (w.__fieldPerf ??= []).push(cost);
    if (w.__fieldPerf.length > 600) w.__fieldPerf.shift();
  }, []);
  const { ref: heroRef } = useIdleLoop<HTMLElement>(tick);

  // which tags to show: the top movers, the lit one, a new one; the flock being read has the read instead
  const tagged = useMemo(() => {
    const movers = [...metas].sort((a, b) => Math.abs(b.change.h1 ?? 0) - Math.abs(a.change.h1 ?? 0));
    const set = new Set(movers.slice(0, phone ? TAGS.phone : TAGS.desk).map((m) => m.slug));
    for (const m of metas) if (m.slug === board?.lit || m.isNew) set.add(m.slug);
    return set;
  }, [metas, board?.lit, phone]);

  // tags follow their flocks; each keeps its corner until it would cover the words or another tag. The read is tied
  // to its flock by the flock itself (that lobe brightens and its tag lights), never by a line across the hero.
  const corner = useRef(new Map<string, number>());
  placeRef.current = () => {
    const e = engine.current;
    const box = tagsRef.current;
    if (!e || !box) return;
    const { w, h } = size.current;
    const centers = new Map(e.centers().map((c) => [c.slug, c]));
    const placed: Rect[] = [];
    const pad = (r: Rect, p = 6): Rect => ({ x0: r.x0 - p, y0: r.y0 - p, x1: r.x1 + p, y1: r.y1 + p });

    // the read sits in the words' column (desk); on a phone it shows only when a flock is pinned, as a slim line at
    // the foot of the hero
    const card = readoutRef.current;
    const ready = state === "ready";
    if (card) {
      const show = w >= PHONE || (!!pinned && ready);
      if (card.dataset.shown !== String(show)) card.dataset.shown = String(show);
      // on a phone the read sits over the foot of the field: tags keep off it
      const hero = heroRef.current;
      if (show && w < PHONE && hero) {
        const hb = hero.getBoundingClientRect();
        const cb = card.getBoundingClientRect();
        placed.push({ x0: cb.left - hb.left - 6, y0: cb.top - hb.top - 6, x1: cb.right - hb.left + 6, y1: cb.bottom - hb.top + 6 });
      }
    }
    // the cursor ring: wider and calm at rest, tight when it's the hawk
    const ring = cursorRef.current;
    if (ring) {
      const mode = e.fast > 0.45 ? "hawk" : "rest";
      if (ring.dataset.mode !== mode) ring.dataset.mode = mode;
    }

    const els = (Array.from(box.children) as HTMLElement[]).sort((a, b) => rank(a) - rank(b));
    for (const el of els) {
      const slug = el.dataset.slug!;
      const c = centers.get(slug);
      const reads = readSlug === slug;
      if (!c || c.shown < 0.6 || !(tagged.has(slug) || reads)) {
        if (el.dataset.shown !== "false") el.dataset.shown = "false";
        continue;
      }
      const tw = el.offsetWidth;
      const th = el.offsetHeight;
      const spots = [
        [c.x + c.r * 0.5, c.y - c.r * 0.8 - th],
        [c.x + c.r * 0.5, c.y + c.r * 0.8],
        [c.x - c.r * 0.5 - tw, c.y - c.r * 0.8 - th],
        [c.x - c.r * 0.5 - tw, c.y + c.r * 0.8],
        // further out, above the lobe (the read's tag must find a place: on a phone the read covers the foot)
        [c.x - tw / 2, c.y - c.r * 1.3 - th],
        [c.x - tw / 2, c.y - c.r * 1.9 - th],
        [c.x - tw / 2, c.y - c.r * 2.6 - th],
      ].map(([x, y]) => {
        const cx = Math.min(w - tw - 8, Math.max(8, x));
        const cy = Math.min(h - th - 8, Math.max(80, y));
        return { x0: cx, y0: cy, x1: cx + tw, y1: cy + th };
      });
      const free = (r: Rect) => !masks.current.some((m) => hits(r, m)) && !placed.some((p) => hits(pad(r), p));
      const last = corner.current.get(slug) ?? 0;
      const order = [last, 0, 1, 2, 3, ...(reads ? [4, 5, 6] : [])].filter((v, i, a) => a.indexOf(v) === i);
      const pick = order.find((k) => free(spots[k]));
      if (pick === undefined) {
        if (el.dataset.shown !== "false") el.dataset.shown = "false";
        continue;
      }
      corner.current.set(slug, pick);
      const r = spots[pick];
      placed.push(r);
      el.style.transform = `translate3d(${r.x0.toFixed(1)}px, ${r.y0.toFixed(1)}px, 0)`;
      if (el.dataset.shown !== "true") el.dataset.shown = "true";
    }
  };
  const rank = (el: HTMLElement) => (el.dataset.slug === readSlug ? 0 : el.dataset.lit === "true" ? 1 : 2 + Number(el.dataset.order ?? 99));

  // measure: the canvas size, the words to thin the field behind, the open field
  const measure = useCallback(() => {
    const hero = heroRef.current;
    const e = engine.current;
    if (!hero || !e) return;
    const base = hero.getBoundingClientRect();
    const w = base.width;
    const h = base.height;
    size.current = { w, h };
    const isPhone = w < PHONE;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt((isPhone ? 1_400_000 : 2_400_000) / Math.max(1, w * h)));
    e.resize(w, h, dpr);
    const copy = copyRef.current?.getBoundingClientRect();
    if (!copy) return;
    const ms = [inflate(copy, base, 10)];
    masks.current = ms;
    e.setMasks(ms, isPhone ? 0.2 : 0.12);
    setPhone(isPhone);
    const top = 76;
    let a: FieldArea;
    if (isPhone) {
      // the field fills the first screen; the words sit on its lower part, over the veil
      const y1 = ms[0].y0 + (ms[0].y1 - ms[0].y0) * 0.35;
      a = { region: { x0: 14, y0: top + 10, x1: w - 14, y1 }, masks: [], cx: w / 2, cy: (top + y1) / 2, rMin: 30, rMax: 96, max: 8, unit: unitFor(boardRef.current, true, e.software), coinScale: 0.95, spread: 0.8 };
      e.setBig(w * 0.5, h * 0.29, Math.min(w, h) * 0.47, -0.62);
      e.setScale(0.95);
    } else {
      // the whole frame; flock centres stay off the words, their bodies may pass behind them as a veil
      a = { region: { x0: 36, y0: top + 16, x1: w - 36, y1: h - 40 }, masks: ms, cx: Math.max(ms[0].x1 + 40, w * 0.62), cy: (top + h) / 2, rMin: 46, rMax: 190, max: 16, unit: unitFor(boardRef.current, false, e.software), coinScale: 1, spread: 0.72 };
      // the market body lies on the banner's diagonal in the right two thirds; its tail passes behind the words
      e.setBig(w * 0.7, h * 0.5, Math.min(w * 0.16, 235), -0.6);
      e.setScale(1);
    }
    area.current = a;
  }, [heroRef]);

  // start the engine in the browser (again after the GPU drops the context and gives it back)
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const canvas = canvasRef.current;
    const hero = heroRef.current;
    if (!canvas || !hero) return;
    let e: FieldEngine;
    try {
      e = new FieldEngine(canvas, { bigCount: hero.getBoundingClientRect().width < PHONE ? BIG.phone : BIG.desk, hold: 1200 });
    } catch (err) {
      console.warn("field: the engine didn't start, showing the poster", err);
      setFailed(true);
      return;
    }
    setFailed(false);
    setLight(e.software);
    engine.current = e;
    // for scripts/qa.checks.mjs: where the flocks are right now
    (window as unknown as { __field?: unknown }).__field = { centers: () => e.centers(), film: () => e.film };
    const freeze = readParam("freeze");
    if (freeze != null && Number.isFinite(Number(freeze))) e.freeze = Number(freeze);
    measure();
    if (area.current && boardRef.current?.metas.length) e.setFlocks(lobes(boardRef.current, area.current), boardRef.current.self);
    e.frame();
    setDrawn(true);
    const ro = new ResizeObserver(() => {
      measure();
      if (area.current && boardRef.current?.metas.length) e.setFlocks(lobes(boardRef.current, area.current), boardRef.current.self);
      e.frame();
      placeTags();
    });
    ro.observe(hero);
    // a lost context (the GPU reset, or too many pages at once): show the poster, and start again if it comes back
    const lost = (ev: Event) => {
      ev.preventDefault();
      engine.current = null;
      setFailed(true);
    };
    const restored = () => setGeneration((g) => g + 1);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      if (engine.current === e) {
        e.destroy();
        engine.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation]);

  // data in: lay out the flocks (or fold back into one murmuration)
  const boardRef = useRef(board);
  boardRef.current = board;
  useEffect(() => {
    const e = engine.current;
    if (!e || !area.current) return;
    area.current.unit = unitFor(board, size.current.w < PHONE, e.software);
    e.setFlocks(board && board.metas.length ? lobes(board, area.current) : null, board?.self ?? null);
  }, [board, drawn]);

  // the read's lobe: brighter and denser, a pulse runs to it along the body when it changes
  useEffect(() => {
    engine.current?.setFocus(readSlug);
  }, [readSlug, drawn]);

  // reduced motion: a still, settled frame, redrawn when something changes
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    e.still = calm;
    if (!calm) return;
    let n = 0;
    let id = 0;
    const draw = () => {
      e.frame();
      placeTags();
      if (e.busy() && n++ < 3) id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, board, readSlug, drawn]);

  // pointer: the hawk parts the flock under it and focuses the nearest flock; tap to pin
  const pick = (x: number, y: number) => {
    const e = engine.current;
    if (!e) return null;
    let best: { slug: string; d: number } | null = null;
    for (const c of e.centers()) {
      if (c.shown < 0.5) continue;
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < c.r * 1.1 + 14 && (!best || d < best.d)) best = { slug: c.slug, d };
    }
    return best?.slug ?? null;
  };
  const local = (ev: React.PointerEvent) => {
    const r = heroRef.current!.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const overWords = (ev: React.PointerEvent) => !!(ev.target as Element).closest?.("[data-words]");
  const down = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  // hovering a lobe for a moment makes it the read; leaving the flock for a while gives the read back
  const dwell = useRef<{ slug: string | null; id: number }>({ slug: null, id: 0 });
  const consider = (slug: string | null) => {
    const D = dwell.current;
    if (slug === D.slug) return;
    D.slug = slug;
    window.clearTimeout(D.id);
    D.id = window.setTimeout(() => setHover(slug), slug ? 260 : 700);
  };
  const forget = () => {
    window.clearTimeout(dwell.current.id);
    dwell.current.slug = null;
    setHover(null);
  };
  useEffect(() => () => window.clearTimeout(dwell.current.id), []);
  const ringAt = (x: number, y: number, on: boolean) => {
    const ring = cursorRef.current;
    const hero = heroRef.current;
    if (!ring || !hero) return;
    ring.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    if (ring.dataset.shown !== String(on)) ring.dataset.shown = String(on);
    hero.dataset.cursor = on ? "ring" : "";
  };
  const onMove = (ev: React.PointerEvent) => {
    const e = engine.current;
    const mouse = ev.pointerType === "mouse";
    if (!e || overWords(ev)) {
      e?.setPointer(0, 0, false);
      if (mouse) {
        ringAt(0, 0, false);
        forget();
      }
      return;
    }
    const { x, y } = local(ev);
    // a mouse is a hand in the flock (curious at rest, a hawk when fast); a finger only while it drags
    if (down.current && Math.hypot(x - down.current.x, y - down.current.y) > 12) down.current.dragged = true;
    e.setPointer(x, y, mouse || ev.buttons > 0, size.current.w < PHONE ? 70 : 120);
    if (mouse) {
      ringAt(x, y, true);
      consider(pick(x, y));
    }
    if (calm) {
      e.frame();
      placeTags();
    }
  };
  const onLeave = () => {
    engine.current?.setPointer(0, 0, false);
    ringAt(0, 0, false);
    forget();
  };
  const onDown = (ev: React.PointerEvent) => {
    if (overWords(ev)) return;
    const { x, y } = local(ev);
    down.current = { x, y, dragged: false };
  };
  const onUp = (ev: React.PointerEvent) => {
    const start = down.current;
    down.current = null;
    if (ev.pointerType !== "mouse") window.setTimeout(() => engine.current?.setPointer(0, 0, false), 300);
    if (!start || overWords(ev) || start.dragged) return;
    const { x, y } = local(ev);
    if (Math.hypot(x - start.x, y - start.y) > 12) return;
    // a click or a tap: the flock bursts out in a shock ring and pours back; the lobe under it is pinned to the read
    engine.current?.burst(x, y);
    // the ring cursor gives a quick press of its own
    if (!calm) cursorRef.current?.firstElementChild?.animate([{ scale: "1" }, { scale: "1.7" }, { scale: "1" }], { duration: 420, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    const slug = pick(x, y);
    setPinned(slug && slug !== pinned ? slug : null);
  };

  const totals = board ? { metas: board.metas.length, coins: board.metas.reduce((s, m) => s + m.coins, 0) } : null;
  const source = example ? "Example" : "Live";

  return (
    <section
      ref={heroRef}
      id="field"
      data-hero
      data-kind="field"
      data-drawn={drawn && !failed ? "true" : "false"}
      data-focus={focus ?? ""}
      className="m-hero"
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerCancel={onLeave}
    >
      <picture className="m-hero-poster" aria-hidden="true">
        <source media="(max-width: 899px)" srcSet="/field/poster-phone.webp" />
        <img src="/field/poster-desk.webp" alt="" fetchPriority="high" decoding="async" />
      </picture>
      <canvas ref={canvasRef} className="m-hero-canvas" aria-hidden="true" data-field />
      <div ref={tagsRef} className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        {metas.map((m) => (
          <span key={m.slug} className="m-tag" data-slug={m.slug} data-order={metas.indexOf(m)} data-shown="false" data-lit={m.slug === board?.lit} data-focus={m.slug === readSlug}>
            {m.name}
            {m.change.h1 != null && <i>{pct(m.change.h1)}</i>}
          </span>
        ))}
      </div>
      {/* the cursor over the field: a crisp ring in the accent (the system cursor everywhere else) */}
      <span ref={cursorRef} className="m-cursor" data-shown="false" data-mode="rest" aria-hidden="true">
        <i />
      </span>

      <div className="m-hero-wide relative flex flex-1 flex-col pt-[clamp(360px,54svh,470px)] pb-12 min-[900px]:pt-[150px] min-[900px]:pb-16">
        <div ref={copyRef} data-words className="relative max-w-[36rem] self-start">
          <div className="m-label" data-tone="accent">
            {state === "ready" && totals ? `${source} · ${totals.metas} metas · ${fmt(totals.coins)} Solana coins` : state === "error" ? "Offline · DexScreener" : state === "empty" ? `${source} · no metas moving` : "Reading the market"}
          </div>
          <h1 className="mt-6 text-[clamp(2.75rem,1.1rem+4.4vw,5.25rem)] leading-[0.93] font-medium tracking-[-0.035em] text-ink">Every narrative starts as a murmur.</h1>
          <p className="mt-6 max-w-[30rem] text-[1.0625rem] leading-relaxed text-soft min-[900px]:text-lg">
            The Solana meme market as one live flock. Every bright bird is a coin; the flock around it is its money.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#board" className="m-btn" data-variant="primary" data-primary>
              Open the board
            </a>
            <a href="#coin" className="m-btn">
              {ticker}
            </a>
          </div>
          <Readout innerRef={readoutRef} meta={shown} state={state} board={board} pinned={pinned} hovering={!!hover} retry={retry} unpin={() => setPinned(null)} unit={unit} />
        </div>
      </div>

      <div className="sr-only">
        <h2>The flocks right now</h2>
        <ul>
          {board?.metas.map((m) => (
            <li key={m.slug}>
              {m.name}: {m.coins} Solana coins, market cap {usd(m.marketCap)}, {pct(m.change.h1)} in the last hour
              {m.slug === board.lit ? ", up most this hour" : ""}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Readout({
  innerRef,
  meta,
  state,
  board,
  pinned,
  hovering,
  retry,
  unpin,
  unit,
}: {
  innerRef: React.RefObject<HTMLDivElement | null>;
  meta: Meta | null;
  state: MetasState;
  board: MetaBoard | null;
  pinned: string | null;
  hovering: boolean;
  retry: () => void;
  unpin: () => void;
  unit: number | null;
}) {
  const read = useRead(state === "ready" ? meta : null, hovering ? 220 : 0);
  const isLit = !!meta && meta.slug === board?.lit;
  const label = !meta ? "The flock" : meta.isNew ? "New, at the edge" : isLit && !pinned && !hovering ? "Up most this hour" : pinned === meta.slug ? "Pinned" : "In focus";
  const waiting = state === "loading" || state === "slow";

  if (state !== "ready" || !meta) {
    return (
      <div ref={innerRef} className="m-readout" data-state={state} data-shown="false" aria-live="polite">
        <p className="m-read-state">{state === "error" ? "Offline" : state === "empty" ? "Quiet" : "Reading"}</p>
        <p className="mt-2 text-[1.0625rem] leading-snug text-ink">
          {state === "error" ? "Couldn't reach DexScreener." : state === "empty" ? "No Solana metas are moving." : state === "slow" ? "Still reading. DexScreener is slow." : "Reading the market…"}
        </p>
        <div data-cell="read" className="mt-3">
          {state === "error" ? (
            <button type="button" className="m-btn" data-size="sm" onClick={retry}>
              Try again
            </button>
          ) : (
            <p className="text-sm text-quiet">{state === "empty" ? "The field checks again every minute." : waiting ? "One flock for now: the whole market." : ""}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={innerRef} className="m-readout" data-state="ready" data-meta={meta.slug} data-shown="false" data-hot={isLit || (meta.change.h1 ?? 0) > 0}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-read-state" data-tone={isLit ? "accent" : undefined}>
            {label}
          </p>
          <p className="mt-2 flex items-baseline gap-2.5">
            <span className="truncate text-[1.25rem] leading-tight tracking-[-0.015em] text-ink">{meta.name}</span>
            <span className={`m-mono text-[0.9375rem] ${tone(meta.change.h1)}`}>{pct(meta.change.h1)}</span>
            <span className="m-mono text-[0.75rem] text-quiet">1 h</span>
          </p>
        </div>
        {pinned === meta.slug && (
          <button type="button" onClick={unpin} className="-mt-2 -mr-3 grid size-11 shrink-0 place-items-center text-quiet hover:text-ink" aria-label="Let go of this flock">
            <span aria-hidden="true" className="m-q-icon rotate-45" />
          </button>
        )}
      </div>
      <p className="m-read-facts mt-2">
        {usd(meta.marketCap)} · {meta.coins} coins · {usd(meta.volume24h)} traded in 24 h
        {unit != null && unit < 1e11 && <span className="text-quiet"> · a speck per ${unit >= 1000 ? `${unit / 1000}K` : unit}</span>}
      </p>
      <div data-cell="read" aria-live="polite" className="mt-2.5 border-t border-line pt-2.5">
        <p className="text-[0.9375rem] leading-snug text-soft min-h-[2.6em]">{read.status === "done" || read.status === "failed" ? read.text : <span className="m-skel mt-1.5 w-4/5" />}</p>
      </div>
    </div>
  );
}
