import { useEffect, useRef, useState, type ComponentType } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";

// Dev only: renders one brand source (src/brand/<kind>.tsx or .svg) at its design size, scaled to ?w=, for
// scripts/brand.mjs to photograph. Sets data-brand-ready on the stage once fonts and images are in.
// Not part of the site: in a production build this route is a 404.

export const BRAND_SIZES: Record<string, [number, number]> = {
  pfp: [1000, 1000],
  icon: [512, 512],
  favicon: [48, 48],
  "favicon-solid": [48, 48],
  banner: [1500, 500],
  post: [1200, 675],
  "launch-card": [1200, 675],
  "post-tap": [1200, 675],
  "post-board": [1200, 675],
  "post-edge": [1200, 675],
  "post-holders": [1200, 675],
  "post-seven": [1200, 675],
  og: [1200, 630],
};

type Load<T> = (() => Promise<T>) | undefined;
const TSX: Record<string, Load<{ default: ComponentType }>> = import.meta.env.DEV ? import.meta.glob<{ default: ComponentType }>("../brand/*.tsx") : {};
const SVG: Record<string, Load<string>> = import.meta.env.DEV ? import.meta.glob<string>("../brand/*.svg", { query: "?raw", import: "default" }) : {};

export const Route = createFileRoute("/brand/$kind")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({ w: Number(s.w) || undefined }),
  beforeLoad: ({ params }) => {
    if (!import.meta.env.DEV || !BRAND_SIZES[params.kind]) throw notFound();
  },
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
  component: BrandStage,
});

function BrandStage() {
  const { kind } = Route.useParams();
  const { w } = Route.useSearch();
  const [dw, dh] = BRAND_SIZES[kind];
  const scale = (w ?? dw) / dw;
  const [art, setArt] = useState<{ Comp?: ComponentType; svg?: string; missing?: boolean } | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.dataset.brand = "";
    const tsx = TSX[`../brand/${kind}.tsx`];
    const svg = SVG[`../brand/${kind}.svg`];
    if (tsx && svg) throw new Error(`src/brand/${kind}: keep either the .tsx or the .svg, not both`);
    if (tsx) tsx().then((m) => setArt({ Comp: m.default }));
    else if (svg) svg().then((s) => setArt({ svg: s }));
    else setArt({ missing: true });
  }, [kind]);

  useEffect(() => {
    const el = stage.current;
    if (!art || !el) return;
    let cancelled = false;
    (async () => {
      await document.fonts.ready;
      const imgs = [...el.querySelectorAll("img")].map((i) => i.decode().catch(() => {}));
      const svgImgs = [...el.querySelectorAll("image")].map((i) => {
        const href = i.getAttribute("href") ?? i.getAttribute("xlink:href");
        if (!href) return Promise.resolve();
        const im = new Image();
        im.src = href;
        return im.decode().catch(() => {});
      });
      await Promise.all([...imgs, ...svgImgs]);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!cancelled) el.dataset.brandReady = art.missing ? "missing" : "yes";
    })();
    return () => {
      cancelled = true;
    };
  }, [art]);

  return (
    <>
      <style>{`html[data-brand],html[data-brand] body{background:transparent!important;margin:0}#brand-stage svg{display:block;width:100%;height:100%}`}</style>
      <div id="brand-stage" ref={stage} data-kind={kind} style={{ width: dw, height: dh, zoom: scale, overflow: "hidden", position: "relative" }}>
        {art?.Comp ? <art.Comp /> : art?.svg ? <div style={{ width: dw, height: dh }} dangerouslySetInnerHTML={{ __html: art.svg }} /> : null}
      </div>
    </>
  );
}
