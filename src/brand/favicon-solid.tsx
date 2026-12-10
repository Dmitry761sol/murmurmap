import { Mark } from "@/murmur/mark";
import { Frame } from "./frame";

// The favicon (48×48, also 16 and 32): the mark, nearly edge to edge, so it reads in a tab.
export default function Favicon() {
  return (
    <Frame w={48} h={48} style={{ display: "grid", placeItems: "center", borderRadius: 10 }}>
      <Mark size={46} ink="#a48bff" />
    </Frame>
  );
}
