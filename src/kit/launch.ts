import { project } from "@/project";
import { EXAMPLE_CONTRACT } from "./data/example";
import { useParam } from "./params";

// Launch state, from project.json: "soon" until `contract` is set, then "live".
// ?launch=live previews the live state before launch (with the example contract); ?launch=soon the opposite.

export type LaunchState = "soon" | "live";
export interface Launch {
  state: LaunchState;
  contract: string | null;
  /** true when the contract is the example one (a preview) */
  example: boolean;
}

export function launchFrom(contract: string | null, forced?: string | null): Launch {
  if (forced === "soon") return { state: "soon", contract: null, example: false };
  if (contract) return { state: "live", contract, example: false };
  if (forced === "live") return { state: "live", contract: EXAMPLE_CONTRACT, example: true };
  return { state: "soon", contract: null, example: false };
}

export function useLaunch(): Launch {
  return launchFrom(project.contract, useParam("launch"));
}
