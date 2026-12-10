import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { project } from "@/project";
import { Mark } from "@/murmur/mark";
import { rng, sheetBirds, sheetPoints, type Cam, type V3 } from "./flight";
import { Film, hexRGB, ramp, shoot, type Lens, type Lum } from "./light";
import { Frame, MONO } from "./frame";

// Post 2 of 2, the disclosure (1200×675): "Tap a flock. It opens." Post 1 sees the market from far off, white, a
// ribbon seen from the side; this is close up, lit, and face on. One flock, x402, sweeps through the frame in post 1's
// language (a twisted ribbon of points, flight.ts), from right past the lens at the lower left, out of focus, to the
// far upper right; where it faces you, at the tap, it opens the way a real murmuration opens when something dives into
// it (a flash expansion): the birds burst outward, pile up into a hot wave front and leave a clear hollow. In the
// hollow hang the flock's 12 Solana coins, their area by market cap; the biggest, PAYAI, carries its ticker. The rest
// of the market is one far flock, dim. The headline is split by the opening ("Tap a flock." | "It opens."), and the
// reading opens under "It opens.". Light is added up on a film (light.ts): depth of field, a hot core, tight bloom.
// Data: src/server/data/metas.snapshot.json (DexScreener, 31 Oct 2026 12:20 UTC): x402's 12 Solana coins, $18.6M
// together, +0.6% in 1 h (the same reading the site showed at 23:17 UTC on 1 Nov). The image carries no date.

const W = 1200;
const H = 675;

export interface OpenLook {
  /** where the opening sits on screen */
  tap: { x: number; y: number };
  /** the hot colour at the wave front */
  hot: string;
  layout: "split" | "under";
  /** x402's spine, as screen points at depth; the fourth is the tap */
  path: [number, number, number][];
}

export const OPEN_DEFAULT: OpenLook = {
  tap: { x: 600, y: 318 },
  hot: "#ff5ad6",
  layout: "split",
  path: [
    [-60, 760, 4.4],
    [170, 600, 6.4],
    [400, 430, 8.6],
    [600, 318, 10],
    [780, 200, 12],
    [940, 130, 15],
    [1090, 110, 19],
    [1230, 150, 24],
  ],
};

// x402's Solana coins by market cap, from the same board as the numbers
export const CAPS: [string, number][] = [
  ["PAYAI", 6801644],
  ["CODEC", 5832868],
  ["dreams", 2766875],
  ["ZAUTH", 1507332],
  ["BREW", 478366],
  ["XONA", 420902],
  ["OPUS", 306520],
  ["DEXTER", 290418],
  ["WURK", 90515],
  ["M32", 80399],
  ["SYRA", 53847],
  ["DNET", 13959],
];

type P3 = [number, number, number];
const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];

export function openScene(look: OpenLook) {
  const lens: Lens = { f: 900, cx: 600, cy: 337, focus: 10, aperture: 0.09 };
  const cam: Cam = { f: lens.f, cx: lens.cx, cy: lens.cy };
  const rand = rng(4021);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
  const lums: Lum[] = [];
  const P0: P3 = [((look.tap.x - lens.cx) * lens.focus) / lens.f, ((lens.cy - look.tap.y) * lens.focus) / lens.f, lens.focus];

  const INDIGO = hexRGB("#5a46f0");
  const DEEP = hexRGB("#2a2190");
  const VIOLET = hexRGB("#a48bff");
  const HOT = hexRGB(look.hot);
  const WHITE = hexRGB("#fff4fb");
  const GREY = hexRGB("#b4b4b4");

  const at = (x: number, y: number, z: number): V3 => [((x - cam.cx) * z) / cam.f, ((cam.cy - y) * z) / cam.f, z];
  // the rest of the market, far back and dimmed as the site dims it when one flock is pinned: post 1's far flock, the
  // same shape, low on the right
  const farBirds = sheetBirds(
    {
      path: [at(905, 548, 26), at(985, 520, 27), at(1065, 540, 28)],
      width: 1.25,
      twist: [1.1, 2.3],
      thick: 0.3,
      curl: 0.6,
      n: 1500,
      seed: 23,
      speed: 0.05,
      size: 15,
      color: "#b4b4b4",
      alpha: 0.8,
      bands: [2, 0.4],
    },
    cam,
  );
  // kept crisp, as in post 1: small and far, not a smudge
  for (const b of farBirds) lums.push({ x: b.x, y: b.y, tx: b.px, ty: b.py, sa: 0.3, r: b.d / 2, c: GREY, e: b.a * 0.6 });
  // dust through the sky
  for (let i = 0; i < 260; i++) {
    const x = rand() * W;
    const y = rand() * H;
    lums.push({ x, y, tx: x - 4 - rand() * 4, ty: y + 1, sa: 0.25, r: 0.45 + rand() * 0.3, c: GREY, e: 0.25 + rand() * 0.25 });
  }

  // x402: post 1's ribbon, but near: it sweeps in past the camera from the lower left, turns its face to you at the
  // tap, folds edge-on to either side, and arcs away to the right into the distance
  const sTap = 3 / 7;
  // a turn of 4.8 rad: face-on at the tap, edge-on folds well to either side (the near one soft, out of focus)
  const turn = 4.8;
  const pts = sheetPoints({
    path: look.path.map(([x, y, z]) => at(x, y, z)),
    width: 1.95,
    twist: [-turn * sTap, turn * (1 - sTap)],
    thick: 0.12,
    curl: 0.4,
    ripple: [4, 0.14],
    n: 42000,
    seed: 402,
    speed: 0.008,
    spin: 0.01,
    size: 1,
    color: "#ffffff",
    bands: [7, 0.55],
    lobes: [3, 0.16, 1.1],
    taper: [0.25, 0.2],
    loose: 0.03,
  });
  const Rin = 1.12;
  const Rx = 2.6;
  // the burst opens a round hole through the ribbon's face: points are pushed out across the picture plane and pile
  // up in a wave front at the hole's edge
  const burst = (p: P3): { p: P3; heat: number; out: [number, number] } => {
    const dx = p[0] - P0[0];
    const dy = p[1] - P0[1];
    const r = Math.hypot(dx, dy);
    const th = Math.atan2(dy, dx);
    // no flock opens in a perfect circle
    const rin = Rin * (1 + 0.11 * Math.sin(3 * th + 1.1) + 0.07 * Math.sin(5 * th + 2.3) + 0.04 * Math.sin(8 * th + 0.4));
    if (r >= Rx || Math.abs(p[2] - P0[2]) > 1.6) return { p, heat: 0, out: [0, 0] };
    const nr = rin + (Rx - rin) * Math.pow(r / Rx, 2.0);
    const k = nr / Math.max(1e-6, r);
    const front = Math.exp(-Math.pow((nr - rin) / 0.24, 2));
    // the front bows toward you a little, as the burst throws birds out and forward
    return { p: [P0[0] + dx * k, P0[1] + dy * k, p[2] - 0.35 * front], heat: front, out: [Math.cos(th) * front, Math.sin(th) * front] };
  };
  for (const pt of pts) {
    const now = burst(pt.p);
    const p = now.p;
    // a moment ago: back along the ribbon, and nearer the tap where the burst is pushing it out
    const was: P3 = [p[0] - (pt.p[0] - pt.q[0]) - 0.035 * now.out[0], p[1] - (pt.p[1] - pt.q[1]) - 0.035 * now.out[1], p[2] - (pt.p[2] - pt.q[2])];
    const z = p[2];
    const near = Math.max(0, Math.min(1, (8.4 - z) / 3.6));
    const deep = Math.max(0, Math.min(1, (z - 11) / 9));
    const heat = now.heat;
    // deep and cool away from the opening, violet nearer, hot at its edge
    const glow = Math.exp(-Math.pow(Math.hypot(p[0] - P0[0], p[1] - P0[1]) / 2.6, 2));
    const t = Math.min(1, Math.max(0, 0.45 - glow * 0.5 + deep * 0.55 + near * 0.3 + (pt.j - 0.5) * 0.22));
    let c = ramp([HOT, VIOLET, INDIGO, DEEP], t);
    if (heat > 0.02) c = ramp([c, HOT, HOT, WHITE], Math.min(1, heat * (0.6 + 0.45 * pt.j)));
    const big = pt.r < 0.03 ? 2.0 : pt.r < 0.16 ? 1.4 : 1;
    const P = shoot(lens, p);
    const Q = shoot(lens, was);
    if (P.x < -100 || P.x > W + 100 || P.y < -100 || P.y > H + 100) continue;
    const rr = (7.6 * big * (0.8 + 0.4 * pt.j)) / z;
    lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.32 - 0.12 * heat, r: rr, c, e: (0.55 + 0.8 * glow) * (1 - near * 0.45) + heat * 1.1, blur: P.blur });
  }
  // a few birds still inside, the last to leave
  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2;
    const rr = Rin * Math.pow(rand(), 0.35) * 0.95;
    const p: P3 = [P0[0] + Math.cos(a) * rr, P0[1] + Math.sin(a) * rr, P0[2] + gauss() * 0.3];
    const P = shoot(lens, p);
    const Q = shoot(lens, [p[0] - Math.cos(a) * 0.1, p[1] - Math.sin(a) * 0.1, p[2]]);
    lums.push({ x: P.x, y: P.y, tx: Q.x, ty: Q.y, sa: 0.12, r: 0.9, c: ramp([HOT, VIOLET], rand()), e: 0.8, blur: P.blur });
  }
  // the burst that flies at the camera: out of focus, big and soft
  for (let i = 0; i < 70; i++) {
    const a = rand() * Math.PI * 2;
    const out = 0.8 + 0.4 * rand();
    const dir: P3 = [Math.cos(a) * out * 1.25, Math.sin(a) * out * 0.75, -1];
    const s = 3 + rand() * 6.8;
    const p = add(P0, scale(dir, s));
    const P = shoot(lens, p);
    if (P.x < -100 || P.x > W + 100 || P.y < -100 || P.y > H + 100) continue;
    const c = ramp([HOT, VIOLET, INDIGO], rand());
    lums.push({ x: P.x, y: P.y, r: 10 / p[2], c, e: 1.8, blur: P.blur });
  }

  // the 12 coins, revealed in the hollow and drifting toward you, sized by market cap
  const coins: { name: string; x: number; y: number; r: number }[] = [];
  // where each hangs: screen offset from the tap (px) and depth
  const spots: [number, number, number][] = [
    [-54, 50, 9.4],
    [40, -34, 9.5],
    [-30, -50, 9.7],
    [58, 18, 9.8],
    [-66, -6, 9.9],
    [40, 58, 9.8],
    [-8, -72, 10],
    [72, -16, 10],
    [-76, 24, 10],
    [-14, 86, 10],
    [26, -74, 10],
    [-52, -30, 10],
  ];
  CAPS.forEach(([name, cap], k) => {
    // area by market cap
    const f = Math.sqrt(cap / CAPS[0][1]);
    const [dx, dy, z] = spots[k];
    const p: P3 = [((look.tap.x + dx - lens.cx) * z) / lens.f, ((lens.cy - look.tap.y - dy) * z) / lens.f, z];
    const P = shoot(lens, p);
    const r = (1.5 + 10 * f) * (lens.focus / z);
    lums.push({ x: P.x, y: P.y, r, c: hexRGB("#f6f2ff"), e: 1.6 + f * 1.6, blur: P.blur });
    coins.push({ name, x: P.x, y: P.y, r });
  });
  return { lums, coins, tap: look.tap };
}

export function PostOpen({ look = OPEN_DEFAULT }: { look?: OpenLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scene = useMemo(() => openScene(look), [look]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const film = new Film(W, H, 2);
    for (const l of scene.lums) film.add(l);
    film.bloom(0.9, [
      { sigma: 2.5, strength: 0.7 },
      { sigma: 12, strength: 0.22 },
    ]);
    film.develop(el, { exposure: 1, seed: 7 });
  }, [scene]);
  const lead = scene.coins[0];
  const { tap } = scene;
  return (
    <Frame w={W} h={H}>
      <canvas ref={ref} style={{ position: "absolute", inset: 0, width: W, height: H }} />
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: W, height: H }}>
        <circle cx={tap.x} cy={tap.y} r={15} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={1.3} />
        {/* the tap's ripple, already on its way out */}
        <circle cx={tap.x} cy={tap.y} r={31} fill="none" stroke="#ffffff" strokeOpacity={0.3} strokeWidth={1} />
        <circle cx={tap.x} cy={tap.y} r={2.6} fill="#ffffff" />
      </svg>
      <div style={{ position: "absolute", left: lead.x + lead.r + 9, top: lead.y - 9, fontFamily: MONO, fontSize: 18, lineHeight: 1, color: "#ebebeb", whiteSpace: "nowrap" }}>{lead.name}</div>
      <div style={{ position: "absolute", left: 64, top: 60, display: "flex", alignItems: "center", gap: 14 }}>
        <Mark size={40} ink="#ebebeb" />
        <span style={{ fontSize: 20, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      {look.layout === "split" && (
        <>
          <div style={{ position: "absolute", left: 64, top: tap.y - 34, fontSize: 64, lineHeight: 1, letterSpacing: "-0.035em", fontWeight: 500, whiteSpace: "nowrap" }}>Tap a flock.</div>
          <div style={{ position: "absolute", right: 64, top: tap.y - 34, fontSize: 64, lineHeight: 1, letterSpacing: "-0.035em", fontWeight: 500, whiteSpace: "nowrap", textAlign: "right" }}>
            It opens.
            <Reading style={{ marginTop: 22 }} />
          </div>
        </>
      )}
      {look.layout === "under" && (
        <>
          <Reading style={{ position: "absolute", left: 0, right: 0, bottom: 150, textAlign: "center" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 62, textAlign: "center", fontSize: 66, lineHeight: 1, letterSpacing: "-0.035em", fontWeight: 500, whiteSpace: "nowrap" }}>Tap a flock. It opens.</div>
        </>
      )}
    </Frame>
  );
}

/** the site's reading for x402, cut to the name and two numbers */
function Reading({ style }: { style?: CSSProperties }) {
  return (
    <div style={{ fontFamily: MONO, fontSize: 18, lineHeight: 1, letterSpacing: 0, color: "#ebebeb", whiteSpace: "nowrap", ...style }}>
      x402 <span style={{ marginLeft: 12 }}>$18.6M</span> <span style={{ color: "#7fd6a2", marginLeft: 6 }}>+0.6%</span> <span style={{ color: "#a8a8a8" }}>1 h</span>
    </div>
  );
}

export default function Post() {
  return <PostOpen />;
}
