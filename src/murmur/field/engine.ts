// The field: a WebGL2 murmuration per meta. Every point's position is a closed-form function of time and of its
// flock's anchor (no simulation state, no neighbour search), so the GPU does all of it and the main thread only eases
// about twenty anchors and uploads a few uniforms a frame. That keeps it smooth on a slow phone, makes the first frame
// match the poster, and gives reduced motion a true still.
//
// What is drawn, per meta (true to the board): one bright point per Solana coin in the meta (sized by its market cap)
// and one fine speck per `unit` dollars the meta traded in the last 24 h (the unit is printed on the page). Each flock
// is a body in 3D: a sheet of birds that stretches, twists and folds, seen through a pinhole camera, so it thins into
// ribbons where the sheet faces you and thickens into knots where it turns edge-on; a compression wave runs through
// it; nearer birds are bigger and brighter, far ones sink into indigo. Each point is drawn as a short streak from where
// it was a moment ago (a long exposure), and points add up as light, so the lit flock's folds run hot.
// The pointer is a hawk: the flock under it opens a hole around it (its birds pile up on the rim), ripples, and the
// whole flock dodges away.

export const MAXF = 20;
export const COINCAP = 64;

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface FlockTarget {
  slug: string;
  /** the meta's lobe on the one market body: from, to (body length, -1.1 tail .. 1.1 head) and width (0..1) */
  a: number;
  b: number;
  width: number;
  /** coin point sizes, CSS px, biggest first (one per coin) */
  sizes: number[];
  /** fine specks: one per `unit` USD of 24 h volume */
  specks: number;
  /** per-speck light, so a dense flock doesn't burn out and a thin one still reads */
  speckAlpha: number;
  /** 0 cooling .. 1 the hottest (the lit meta): how far up the film's ramp its body may run */
  heat: number;
  lit: boolean;
}

export interface FlockCenter {
  slug: string;
  x: number;
  y: number;
  r: number;
  /** 0 to 1: how settled and visible the flock is */
  shown: number;
  lit: boolean;
}

const D = 3.1; // camera distance, in body radii

// The body, shared by the GPU (here) and the 2D sections (flock.ts body3, keep the two in step). In body radii: a
// sheet (u along, v across, w through it, about 3 % of its length thick). Bands of density sweep along it (a
// compression wave), its width breathes, a twist travels down it (where the sheet turns edge-on it reads as a knot,
// face-on as a thin veil), the spine bends, every bird wobbles on its own, and the whole body yaws and pitches.
const BODY = /* glsl */ `
// the silhouette's width along the body: bulges and a waist that wander, a feathered tail, a narrower head
float girth(float u, float t) {
  float g = 0.78 + 0.32 * sin(u * 2.3 + t * 0.21) + 0.18 * sin(u * 4.1 - t * 0.37 + 1.3);
  g *= smoothstep(-1.45, -0.55, u) * 0.85 + 0.15;
  g *= 1.0 - 0.45 * smoothstep(0.6, 1.4, u);
  return max(g, 0.12);
}
vec3 body(vec3 h, float sd, float ph, float t) {
  float u = h.x;
  // denser towards the middle of the sheet, thinning to the edge
  float v = h.y * (0.55 + 0.45 * abs(h.y)) * girth(u, t);
  float w = h.z;
  // each bird's own place at the edge wanders, so the edge is feathered, not cut
  v *= 1.0 + 0.3 * sin(u * 7.0 + t * 0.6 + sd * 6.28);
  u += 0.08 * sin(u * 9.4 - t * 1.9 + ph) + 0.08 * sin(u * 3.0 - t * 0.8 + ph * 1.7);
  float st = 1.0 + 0.16 * sin(t * 0.19 + ph * 2.1);
  u *= 1.25 * st;
  v *= 0.62 / st;
  float tw = 1.0 * u * sin(t * 0.13 + ph) + 1.3 * sin(u * 1.1 - t * 0.33 + ph * 1.3);
  float c = cos(tw);
  float s = sin(tw);
  vec3 p = vec3(u, v * c - w * s, v * s + w * c);
  // the spine: an S that slowly becomes an arc and back (8 to 15 s), bending in depth too
  float T = t * 0.55;
  p.y += 0.42 * sin(u * 2.0 + T + ph) + 0.22 * u * u * sin(T * 0.6 + 1.0);
  p.z += 0.45 * cos(u * 1.4 - T * 0.8 + ph * 0.7);
  // the head curls back over the body, now more, now less
  float hc = smoothstep(0.45, 1.6, u);
  float curl = (0.9 + 0.5 * sin(T * 0.7 + 2.0)) * hc * hc;
  p.x -= curl * 0.8;
  p.y -= curl * 0.75;
  p.z += curl * 0.35;
  p += 0.012 * vec3(sin(t * (0.9 + sd) + sd * 40.0), cos(t * (0.8 + sd * 0.7) + sd * 53.0), sin(t * (0.7 + sd * 0.4) + sd * 61.0));
  // the body holds the banner's diagonal and turns now and then: a sharp sweep every few seconds runs a fold through it
  float c3 = sin(t * 0.95 + ph);
  float yaw = 0.42 + 0.4 * sin(t * 0.07 + ph) + 0.62 * c3 * c3 * c3 + u_dodge;
  float pit = 0.45 * sin(t * 0.09 + ph * 1.3);
  float cy = cos(yaw);
  float sy = sin(yaw);
  p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  float cp = cos(pit);
  float sp = sin(pit);
  return vec3(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp);
}`;

const VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;  // the quad's corner, -1..1
layout(location = 1) in vec4 a_i0;      // slot (-1: the big flock only), kind (0 coin, 1 speck, 3 own coin), size (CSS px), born (s)
layout(location = 2) in vec4 a_i1;      // home u, v, w (the body's own coordinates), seed 0..1

uniform vec2 u_view;
uniform float u_dpr;
uniform float u_time;
uniform float u_scale;
uniform float u_expo;      // the exposure: each point streaks from where it was this many seconds ago
uniform vec4 u_big;        // x, y, R, alpha of the one big murmuration (before data)
uniform float u_bigRoll;   // the big body's lean on screen (radians)
uniform vec2 u_settle;     // start time, direction (1 into flocks, 0 back into one)
uniform vec4 u_a[${MAXF}];  // the meta's lobe: from, to (along the body), width, alpha
uniform vec4 u_b[${MAXF}];  // lit, focus, speck light, heat (0 cooling .. 1 the hottest)
uniform float u_focusAny;
uniform vec4 u_ptr;        // x, y, radius, strength
uniform vec2 u_ptrV;       // the pointer's velocity, px/s (smoothed)
uniform float u_ptrF;      // 0 at rest (curious birds) .. 1 moving fast (the hawk)
uniform float u_dodge;     // the whole body's yaw away from a hawk (radians)
uniform vec4 u_burst;      // x, y, start time, strength: a click's shock ring
uniform vec4 u_pulse;      // from, to (along the body), start time, strength: the read moving to another lobe
uniform vec4 u_mask[2];    // x0, y0, x1, y1 (CSS px): the words, where points thin out
uniform float u_maskKeep;  // how much of a point survives behind the words
uniform float u_gain;      // light per point (lower when the target can't hold more than 1)
uniform float u_direct;    // 1: no accumulation target, write colour straight away

out vec2 v_loc;
out float v_len;
out float v_aa;
out float v_tail;
out vec4 v_color;
out float v_ring;

const float D = ${D.toFixed(2)};

float ramp(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
${BODY}

vec2 roll(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

// Where a point is at time t (CSS px), its perspective scale and its depth; pz: its height in the body. Every point
// lives on the one market body. Before data it sits at its own home along it; settled, inside its meta's lobe: the
// meta's stretch of the body's length (ordered by the hour: cooling at the tail, rising at the head), as wide as its
// money, layered a little in depth. Settling is a flow along the body, never a cut.
vec4 place(float t, int slot, bool bigOnly, vec3 h, float sd, out float pz, out float pu) {
  float s = 0.0;
  if (!bigOnly) {
    s = ramp((t - u_settle.x - sd * 0.9) / 2.4);
    s = mix(1.0 - s, s, u_settle.y);
  }
  vec3 m = h;
  if (s > 0.001) {
    vec4 A = u_a[slot];
    float layer = (mod(float(slot), 2.0) * 2.0 - 1.0) * 0.07;
    // a meta's birds spread evenly along its stretch and a little past both ends, so neighbours flow into each
    // other: metas are told apart by their heat and their tags, not by gaps
    float lu = fract(sd * 7.31 + h.y * 0.37) * 1.3 - 0.15;
    // the lobe being read draws in: denser, so it reads as the one the words are about
    float tight = 1.0 - 0.24 * u_b[slot].y * u_focusAny;
    vec3 lobe = vec3(mix(A.x, A.y, lu), h.y * mix(0.75, 1.0, A.z) * tight, h.z * 1.6 * tight + layer);
    m = mix(h, lobe, s);
  }
  pu = m.x;
  vec3 q = body(m, sd, 0.7, t * 0.8);
  float k = D / (D + q.z);
  pz = q.y;
  return vec4(u_big.xy + roll(q.xy * vec2(1.0, 0.8), u_bigRoll) * u_big.z * k, k, q.z);
}

// the hawk: a crisp hole (birds inside are pushed out to a rim just past R, where they pile up and run hot) and a
// ring of agitation running out through the body
vec2 hawk(vec2 p, float t, float sd, out float rim) {
  vec2 d = p - u_ptr.xy;
  float k = u_ptr.w;
  float R = u_ptr.z;
  float fast = u_ptrF;
  vec2 n = normalize(d + 0.0001);
  float rd = length(d);

  // at rest: the nearest birds notice the hand. The local flow turns round it, a soft bow wave parts them a little,
  // and a slow ripple runs out (curiosity, not panic)
  float c = k * (1.0 - fast);
  float near = exp(-rd * rd / (R * R * 1.6));
  vec2 tang = vec2(-n.y, n.x);
  p += tang * c * 24.0 * near * (0.6 + 0.4 * sd);
  p += n * c * (max(0.0, 0.2 * R - rd) * 0.7 * sd + 4.0 * sin(rd * 0.07 - t * 2.6) * near);

  // fast: the hawk. The hole is stretched behind it along its flight (it closes behind it), and ragged: each bird
  // keeps its own distance, and the edge has lobes that crawl round
  float kh = k * fast;
  vec2 vel = u_ptrV;
  float sp = length(vel);
  vec2 dir = sp > 1.0 ? vel / sp : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float along = dot(d, dir);
  float across = dot(d, nrm);
  float stretch = 1.0 + min(sp / 500.0, 1.6);
  vec2 q = vec2(along < 0.0 ? along / stretch : along * 0.85, across);
  float dist = max(length(q), 0.001);
  float ang = atan(q.y, q.x);
  float edge = R * (0.7 + 0.5 * sd) * (1.0 + 0.22 * sin(ang * 3.0 + t * 2.3 + sd * 2.0) + 0.12 * sin(ang * 7.0 - t * 3.1));
  // birds flare out and forward-sideways, away from the hawk's line, not straight back
  vec2 flee = normalize(n + nrm * sign(across) * 0.45 + dir * 0.25);
  p += flee * max(0.0, edge - dist) * kh * 1.1;
  // a wave runs out through the flock from the hawk
  p += n * kh * 6.0 * sin(rd * 0.045 - t * 6.0) * exp(-rd / (R * 2.8)) * smoothstep(R * 0.8, R * 1.5, rd);
  rim = kh * (1.0 - smoothstep(edge * 0.9, edge * 1.6, dist)) * 0.5 + c * near * 0.12;
  return p;
}

// a click: the flock bursts outward in a shock ring, then pours back into the body
vec2 burst(vec2 p, float age, float sd, out float glow) {
  glow = 0.0;
  if (u_burst.w <= 0.0 || age < 0.0 || age > 2.6) return p;
  vec2 d = p - u_burst.xy;
  float dist = max(length(d), 0.001);
  vec2 n = d / dist;
  // ragged, never a clean ring: each bird bursts by its own amount, in lobes round the click, at its own speed
  float ang = atan(d.y, d.x);
  float amp = (0.45 + 1.0 * sd) * (1.0 + 0.4 * sin(ang * 5.0 + sd * 6.28) + 0.25 * sin(ang * 3.0 - 1.3));
  float env = smoothstep(0.0, 0.07, age) * exp(-age * 2.1);
  float x = (dist - 640.0 * age * (0.75 + 0.5 * sd)) / 80.0;
  float band = exp(-x * x) * exp(-age * 1.3);
  float reach = exp(-dist / 380.0);
  vec2 dirn = normalize(n + vec2(-n.y, n.x) * (sd - 0.5) * 0.6);
  p += dirn * u_burst.w * amp * (95.0 * env * reach + 26.0 * band);
  glow = u_burst.w * (band + 0.6 * env * reach);
  return p;
}

void main() {
  int slot = int(a_i0.x);
  bool bigOnly = slot < 0;
  int si = bigOnly ? 0 : slot;
  float kind = a_i0.y;
  bool coin = kind < 0.5 || kind > 2.5;
  vec3 h = a_i1.xyz;
  float sd = a_i1.w;
  float t = u_time;

  float hy;
  float hy0;
  float pu;
  float pu0;
  vec4 P = place(t, si, bigOnly, h, sd, hy, pu);
  // the streak: where the bird was a moment ago, a little further back along the body (birds fly along the sheet,
  // so the streaks run together like the kit's flow lines)
  vec4 P0 = place(t - u_expo, si, bigOnly, h - vec3(0.06, 0.0, 0.0), sd, hy0, pu0);
  float rim;
  float rim0;
  float glow;
  float glow0;
  vec2 head = hawk(P.xy, t, sd, rim);
  vec2 tail = hawk(P0.xy, t, sd, rim0);
  // the tail is the burst a moment earlier, so the shock reads as streaks flying out
  float age = t - u_burst.z;
  head = burst(head, age, sd, glow);
  tail = burst(tail, age - 0.07, sd, glow0);
  // the read moving to another lobe: a bright band runs along the body from the old lobe to the new one
  float pa = t - u_pulse.z;
  float pband = 0.0;
  if (u_pulse.w > 0.0 && pa > 0.0 && pa < 1.3) {
    float front = mix(u_pulse.x, u_pulse.y, ramp(pa / 0.85));
    float x = (pu - front) / 0.08;
    pband = u_pulse.w * exp(-x * x) * (1.0 - ramp((pa - 0.85) / 0.45));
  }

  vec4 A = u_a[si];
  vec4 B = u_b[si];
  float s = 0.0;
  if (!bigOnly) {
    s = ramp((t - u_settle.x - sd * 0.9) / 2.4);
    s = mix(1.0 - s, s, u_settle.y);
  }

  // depth: 1 near, 0 far; light from above: the top of the sheet catches it
  float near = clamp((1.5 - P.w) / 3.0, 0.0, 1.0);
  float sky = clamp(0.85 - 0.3 * hy, 0.5, 1.2);
  float heat = min(1.0, mix(0.55, B.w, s) + 0.35 * rim + 0.35 * glow + 0.45 * pband);
  float focus = B.y * u_focusAny * s;

  float alpha;
  float size;
  if (coin) {
    alpha = 0.95;
    size = mix(1.5 + sd * 0.9, a_i0.z, s) * (0.8 + 0.2 * P.z);
  } else {
    alpha = mix(0.5, B.z, s) * mix(0.5, 1.0, near) * sky;
    size = (0.65 + sd * 0.6) * P.z * P.z;
  }
  float vis = bigOnly ? u_big.w : mix(u_big.w, A.w, s);
  alpha *= vis;
  // the lobe being read brightens; the rest dim a little (never out)
  alpha *= mix(1.0, mix(0.62, 1.5, B.y), u_focusAny * s);
  alpha *= 1.0 + 0.8 * glow + 1.6 * pband;
  alpha *= ramp((t - a_i0.w) / 1.4);

  // the words: points behind them thin out to a veil; the header band stays clear
  float m = smoothstep(62.0, 96.0, head.y);
  float mw = 1.0;
  for (int i = 0; i < 2; i++) {
    vec4 r = u_mask[i];
    vec2 q = max(r.xy - head, head - r.zw);
    mw *= smoothstep(0.0, 28.0, max(q.x, q.y));
  }
  alpha *= m * mix(coin ? 0.0 : u_maskKeep, 1.0, mw);

  float ring = 0.0;
  if (kind > 2.5) {
    ring = s;
    size = mix(size, 11.0, s);
    alpha = max(alpha, 0.95 * s * m);
  }
  size *= u_scale * (1.0 + 0.2 * focus);

  if (alpha < 0.002) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    v_color = vec4(0.0);
    v_loc = vec2(0.0);
    v_len = 0.0;
    v_aa = 1.0;
    v_tail = 0.0;
    v_ring = 0.0;
    return;
  }

  // a point under about a device pixel grows to one and gives up light instead (no shimmer)
  float r = size * 0.5;
  float minR = 0.8 / u_dpr;
  if (r < minR) {
    alpha *= r / minR;
    r = minR;
  }

  vec2 dv = head - tail;
  float L = length(dv);
  vec2 dir = L > 0.05 ? dv / L : vec2(1.0, 0.0);
  L = min(L, coin ? 6.0 : 3.0 + 9.0 * min(glow, 1.0));
  vec2 nrm = vec2(-dir.y, dir.x);
  float along = a_corner.x > 0.0 ? r : -(L + r);
  vec2 pos = head + dir * along + nrm * a_corner.y * r;
  v_loc = vec2(along, a_corner.y * r) / r;
  v_len = L / r;
  v_aa = clamp(1.4 / (r * u_dpr), 0.04, 1.0);
  v_tail = coin ? 0.3 : 1.0;
  v_ring = ring;
  alpha *= mix(1.0, 1.0 / (1.0 + 0.05 * v_len), 0.6);
  alpha *= coin ? 1.0 : u_gain;
  if (u_direct > 0.5) {
    // no accumulation target: the colour now, from the same ramps (coarser)
    vec3 cool = mix(vec3(0.17, 0.13, 0.42), vec3(0.6, 0.5, 1.0), near);
    vec3 hot = mix(vec3(0.55, 0.42, 1.0), vec3(1.0, 0.6, 0.95), near);
    vec3 col = coin ? vec3(1.0, 0.97, 1.0) : mix(cool, hot, heat);
    v_color = vec4(col * alpha, alpha);
  } else {
    // channels: r the hot body, g the cool body, b the coins
    // the hot body gets more light per bird the hotter it runs, so the lit meta's folds go white and a cooling
    // meta's sheet stays indigo however much money it holds
    v_color = coin ? vec4(0.0, 0.0, alpha, 0.0) : vec4(alpha * heat * mix(0.6, 3.0, heat), alpha * (1.0 - heat), 0.0, 0.0);
  }
  vec2 clip = pos / u_view * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `#version 300 es
precision mediump float;
in vec2 v_loc;
in float v_len;
in float v_aa;
in float v_tail;
in vec4 v_color;
in float v_ring;
out vec4 o;
void main() {
  float px = clamp(v_loc.x, -v_len, 0.0);
  float d = length(vec2(v_loc.x - px, v_loc.y));
  float a = 1.0 - smoothstep(1.0 - v_aa, 1.0, d);
  // the head is the bird; the streak behind it fades out
  float f = v_len > 0.001 ? clamp(1.0 + px / v_len, 0.0, 1.0) : 1.0;
  float head = 1.0 - smoothstep(0.0, 0.6, -v_loc.x);
  a *= max(head, f * f * 0.9 * v_tail);
  if (v_ring > 0.0) {
    float dd = length(v_loc);
    float ring = smoothstep(0.62 - v_aa, 0.62, dd) * (1.0 - smoothstep(0.86, 0.86 + v_aa, dd));
    float core = 1.0 - smoothstep(0.34 - v_aa, 0.34, dd);
    a = mix(a, max(ring, core), v_ring);
  }
  o = v_color * a;
}`;

// The film: light that piled up becomes colour. The hot body runs indigo, violet (the accent), magenta, then
// near-white where it is thickest; the cool body never gets past violet; coins are white. 1 - exp(-k x), no pow().
const TONE_V = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const TONE_F = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_acc;
uniform float u_k;
out vec4 o;
vec3 hotRamp(float x) {
  vec3 c = mix(vec3(0.0), vec3(0.165, 0.122, 0.42), smoothstep(0.0, 0.18, x));
  c = mix(c, vec3(0.643, 0.545, 1.0), smoothstep(0.14, 0.5, x));
  c = mix(c, vec3(0.9, 0.55, 1.0), smoothstep(0.5, 0.78, x));
  return mix(c, vec3(1.0, 0.957, 1.0), smoothstep(0.78, 0.98, x));
}
vec3 coolRamp(float x) {
  vec3 c = mix(vec3(0.0), vec3(0.12, 0.09, 0.34), smoothstep(0.0, 0.3, x));
  return mix(c, vec3(0.36, 0.3, 0.82), smoothstep(0.3, 1.0, x));
}
void main() {
  vec4 a = texelFetch(u_acc, ivec2(gl_FragCoord.xy), 0);
  float hot = 1.0 - exp(-u_k * max(a.r, 0.0));
  float cool = 1.0 - exp(-u_k * 0.5 * max(a.g, 0.0));
  float coin = 1.0 - exp(-2.2 * max(a.b, 0.0));
  vec3 c = hotRamp(hot) + coolRamp(cool) * (1.0 - 0.6 * hot);
  c = mix(c, vec3(1.0, 0.97, 1.0), coin);
  o = vec4(min(c, vec3(1.0)), 1.0);
}`;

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

/** A home in the body for point i of a flock: along the body mostly in the middle, the width following a lumpy
 *  outline, thin through the sheet, a few stragglers. Deterministic per (flock seed, i), so a re-read keeps every
 *  point where it was. */
export function home(seed: number, i: number, out: Float32Array, at: number) {
  const r = rng((seed * 7919 + i * 104729) >>> 0);
  const g = () => Math.sqrt(-2 * Math.log(Math.max(1e-6, r()))) * Math.cos(2 * Math.PI * r());
  let u = Math.max(-1, Math.min(1, g() * 0.46));
  const lump = 0.62 + 0.38 * Math.sin(u * 3.1 + (seed % 7)) * Math.sin(u * 1.3 + (seed % 5));
  const width = Math.sqrt(Math.max(0, 1 - u * u)) * lump;
  let v = (r() * 2 - 1) * width;
  let w = g() * 0.07;
  if (r() < 0.03) {
    // a straggler, off the edge
    const k = 1.05 + Math.abs(g()) * 0.25;
    u *= k;
    v = Math.sign(v || 1) * (Math.abs(v) + 0.12 + Math.abs(g()) * 0.15);
    w *= 3;
  }
  out[at] = u;
  out[at + 1] = v;
  out[at + 2] = w;
  out[at + 3] = r();
}

/** The GPU's body() on the CPU (keep in step with BODY): where a lobe's centre is, for its tag and for picking. */
function bodyCPU(u: number, v: number, w: number, sd: number, ph: number, t: number, dodge = 0): [number, number, number] {
  const g0 = 0.78 + 0.32 * Math.sin(u * 2.3 + t * 0.21) + 0.18 * Math.sin(u * 4.1 - t * 0.37 + 1.3);
  const sm = (a: number, b: number, x: number) => {
    const c = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return c * c * (3 - 2 * c);
  };
  const g = Math.max(0.12, g0 * (sm(-1.45, -0.55, u) * 0.85 + 0.15) * (1 - 0.45 * sm(0.6, 1.4, u)));
  v *= (0.55 + 0.45 * Math.abs(v)) * g;
  v *= 1 + 0.3 * Math.sin(u * 7 + t * 0.6 + sd * 6.28);
  u += 0.08 * Math.sin(u * 9.4 - t * 1.9 + ph) + 0.08 * Math.sin(u * 3.0 - t * 0.8 + ph * 1.7);
  const st = 1 + 0.16 * Math.sin(t * 0.19 + ph * 2.1);
  u *= 1.25 * st;
  v *= 0.62 / st;
  const tw = 1.0 * u * Math.sin(t * 0.13 + ph) + 1.3 * Math.sin(u * 1.1 - t * 0.33 + ph * 1.3);
  const c = Math.cos(tw);
  const s = Math.sin(tw);
  let x = u;
  let y = v * c - w * s;
  let z = v * s + w * c;
  const T = t * 0.55;
  y += 0.42 * Math.sin(u * 2.0 + T + ph) + 0.22 * u * u * Math.sin(T * 0.6 + 1.0);
  z += 0.45 * Math.cos(u * 1.4 - T * 0.8 + ph * 0.7);
  const hc = sm(0.45, 1.6, u);
  const curl = (0.9 + 0.5 * Math.sin(T * 0.7 + 2.0)) * hc * hc;
  x -= curl * 0.8;
  y -= curl * 0.75;
  z += curl * 0.35;
  x += 0.012 * Math.sin(t * (0.9 + sd) + sd * 40);
  y += 0.012 * Math.cos(t * (0.8 + sd * 0.7) + sd * 53);
  z += 0.012 * Math.sin(t * (0.7 + sd * 0.4) + sd * 61);
  const c3 = Math.sin(t * 0.95 + ph);
  const yaw = 0.42 + 0.4 * Math.sin(t * 0.07 + ph) + 0.62 * c3 * c3 * c3 + dodge;
  const pit = 0.45 * Math.sin(t * 0.09 + ph * 1.3);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cp = Math.cos(pit);
  const sp = Math.sin(pit);
  return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
}

interface SlotState {
  slug: string | null;
  a: number;
  b: number;
  width: number;
  alpha: number;
  lit: number;
  focus: number;
  speckAlpha: number;
  heat: number;
  dx: number;
  dy: number;
}

const ramp = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

export interface EngineOptions {
  /** points in the one big murmuration before data */
  bigCount: number;
  /** ms to hold the one big body before it peels into metas, the first time data arrives */
  hold?: number;
}

export class FieldEngine {
  readonly gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private tone: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject;
  private empty: WebGLVertexArrayObject;
  private corner: WebGLBuffer;
  private inst0: WebGLBuffer;
  private inst1: WebGLBuffer;
  private count = 0;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private toneLoc: Record<string, WebGLUniformLocation | null> = {};
  private fbo: WebGLFramebuffer | null = null;
  private acc: WebGLTexture | null = null;
  private float = false;
  private direct = false;
  private slots: { cur: SlotState; tgt: SlotState }[];
  private ua = new Float32Array(MAXF * 4);
  private ub = new Float32Array(MAXF * 4);
  private view = { w: 1, h: 1, dpr: 1 };
  private big = { x: 0, y: 0, r: 100, roll: -0.42 };
  private settle = { start: -100, dir: 0 };
  private focusAny = { cur: 0, tgt: 0 };
  private ptr = { x: -9999, y: -9999, r: 90, cur: 0, tgt: 0, vx: 0, vy: 0, lx: 0, ly: 0, lt: 0, fast: 0 };
  private dodge = 0;
  private burstAt = { x: 0, y: 0, start: -100, k: 0 };
  private pulse = { from: 0, to: 0, start: -100, k: 0 };
  private masks: Rect[] = [];
  private maskKeep = 0.16;
  private scale = 1;
  private t0 = performance.now();
  private last = performance.now();
  private hasData = false;
  private everData = false;
  /** what each slot drew last time (its speck count), so a re-read only fades in the new points */
  private drawnCounts = new Map<string, number>();
  /** a fixed clock for a still (reduced motion): the field drawn once, settled */
  still = false;
  /** a frozen clock, in seconds (scripts/poster.mjs draws the poster at the clock's start) */
  freeze: number | null = null;

  /** true when WebGL runs in software (SwiftShader, llvmpipe: no GPU): draw fewer points */
  readonly software: boolean;

  /** what the film runs on: "float", "8-bit" or "direct" */
  get film() {
    return this.direct || !this.fbo ? "direct" : this.float ? "float" : "8-bit";
  }

  static supported(canvas: HTMLCanvasElement) {
    return !!canvas.getContext("webgl2");
  }

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly opts: EngineOptions,
  ) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "low-power" });
    if (!gl) throw new Error("no WebGL2");
    this.gl = gl;
    let renderer = "";
    try {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      renderer = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    } catch {
      /* unknown */
    }
    this.software = /swiftshader|llvmpipe|softpipe|software/i.test(renderer);
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(s) || "no log"}`);
      return s;
    };
    const link = (v: string, f: string) => {
      const prog = gl.createProgram()!;
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, v));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, f));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
      return prog;
    };
    this.prog = link(VERT, FRAG);
    for (const n of ["u_view", "u_dpr", "u_time", "u_scale", "u_expo", "u_big", "u_bigRoll", "u_settle", "u_a", "u_b", "u_focusAny", "u_ptr", "u_ptrV", "u_ptrF", "u_dodge", "u_burst", "u_pulse", "u_mask", "u_maskKeep", "u_gain", "u_direct"])
      this.loc[n] = gl.getUniformLocation(this.prog, n);
    // the film pass: light piled up in a float target becomes colour (RGBA8 with less light per point, or straight
    // to the screen, when the GPU can't)
    try {
      // no GPU: the film's full-screen pass costs more than it gives; draw straight to the screen
      if (this.software) throw new Error("software WebGL");
      this.float = !!gl.getExtension("EXT_color_buffer_float");
      this.tone = link(TONE_V, TONE_F);
      for (const n of ["u_acc", "u_k"]) this.toneLoc[n] = gl.getUniformLocation(this.tone, n);
    } catch (err) {
      if (!this.software) console.warn("field: no film pass, drawing straight to the screen", err);
      this.tone = null;
      this.direct = true;
    }

    this.vao = gl.createVertexArray()!;
    this.empty = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.corner = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corner);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.inst0 = gl.createBuffer()!;
    this.inst1 = gl.createBuffer()!;
    for (const [loc, buf] of [
      [1, this.inst0],
      [2, this.inst1],
    ] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);

    const empty = (): SlotState => ({ slug: null, a: 0, b: 0, width: 0.5, alpha: 0, lit: 0, focus: 0, speckAlpha: 0.4, heat: 0.5, dx: 0, dy: 0 });
    this.slots = Array.from({ length: MAXF }, () => ({ cur: empty(), tgt: empty() }));
    this.build(null);
  }

  /** the accumulation target, at the canvas's size */
  private target() {
    const gl = this.gl;
    if (this.direct || !this.tone) return;
    if (this.acc) gl.deleteTexture(this.acc);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    const w = this.canvas.width;
    const h = this.canvas.height;
    const make = (internal: number, type: number) => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) {
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
        return null;
      }
      return { tex, fbo };
    };
    let t = this.float ? make(gl.RGBA16F, gl.HALF_FLOAT) : null;
    if (!t) {
      this.float = false;
      t = make(gl.RGBA8, gl.UNSIGNED_BYTE);
    }
    if (!t) {
      this.direct = true;
      this.acc = null;
      this.fbo = null;
      return;
    }
    this.acc = t.tex;
    this.fbo = t.fbo;
  }

  /** the instance buffers: the big murmuration alone (no data), or every flock's coins and specks */
  private build(list: { slot: number; t: FlockTarget }[] | null, self: { slot: number; rank: number } | null = null) {
    const gl = this.gl;
    const t = this.now();
    let n = 0;
    if (!list) n = Math.round(this.opts.bigCount * (this.software ? 0.1 : 1));
    else for (const { t: f } of list) n += f.sizes.length + f.specks;
    const a0 = new Float32Array(n * 4);
    const a1 = new Float32Array(n * 4);
    let i = 0;
    if (!list) {
      for (let k = 0; k < n; k++, i++) {
        a0.set([-1, 1, 0, -100], i * 4);
        home(97, k, a1, i * 4);
      }
    } else {
      const seen = new Map<string, number>();
      for (const { slot, t: f } of list) {
        const seed = slot * 131 + 17;
        const before = this.drawnCounts.get(f.slug) ?? -1;
        const born = (k: number) => (before < 0 || this.still || k < before ? -100 : t);
        // the coins (biggest first) take the first homes, nearest the body's middle
        f.sizes.forEach((sz, k) => {
          const own = self && self.slot === slot && self.rank === k;
          a0.set([slot, own ? 3 : 0, sz, -100], i * 4);
          home(seed, k, a1, i * 4);
          a1[i * 4] *= 0.85;
          i++;
        });
        for (let k = 0; k < f.specks; k++, i++) {
          a0.set([slot, 1, 0, born(k)], i * 4);
          home(seed, 1000 + k, a1, i * 4);
        }
        seen.set(f.slug, f.specks);
      }
      this.drawnCounts = seen;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst0);
    gl.bufferData(gl.ARRAY_BUFFER, a0, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst1);
    gl.bufferData(gl.ARRAY_BUFFER, a1, gl.STATIC_DRAW);
    this.count = n;
  }

  /** CSS size of the canvas and the device pixel ratio to draw at */
  resize(w: number, h: number, dpr: number) {
    this.view = { w: Math.max(1, w), h: Math.max(1, h), dpr };
    const bw = Math.round(this.view.w * dpr);
    const bh = Math.round(this.view.h * dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh || !this.fbo) {
      this.canvas.width = bw;
      this.canvas.height = bh;
      this.target();
    }
  }

  /** where the one big murmuration flies before the metas arrive (and after an error); roll: its lean */
  setBig(x: number, y: number, r: number, roll = -0.42) {
    this.big = { x, y, r, roll };
  }

  /** the words: points behind them keep `keep` of their light (a veil), coins none */
  setMasks(rects: Rect[], keep = 0.16) {
    this.masks = rects.slice(0, 2);
    this.maskKeep = keep;
  }

  setScale(scale: number) {
    this.scale = scale;
  }

  private now() {
    if (this.freeze != null) return this.freeze;
    return this.still ? 40 : (performance.now() - this.t0) / 1000;
  }

  /** The flocks to draw. null or an empty list: back into one murmuration. */
  setFlocks(list: FlockTarget[] | null, self: { slug: string; rank: number } | null = null) {
    const t = this.now();
    if (!list || list.length === 0) {
      if (this.hasData) this.settle = { start: this.still ? -100 : t, dir: 0 };
      this.hasData = false;
      if (this.still) this.build(null);
      return;
    }
    const first = !this.hasData;
    this.hasData = true;
    const want = new Map(list.slice(0, MAXF).map((f) => [f.slug, f]));
    for (const s of this.slots) if (s.tgt.slug && !want.has(s.tgt.slug)) Object.assign(s.tgt, { slug: null, alpha: 0, lit: 0 });
    const placed: { slot: number; t: FlockTarget }[] = [];
    for (const f of want.values()) {
      let idx = this.slots.findIndex((s) => s.tgt.slug === f.slug);
      const fresh = idx < 0;
      if (fresh) {
        idx = this.slots.findIndex((s) => !s.tgt.slug && s.cur.alpha < 0.02);
        if (idx < 0) idx = this.slots.findIndex((s) => !s.tgt.slug);
        if (idx < 0) continue;
      }
      const s = this.slots[idx];
      Object.assign(s.tgt, { slug: f.slug, a: f.a, b: f.b, width: f.width, alpha: 1, lit: f.lit ? 1 : 0, speckAlpha: f.speckAlpha, heat: f.heat });
      if (fresh) Object.assign(s.cur, { slug: f.slug, a: f.a, b: f.b, width: f.width, alpha: first ? 1 : 0, lit: f.lit ? 1 : 0, speckAlpha: f.speckAlpha, heat: f.heat, dx: 0, dy: 0 });
      s.cur.slug = f.slug;
      placed.push({ slot: idx, t: f });
    }
    let own: { slot: number; rank: number } | null = null;
    if (self) {
      const idx = this.slots.findIndex((s) => s.tgt.slug === self.slug);
      if (idx >= 0) own = { slot: idx, rank: self.rank };
    }
    this.build(placed, own);
    if (first || this.settle.dir === 0) {
      // the very first time: the one body holds a beat before it peels into its metas
      const hold = !this.everData && !this.still && this.freeze == null ? (this.opts.hold ?? 0) / 1000 : 0;
      this.settle = { start: this.still ? -100 : Math.max(t, hold), dir: 1 };
    }
    this.everData = true;
  }

  setFocus(slug: string | null) {
    // a pulse runs along the body from the lobe that was being read to the new one
    const prev = this.slots.find((s) => s.tgt.focus > 0.5 && s.tgt.slug);
    const next = slug ? this.slots.find((s) => s.tgt.slug === slug) : null;
    if (prev && next && prev !== next && !this.still) this.pulse = { from: (prev.cur.a + prev.cur.b) / 2, to: (next.cur.a + next.cur.b) / 2, start: this.now(), k: 1 };
    this.focusAny.tgt = slug ? 1 : 0;
    for (const s of this.slots) s.tgt.focus = slug && s.tgt.slug === slug ? 1 : 0;
  }

  /** a click or a tap: the flock bursts out in a shock ring and pours back (not under reduced motion) */
  burst(x: number, y: number) {
    if (this.still) return;
    this.burstAt = { x, y, start: this.now(), k: 1 };
  }

  /** 0 at rest .. 1 the pointer moving fast (the hawk) */
  get fast() {
    return this.ptr.fast;
  }

  setPointer(x: number, y: number, on: boolean, radius = 90) {
    if (on) {
      const now = performance.now();
      const P = this.ptr;
      const dt = Math.max(8, now - P.lt);
      if (P.lt > 0 && now - P.lt < 200) {
        // the hawk's flight, smoothed
        P.vx += (((x - P.lx) / dt) * 1000 - P.vx) * 0.35;
        P.vy += (((y - P.ly) / dt) * 1000 - P.vy) * 0.35;
      }
      P.lx = x;
      P.ly = y;
      P.lt = now;
      this.ptr.x = x;
      this.ptr.y = y;
      this.ptr.r = radius;
    }
    this.ptr.tgt = on ? 1 : 0;
  }

  /** settle progress of the field as a whole (no per-point delay), 0 to 1 */
  settled(t = this.now()) {
    const p = ramp((t - this.settle.start - 0.45) / 2.4);
    return this.settle.dir ? p : 1 - p;
  }

  /** Where each flock is right now (for the tags and for picking one under the pointer). */
  centers(): FlockCenter[] {
    const t = this.now();
    const s = this.settled(t);
    const out: FlockCenter[] = [];
    const { x: bx, y: by, r: R, roll } = this.big;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    this.slots.forEach((slot, i) => {
      const c = slot.cur;
      if (!slot.tgt.slug || c.alpha < 0.05) return;
      const layer = ((i % 2) * 2 - 1) * 0.07;
      const [qx, qy, qz] = bodyCPU((c.a + c.b) / 2, 0, layer, 0.5, 0.7, t * 0.8, this.dodge);
      const k = D / (D + qz);
      const px = qx * R * k;
      const py = qy * 0.8 * R * k;
      out.push({ slug: slot.tgt.slug, x: bx + px * cr - py * sr, y: by + px * sr + py * cr, r: Math.max(16, ((c.b - c.a) / 2) * 1.2 * R * k * 0.8), shown: s * c.alpha, lit: slot.tgt.lit > 0.5 });
    });
    return out;
  }

  /** Is anything still easing? (a still frame redraws until it isn't) */
  busy() {
    if (Math.abs(this.ptr.cur - this.ptr.tgt) > 0.01 || Math.abs(this.focusAny.cur - this.focusAny.tgt) > 0.01) return true;
    return this.slots.some((s) => Math.abs(s.cur.a - s.tgt.a) > 0.002 || Math.abs(s.cur.b - s.tgt.b) > 0.002 || Math.abs(s.cur.alpha - s.tgt.alpha) > 0.01 || Math.abs(s.cur.focus - s.tgt.focus) > 0.01);
  }

  /** Ease toward the targets and draw one frame. */
  frame() {
    const nowMs = performance.now();
    const dt = Math.min(100, nowMs - this.last);
    this.last = nowMs;
    const still = this.still;
    const k = still ? 1 : 1 - Math.exp(-dt / 500);
    const kf = still ? 1 : 1 - Math.exp(-dt / 160);
    const t = this.now();
    // folded back into one body: once the points are home, the buffer becomes the big flock's own
    if (!this.hasData && this.settle.dir === 0 && this.settle.start > -50 && t - this.settle.start > 3.4) {
      this.build(null);
      this.settle = { start: -100, dir: 0 };
    }
    this.ptr.cur += (this.ptr.tgt - this.ptr.cur) * (still ? 1 : 1 - Math.exp(-dt / 220));
    const slow = Math.exp(-dt / 260);
    this.ptr.vx *= slow;
    this.ptr.vy *= slow;
    // the hawk comes on at once and leaves slowly, so the hole closes behind it with its wave
    const sp = Math.hypot(this.ptr.vx, this.ptr.vy);
    const want = Math.min(1, Math.max(0, (sp - 160) / 520));
    this.ptr.fast += (want - this.ptr.fast) * (still ? 1 : 1 - Math.exp(-dt / (want > this.ptr.fast ? 60 : 520)));
    // the whole body yaws away from a hawk near it, and comes back round
    const side = Math.sign(this.ptr.x - this.big.x) || 1;
    const nearBody = Math.hypot(this.ptr.x - this.big.x, this.ptr.y - this.big.y) < this.big.r * 1.9 ? 1 : 0;
    const dodgeTgt = still ? 0 : -side * 0.55 * this.ptr.fast * this.ptr.cur * nearBody;
    this.dodge += (dodgeTgt - this.dodge) * (still ? 1 : 1 - Math.exp(-dt / (Math.abs(dodgeTgt) > Math.abs(this.dodge) ? 280 : 1100)));
    for (let i = 0; i < MAXF; i++) {
      const { cur, tgt } = this.slots[i];
      cur.a += (tgt.a - cur.a) * k;
      cur.b += (tgt.b - cur.b) * k;
      cur.width += (tgt.width - cur.width) * k;
      cur.alpha += (tgt.alpha - cur.alpha) * (still ? 1 : 1 - Math.exp(-dt / 700));
      cur.lit += (tgt.lit - cur.lit) * k;
      cur.focus += (tgt.focus - cur.focus) * kf;
      cur.speckAlpha += (tgt.speckAlpha - cur.speckAlpha) * k;
      cur.heat += (tgt.heat - cur.heat) * k;
      if (!tgt.slug && cur.alpha < 0.01) cur.slug = null;
      this.ua.set([cur.a, cur.b, cur.width, cur.alpha], i * 4);
      this.ub.set([cur.lit, cur.focus, cur.speckAlpha, cur.heat], i * 4);
    }
    this.focusAny.cur += (this.focusAny.tgt - this.focusAny.cur) * kf;

    const gl = this.gl;
    const L = this.loc;
    const film = !this.direct && !!this.fbo && !!this.tone;
    gl.bindFramebuffer(gl.FRAMEBUFFER, film ? this.fbo : null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, film ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.count > 0) {
      gl.useProgram(this.prog);
      gl.uniform2f(L.u_view, this.view.w, this.view.h);
      gl.uniform1f(L.u_dpr, this.view.dpr);
      gl.uniform1f(L.u_time, t);
      gl.uniform1f(L.u_scale, this.scale);
      gl.uniform1f(L.u_expo, 0.08);
      gl.uniform4f(L.u_big, this.big.x, this.big.y, this.big.r, this.hasData ? Math.max(0, 1 - this.settled(t)) : 1);
      gl.uniform1f(L.u_bigRoll, this.big.roll);
      gl.uniform2f(L.u_settle, this.settle.start, this.settle.dir);
      gl.uniform4fv(L.u_a, this.ua);
      gl.uniform4fv(L.u_b, this.ub);
      gl.uniform1f(L.u_focusAny, this.focusAny.cur);
      gl.uniform4f(L.u_ptr, this.ptr.x, this.ptr.y, this.ptr.r, this.ptr.cur);
      gl.uniform2f(L.u_ptrV, this.ptr.vx, this.ptr.vy);
      gl.uniform1f(L.u_ptrF, this.ptr.fast);
      gl.uniform1f(L.u_dodge, this.dodge);
      gl.uniform4f(L.u_burst, this.burstAt.x, this.burstAt.y, this.burstAt.start, this.burstAt.k);
      gl.uniform4f(L.u_pulse, this.pulse.from, this.pulse.to, this.pulse.start, this.pulse.k);
      const m = new Float32Array(8).fill(-1e5);
      this.masks.forEach((r, i) => m.set([r.x0, r.y0, r.x1, r.y1], i * 4));
      gl.uniform4fv(L.u_mask, m);
      gl.uniform1f(L.u_maskKeep, this.maskKeep);
      // light per point: a float target holds all of it; an 8-bit one clips at 1, so each point gives less
      gl.uniform1f(L.u_gain, film ? (this.float ? 1 : 0.6) : 0.8);
      gl.uniform1f(L.u_direct, film ? 0 : 1);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(this.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
      gl.bindVertexArray(null);
    }
    if (film) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.disable(gl.BLEND);
      gl.useProgram(this.tone);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.acc);
      gl.uniform1i(this.toneLoc.u_acc, 0);
      gl.uniform1f(this.toneLoc.u_k, this.float ? 2.1 : 3.0);
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    }
  }

  /** Free the GPU objects. The context itself stays (React may mount again on the same canvas in development). */
  destroy() {
    const gl = this.gl;
    gl.deleteProgram(this.prog);
    if (this.tone) gl.deleteProgram(this.tone);
    gl.deleteVertexArray(this.vao);
    gl.deleteVertexArray(this.empty);
    for (const b of [this.corner, this.inst0, this.inst1]) gl.deleteBuffer(b);
    if (this.acc) gl.deleteTexture(this.acc);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
  }
}
