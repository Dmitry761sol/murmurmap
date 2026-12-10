import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

// Ports come from project.json: dev on `port`, preview (what QA tests) on `port + 100`.
const project = JSON.parse(readFileSync(new URL("./project.json", import.meta.url), "utf8")) as { port: number };
const port = Number(project.port);

// Vercel (owner, 2026-11-03: every site deploys on Vercel). When Vercel builds the site it sets VERCEL=1, and Nitro
// turns the build into Vercel's output (.vercel/output: static files plus one server function). `pnpm vercel-check`
// does the same locally with NITRO_PRESET=vercel. Every other build stays as it was: dist/ for vite preview, QA and
// the exported serve.mjs.
const vercel = !!process.env.VERCEL || process.env.NITRO_PRESET === "vercel";

export default defineConfig({
  server: { host: "127.0.0.1", port, strictPort: true },
  preview: { host: "127.0.0.1", port: port + 100, strictPort: true },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [tailwindcss(), tanstackStart(), ...(vercel ? [nitro({ preset: "vercel" })] : []), viteReact()],
});
