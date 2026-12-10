import { ART, type ArtEntry, type ArtName } from "@/art/art.gen";

// Generated art, responsive. Put a PNG (from the image generator or anywhere) in src/art/generated/<name>.png; scripts/art.mjs
// writes AVIF and WebP at several widths to public/art/ and lists them in src/art/art.gen.ts. Then:
//   <Art name="mascot" alt="" sizes="(min-width: 1024px) 40vw, 90vw" priority />
// `sizes` tells the browser how wide the image shows, so a phone downloads the small file. `priority` for the hero
// image (no lazy loading). Brand sources (src/brand/) use the original PNG instead, for full quality.

export function Art({
  name,
  alt,
  sizes = "100vw",
  priority,
  className,
  imgClassName,
  placeholder = true,
}: {
  name: ArtName;
  alt: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
  placeholder?: boolean;
}) {
  const a = (ART as Record<string, ArtEntry>)[name];
  if (!a) return null;
  const set = (ext: string) => a.widths.map((w) => `/art/${name}-${w}.${ext} ${w}w`).join(", ");
  const mid = a.widths.find((w) => w >= 960) ?? a.widths[a.widths.length - 1];
  return (
    <picture className={className} data-art={name}>
      <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
      <source type="image/webp" srcSet={set("webp")} sizes={sizes} />
      <img
        src={`/art/${name}-${mid}.webp`}
        alt={alt}
        width={a.width}
        height={a.height}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : undefined}
        className={imgClassName}
        style={placeholder ? { backgroundImage: `url(${a.placeholder})`, backgroundSize: "cover" } : undefined}
      />
    </picture>
  );
}
