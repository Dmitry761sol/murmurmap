import { useEffect, useRef, useState } from "react";
import { specksOf, speckUnit } from "./field/layout";
import { Mark, MARK } from "./mark";
import MARKS from "./logo/marks.json";
import { approach, body3, clamp01, ease, guard, hash, rng, useCanvas, type Hawk } from "./flock";
import type { MetaBoard } from "./types";

// The page's last beat: the whole board lands as the mark. The same points as the field (every coin on the board,
// and its trading as specks, one per `unit` USD of 24 h volume) fly in as one loose murmuration when the footer comes
// into view and settle into the Wing, lit from above as the PFP is (hot lilac along the top edge of each wing,
// violet, then indigo underneath). The pointer is a hawk: the mark scatters around it and closes again. Under reduced
// motion: the mark, still. Before data: the mark as drawn (SVG).

const BOX = { x0: 2, x1: 98, y0: 31, y1: 84 };
const PATH = MARKS[MARK].parts[0].d;
const HOT = [246, 214, 255];
const VIOLET = [164, 139, 255];
const DEEP = [52, 38, 140];
const BUCKETS = 6;
const mix = (a: number[], b: number[], f: number) => a.map((x, i) => x + (b[i] - x) * f);
// bucket 0: the top edge (hot), to the last: deep underneath
const COLS = Array.from({ length: BUCKETS }, (_, i) => {
  const f = i / (BUCKETS - 1);
  const c = f < 0.35 ? mix(HOT, VIOLET, f / 0.35) : mix(VIOLET, DEEP, (f - 0.35) / 0.65);
  return `rgb(${c.map(Math.round).join(",")})`;
});

interface Pt {
  /** home in mark units (0..100) */
  mx: number;
  my: number;
  /** 0 at the top edge of the wing, 1 deep underneath */
  under: number;
  /** body coords for the loose flock it flies in from */
  u: number;
  v: number;
  w: number;
  sd: number;
  coin: boolean;
  d: number;
}

function sample(board: MetaBoard | null): Pt[] {
  {
    if (!board?.metas.length || typeof document === "undefined") return [];
    const unit = speckUnit(board.metas, 16000, 16000);
    const coins = board.metas.reduce((n, m) => n + Math.min(64, m.caps.length), 0);
    const specks = board.metas.reduce((n, m) => n + specksOf(m, unit), 0);
    const n = coins + specks;
    const c = document.createElement("canvas").getContext("2d");
    if (!c) return [];
    const path = new Path2D(PATH);
    const inside = (x: number, y: number) => c.isPointInPath(path, x, y);
    const rand = rng(hash(board.at) ^ 0x3a7);
    const out: Pt[] = [];
    let guard = 0;
    while (out.length < n && guard++ < n * 40) {
      const x = BOX.x0 + rand() * (BOX.x1 - BOX.x0);
      const y = BOX.y0 + rand() * (BOX.y1 - BOX.y0);
      if (!inside(x, y)) continue;
      // how far below the wing's top edge: step up until outside
      let up = 0;
      while (up < 14 && inside(x, y - up - 1)) up += 1;
      // the PFP's light: birds crowd the lit crest of each wing, thinner underneath
      if (rand() > 1 - 0.72 * clamp01(up / 13)) continue;
      const k = out.length;
      const g = () => Math.sqrt(-2 * Math.log(Math.max(1e-6, rand()))) * Math.cos(2 * Math.PI * rand());
      out.push({ mx: x, my: y, under: clamp01(up / 13), u: Math.max(-1, Math.min(1, g() * 0.45)), v: rand() * 1.6 - 0.8, w: g() * 0.08, sd: rand(), coin: k < coins, d: 0 });
    }
    // coins: a few bright points spread through the mark (the biggest first), sized like the field's
    for (let i = 0; i < Math.min(coins, out.length); i++) out[i].d = 1.4 + 1.6 * Math.pow(rand(), 3);
    return out;
  }
}

export function FlockMark({ board, className }: { board: MetaBoard | null; className?: string }) {
  // sampled in the browser after mount (the server and the first paint show the drawn mark)
  const [pts, setPts] = useState<Pt[]>([]);
  const [near, setNear] = useState(false);

  const land = useRef({ q: 0, seen: false });
  const hawk = useRef<Hawk>({ x: -999, y: -999, r: 54, k: 0 });
  const hawkTgt = useRef(0);
  const bins = useRef(Array.from({ length: BUCKETS }, () => ({ xs: [] as number[], n: 0 })));
  const P = useRef(new Float64Array(3));

  const { ref, canvasRef, active } = useCanvas<HTMLDivElement>(({ ctx, w, h, t, dt, calm, stride }) => {
    if (!pts.length) return;
    const L = land.current;
    if (calm) L.q = 1;
    else if (L.seen) L.q = Math.min(1, L.q + dt / 3.2);
    const H = hawk.current;
    H.k = approach(H.k, hawkTgt.current, dt, 0.25, calm);
    // the mark's box, centred
    const scale = Math.min((w - 8) / (BOX.x1 - BOX.x0), (h - 8) / (BOX.y1 - BOX.y0));
    const ox = w / 2 - ((BOX.x0 + BOX.x1) / 2) * scale;
    const oy = h / 2 - ((BOX.y0 + BOX.y1) / 2) * scale;
    const R = Math.min(w, h) * 0.42;
    for (const b of bins.current) b.n = 0;
    const coinsXY: number[] = [];
    const p = P.current;
    for (let pi = 0; pi < pts.length; pi += pts[pi]?.coin ? 1 : stride) {
      const pt = pts[pi];
      // each point lands on its own beat
      const e = ease((L.q - pt.sd * 0.35) / 0.65);
      // home: the mark, with a small flow along the wing (birds in a sheet never stand still)
      const flow = calm ? 0 : Math.sin(t * 0.8 + pt.sd * 30) * 0.5;
      const hx = ox + (pt.mx + flow * Math.sign(pt.mx - 50)) * scale;
      const hy = oy + (pt.my + (calm ? 0 : Math.cos(t * 0.7 + pt.sd * 20) * 0.35)) * scale;
      let x = hx;
      let y = hy;
      // landed: a short flow line along the wing's arch (each wing arches round a centre low on its side)
      const ax = pt.mx < 50 ? 26 : 74;
      const tx = -(pt.my - 72) * Math.sign(pt.mx - 50 || 1);
      const ty = (pt.mx - ax) * Math.sign(pt.mx - 50 || 1);
      const tl = Math.hypot(tx, ty) || 1;
      let px = hx - (tx / tl) * 2.6;
      let py = hy - (ty / tl) * 2.6;
      if (e < 1) {
        body3(pt.u, pt.v, pt.w, pt.sd, 2.1, t * 0.9, p);
        const k = 4.2 / (4.2 + p[2]);
        const fx = w * 0.5 + p[0] * R * k;
        const fy = h * 0.5 + p[1] * R * k * 0.8;
        x = fx + (hx - fx) * e;
        y = fy + (hy - fy) * e;
        body3(pt.u, pt.v, pt.w, pt.sd, 2.1, (t - 0.3) * 0.9, p);
        const k0 = 4.2 / (4.2 + p[2]);
        const gx = w * 0.5 + p[0] * R * k0;
        const gy = h * 0.5 + p[1] * R * k0 * 0.8;
        const e0 = ease((L.q - 0.06 - pt.sd * 0.35) / 0.65);
        px = gx + (hx - gx) * e0;
        py = gy + (hy - gy) * e0;
      }
      if (H.k > 0.01) {
        for (const pair of [0, 1]) {
          const ax = pair ? px : x;
          const ay = pair ? py : y;
          const dx = ax - H.x;
          const dy = ay - H.y;
          const d = Math.hypot(dx, dy) || 0.001;
          const f = H.k * H.r * Math.exp(-(d * d) / (H.r * H.r));
          if (pair) {
            px = ax + (dx / d) * f * 0.85;
            py = ay + (dy / d) * f * 0.85;
          } else {
            x = ax + (dx / d) * f;
            y = ay + (dy / d) * f;
          }
        }
      }
      ;[px, py] = guard(x, y, px, py, e < 1 ? 5 : 3);
      if (pt.coin) coinsXY.push(x, y, pt.d);
      const b = bins.current[Math.min(BUCKETS - 1, Math.floor(pt.under * BUCKETS))];
      b.xs[b.n++] = px;
      b.xs[b.n++] = py;
      b.xs[b.n++] = x;
      b.xs[b.n++] = y;
    }
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    bins.current.forEach((b, i) => {
      if (!b.n) return;
      ctx.strokeStyle = COLS[i];
      ctx.lineWidth = 1.4 - i * 0.08;
      ctx.globalAlpha = Math.min(1, (0.9 - i * 0.1) * Math.sqrt(stride));
      ctx.beginPath();
      for (let j = 0; j < b.n; j += 4) {
        ctx.moveTo(b.xs[j], b.xs[j + 1]);
        ctx.lineTo(b.xs[j + 2], b.xs[j + 3]);
      }
      ctx.stroke();
    });
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#fbf4ff";
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (let j = 0; j < coinsXY.length; j += 3) {
      ctx.moveTo(coinsXY[j] + coinsXY[j + 2] / 2, coinsXY[j + 1]);
      ctx.arc(coinsXY[j], coinsXY[j + 1], coinsXY[j + 2] / 2, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  // sampled once the footer is near (not at page load); the flock flies in the first time it is on screen
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, near]);
  useEffect(() => {
    if (near) setPts(sample(board));
  }, [board, near]);
  useEffect(() => {
    if (active && pts.length) land.current.seen = true;
  }, [active, pts.length]);

  return (
    <div
      ref={ref}
      className={`relative ${className ?? ""}`}
      data-flock-mark
      onPointerMove={(ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        hawk.current.x = ev.clientX - r.left;
        hawk.current.y = ev.clientY - r.top;
        hawkTgt.current = ev.pointerType === "mouse" || ev.buttons > 0 ? 1 : 0;
      }}
      onPointerLeave={() => (hawkTgt.current = 0)}
      onPointerUp={(ev) => ev.pointerType !== "mouse" && (hawkTgt.current = 0)}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      {!pts.length && <Mark size={120} ink="#a48bff" className="absolute inset-0 m-auto" />}
      {pts.length > 0 && <span className="sr-only">The Murmur Map mark, drawn by every coin on the board and its trading.</span>}
    </div>
  );
}
