import { createElement, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from "react";
import { MotionConfig } from "motion/react";
import { readParam } from "./params";

// Motion plumbing with no motion of its own: the site brings every animation.
//   useReducedMotion()   true for prefers-reduced-motion, or ?motion=calm (?motion=full forces motion on); true
//                        on the server and during hydration, so effects never start motion too early
//   <MotionRoot>         puts data-motion="calm|full" on <html> and tells Motion (motion/react) the same
//   useInView(ref)       whether an element is on screen
//   useReveal() / <Reveal>  data-reveal="hidden|shown" once an element scrolls in (shown at once when calm);
//                        style the two states in the site's CSS
//   useIdleLoop(ref, onFrame?)  pauses every animation inside ref while it is off screen, the tab is hidden or
//                        motion is calm; runs onFrame (canvas, Three.js) only while active. Returns { active }.
// Endless CSS loops: mark them data-loop (kit.css stops them when calm) or use Tailwind's motion-safe: variant.

const query = "(prefers-reduced-motion: reduce)";
const listeners = new Set<() => void>();
let mq: MediaQueryList | null = null;
function subscribe(l: () => void) {
  if (!mq && typeof matchMedia !== "undefined") {
    mq = matchMedia(query);
    mq.addEventListener("change", () => listeners.forEach((f) => f()));
  }
  listeners.add(l);
  return () => listeners.delete(l);
}
function calmNow() {
  const forced = readParam("motion");
  if (forced === "calm") return true;
  if (forced === "full") return false;
  return typeof matchMedia !== "undefined" && matchMedia(query).matches;
}

/** True when the visitor asked for less motion. Also true on the server and while the page hydrates, so nothing
 *  starts moving before the visitor's preference is known: start animations in an effect that depends on it, and
 *  clean them up with a revert (gsap.context().revert(), not kill(), which leaves elements mid-tween). */
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, calmNow, () => true);
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function MotionRoot({ children }: { children: ReactNode }) {
  const calm = useReducedMotion();
  useIsoLayoutEffect(() => {
    document.documentElement.dataset.motion = calm ? "calm" : "full";
  }, [calm]);
  return <MotionConfig reducedMotion={calm ? "always" : "never"}>{children}</MotionConfig>;
}

/** Whether the element is on screen (any part of it, widened by rootMargin). */
export function useInView(ref: RefObject<Element | null>, { rootMargin = "0px", once = false }: { rootMargin?: string; once?: boolean } = {}) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        setInView(e.isIntersecting);
        if (e.isIntersecting && once) io.disconnect();
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin, once]);
  return inView;
}

/** Scroll reveal: `shown` turns true once the element is 10% into the viewport, and stays. The server renders it
 *  shown (no JavaScript, no hidden content); anything already on screen when the page wakes up stays shown, so
 *  nothing flashes out and back in. For an entrance on the first screen, animate it directly (Motion, GSAP). */
export function useReveal<T extends Element = HTMLDivElement>({ rootMargin = "0px 0px -10% 0px" }: { rootMargin?: string } = {}) {
  const ref = useRef<T>(null);
  const calm = useReducedMotion();
  const [seen, setSeen] = useState(false);
  const inView = useInView(ref, { rootMargin, once: true });
  useIsoLayoutEffect(() => {
    if (calm || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) setSeen(true);
  }, [calm]);
  useEffect(() => {
    if (inView) setSeen(true);
  }, [inView]);
  return { ref, shown: calm || seen };
}

/** A wrapper that carries data-reveal="hidden|shown". It adds no style: write the transition in the site's CSS,
 *  for example `[data-reveal="hidden"] { opacity: 0; translate: 0 1rem }` plus a transition on [data-reveal]. */
export function Reveal({ as = "div", className, children, delay }: { as?: "div" | "section" | "li" | "span" | "article"; className?: string; children?: ReactNode; /** ms, set as --reveal-delay */ delay?: number }) {
  const { ref, shown } = useReveal<HTMLElement>();
  return createElement(as, { ref, className, "data-reveal": shown ? "shown" : "hidden", style: delay ? ({ "--reveal-delay": `${delay}ms` } as CSSProperties) : undefined }, children);
}

/** Keep idle animations cheap: everything inside `ref` pauses off screen, in a hidden tab and when motion is calm.
 *  CSS animations pause through data-idle="paused" (kit.css); Web Animations (Motion, element.animate) are paused
 *  directly. `onFrame(dt, t)` is a requestAnimationFrame loop that only runs while active: use it for canvas
 *  or WebGL, or pass `active` to React Three Fiber as <Canvas frameloop={active ? "always" : "demand"}> ("demand"
 *  still draws the first frame and any change, so a calm or off-screen scene is a still, not a blank). */
export function useIdleLoop<T extends Element = HTMLDivElement>(onFrame?: (dt: number, t: number) => void, { rootMargin = "100px" }: { rootMargin?: string } = {}) {
  const ref = useRef<T>(null);
  const calm = useReducedMotion();
  const onScreen = useInView(ref, { rootMargin });
  const visible = useSyncExternalStore(
    (l) => {
      document.addEventListener("visibilitychange", l);
      return () => document.removeEventListener("visibilitychange", l);
    },
    () => !document.hidden,
    () => true,
  );
  const active = onScreen && visible && !calm;
  const frame = useRef(onFrame);
  frame.current = onFrame;
  useEffect(() => {
    const el = ref.current as (Element & { dataset?: DOMStringMap }) | null;
    if (!el) return;
    if (el instanceof HTMLElement || el instanceof SVGElement) el.dataset.idle = active ? "running" : "paused";
    for (const a of el.getAnimations({ subtree: true })) {
      if (a instanceof CSSAnimation) continue; // handled by the data-idle CSS rule
      if (active) {
        if (a.playState === "paused") a.play();
      } else if (a.playState === "running") a.pause();
    }
    if (!active || !frame.current) return;
    let id = 0;
    let last = performance.now();
    const tick = (t: number) => {
      frame.current?.(t - last, t);
      last = t;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active]);
  return { ref, active };
}
