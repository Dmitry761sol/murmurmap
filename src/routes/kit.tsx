import { useRef, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { Wallet } from "@wallet-standard/base";
import { Copy, Wallet as WalletGlyph, Flash } from "iconsax-react";
import {
  Art,
  ContractAddress,
  EXAMPLE_CONTRACT,
  EXAMPLE_WALLET,
  HowToBuy,
  Icon,
  WalletButton,
  WalletMenuPanel,
  WalletPanel,
  fmt,
  pct,
  useAiLine,
  useBalance,
  useHolders,
  useIdleLoop,
  useLaunch,
  useReducedMotion,
  useReveal,
  useToken,
  useWallet,
  usd,
  type WalletStatus,
} from "@/kit";
import { ART } from "@/art/art.gen";
import { Header } from "@/components/Header";
import { project, ticker } from "@/project";

// /kit: every shared behaviour, working and unstyled, for builders and for QA. Not linked from the site and marked
// noindex. Switches: ?launch=soon|live, ?wallet=example|connected|fail|slow, ?motion=calm|full.

export const Route = createFileRoute("/kit")({
  head: () => ({ meta: [{ title: `Kit · ${project.name}` }, { name: "robots", content: "noindex" }] }),
  component: KitPage,
});

const fakeIcon = (fill: string) => `data:image/svg+xml;base64,${typeof btoa === "undefined" ? "" : btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${fill}"/></svg>`)}` as Wallet["icon"];
const sampleWallets = (): Wallet[] => [{ name: "Phantom", icon: fakeIcon("#a3a3a3"), version: "1.0.0", chains: ["solana:mainnet"], features: {}, accounts: [] }];

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="border-b border-neutral-200">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-12">
        <h2 className="text-2xl text-neutral-900">{title}</h2>
        {children}
      </div>
    </section>
  );
}

function Case({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2 rounded-md border border-neutral-200 p-4" data-case={label}>
      <span className="text-sm text-neutral-600">{label}</span>
      {children}
    </div>
  );
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;

function KitPage() {
  return (
    <>
      <Header />
      <main className="bg-white text-neutral-900">
        <section data-hero className="border-b border-neutral-200">
          <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-12">
            <h1 className="text-4xl text-neutral-900">Kit</h1>
            <p className="max-w-2xl text-neutral-600">Shared behaviour for {project.name}, unstyled. Each site restyles all of it.</p>
            <nav className="flex flex-wrap gap-2" aria-label="Switches">
              {[
                ["Before launch", "?launch=soon"],
                ["After launch", "?launch=live"],
                ["Example wallet", "?wallet=example"],
                ["Wallet says no", "?wallet=fail"],
                ["Calm motion", "?motion=calm"],
              ].map(([label, search]) => (
                <a key={label} href={`/kit${search}`} className="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-4 text-neutral-900">
                  {label}
                </a>
              ))}
            </nav>
          </div>
        </section>
        <ProjectBlock />
        <WalletBlock />
        <ContractBlock />
        <Block id="buy" title="How to buy">
          <Grid>
            <Case label="Before launch">
              <HowToBuy contract={null} classNames={{ root: "sm:grid-cols-1" }} />
            </Case>
            <Case label="Live">
              <HowToBuy contract={EXAMPLE_CONTRACT} classNames={{ root: "sm:grid-cols-1" }} />
            </Case>
          </Grid>
        </Block>
        <MotionBlock />
        <DataBlock />
        <AiBlock />
        <ArtBlock />
        <Block id="icons" title="Icons">
          <div className="flex items-center gap-4 text-neutral-900">
            <Icon as={WalletGlyph} size={24} label="Wallet" />
            <Icon as={Copy} size={24} variant="Bold" label="Copy" />
            <Icon as={Flash} size={24} variant="Bulk" label="Flash" />
          </div>
        </Block>
      </main>
    </>
  );
}

function ProjectBlock() {
  const launch = useLaunch();
  const rows: [string, string][] = [
    ["Name", project.name],
    ["Ticker", ticker],
    ["Status", project.status],
    ["Launch", launch.state === "live" ? (launch.example ? "live (example contract)" : "live") : "soon"],
    ["Contract", launch.contract ?? "not yet"],
    ["Port", `${project.port} (preview ${project.port + 100})`],
  ];
  return (
    <Block id="project" title="Project">
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[10rem_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-neutral-600">{k}</dt>
            <dd className="break-all text-neutral-900">{v}</dd>
          </div>
        ))}
      </dl>
    </Block>
  );
}

function WalletBlock() {
  const w = useWallet();
  const statuses: WalletStatus[] = ["idle", "connecting", "connected"];
  return (
    <Block id="wallet" title="Wallet">
      <p className="text-neutral-600" data-kit-live-status={w.status}>
        The button in the header is live: {w.status}
        {w.address ? `, ${w.address}` : ""}.
      </p>
      <Grid>
        {statuses.map((s) => (
          <Case key={s} label={`Button: ${s}`}>
            <WalletButton status={s} address={s === "connected" ? EXAMPLE_WALLET : null} tabIndex={-1} />
          </Case>
        ))}
        <Case label="Picking">
          <div className="flex w-full flex-col gap-3">
            <WalletPanel status="picking" wallets={sampleWallets()} />
          </div>
        </Case>
        <Case label="No wallet">
          <div className="flex w-full flex-col gap-3">
            <WalletPanel status="picking" wallets={[]} />
          </div>
        </Case>
        <Case label="Failed">
          <div className="flex w-full flex-col gap-3">
            <WalletPanel status="failed" wallets={[]} error="You closed the request in Phantom." />
          </div>
        </Case>
        <Case label="Connected menu">
          <WalletMenuPanel address={EXAMPLE_WALLET} walletName="Phantom" />
        </Case>
      </Grid>
    </Block>
  );
}

function ContractBlock() {
  return (
    <Block id="contract" title="Contract">
      <Grid>
        <Case label="Before launch">
          <ContractAddress address={null} />
        </Case>
        <Case label="Live, tap to copy">
          <ContractAddress address={EXAMPLE_CONTRACT} />
        </Case>
        <Case label="Copied">
          <ContractAddress address={EXAMPLE_CONTRACT} forced="copied" />
        </Case>
        <Case label="Copy failed">
          <ContractAddress address={EXAMPLE_CONTRACT} forced="failed" />
        </Case>
      </Grid>
    </Block>
  );
}

function MotionBlock() {
  const calm = useReducedMotion();
  const reveal = useReveal<HTMLDivElement>();
  const counter = useRef<HTMLSpanElement>(null);
  const frames = useRef(0);
  const loop = useIdleLoop<HTMLDivElement>(() => {
    frames.current++;
    if (counter.current && frames.current % 10 === 0) counter.current.textContent = fmt(frames.current);
  });
  return (
    <Block id="motion" title="Motion">
      <Grid>
        <Case label="Reduced motion">
          <span data-kit-calm={calm ? "yes" : "no"}>{calm ? "yes: loops stop, entrances fade" : "no"}</span>
        </Case>
        <Case label="Scroll reveal">
          <div ref={reveal.ref} data-reveal={reveal.shown ? "shown" : "hidden"}>
            {reveal.shown ? "shown" : "hidden"}
          </div>
        </Case>
        <Case label="Idle loop">
          <div ref={loop.ref} data-kit-loop={loop.active ? "running" : "paused"}>
            {loop.active ? "running" : "paused"}, frames <span ref={counter}>0</span>
          </div>
        </Case>
      </Grid>
    </Block>
  );
}

function DataBlock() {
  const token = useToken();
  const holders = useHolders();
  const w = useWallet();
  const owner = w.address ?? EXAMPLE_WALLET;
  const balance = useBalance(owner);
  const line = (v: { status: string; source: string | null; error: string | null }, value: string) => (v.status === "ready" ? `${value} (${v.source})` : v.status === "error" ? `error: ${v.error}` : "loading");
  return (
    <Block id="data" title="Data">
      <Grid>
        <Case label="Token">
          <span data-kit-data="token" data-state={token.status}>
            {line(token, `${usd(token.data?.priceUsd)}, ${pct(token.data?.change24h)}`)}
          </span>
        </Case>
        <Case label="Holders">
          <span data-kit-data="holders" data-state={holders.status}>
            {line(holders, fmt(holders.data?.count))}
          </span>
        </Case>
        <Case label={w.address ? "Your balance" : "Example balance"}>
          <span data-kit-data="balance" data-state={balance.status}>
            {line(balance, `${fmt(balance.data?.amount)} ${ticker}`)}
          </span>
        </Case>
      </Grid>
    </Block>
  );
}

function AiBlock() {
  const [draft, setDraft] = useState("the moon");
  const [asked, setAsked] = useState<string | null>(null);
  const ai = useAiLine("line", asked);
  return (
    <Block id="ai" title="AI line">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (asked === draft) ai.retry();
          else setAsked(draft);
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm text-neutral-600">About</span>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={200} className="min-h-11 rounded-md border border-neutral-300 px-3 text-neutral-900" />
        </label>
        <button type="submit" data-kit-ask className="inline-flex min-h-11 items-center rounded-md border border-neutral-300 px-4 text-neutral-900">
          Ask
        </button>
      </form>
      <p data-kit-ai={ai.status} data-source={ai.source ?? ""} className="text-neutral-900">
        {ai.status === "idle" ? "Nothing asked yet." : ai.status === "thinking" ? "Thinking…" : `${ai.text} (${ai.source ?? "offline"})`}
      </p>
    </Block>
  );
}

function ArtBlock() {
  const names = Object.keys(ART);
  return (
    <Block id="art" title="Generated art">
      {names.length === 0 ? (
        <p className="text-neutral-600">None yet. Put PNGs in src/art/generated/, then run pnpm art.</p>
      ) : (
        <Grid>
          {names.map((n) => (
            <Case key={n} label={n}>
              <Art name={n as never} alt="" sizes="(min-width: 1024px) 320px, 90vw" imgClassName="h-auto w-full" />
            </Case>
          ))}
        </Grid>
      )}
    </Block>
  );
}
