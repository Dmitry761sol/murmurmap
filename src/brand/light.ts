// Light for the post images: points of light added up on a float "film", then developed with a film's shoulder, so
// where many points pile up the light goes hot and then white, the way an exposure does, instead of clipping flat.
// Depth of field is a real circle of confusion: a point out of focus spreads the same light over a bigger disc, so it
// gets dimmer as it gets bigger, with a lens's slightly brighter rim. Bloom comes only from light over a threshold and
// stays tight around its source: no haze, no glow on the ground, no gradient wash. The ground stays black.
// Plain arrays and a 2D canvas put (no WebGL, no texture uploads), so it renders the same on any machine.

export type RGB = [number, number, number];

export const hexRGB = (hex: string): RGB => {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
};

/** a colour along a ramp of stops, t from 0 to 1 */
export function ramp(stops: RGB[], t: number): RGB {
  const x = Math.min(stops.length - 1 - 1e-6, Math.max(0, t * (stops.length - 1)));
  const i = Math.floor(x);
  const f = x - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** One point of light. Positions and sizes in design px. */
export interface Lum {
  x: number;
  y: number;
  /** radius in focus */
  r: number;
  c: RGB;
  /** light: 1 is one fully lit point at its in-focus size */
  e: number;
  /** circle of confusion (radius) when out of focus */
  blur?: number;
  /** where it was a moment ago: a streak fades in from there */
  tx?: number;
  ty?: number;
  /** the streak's strength (share of the point's light) */
  sa?: number;
}

export class Film {
  readonly W: number;
  readonly H: number;
  readonly buf: Float32Array;
  constructor(
    readonly w: number,
    readonly h: number,
    readonly ss = 2,
  ) {
    this.W = w * ss;
    this.H = h * ss;
    this.buf = new Float32Array(this.W * this.H * 3);
  }

  /** a capsule from (ax, ay) to (bx, by) in film px, radius R, light from t0 at a to t1 at b (per unit area), soft edge */
  private capsule(ax: number, ay: number, bx: number, by: number, R: number, c: RGB, k0: number, k1: number, edge: number, rim: number) {
    const { W, H, buf } = this;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R - edge - 1));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + R + edge + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R - edge - 1));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + R + edge + 1));
    if (x0 > x1 || y0 > y1) return;
    const dx = bx - ax;
    const dy = by - ay;
    const L2 = dx * dx + dy * dy;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5 - ay;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax;
        let t = L2 > 0 ? (px * dx + py * dy) / L2 : 1;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t;
        const ey = py - dy * t;
        const d = Math.sqrt(ex * ex + ey * ey);
        let cov = (R + edge * 0.5 - d) / edge;
        if (cov <= 0) continue;
        if (cov > 1) cov = 1;
        let k = (k0 + (k1 - k0) * t) * cov;
        if (rim > 0 && R > 0) {
          const q = d / R;
          k *= 1 - rim * 0.35 + rim * (q < 0.55 ? 0 : q > 1 ? 1 : (q - 0.55) / 0.45);
        }
        const i = (y * W + x) * 3;
        buf[i] += c[0] * k;
        buf[i + 1] += c[1] * k;
        buf[i + 2] += c[2] * k;
      }
    }
  }

  add(l: Lum) {
    const s = this.ss;
    const x = l.x * s;
    const y = l.y * s;
    const r = Math.max(0.35, l.r) * s;
    const blur = (l.blur ?? 0) * s;
    const R = Math.max(r, blur, 0.8);
    // the same light spread over a bigger disc; tiny points keep their light over a one-pixel disc
    const k = (l.e * (r * r)) / (R * R);
    const soft = blur > r * 1.5;
    const edge = soft ? Math.max(1, R * 0.1) : 1;
    if (l.tx !== undefined && l.ty !== undefined && (l.sa ?? 0) > 0) {
      const tx = l.tx * s;
      const ty = l.ty * s;
      if (Math.hypot(x - tx, y - ty) > R * 0.8) {
        const rs = Math.max(soft ? R * 0.8 : r * 0.42, 0.6);
        const ks = ((l.sa ?? 0) * l.e * (r * r * 0.18)) / (rs * rs);
        this.capsule(tx, ty, x, y, rs, l.c, 0, Math.min(ks, l.e * (l.sa ?? 0)), soft ? Math.max(1, rs * 0.3) : 1, 0);
      }
    }
    this.capsule(x, y, x, y, R, l.c, k, k, edge, soft ? 1 : 0);
  }

  /** a shape (a bird) on the film: it hides `occlude` of the light behind it and adds its own, colour c × e */
  stamp(st: Stamp, x: number, y: number, c: RGB, e: number, occlude = 0) {
    const { W, H, buf, ss } = this;
    const x0 = Math.round(x * ss - st.w / 2);
    const y0 = Math.round(y * ss - st.h / 2);
    for (let j = 0; j < st.h; j++) {
      const yy = y0 + j;
      if (yy < 0 || yy >= H) continue;
      for (let i = 0; i < st.w; i++) {
        const xx = x0 + i;
        if (xx < 0 || xx >= W) continue;
        const a = st.a[j * st.w + i];
        if (a <= 0.002) continue;
        const o = (yy * W + xx) * 3;
        const keep = 1 - occlude * a;
        buf[o] = buf[o] * keep + c[0] * e * a;
        buf[o + 1] = buf[o + 1] * keep + c[1] * e * a;
        buf[o + 2] = buf[o + 2] * keep + c[2] * e * a;
      }
    }
  }

  /** a rim of light on a shape's edge that faces (ux, uy): the part of the shape that would leave it if moved `d`
   *  design px that way */
  rim(st: Stamp, x: number, y: number, ux: number, uy: number, d: number, c: RGB, e: number) {
    const { W, H, buf, ss } = this;
    const x0 = Math.round(x * ss - st.w / 2);
    const y0 = Math.round(y * ss - st.h / 2);
    const ox = Math.round(ux * d * ss);
    const oy = Math.round(uy * d * ss);
    for (let j = 0; j < st.h; j++) {
      const yy = y0 + j;
      if (yy < 0 || yy >= H) continue;
      for (let i = 0; i < st.w; i++) {
        const xx = x0 + i;
        if (xx < 0 || xx >= W) continue;
        const a = st.a[j * st.w + i];
        if (a <= 0.002) continue;
        const si = i + ox;
        const sj = j + oy;
        const b = si >= 0 && sj >= 0 && si < st.w && sj < st.h ? st.a[sj * st.w + si] : 0;
        const k = a * (1 - b);
        if (k <= 0.002) continue;
        const o = (yy * W + xx) * 3;
        buf[o] += c[0] * e * k;
        buf[o + 1] += c[1] * e * k;
        buf[o + 2] += c[2] * e * k;
      }
    }
  }

  /** light over `threshold` spreads into a halo of each `sigma` (design px), weighted by `strength` */
  bloom(threshold: number, halos: { sigma: number; strength: number }[]) {
    const { W, H, buf, ss } = this;
    const D = 4;
    const bw = Math.ceil(W / D);
    const bh = Math.ceil(H / D);
    const src = new Float32Array(bw * bh * 3);
    for (let by = 0; by < bh; by++)
      for (let bx = 0; bx < bw; bx++) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = by * D; y < Math.min(H, by * D + D); y++)
          for (let x = bx * D; x < Math.min(W, bx * D + D); x++) {
            const i = (y * W + x) * 3;
            r += buf[i];
            g += buf[i + 1];
            b += buf[i + 2];
            n++;
          }
        r /= n;
        g /= n;
        b /= n;
        const m = Math.max(r, g, b);
        const over = m > threshold ? (m - threshold) / m : 0;
        const o = (by * bw + bx) * 3;
        src[o] = r * over;
        src[o + 1] = g * over;
        src[o + 2] = b * over;
      }
    const acc = new Float32Array(bw * bh * 3);
    for (const { sigma, strength } of halos) {
      const sg = (sigma * ss) / D;
      const rad = Math.ceil(sg * 3);
      const kern: number[] = [];
      let sum = 0;
      for (let i = -rad; i <= rad; i++) {
        const v = Math.exp(-(i * i) / (2 * sg * sg));
        kern.push(v);
        sum += v;
      }
      for (let i = 0; i < kern.length; i++) kern[i] /= sum;
      const tmp = new Float32Array(bw * bh * 3);
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          let r = 0, g = 0, b = 0;
          for (let j = -rad; j <= rad; j++) {
            const xx = x + j;
            if (xx < 0 || xx >= bw) continue;
            const o = (y * bw + xx) * 3;
            const kk = kern[j + rad];
            r += src[o] * kk;
            g += src[o + 1] * kk;
            b += src[o + 2] * kk;
          }
          const o = (y * bw + x) * 3;
          tmp[o] = r;
          tmp[o + 1] = g;
          tmp[o + 2] = b;
        }
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          let r = 0, g = 0, b = 0;
          for (let j = -rad; j <= rad; j++) {
            const yy = y + j;
            if (yy < 0 || yy >= bh) continue;
            const o = (yy * bw + x) * 3;
            const kk = kern[j + rad];
            r += tmp[o] * kk;
            g += tmp[o + 1] * kk;
            b += tmp[o + 2] * kk;
          }
          const o = (y * bw + x) * 3;
          acc[o] += r * strength;
          acc[o + 1] += g * strength;
          acc[o + 2] += b * strength;
        }
    }
    // back up to the film, bilinear
    for (let y = 0; y < H; y++) {
      const fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / D - 0.5));
      const y0 = Math.floor(fy);
      const y1 = Math.min(bh - 1, y0 + 1);
      const ty = fy - y0;
      for (let x = 0; x < W; x++) {
        const fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / D - 0.5));
        const x0 = Math.floor(fx);
        const x1 = Math.min(bw - 1, x0 + 1);
        const tx = fx - x0;
        const i = (y * W + x) * 3;
        for (let k = 0; k < 3; k++) {
          const a = acc[(y0 * bw + x0) * 3 + k] * (1 - tx) + acc[(y0 * bw + x1) * 3 + k] * tx;
          const b = acc[(y1 * bw + x0) * 3 + k] * (1 - tx) + acc[(y1 * bw + x1) * 3 + k] * tx;
          buf[i + k] += a * (1 - ty) + b * ty;
        }
      }
    }
  }

  /** develop onto a canvas (sized to the film; style it to the design size): a straight toe, a soft shoulder, and the
   *  hottest light running over into white */
  develop(el: HTMLCanvasElement, { exposure = 1, knee = 0.62, whiteOver = 0.3, seed = 1 } = {}) {
    const { W, H, buf } = this;
    el.width = W;
    el.height = H;
    const ctx = el.getContext("2d")!;
    const img = ctx.createImageData(W, H);
    const out = img.data;
    let a = seed >>> 0;
    const rand = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const shoulder = (v: number) => (v < knee ? v : knee + (1 - knee) * (1 - Math.exp(-(v - knee) / (1 - knee))));
    for (let p = 0, i = 0; p < W * H; p++, i += 3) {
      let r = buf[i] * exposure;
      let g = buf[i + 1] * exposure;
      let b = buf[i + 2] * exposure;
      const over = Math.max(r, g, b) - 1;
      if (over > 0) {
        const s = over * whiteOver;
        r += s;
        g += s;
        b += s;
      }
      const d = (rand() - 0.5) / 255;
      const o = p * 4;
      out[o] = Math.round(Math.min(1, Math.max(0, shoulder(r) + d)) * 255);
      out[o + 1] = Math.round(Math.min(1, Math.max(0, shoulder(g) + d)) * 255);
      out[o + 2] = Math.round(Math.min(1, Math.max(0, shoulder(b) + d)) * 255);
      out[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
}

/** a pinhole camera with a lens: where a world point lands, how big, and how far out of focus */
export interface Lens {
  f: number;
  cx: number;
  cy: number;
  /** focus distance */
  focus: number;
  /** aperture: blur radius in px = aperture × f × |1/focus − 1/z| */
  aperture: number;
}

export function shoot(lens: Lens, p: [number, number, number]) {
  const k = lens.f / p[2];
  return { x: lens.cx + p[0] * k, y: lens.cy - p[1] * k, k, blur: lens.aperture * lens.f * Math.abs(1 / lens.focus - 1 / p[2]) };
}

/** a shape's coverage on film pixels, centred */
export interface Stamp {
  w: number;
  h: number;
  a: Float32Array;
}

/** a bird: an SVG path drawn on a 100 × 100 box (the brand's Wing is one starling), `span` design px wide, turned by
 *  `angle`, its wings raised (`lift` > 1) or lowered (< 1, or negative for the down stroke), out of focus by `blur`
 *  design px, banked by `bank` (−1 to 1). Drawn on a small 2D canvas and read back (no WebGL). */
export function birdStamp(d: string, span: number, angle: number, lift: number, blur: number, ss = 2, bank = 0): Stamp {
  const k = (span * ss) / 96;
  const pad = Math.ceil(blur * ss * 3 + 4);
  const size = Math.ceil(span * ss * 1.2) + pad * 2;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  if (blur > 0.2) g.filter = `blur(${(blur * ss).toFixed(2)}px)`;
  g.translate(size / 2, size / 2);
  g.rotate(angle);
  // banking: one wing tips up and comes nearer, the other drops away
  if (bank) g.transform(1 - 0.18 * Math.abs(bank), bank * 0.45, 0, 1, 0, 0);
  g.scale(k, k * lift);
  g.translate(-50, -57);
  g.fillStyle = "#fff";
  g.fill(new Path2D(d));
  const px = g.getImageData(0, 0, size, size).data;
  const a = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) a[i] = px[i * 4 + 3] / 255;
  return { w: size, h: size, a };
}
