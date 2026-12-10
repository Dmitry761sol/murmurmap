/// <reference types="vite/client" />
import { useEffect, type ReactNode } from "react";
import { HeadContent, Link, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { MotionRoot, WalletProvider } from "@/kit";
import { project, ticker } from "@/project";
import appCss from "../styles.css?url";

// The document: head from project.json and the brand kit in public/kit/ (written by pnpm brand), the wallet and
// motion providers around every page.

const title = `${project.name} · ${ticker}`;
const description = project.oneLiner;
const site = project.links.site?.replace(/\/$/, "") ?? null;
const ogImage = `${site ?? ""}/kit/og.png`;
const xHandle = project.links.x?.match(/(?:x|twitter)\.com\/([^/?#]+)/)?.[1] ?? null;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title },
      { name: "description", content: description },
      { name: "theme-color", content: project.themeColor ?? "#ffffff" },
      // lets the scripts tell this site's server from another one on the same port
      { name: "tonka:slug", content: project.slug },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: project.name },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: ogImage },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      ...(site ? [{ property: "og:url", content: site }] : []),
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: ogImage },
      ...(xHandle ? [{ name: "twitter:site", content: `@${xHandle}` }] : []),
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/kit/favicon.svg", sizes: "any" },
      { rel: "icon", href: "/kit/favicon.ico", sizes: "48x48" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/kit/favicon-32.png" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/kit/favicon-16.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/kit/apple-touch-icon.png" },
      { rel: "manifest", href: "/kit/site.webmanifest" },
    ],
  }),
  shellComponent: Document,
  component: Root,
  notFoundComponent: NotFound,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function Root() {
  // scripts (qa, shot, brand) wait for this before they click: a click before hydration does nothing
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);
  return (
    <MotionRoot>
      <WalletProvider>
        <Outlet />
      </WalletProvider>
    </MotionRoot>
  );
}

function NotFound() {
  return (
    <main className="mx-auto flex min-h-svh max-w-5xl flex-col items-start justify-center gap-4 px-4">
      <h1 className="text-3xl">Nothing here</h1>
      <Link to="/" className="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-4">
        Back to {project.name}
      </Link>
    </main>
  );
}
