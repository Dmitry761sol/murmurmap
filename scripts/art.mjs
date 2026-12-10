// Generated art → responsive images. For every PNG/JPEG/WebP in src/art/generated/ (from the image generator or
// anywhere), writes AVIF and WebP at several widths to public/art/<name>-<width>.<ext> and lists them in
// src/art/art.gen.ts for <Art name="…" /> (src/kit/Art.tsx). Only redoes what changed; removes outputs whose
// source is gone. Runs before dev and build, and on its own with `pnpm art`. No browser, so no lock.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join, parse } from "node:path";
import { root } from "./lib.mjs";

const SRC = join(root, "src", "art", "generated");
const OUT = join(root, "public", "art");
const GEN = join(root, "src", "art", "art.gen.ts");
const WIDTHS = [480, 960, 1440, 1920, 2560];
const FORMATS = { avif: { quality: 55, effort: 4 }, webp: { quality: 82 } };

mkdirSync(SRC, { recursive: true });
mkdirSync(OUT, { recursive: true });
const files = readdirSync(SRC).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort();

let sharp = null;
if (files.length) {
  sharp = (await import("sharp")).default;
  sharp.concurrency(2);
}

const entries = {};
const keep = new Set();
let made = 0;
for (const f of files) {
  const name = parse(f).name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!name) continue;
  const src = join(SRC, f);
  const srcTime = statSync(src).mtimeMs;
  const img = sharp(src);
  const meta = await img.metadata();
  const top = Math.min(meta.width, WIDTHS[WIDTHS.length - 1]);
  const widths = [...new Set([...WIDTHS.filter((w) => w < top), top])];
  for (const w of widths)
    for (const [ext, opts] of Object.entries(FORMATS)) {
      const file = `${name}-${w}.${ext}`;
      keep.add(file);
      const dest = join(OUT, file);
      if (existsSync(dest) && statSync(dest).mtimeMs >= srcTime) continue;
      await sharp(src).resize({ width: w, withoutEnlargement: true })[ext](opts).toFile(dest);
      made++;
    }
  const tiny = await sharp(src).resize({ width: 16 }).webp({ quality: 40 }).toBuffer();
  entries[name] = { width: meta.width, height: meta.height, widths, placeholder: `data:image/webp;base64,${tiny.toString("base64")}` };
}

let removed = 0;
for (const f of readdirSync(OUT)) {
  if (/\.(avif|webp)$/.test(f) && !keep.has(f)) {
    unlinkSync(join(OUT, f));
    removed++;
  }
}

const body = `// Written by scripts/art.mjs from src/art/generated/. Do not edit: drop images in src/art/generated/ and run
// pnpm art (pnpm dev and pnpm build run it too).

export interface ArtEntry {
  width: number;
  height: number;
  widths: number[];
  /** a tiny blurred WebP, for the moment before the image arrives */
  placeholder: string;
}

export const ART = ${JSON.stringify(entries, null, 2)} satisfies Record<string, ArtEntry>;
export type ArtName = keyof typeof ART;
`;
if (!existsSync(GEN) || readFileSync(GEN, "utf8") !== body) writeFileSync(GEN, body);
if (files.length || removed) console.log(`art: ${files.length} source(s), ${made} file(s) written, ${removed} removed (public/art/)`);
