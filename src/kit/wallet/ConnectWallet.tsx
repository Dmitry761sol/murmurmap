import { forwardRef, useSyncExternalStore, type ComponentPropsWithoutRef } from "react";
import { DropdownMenu, Popover } from "radix-ui";
import type { Wallet } from "@wallet-standard/base";
import { cn } from "@/lib/utils";
import { ticker } from "@/project";
import { useCopy } from "../copy";
import { useBalance } from "../data/useData";
import { fmt, midTrunc } from "../format";
import { useLaunch } from "../launch";
import { KNOWN_WALLETS, type KnownWallet } from "./known";
import { useWallet, type WalletStatus } from "./WalletProvider";

// Connect wallet: the header button, the picker (a popover, so the page never blocks), the no-wallet install links,
// the failed panel with a retry, and the connected menu. Plain by default; restyle with `classNames` (merged over the
// defaults), `unstyled` (yours only) or CSS on the data attributes:
//   [data-wallet-button][data-wallet-state="idle|picking|connecting|connected|failed"]
//   [data-kit="wallet-panel"][data-wallet-state=...], [data-kit="wallet-option"], [data-kit="wallet-menu"]
// (Radix owns data-state on the button and panels: "open" or "closed".)
// The pieces (WalletButton, WalletPanel, WalletMenuPanel) are exported for a site that wants its own layout.

export interface WalletClassNames {
  button?: string;
  panel?: string;
  title?: string;
  option?: string;
  icon?: string;
  link?: string;
  note?: string;
  menu?: string;
  menuLabel?: string;
  menuItem?: string;
}

export interface WalletLabels {
  connect: string;
  /** on phones, where the header is tight */
  short: string;
  connecting: string;
  title: string;
  none: string;
  retry: string;
  other: string;
  copy: string;
  copied: string;
  disconnect: string;
}

const LABELS: WalletLabels = {
  connect: "Connect wallet",
  short: "Connect",
  connecting: "Connecting",
  title: "Connect a wallet",
  none: "No Solana wallet in this browser yet.",
  retry: "Try again",
  other: "Other wallets",
  copy: "Copy address",
  copied: "Copied",
  disconnect: "Disconnect",
};

const PLAIN: Required<WalletClassNames> = {
  button: "inline-flex min-h-11 items-center gap-2 rounded-md border border-neutral-300 bg-white px-4 text-neutral-900 hover:bg-neutral-50",
  panel: "z-50 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-md border border-neutral-300 bg-white p-4 text-neutral-900",
  title: "text-base text-neutral-900",
  option: "flex min-h-11 w-full items-center gap-3 rounded-md border border-neutral-200 px-3 text-left hover:bg-neutral-50",
  icon: "size-6 shrink-0 rounded",
  link: "flex min-h-11 items-center rounded-md border border-neutral-200 px-3 text-neutral-900 hover:bg-neutral-50",
  note: "text-sm text-neutral-600",
  menu: "z-50 flex w-64 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-md border border-neutral-300 bg-white p-2 text-neutral-900",
  menuLabel: "flex flex-col gap-0.5 px-2 py-1 text-sm text-neutral-600",
  menuItem: "flex min-h-11 cursor-default select-none items-center rounded px-2 outline-none data-[highlighted]:bg-neutral-100",
};

type Slot = (k: keyof WalletClassNames) => string | undefined;
export const walletSlots = (unstyled?: boolean, classNames?: WalletClassNames): Slot => (k) => (unstyled ? classNames?.[k] : cn(PLAIN[k], classNames?.[k]));

const coarse = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
/** True on touch-first devices (phones), where "open in the wallet app" links help. */
export const useTouch = () => useSyncExternalStore(() => () => {}, coarse, () => false);

/* ------------------------------------------------------------------ the button */

export const WalletButton = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<"button"> & { status: WalletStatus; address?: string | null; wallet?: Wallet | null; short?: boolean; labels?: Partial<WalletLabels>; slots?: Slot }
>(function WalletButton({ status, address, wallet, short, labels, slots = walletSlots(), className, ...rest }, ref) {
  const l = { ...LABELS, ...labels };
  const connected = status === "connected" && address;
  return (
    <button ref={ref} type="button" data-wallet-button="" data-wallet-state={status} aria-busy={status === "connecting" || undefined} className={cn(slots("button"), className)} {...rest}>
      {connected ? (
        <>
          {wallet?.icon && <img src={wallet.icon} alt="" width={24} height={24} className={slots("icon")} />}
          <span>{midTrunc(address, 4, 4)}</span>
        </>
      ) : status === "connecting" ? (
        l.connecting
      ) : short ? (
        <>
          <span className="sm:hidden">{l.short}</span>
          <span className="max-sm:hidden">{l.connect}</span>
        </>
      ) : (
        l.connect
      )}
    </button>
  );
});

/* ------------------------------------------------------------------ the picker, no-wallet and failed panel */

export function WalletPanel({
  status,
  wallets,
  error,
  touch,
  onPick,
  onRetry,
  onOther,
  labels,
  slots = walletSlots(),
}: {
  status: WalletStatus;
  wallets: readonly Wallet[];
  error?: string | null;
  touch?: boolean;
  onPick?: (name: string) => void;
  onRetry?: () => void;
  onOther?: () => void;
  labels?: Partial<WalletLabels>;
  slots?: Slot;
}) {
  const l = { ...LABELS, ...labels };
  if (status === "failed")
    return (
      <>
        <p role="alert" className={slots("note")}>
          {error ?? "Couldn't connect."}
        </p>
        <button type="button" className={slots("option")} onClick={onRetry}>
          {l.retry}
        </button>
        <button type="button" className={slots("option")} onClick={onOther}>
          {l.other}
        </button>
      </>
    );
  if (wallets.length === 0) return <NoWallet touch={touch} labels={l} slots={slots} />;
  return (
    <>
      <span className={slots("title")}>{l.title}</span>
      <ul className="flex flex-col gap-2">
        {wallets.map((w) => (
          <li key={w.name}>
            <button type="button" data-kit="wallet-option" className={slots("option")} onClick={() => onPick?.(w.name)}>
              <img src={w.icon} alt="" width={24} height={24} className={slots("icon")} />
              <span>{w.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function NoWallet({ touch, labels, slots }: { touch?: boolean; labels: WalletLabels; slots: Slot }) {
  const here = typeof location === "undefined" ? "" : location.href;
  const open = touch && here ? KNOWN_WALLETS.filter((k): k is KnownWallet & { browse: (u: string) => string } => !!k.browse) : [];
  return (
    <>
      <p className={slots("note")} data-kit="wallet-none">
        {labels.none}
      </p>
      <ul className="flex flex-col gap-2">
        {open.map((k) => (
          <li key={`open-${k.id}`}>
            <a href={k.browse(here)} className={slots("link")} rel="noopener noreferrer">
              Open in {k.name}
            </a>
          </li>
        ))}
        {KNOWN_WALLETS.map((k) => (
          <li key={k.id}>
            <a href={k.install} target="_blank" rel="noopener noreferrer" className={slots("link")} data-kit="wallet-install">
              Get {k.name}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ------------------------------------------------------------------ the connected menu's content */

/** What the connected menu shows: the wallet, the address, the visitor's $TICKER (after launch). */
export function WalletMenuPanel({ address, walletName, slots = walletSlots(), showBalance = true }: { address: string; walletName?: string | null; slots?: Slot; showBalance?: boolean }) {
  const launch = useLaunch();
  const balance = useBalance(showBalance && launch.state === "live" ? address : null);
  return (
    <div className={slots("menuLabel")}>
      <span>{walletName ?? "Wallet"}</span>
      <span title={address}>{midTrunc(address, 6, 6)}</span>
      {showBalance && launch.state === "live" && (
        <span data-kit="wallet-balance">{balance.status === "ready" && balance.data ? `${fmt(balance.data.amount)} ${ticker}` : balance.status === "error" ? "Balance unavailable" : "…"}</span>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ the whole thing, wired */

export function ConnectWallet({
  short = true,
  labels,
  className,
  classNames,
  unstyled,
  showBalance = true,
  align = "end",
}: {
  short?: boolean;
  labels?: Partial<WalletLabels>;
  className?: string;
  classNames?: WalletClassNames;
  unstyled?: boolean;
  showBalance?: boolean;
  align?: "start" | "center" | "end";
}) {
  const w = useWallet();
  const touch = useTouch();
  const slots = walletSlots(unstyled, classNames);
  const l = { ...LABELS, ...labels };

  if (w.status === "connected" && w.address)
    return <ConnectedMenu address={w.address} walletName={w.walletName} wallet={w.wallet} onDisconnect={w.disconnect} slots={slots} labels={l} className={className} showBalance={showBalance} align={align} />;

  return (
    <Popover.Root open={w.status === "picking" || w.status === "failed"} onOpenChange={(o) => (o ? w.open() : w.close())}>
      <Popover.Trigger asChild>
        <WalletButton status={w.status} short={short} labels={l} slots={slots} className={className} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align={align} sideOffset={8} collisionPadding={16} data-kit="wallet-panel" data-wallet-state={w.status} className={slots("panel")}>
          <WalletPanel status={w.status} wallets={w.wallets} error={w.error} touch={touch} onPick={w.connect} onRetry={w.retry} onOther={w.open} labels={l} slots={slots} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ConnectedMenu({
  address,
  walletName,
  wallet,
  onDisconnect,
  slots,
  labels,
  className,
  showBalance,
  align,
}: {
  address: string;
  walletName: string | null;
  wallet: Wallet | null;
  onDisconnect: () => void;
  slots: Slot;
  labels: WalletLabels;
  className?: string;
  showBalance: boolean;
  align: "start" | "center" | "end";
}) {
  const { state, copy } = useCopy(address);
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <WalletButton status="connected" address={address} wallet={wallet} slots={slots} className={className} aria-label={`Wallet ${address}`} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align={align} sideOffset={8} collisionPadding={16} data-kit="wallet-menu" className={slots("menu")}>
          <WalletMenuPanel address={address} walletName={walletName} slots={slots} showBalance={showBalance} />
          <DropdownMenu.Item
            className={slots("menuItem")}
            onSelect={(e) => {
              e.preventDefault();
              copy();
            }}
          >
            {state === "copied" ? labels.copied : state === "failed" ? <span className="break-all select-all">{address}</span> : labels.copy}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={slots("menuItem")} onSelect={onDisconnect}>
            {labels.disconnect}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
