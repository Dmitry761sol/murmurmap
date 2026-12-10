import { useEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "@/kit";
import { ACCENT, INK, coinsOf, ease, shape, type Coin } from "./flock";
import type { Meta } from "./types";

// Birds on a wire: a meta's 24 h path (market cap 24 h, 6 h, 1 h and 5 m ago, then now) drawn as a wire, with the
// meta's coins perched along it, one point per coin, sized by market cap. When the row is hovered, focused or open,
// the coins lift off and gather into a small murmuration over "now"; let go and they land back on the wire. They
// land once when the board first scrolls in, and hop to the new wire when fresh numbers arrive. Nothing moves at
// rest: a frame loop runs only while birds are in the air or gathered.

interface Props {
  meta: Meta;
  maxCap: number;
  lit: boolean;
  gathered: boolean;
  /** "row": a small wire in the board's row; "big": the open row's wire, with room for the flock */
  size?: "row" | "big";
  className?: string;
}

const MARGIN = { row: { l: 3, r: 5, t: 15, b: 5 }, big: { l: 6, r: 10, t: 40, b: 14 } };

export function Wire({ meta, maxCap, lit, gathered, size = "row", className }: Props) {
  const calm = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const coins = useMemo<(Coin & { u: number })[]>(() => {
    const list = coinsOf(meta, maxCap);
    // spread along the wire in a shuffled order, so the big coins don't bunch at one end
    const order = list.map((c, i) => ({ i, k: c.r[3] })).sort((a, b) => a.k - b.k);
    return order.map(({ i }, j) => ({ ...list[i], u: (j + 0.5 + (list[i].r[2] - 0.5) * 0.5) / list.length }));
  }, [meta, maxCap]);
  const st = useRef({ g: 0, land: 0, landed: false, t: 0, raf: 0, last: 0, seen: false, from: null as number[] | null, hop: 1 });
  const want = useRef({ g: gathered ? 1 : 0 });
  want.current.g = gathered ? 1 : 0;
  const pathRef = useRef(meta.path);
  const calmRef = useRef(calm);
  calmRef.current = calm;
  const kickRef = useRef<() => void>(() => {});

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const S = st.current;
    const m = MARGIN[size];
    let ctx: CanvasRenderingContext2D | null = null;
    let w = 0;
    let h = 0;
    const fit = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.max(1, Math.round(w * dpr));
      c.height = Math.max(1, Math.round(h * dpr));
      ctx = c.getContext("2d");
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    // the wire's points in px for a path
    const wirePts = (path: number[]) => {
      const lo = Math.min(...path);
      const hi = Math.max(...path);
      const span = hi - lo || 1;
      return path.map((v, i) => [m.l + (i / (path.length - 1)) * (w - m.l - m.r), hi === lo ? (m.t + h - m.b) / 2 : m.t + (1 - (v - lo) / span) * (h - m.t - m.b)] as const);
    };
    const along = (pts: readonly (readonly [number, number])[], u: number): [number, number] => {
      const n = pts.length - 1;
      const x = Math.min(n - 1e-6, Math.max(0, u * n));
      const i = Math.floor(x);
      const f = x - i;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    };
    const draw = () => {
      if (!ctx || w < 2) return;
      ctx.clearRect(0, 0, w, h);
      const pts = wirePts(meta.path);
      const old = S.from ? wirePts(S.from) : pts;
      // the wire
      ctx.globalAlpha = lit ? 0.9 : 0.75;
      ctx.strokeStyle = lit ? ACCENT : "#5b5b5b";
      ctx.lineWidth = 1;
      ctx.lineJoin = "round";
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx!.lineTo(x, y) : ctx!.moveTo(x, y)));
      ctx.stroke();
      // now: a small ring at the wire's end
      const [ex, ey] = pts[pts.length - 1];
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(ex, ey, size === "big" ? 3.5 : 2.4, 0, Math.PI * 2);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // the birds
      const R = size === "big" ? Math.min(30, h * 0.3) : Math.min(14, h * 0.36);
      const gx = Math.min(w - R * 1.6, ex - R * 0.6);
      const gy = Math.max(R * 0.95, Math.min(ey - R * 1.2, h * 0.42));
      const sizeK = size === "big" ? 0.95 : 0.72;
      ctx.fillStyle = lit ? ACCENT : INK;
      for (const c of coins) {
        const d = Math.max(1.1, c.d * sizeK);
        // perched: on the wire (hopping from the old wire to the new one after a refresh)
        const [ax, ay] = along(old, c.u);
        const [bx, by] = along(pts, c.u);
        const hp = ease(S.hop * 1.6 - c.r[1] * 0.6);
        let x = ax + (bx - ax) * hp;
        let y = ay + (by - ay) * hp - Math.sin(hp * Math.PI) * 5 - d * 0.5 - 0.4;
        // landing: in from the left, the far end first
        const li = ease(S.land * 1.8 - (1 - c.u) * 0.2 - c.r[0] * 0.6);
        if (li < 1) {
          const sx = -8 - c.r[2] * 30;
          const sy = m.t * 0.4 + c.r[1] * (h * 0.4);
          x = sx + (x - sx) * li;
          y = sy + (y - sy) * li;
        }
        // gathered: the ones nearest "now" lift first
        const gi = ease(S.g * 1.7 - (1 - c.u) * 0.7);
        if (gi > 0) {
          const [ox, oy] = shape(c, R, 1.3 + c.slug.length, S.t);
          x += (gx + ox - x) * gi;
          y += (gy + oy - y) * gi;
        }
        ctx.globalAlpha = (lit ? 1 : 0.9) * (0.25 + 0.75 * li);
        ctx.beginPath();
        ctx.arc(x, y, d / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    const moving = () => Math.abs(S.g - want.current.g) > 0.002 || want.current.g > 0 || S.land < 1 || S.hop < 1;
    const loop = (now: number) => {
      const dt = Math.min(100, now - (S.last || now)) / 1000;
      S.last = now;
      S.t += dt;
      S.g += (want.current.g - S.g) * (1 - Math.exp(-dt / 0.28));
      if (S.seen) S.land = Math.min(1, S.land + dt / 1.1);
      S.hop = Math.min(1, S.hop + dt / 0.7);
      draw();
      if (moving() && !calmRef.current) S.raf = requestAnimationFrame(loop);
      else {
        S.raf = 0;
        S.last = 0;
      }
    };
    const kick = () => {
      if (calmRef.current) {
        S.g = want.current.g;
        S.land = 1;
        S.hop = 1;
        draw();
        return;
      }
      if (!S.raf) S.raf = requestAnimationFrame(loop);
    };
    kickRef.current = kick;
    fit();
    // land once, the first time the wire scrolls in
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !S.seen) {
          S.seen = true;
          kick();
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    if (S.landed) S.land = 1;
    else io.observe(c);
    draw();
    const ro = new ResizeObserver(() => {
      fit();
      draw();
    });
    ro.observe(c);
    return () => {
      io.disconnect();
      ro.disconnect();
      cancelAnimationFrame(S.raf);
      S.raf = 0;
      S.landed = S.land >= 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coins, lit, size]);

  useEffect(() => {
    if (calm) st.current.land = 1;
    kickRef.current();
  }, [calm, gathered]);
  // fresh numbers: hop from the old wire to the new one
  useEffect(() => {
    if (pathRef.current.join() !== meta.path.join()) {
      const S = st.current;
      S.from = pathRef.current;
      S.hop = 0;
      pathRef.current = meta.path;
      kickRef.current();
    }
  }, [meta.path]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" data-wire={meta.slug} />;
}
