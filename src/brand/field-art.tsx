// A still of the field for the kit images: the same flock body as the live hero (src/murmur/field/engine.ts, ported
// to JavaScript) drawn as SVG dots, so the banner, post and cards match the site. Fixed flocks, not live data.

export interface ArtFlock {
  x: number;
  y: number;
  r: number;
  coins: number;
  dust: number;
  lit?: boolean;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shape(hx: number, hy: number, sx: number, sy: number, R: number, ph: number, t: number, loose: number) {
  const ang = ph + t * 0.045 + 0.55 * Math.sin(t * 0.083 + ph * 2);
  const ax = [Math.cos(ang), Math.sin(ang)];
  const ay = [-ax[1], ax[0]];
  let u = hx * ax[0] + hy * ax[1];
  let v = hx * ay[0] + hy * ay[1];
  const st = 1.4 + 0.38 * Math.sin(t * 0.17 + ph * 3.1);
  u *= st;
  v /= st;
  v *= 1 + 0.5 * Math.sin(u * 2.4 - t * 0.85 + ph);
  u += 0.1 * Math.sin(v * 5 + t * 0.6 + ph);
  v += 0.22 * u * u * Math.sin(t * 0.12 + ph * 1.7);
  let px = (u * ax[0] + v * ay[0]) * R * (1 + loose);
  let py = (u * ax[1] + v * ay[1]) * R * (1 + loose);
  const tt = t - (u * 1.4 + (sx - 0.5) * 0.5);
  px += (Math.sin(tt * 0.21 + ph) * 0.6 + Math.sin(tt * 0.1 + ph * 2.3) * 0.3) * R * 0.55;
  py += Math.cos(tt * 0.17 + ph * 1.3) * 0.5 * R * 0.55;
  px += Math.sin(t * (0.55 + sy * 0.5) + sx * 40) * R * 0.035 * (1 + 2.5 * loose);
  py += Math.cos(t * (0.5 + sx * 0.5) + sy * 40) * R * 0.035 * (1 + 2.5 * loose);
  return [px, py];
}

export function FieldArt({ flocks, t = 18, seed = 31, scale = 1, ink = "#ebebeb", dust = "#b4b4b4", accent = "#a48bff" }: { flocks: ArtFlock[]; t?: number; seed?: number; scale?: number; ink?: string; dust?: string; accent?: string }) {
  const rand = rng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-6, rand()))) * Math.cos(2 * Math.PI * rand());
  const dots: { x: number; y: number; r: number; c: string; o: number }[] = [];
  flocks.forEach((f, k) => {
    const ph = k * 1.731 + 0.4;
    const add = (n: number, isDust: boolean) => {
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2;
        const edge = isDust ? 0.85 : 0.7;
        let r = Math.pow(rand(), 0.62) * edge;
        if (rand() < (isDust ? 0.08 : 0.04)) r = edge * (1 + Math.abs(gauss()) * 0.35);
        const sx = rand();
        const sy = rand();
        const [px, py] = shape(Math.cos(a) * r, Math.sin(a) * r, sx, sy, f.r, ph, t, isDust ? 0.35 : 0);
        const size = isDust ? 1.1 + sy * 0.8 : 1.8 + Math.pow(rand(), 2.2) * 3.4;
        dots.push({ x: f.x + px, y: f.y + py, r: (size / 2) * scale, c: f.lit ? accent : isDust ? dust : ink, o: isDust ? (f.lit ? 0.9 : 0.72) : 1 });
      }
    };
    add(f.dust, true);
    add(f.coins, false);
  });
  return (
    <g>
      {dots.map((d, i) => (
        <circle key={i} cx={d.x.toFixed(1)} cy={d.y.toFixed(1)} r={d.r.toFixed(2)} fill={d.c} fillOpacity={d.o} />
      ))}
    </g>
  );
}

/** + marks and hairlines, as on the site */
export function Cross({ x, y, size = 11, color = "#4a4a4a" }: { x: number; y: number; size?: number; color?: string }) {
  const h = size / 2;
  return (
    <g stroke={color} strokeWidth={1}>
      <line x1={x - h} y1={y} x2={x + h} y2={y} />
      <line x1={x} y1={y - h} x2={x} y2={y + h} />
    </g>
  );
}
