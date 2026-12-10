import { Mark } from "@/murmur/mark";
import { BANNER_LOOKS, BannerFlock } from "./banner-flock";
import { Cross, FieldArt } from "./field-art";
import { Frame } from "./frame";

// The X banner (1500×500). The one in use is one vast lit murmuration (./banner-flock.tsx). ?v= picks a version for
// comparison sheets: v1 is the first banner (the mark and the field, builds/murmur/kit-v1/banner.png); a, b, c are the
// options in builds/murmur/kit-v2-options.jpg (b is the one in use).
export default function Banner() {
  const v = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("v");
  if (v === "v1") return <BannerV1 />;
  return <BannerFlock look={BANNER_LOOKS[v ?? ""] ?? BANNER_LOOKS.b} />;
}

// v1: the mark on the left, the field at dusk on the right, no words. The flocks sit right of the profile picture and
// inside the phone crop (data-keep: pnpm brand measures it).
const FLOCKS = [
  { x: 640, y: 250, r: 58, coins: 30, dust: 260 },
  { x: 820, y: 170, r: 46, coins: 22, dust: 200 },
  { x: 900, y: 320, r: 70, coins: 34, dust: 380 },
  { x: 1070, y: 215, r: 52, coins: 26, dust: 300, lit: true },
  { x: 1220, y: 330, r: 44, coins: 18, dust: 180 },
  { x: 1300, y: 160, r: 36, coins: 14, dust: 140 },
  { x: 1410, y: 270, r: 22, coins: 8, dust: 60 },
];

function BannerV1() {
  return (
    <Frame w={1500} h={500}>
      <svg width={1500} height={500} viewBox="0 0 1500 500" style={{ position: "absolute", inset: 0, width: 1500, height: 500 }}>
        <line x1={0} y1={70} x2={1500} y2={70} stroke="#1c1c1c" />
        <line x1={0} y1={430} x2={1500} y2={430} stroke="#1c1c1c" />
        <line x1={520} y1={0} x2={520} y2={500} stroke="#1c1c1c" />
        <Cross x={520} y={70} />
        <Cross x={520} y={430} />
      </svg>
      <div data-keep="the mark" style={{ position: "absolute", left: 200, top: 140, width: 130, height: 130 }}>
        <Mark size={130} ink="#ebebeb" />
      </div>
      <svg data-keep="the field" width={940} height={340} viewBox="540 80 940 340" style={{ position: "absolute", left: 540, top: 80, width: 940, height: 340, overflow: "hidden" }}>
        <FieldArt flocks={FLOCKS} t={22} seed={5} />
      </svg>
    </Frame>
  );
}
