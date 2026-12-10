import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useCopy, type CopyState } from "./copy";
import { midTrunc } from "./format";
import { useLaunch } from "./launch";

// The contract address. Before launch: "soon", no address. Live: middle-truncated, copies on tap with "Copied"
// feedback, and shows the full address (selected, ready to copy by hand) when copying fails.
// Restyle with classNames (merged over the plain defaults) or `unstyled` (yours only), or with CSS on
// [data-kit="contract"][data-state="idle|copied|failed|soon"].

export interface ContractClassNames {
  root?: string;
  button?: string;
  address?: string;
  label?: string;
  full?: string;
  soon?: string;
}

const PLAIN: Required<ContractClassNames> = {
  root: "flex flex-col items-start gap-2",
  button: "inline-flex min-h-11 items-center gap-3 rounded-md border border-neutral-300 bg-white px-4 text-neutral-900 hover:bg-neutral-50",
  address: "tabular-nums",
  label: "text-neutral-600",
  full: "max-w-full break-all text-sm text-neutral-700 select-all",
  soon: "text-neutral-600",
};

export function ContractAddress({
  address,
  head = 4,
  tail = 4,
  labels,
  className,
  classNames,
  unstyled,
  forced,
}: {
  /** defaults to the launch contract from project.json (null before launch) */
  address?: string | null;
  head?: number;
  tail?: number;
  labels?: Partial<{ soon: string; copy: string; copied: string; failed: string }>;
  className?: string;
  classNames?: ContractClassNames;
  unstyled?: boolean;
  /** show a state without tapping (the /kit page) */
  forced?: CopyState;
}) {
  const launch = useLaunch();
  const ca = address === undefined ? launch.contract : address;
  const { state, copy } = useCopy(ca ?? "", forced);
  const l = { soon: "Contract address soon", copy: "Copy", copied: "Copied", failed: "Couldn't copy. Here it is:", ...labels };
  const c = (k: keyof ContractClassNames) => (unstyled ? classNames?.[k] : cn(PLAIN[k], classNames?.[k]));
  const fullRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // on failure, select the full address so a long-press or Ctrl+C copies it
    if (state !== "failed" || forced || !fullRef.current) return;
    const range = document.createRange();
    range.selectNodeContents(fullRef.current);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, [state, forced]);

  if (!ca)
    return (
      <div data-kit="contract" data-state="soon" className={cn(c("root"), className)}>
        <span className={c("soon")}>{l.soon}</span>
      </div>
    );
  return (
    <div data-kit="contract" data-state={state} className={cn(c("root"), className)}>
      <button type="button" data-kit="contract-copy" className={c("button")} onClick={copy} aria-label={`Copy contract address ${ca}`} title={ca}>
        <span data-kit="contract-address" className={c("address")}>
          {midTrunc(ca, head, tail)}
        </span>
        <span data-kit="contract-label" className={c("label")} aria-hidden="true">
          {state === "copied" ? l.copied : l.copy}
        </span>
      </button>
      <span className="sr-only" role="status">
        {state === "copied" ? l.copied : state === "failed" ? l.failed : ""}
      </span>
      {state === "failed" && (
        <p data-kit="contract-full" className={c("full")}>
          <span aria-hidden="true">{l.failed} </span>
          <span ref={fullRef}>{ca}</span>
        </p>
      )}
    </div>
  );
}
