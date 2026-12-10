import { Mark } from "@/murmur/mark";
import { Frame } from "./frame";

// The app icon (512×512, also 180 and 192): the mark in violet on black. Full bleed: iOS and Android round it.
export default function Icon() {
  return (
    <Frame w={512} h={512} style={{ display: "grid", placeItems: "center" }}>
      <Mark size={340} ink="#a48bff" />
    </Frame>
  );
}
