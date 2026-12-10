// Post 2 (the disclosure) renders as post-tap.png. ?v= picks a version for comparison sheets: v1 is the first
// post 2 (./post-reveal.tsx); a, b and c are the redesign's options; no ?v= is the one in use.
import PostReveal from "./post-reveal";
import { OPEN_DEFAULT, PostOpen, type OpenLook } from "./post-open";
import { INSIDE_DEFAULT, PostInside } from "./post-inside";

export default function PostTap() {
  const v = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("v");
  if (v === "v1") return <PostReveal />;
  if (v === "b") return <PostInside look={INSIDE_DEFAULT} />;
  if (v === "c") return <PostOpen look={OPEN_UNDER} />;
  return <PostOpen look={OPEN_DEFAULT} />;
}

// option c: the same burst seen higher in the frame, a cyan core, the headline in one line under it
const OPEN_UNDER: OpenLook = {
  tap: { x: 600, y: 250 },
  hot: "#5fe3ff",
  layout: "under",
  path: [
    [1260, 760, 4.4],
    [1040, 560, 6.4],
    [800, 360, 8.6],
    [600, 250, 10],
    [420, 235, 12],
    [250, 270, 15],
    [100, 310, 19],
    [-50, 360, 24],
  ],
};
