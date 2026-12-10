import { useEffect, useRef } from "react";
import { project } from "@/project";
import { Mark } from "@/murmur/mark";
import { curve, drawBirds, hiCanvas, project as toScreen, rng, sheetBirds, type Bird, type Cam, type V3 } from "./flight";
import { Frame, MONO } from "./frame";

// Post 2 of 2, the disclosure (1200×675), in post 1's language (src/brand/flight.ts): what the site does, as a moment.
// The rest of the market hangs far back, dimmed the way the site dims it when one flock is pinned. One flock, x402,
// lit violet, arcs in from the distance as a dense ribbon that folds over itself; where the finger touches it, it
// opens: past the tap the ribbon turns its face to you and widens as it comes nearer, so its points come apart and
// grow, and you can see them one by one, the coins it is made of. Among the nearest are its 12 Solana coins sized by
// market cap; the biggest, PAYAI, carries its ticker. The name, the two numbers and the 12 caps are the board the site
// read (src/server/data/metas.snapshot.json, DexScreener, 31 Oct 2026 12:20 UTC; the site still showed the same
// $18.6M and +0.6% at 23:17 UTC on 1 Nov); the flocks' places are drawn. The image carries no date. Was post-tap
// until 2 Nov 2026 (builds/murmur/post-2-v1.png); now ./post-open.tsx is, and this renders at /brand/post-tap?v=v1.

const W = 1200;
const H = 675;
const cam: Cam = { f: 900, cx: 600, cy: 337 };
const VIOLET = "#a48bff";
const VIOLET_HI = "#c4b4ff";
const COIN = "#ddd4ff";
const UP = "#7fd6a2";

/** a point on screen at depth z, as world coordinates */
const at = (x: number, y: number, z: number): V3 => [((x - cam.cx) * z) / cam.f, ((cam.cy - y) * z) / cam.f, z];

// x402's spine: far at the left, arcing over to the tap, then down toward you and out of the frame
const SPINE: V3[] = [at(430, 225, 15), at(560, 145, 14), at(720, 120, 12.8), at(850, 175, 11.6), at(935, 300, 9.4), at(980, 450, 7.0), at(1005, 640, 5.4)];
const S_TAP = 0.5;
const TAP = (() => {
  const p = toScreen(cam, curve(SPINE, S_TAP));
  return { x: p.x, y: p.y };
})();

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** x402. Behind the finger it is a dense ribbon like post 1's that folds over itself; past the tap it turns its face
 *  to you and widens as it comes nearer, so its points come apart and grow: the coins it is made of. The streaks
 *  follow the turn. */
function lit(): Bird[] {
  const rand = rng(402);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
  const twistAt = (s: number) => TW[0] + (TW[1] - TW[0]) * s;
  const birds: Bird[] = sheetBirds(
    { path: SPINE, width: WIDTH, twist: TW, thick: 0.12, curl: 0.5, ripple: [3, 0.18], n: N_LIT, seed: 402, speed: 0.009, spin: 0.008, size: 13, color: VIOLET, bands: [5, 0.65], lobes: [2, 0.2, 0.9], taper: [0.15, 0.3], loose: 0.03, fog: 0.03, range: [0, S_TAP] },
    cam,
  );
  const mixv = (a: V3, b: V3, t: number): V3 => {
    const sg = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1;
    return norm([0, 1, 2].map((k) => a[k] * (1 - t) + sg * b[k] * t) as V3);
  };
  const pos = (s: number, v: number, w: number, open: number): V3 => {
    const e = 0.002;
    const T = norm(sub(curve(SPINE, Math.min(1, s + e)), curve(SPINE, Math.max(0, s - e))));
    const up: V3 = Math.abs(T[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
    const N0 = norm(cross(T, up));
    const B0 = cross(N0, T);
    const phi = twistAt(S_TAP);
    const Xc: V3 = [0, 1, 2].map((k) => Math.cos(phi) * B0[k] + Math.sin(phi) * N0[k]) as V3;
    const X = mixv(Xc, norm(cross(T, [0, 0, 1])), 0.8 * open);
    const Y = norm(cross(X, T));
    const c = curve(SPINE, s);
    // the open end rounds off like any flock's
    const u = (s - S_TAP) / (1 - S_TAP);
    const env = Math.pow(Math.max(0, Math.sin(Math.PI * (0.5 + 0.5 * u))), 0.45) * (0.5 + 0.5 * smooth(0, 0.4, u));
    const wd = WIDTH * env * (1 + OPEN_W * open) * (1 + 0.12 * Math.sin(s * 17 + 0.4));
    // a sail's cup toward you, and the cloth's thickness
    const off = w * 0.08 * wd + 0.5 * (v * v - 0.33) * wd;
    return [0, 1, 2].map((k) => c[k] + X[k] * v * wd + Y[k] * off) as V3;
  };
  for (let i = 0; i < N_OPEN; i++) {
    const s = S_TAP + (0.995 - S_TAP) * Math.pow(rand(), 0.9);
    const open = smooth(S_TAP, S_TAP + 0.32, s);
    // bands across the sheet: evenly spaced on it, so they spread apart as it comes nearer
    if (rand() > 0.14 + 0.86 * Math.pow(0.5 + 0.5 * Math.sin((s - S_TAP) * 40 + 0.2), 3)) continue;
    let v = rand() * 2 - 1;
    v = Math.sign(v) * Math.pow(Math.abs(v), 0.8);
    v *= 1 + 0.12 * Math.sin(s * 23 + (v > 0 ? 0.7 : 2.9));
    if (rand() < 0.025) v = Math.sign(v) * (1 + Math.abs(gauss()) * 0.25);
    const w = gauss() * 0.6;
    const p = pos(s, v, w, open);
    // a moment ago: further back along the spine and less turned toward you
    const q = pos(Math.max(S_TAP, s - 0.008 * (0.65 + 0.7 * rand())), v * (1 - 0.14 * open), w, open * 0.86);
    if (p[2] < 2 || q[2] < 2) continue;
    const P = toScreen(cam, p);
    let Q = toScreen(cam, q);
    const r = rand();
    const big = r < 0.025 ? 2.4 : r < 0.13 ? 1.6 : 1;
    const d = 15 * (P.k / cam.f) * big * (0.75 + 0.5 * rand());
    const len = Math.hypot(P.x - Q.x, P.y - Q.y);
    const maxLen = 4 + d * 3;
    if (len > maxLen) Q = { ...Q, x: P.x + ((Q.x - P.x) * maxLen) / len, y: P.y + ((Q.y - P.y) * maxLen) / len };
    birds.push({ x: P.x, y: P.y, px: Q.x, py: Q.y, z: p[2], d, a: 1, color: rand() < 0.12 + 0.4 * open ? VIOLET_HI : VIOLET, sa: 0.34 });
  }
  // the meta's 12 Solana coins from the same board, sized by market cap, among the nearest points
  CAPS.forEach(([name, cap], k) => {
    const [cs, cv] = COIN_AT[k];
    const open = smooth(S_TAP, S_TAP + 0.32, cs);
    const p = pos(cs, cv, 0, open);
    const q = pos(cs - 0.006, cv * (1 - 0.14 * open), 0, open * 0.86);
    const P = toScreen(cam, p);
    let Q = toScreen(cam, q);
    const f = Math.min(1, Math.max(0, Math.log10(cap / 1e4) / Math.log10(CAPS[0][1] / 1e4)));
    const d = (4 + 11 * f) * Math.min(1.3, 6 / p[2]);
    const len = Math.hypot(P.x - Q.x, P.y - Q.y);
    const maxLen = 6 + d * 2.2;
    if (len > maxLen) Q = { ...Q, x: P.x + ((Q.x - P.x) * maxLen) / len, y: P.y + ((Q.y - P.y) * maxLen) / len };
    birds.push({ x: P.x, y: P.y, px: Q.x, py: Q.y, z: p[2] - 0.01, d, a: 1, color: COIN, sa: 0.4 });
    if (k === 0) LEAD.push({ name, x: P.x, y: P.y, d });
  });
  return birds;
}
// x402's Solana coins by market cap, from the same board as the numbers
const CAPS: [string, number][] = [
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
// where each sits on the open sheet (spine position, across)
const COIN_AT: [number, number][] = [
  [0.86, -0.55],
  [0.74, 0.35],
  [0.93, 0.2],
  [0.68, -0.7],
  [0.8, 0.75],
  [0.9, -0.15],
  [0.64, 0.05],
  [0.77, -0.25],
  [0.96, -0.6],
  [0.7, 0.62],
  [0.84, 0.48],
  [0.6, -0.38],
];
const LEAD: { name: string; x: number; y: number; d: number }[] = [];
const N_LIT = 16000;
const N_OPEN = 8500;
const WIDTH = 1.5;
const TW: [number, number] = [0.2, 6.0];
const OPEN_W = 1.0;

function scene(): Bird[] {
  const birds: Bird[] = [];
  const rand = rng(52);
  // dust: loose points through the whole sky
  for (let i = 0; i < 220; i++) {
    const x = 30 + rand() * (W - 60);
    const y = 20 + rand() * (H - 40);
    const dx = 3 + rand() * 6;
    birds.push({ x, y, px: x + dx, py: y + dx * 0.3, z: 40, d: 1 + rand() * 0.6, a: 0.22 + rand() * 0.22, color: "#9a9a9a" });
  }
  // the rest of the market, far back and dimmed
  const far = (path: V3[], width: number, n: number, seed: number, twist: [number, number], alpha: number) =>
    sheetBirds({ path, width, twist, thick: 0.3, curl: 0.6, n, seed, speed: 0.05, size: 15, color: "#b4b4b4", bands: [2, 0.4], alpha }, cam);
  birds.push(...far([at(118, 352, 30), at(178, 296, 30), at(262, 270, 31), at(338, 292, 32)], 0.75, 1700, 47, [0.25, 2.95], 0.42));
  birds.push(...lit());
  return birds;
}

const S = scene();

export default function PostReveal() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = hiCanvas(el, W, H);
    drawBirds(ctx, S, { streak: 0.32 });
  }, []);
  return (
    <Frame w={W} h={H}>
      <canvas ref={ref} style={{ position: "absolute", inset: 0, width: W, height: H }} />
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: W, height: H }}>
        {/* the finger: a hairline ring and a point */}
        <circle cx={TAP.x} cy={TAP.y} r={15} fill="none" stroke="#ffffff" strokeOpacity={0.85} strokeWidth={1.4} />
        <circle cx={TAP.x} cy={TAP.y} r={3} fill="#ffffff" />
        <polyline points={`${TAP.x - 10},${TAP.y + 12} ${TAP.x - 62},${TAP.y + 112}`} fill="none" stroke="#ebebeb" strokeOpacity={0.6} strokeWidth={1} />
        {/* the reading's leader */}
      </svg>
      {/* the reading: the meta and two of its numbers */}
      <div style={{ position: "absolute", right: W - (TAP.x - 74), top: TAP.y + 104, textAlign: "right" }}>
        <div style={{ fontSize: 34, lineHeight: 1, letterSpacing: "-0.02em", fontWeight: 500, color: "#ebebeb" }}>x402</div>
        <div style={{ marginTop: 10, fontFamily: MONO, fontSize: 19, lineHeight: 1, color: "#ebebeb", whiteSpace: "nowrap" }}>
          $18.6M <span style={{ color: UP, marginLeft: 8 }}>+0.6%</span> <span style={{ color: "#a8a8a8" }}>1 h</span>
        </div>
      </div>

      {LEAD.map((c) => (
        <div key={c.name} style={{ position: "absolute", left: c.x + c.d / 2 + 10, top: c.y - 9, fontFamily: MONO, fontSize: 19, lineHeight: 1, color: "#ebebeb", whiteSpace: "nowrap" }}>
          {c.name}
        </div>
      ))}

      <div style={{ position: "absolute", left: 64, top: 60, display: "flex", alignItems: "center", gap: 14 }}>
        <Mark size={40} ink="#ebebeb" />
        <span style={{ fontSize: 20, letterSpacing: "0.26em", fontWeight: 500, whiteSpace: "nowrap" }}>{project.name.toUpperCase()}</span>
      </div>
      <div style={{ position: "absolute", left: 64, bottom: 64, width: 520, fontSize: 64, lineHeight: 0.95, letterSpacing: "-0.035em", fontWeight: 500 }}>
        Tap a flock.
        <br />
        It opens.
      </div>
    </Frame>
  );
}
