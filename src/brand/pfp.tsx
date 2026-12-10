import { Mark } from "@/murmur/mark";
import { Frame } from "./frame";
import { PFP_LOOKS, PfpFlock } from "./pfp-flock";

// The PFP (1000×1000). The one in use is the Wing mark as a lit murmuration (./pfp-flock.tsx). ?v= picks a version
// for comparison sheets: v1 is the first PFP (the flat mark on a glow, builds/murmur/kit-v1/pfp.png); a to e are the
// options in builds/murmur/kit-v2-options.jpg (e is the one in use).
export default function Pfp() {
  const v = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("v");
  if (v === "v1") return <PfpV1 />;
  return <PfpFlock look={PFP_LOOKS[v ?? ""] ?? PFP_LOOKS.e} />;
}

// v1: the mark, one starling in flight, in dusk violet on a dusk glow; 560² keeps its corners inside radius 420.
function PfpV1() {
  return (
    <Frame w={1000} h={1000} style={{ display: "grid", placeItems: "center", background: "radial-gradient(circle at 50% 46%, #2b2160 0%, #171236 36%, #08070f 72%)" }}>
      <div data-keep="mark" style={{ width: 560, height: 560, display: "grid", placeItems: "center" }}>
        <Mark size={560} ink="#a48bff" />
      </div>
    </Frame>
  );
}
