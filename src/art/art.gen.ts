// Written by scripts/art.mjs from src/art/generated/. Do not edit: drop images in src/art/generated/ and run
// pnpm art (pnpm dev and pnpm build run it too).

export interface ArtEntry {
  width: number;
  height: number;
  widths: number[];
  /** a tiny blurred WebP, for the moment before the image arrives */
  placeholder: string;
}

export const ART = {
  "device": {
    "width": 787,
    "height": 1180,
    "widths": [
      480,
      787
    ],
    "placeholder": "data:image/webp;base64,UklGRlYAAABXRUJQVlA4IEoAAABwAwCdASoQABgAPu1iqU2ppaOiMAgBMB2JaQAAQTOuQ4mjmAAA/vNQuXR11fZlomFzfwrpQexQ7o4+b0Ep09XfaSCiAXuXA/LAAA=="
  }
} satisfies Record<string, ArtEntry>;
export type ArtName = keyof typeof ART;
