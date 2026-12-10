import { cn } from "@/lib/utils";
import { ticker as projectTicker } from "@/project";
import { useLaunch } from "./launch";

// How to buy: Phantom, then SOL, then buy (pump.fun or Jupiter, for the contract). As data (buySteps) and as a plain
// list (HowToBuy). No step numbers: the order is the list's own. Before launch the last step says "soon".

export const WALLET_INSTALL = {
  phantom: "https://phantom.com/download",
  solflare: "https://solflare.com/download",
  backpack: "https://backpack.app/download",
} as const;

export function buyLinks(contract: string) {
  return {
    pumpfun: `https://pump.fun/coin/${contract}`,
    jupiter: `https://jup.ag/swap/SOL-${contract}`,
    dexscreener: `https://dexscreener.com/solana/${contract}`,
  };
}

export interface BuyStep {
  id: "wallet" | "sol" | "buy";
  title: string;
  line: string;
  links: { label: string; href: string }[];
}

export function buySteps({ contract, ticker = projectTicker }: { contract: string | null; ticker?: string }): BuyStep[] {
  const links = contract ? buyLinks(contract) : null;
  return [
    { id: "wallet", title: "Get Phantom", line: "A free Solana wallet.", links: [{ label: "Get Phantom", href: WALLET_INSTALL.phantom }] },
    { id: "sol", title: "Add SOL", line: "Buy some in Phantom, or send it in.", links: [] },
    {
      id: "buy",
      title: `Buy ${ticker}`,
      line: links ? "Swap SOL for it." : "Soon. The contract goes up here at launch.",
      links: links
        ? [
            { label: "pump.fun", href: links.pumpfun },
            { label: "Jupiter", href: links.jupiter },
          ]
        : [],
    },
  ];
}

export interface HowToBuyClassNames {
  root?: string;
  step?: string;
  title?: string;
  line?: string;
  links?: string;
  link?: string;
}

const PLAIN: Required<HowToBuyClassNames> = {
  root: "grid gap-4 sm:grid-cols-3",
  step: "flex flex-col gap-2 rounded-md border border-neutral-200 p-4",
  title: "text-lg text-neutral-900",
  line: "text-neutral-600",
  links: "flex flex-wrap gap-2",
  link: "inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-4 text-neutral-900 hover:bg-neutral-50",
};

export function HowToBuy({ contract, className, classNames, unstyled }: { contract?: string | null; className?: string; classNames?: HowToBuyClassNames; unstyled?: boolean }) {
  const launch = useLaunch();
  const steps = buySteps({ contract: contract === undefined ? launch.contract : contract });
  const c = (k: keyof HowToBuyClassNames) => (unstyled ? classNames?.[k] : cn(PLAIN[k], classNames?.[k]));
  return (
    <ol data-kit="buy" data-state={launch.state} className={cn(c("root"), className)}>
      {steps.map((s) => (
        <li key={s.id} data-step={s.id} className={c("step")}>
          <span className={c("title")}>{s.title}</span>
          <span className={c("line")}>{s.line}</span>
          {s.links.length > 0 && (
            <span className={c("links")}>
              {s.links.map((l) => (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className={c("link")}>
                  {l.label}
                </a>
              ))}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
