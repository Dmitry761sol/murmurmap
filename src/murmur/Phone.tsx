import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Art, pct, usd, useIdleLoop, useReducedMotion } from "@/kit";
import { tone } from "./bits";
import { FieldEngine } from "./field/engine";
import { Mark } from "./mark";
import { layoutLobes, pickMetas, speckUnit } from "./field/layout";
import type { MetaBoard } from "./types";

// The app on a phone: the product render (src/art/generated/device.png) with the real field drawn onto its screen,
// in the render's perspective. The flocks are the board's metas, one point per coin, the lit one in the accent, so
// the phone shows what the app shows right now instead of the render's made-up points. Hover or tap the phone and
// the flocks part around your finger, as in the field up top.

// the screen's corners in the render's own pixels (787 × 1180), measured from the image: top left, top right,
// bottom right, bottom left
const ART_W = 787;
const QUAD: [number, number][] = [
  [211, 52],
  [614, 103],
  [617, 1134],
  [216, 1113],
];
// the screen as the app lays it out (CSS px before the perspective)
const SW = 400;
const SH = 1060;

/** the CSS matrix3d that maps the SW × SH rectangle onto QUAD (a square-to-quad projective map) */
function quadMatrix() {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = QUAD;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  const m = [a / SW, d / SW, 0, g / SW, b / SH, e / SH, 0, h / SH, 0, 0, 1, 0, x0, y0, 0, 1];
  // the same map as a 3 × 3 homography (rows), for taking the pointer back onto the screen
  const H = [a / SW, b / SH, x0, d / SW, e / SH, y0, g / SW, h / SH, 1];
  return { css: `matrix3d(${m.map((v) => +v.toFixed(8)).join(",")})`, H };
}
const { css: MATRIX, H } = quadMatrix();

/** a point on the render (its own pixels) back to the screen's layout px */
function toScreen(X: number, Y: number): [number, number] {
  const [a, b, c, d, e, f, g, h, i] = H;
  // inverse of [[a b c][d e f][g h i]] applied to (X, Y, 1)
  const A = e * i - f * h;
  const B = c * h - b * i;
  const C = b * f - c * e;
  const D = f * g - d * i;
  const E = a * i - c * g;
  const F = c * d - a * f;
  const G = d * h - e * g;
  const Hh = b * g - a * h;
  const I = a * e - b * d;
  const w = G * X + Hh * Y + I;
  return [(A * X + B * Y + C) / w, (D * X + E * Y + F) / w];
}

export function Phone({ board }: { board: MetaBoard | null }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tagRef = useRef<HTMLSpanElement>(null);
  const engine = useRef<FieldEngine | null>(null);
  const calm = useReducedMotion();
  const [k, setK] = useState(416 / ART_W);
  const [pinned, setPinned] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / ART_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // the same engine as the field, at phone scale
  const tick = useCallback(() => {
    const e = engine.current;
    if (!e) return;
    e.frame();
    placeTag();
  }, []);
  const { ref } = useIdleLoop<HTMLDivElement>(tick);
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    let e: FieldEngine;
    try {
      e = new FieldEngine(c, { bigCount: 6000 });
    } catch (err) {
      console.warn("phone: the engine didn't start, the screen stays dark", err);
      setFailed(true);
      return;
    }
    e.resize(SW, SH, Math.min(window.devicePixelRatio || 1, 1.25));
    e.setMasks([], 1);
    e.setBig(SW / 2, SH * 0.44, SW * 0.62, -1.2);
    e.setScale(1.6);
    engine.current = e;
    e.frame();
    return () => {
      e.destroy();
      if (engine.current === e) engine.current = null;
    };
  }, []);

  const metas = useMemo(() => (board?.metas.length ? pickMetas(board, 9) : []), [board]);
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    if (!board?.metas.length) return e.setFlocks(null);
    const unit = speckUnit(metas, e.software ? 1500 : 15000, e.software ? 500 : 5000);
    e.setFlocks(layoutLobes(board, 9, unit, 1.5), board.self);
    e.frame();
  }, [board, metas]);
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    e.still = calm;
    e.setFocus(pinned);
    e.frame();
    placeTag();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, pinned, board]);

  const lit = board?.lit ? metas.find((m) => m.slug === board.lit) ?? null : null;
  const open = (pinned && metas.find((m) => m.slug === pinned)) || lit || metas[0] || null;
  const openRef = useRef(open);
  openRef.current = open;
  const placeTag = () => {
    const e = engine.current;
    const tag = tagRef.current;
    const o = openRef.current;
    if (!e || !tag || !o) return;
    const c = e.centers().find((x) => x.slug === o.slug);
    if (!c) return;
    const x = Math.min(SW - tag.offsetWidth - 14, Math.max(14, c.x - tag.offsetWidth / 2));
    const y = Math.max(120, c.y - c.r * 1.05 - tag.offsetHeight - 8);
    tag.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  };

  // the pointer, mapped back onto the screen: invert the perspective with the element's own transform
  const at = (ev: React.PointerEvent<HTMLDivElement>) => {
    const box = wrap.current!.getBoundingClientRect();
    return toScreen((ev.clientX - box.left) / k, (ev.clientY - box.top) / k);
  };
  const onMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const [x, y] = at(ev);
    const inside = x > -40 && x < SW + 40 && y > -40 && y < SH + 40;
    engine.current?.setPointer(x, y, inside && (ev.pointerType === "mouse" || ev.buttons > 0), 110);
  };
  const off = () => engine.current?.setPointer(0, 0, false);
  const onClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    const e = engine.current;
    if (!e) return;
    const [x, y] = at(ev as unknown as React.PointerEvent<HTMLDivElement>);
    let best: { slug: string; d: number } | null = null;
    for (const c of e.centers()) {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < c.r * 1.2 + 20 && (!best || d < best.d)) best = { slug: c.slug, d };
    }
    setPinned(best && best.slug !== pinned ? best.slug : null);
  };

  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[22rem] min-[900px]:max-w-[26rem]">
      <div ref={wrap} className="relative cursor-crosshair" onPointerMove={onMove} onPointerLeave={off} onPointerUp={(e) => e.pointerType !== "mouse" && window.setTimeout(off, 380)} onClick={onClick} style={{ touchAction: "pan-y" }}>
        <Art name="device" alt="The Murmur Map app on a graphite phone, showing the board's flocks right now: one bright point per Solana coin, the flock around it its money, the meta up most this hour lit violet." sizes="(min-width: 900px) 416px, 352px" imgClassName="h-auto w-full" />
        {/* always mounted (the engine needs its canvas); before the data it is the app's dark screen */}
        <div className="m-phone-screen" aria-hidden="true" style={{ width: SW, height: SH, transform: `scale(${k}) ${MATRIX}` }}>
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" data-phone-field data-failed={failed || undefined} />
          <div className="m-phone-bar">
            <Mark size={26} ink="#ebebeb" />
            <span>{board?.metas.length ? `${board.metas.length} metas` : "Reading"}</span>
          </div>
          {open && (
            <span ref={tagRef} className="m-tag" data-lit={open.slug === board?.lit ? "true" : undefined} data-shown="true" style={{ fontSize: "1.05rem", padding: "0.45rem 0.6rem" }}>
              {open.name}
              {open.change.h1 != null && <i>{pct(open.change.h1)}</i>}
            </span>
          )}
          {open && (
            <div className="m-phone-sheet">
              <p className="m-phone-sheet-k">{pinned ? "Pinned" : open.slug === board?.lit ? "Up most this hour" : "In focus"}</p>
              <p className="m-phone-sheet-name">
                {open.name} <span className={tone(open.change.h1)}>{pct(open.change.h1)}</span>
              </p>
              <p className="m-phone-sheet-facts">
                {usd(open.marketCap)} · {open.coins} coins · {open.leaders[0]?.symbol ?? "–"} leads
              </p>
            </div>
          )}
          <span className="m-phone-island" />
        </div>
      </div>
    </div>
  );
}
