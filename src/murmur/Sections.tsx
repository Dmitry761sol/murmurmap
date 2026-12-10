import { useId, useState } from "react";
import { ContractAddress, buySteps, useLaunch } from "@/kit";
import { project, ticker } from "@/project";
import { Band } from "./bits";
import { MiniField, type MiniMode } from "./MiniField";
import { Phone } from "./Phone";
import type { MetaBoard } from "./types";

// The quieter sections: why a flock, the app, the coin, questions. Short on purpose.

const H2 = "text-[clamp(2rem,1.2rem+2.6vw,3.25rem)] leading-[1.02] tracking-[-0.025em] text-ink";

export function App({ board, reads }: { board: MetaBoard | null; reads: number }) {
  return (
    <Band id="app" kind="app">
      <div className="m-col m-pad grid items-center gap-10 py-24 min-[900px]:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] min-[900px]:gap-16 min-[900px]:py-32">
        <Phone board={board} />
        <div className="m-reveal">
          <p className="m-label">The app</p>
          <h2 className={`mt-6 ${H2}`}>Tap a flock. It opens.</h2>
          <p className="mt-6 max-w-[26rem] text-[1.0625rem] leading-relaxed text-soft">Its coins, its money and a one-line read, right on the field. New metas show up at the edge first.</p>
          <div className="relative mt-8 max-w-[26rem] border-t border-line pt-4">
            <p className="m-mono text-[0.875rem] text-soft">Every 60 s from DexScreener. No sign-up.</p>
            {board && (
              // the same 60 s as the board: fills until the next read
              <span className="m-refresh-line absolute! inset-x-0 -top-px" aria-hidden="true" data-running>
                <i key={reads} />
              </span>
            )}
          </div>
          <a href="#field" className="m-btn mt-9">
            Back to the field
          </a>
        </div>
      </div>
    </Band>
  );
}

export function Coin({ board }: { board: MetaBoard | null }) {
  const launch = useLaunch();
  const steps = buySteps({ contract: launch.contract });
  // press the ring: $MURMURMAP's point tries to join the flock; the flock opens a gap but won't take it yet
  const [tries, setTries] = useState(0);
  const live = launch.state === "live";
  return (
    <Band id="coin" kind="coin">
      <div className="m-col m-pad py-24 min-[900px]:py-32">
        <div className="m-reveal max-w-[40rem]">
          <p className="m-label">{launch.state === "live" ? "The coin" : "Pre-launch"}</p>
          <h2 className={`mt-5 ${H2}`}>{ticker}, the ticker for watching the flock.</h2>
          <p className="mt-6 max-w-[30rem] text-[1.0625rem] leading-relaxed text-soft">Once it trades, {ticker} flies in the field as a bird of its own.</p>
        </div>
        <div className="m-coin-panel mt-12 grid border border-line-2 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          {/* the whole board as one flock, and the ring that is $MURMURMAP's bird, waiting at the edge */}
          <div className="relative min-w-0">
            <MiniField board={board} mode="all" one ring tries={tries} live={live} litAccent={false} className="h-[300px] min-[900px]:h-[400px]" />
            {board && (
              <button type="button" className="m-ring-btn" onClick={() => setTries((n) => n + 1)} aria-label={live ? `${ticker}'s bird, in its flock` : `Send ${ticker}'s bird toward the flock`} disabled={live}>
                <span aria-hidden="true" />
                {!live && <em>Send it in</em>}
              </button>
            )}
            <p className="m-nest-cap" aria-live="polite">
              <span className="m-mono text-ink">{ticker}</span>
              <span>{live ? "Flies with its meta once it trades." : tries ? "Not trading yet. It joins at launch." : "Waits at the edge until it trades."}</span>
            </p>
          </div>
          <div className="min-w-0 border-t border-line-2 min-[900px]:border-t-0 min-[900px]:border-l">
            <div className="border-b border-line-2 px-5 py-5">
              <p className="m-caps">Contract</p>
              <ContractAddress
                unstyled
                head={6}
                tail={6}
                labels={{ soon: "Soon. Only this page will show it." }}
                className="mt-3"
                classNames={{
                  root: "flex flex-col gap-2",
                  soon: "text-lg text-ink",
                  button: "flex min-h-12 w-full items-center justify-between gap-4 border border-line-2 bg-[var(--m-raise)] px-4 text-left hover:border-[var(--m-muted)]",
                  address: "m-mono truncate text-ink",
                  label: "m-caps shrink-0",
                  full: "m-mono break-all text-sm text-soft select-all",
                }}
              />
            </div>
            <ol>
              {steps.map((s, i) => (
                <li key={s.id} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-3 last:border-0">
                  <span className="flex items-baseline gap-3">
                    <span className="m-mono text-[0.8125rem] text-quiet">{i + 1}</span>
                    <span>
                      <span className="block text-ink">{s.title}</span>
                      <span className="block text-sm text-quiet">{s.id === "buy" && !launch.contract ? "At launch." : s.line}</span>
                    </span>
                  </span>
                  {s.links.length > 0 && (
                    <span className="flex gap-2">
                      {s.links.map((l) => (
                        <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="m-btn" data-size="sm" data-variant={s.id === "buy" ? "primary" : undefined}>
                          {l.label}
                        </a>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ol>
            <div className="border-t border-line-2 px-5 py-4">
              <p className="m-caps">Planned for holders</p>
              <p className="mt-2 text-[0.9375rem] text-soft">A longer replay (6 h, 24 h, 7 d) and a ping when a new meta forms.</p>
            </div>
          </div>
        </div>
      </div>
    </Band>
  );
}

const QUESTIONS: [string, string][] = [
  ["What is a meta?", "A story a group of coins trades on: cats, AI agents, x402. DexScreener files coins under metas, and Murmur Map draws each one as a flock."],
  ["Where do the numbers come from?", "DexScreener's public metas, read every 60 seconds, Solana coins only. Each bright bird is one coin, sized by its market cap; each speck around it is an equal slice of the meta's 24 h volume."],
  ["Why does one flock burn white?", "It's the meta whose market cap rose most in the last hour (three coins or more), at the head of the flock. Rising metas run hot; cooling ones stay indigo."],
  ["Is this trading advice?", "No. Murmur Map shows what is moving, not what to buy. Meme coins can go to zero."],
  project.contract
    ? [`Which ${ticker} is the real one?`, "The contract on this page, and no other. Trust no other address."]
    : [`When does ${ticker} launch?`, "Soon. The contract appears on this page at launch. Trust no other address."],
];

// what the specimen beside the questions shows while each one is open
const SHOWS: MiniMode[] = ["named", "all", "lit", "down", "ring"];

export function Faq({ board, reads }: { board: MetaBoard | null; reads: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const base = useId();
  return (
    <Band id="faq" kind="faq">
      <div className="m-col m-pad grid gap-10 py-24 min-[900px]:grid-cols-[minmax(0,0.75fr)_minmax(0,1.6fr)] min-[900px]:gap-14 min-[900px]:py-32">
        <div>
          <p className="m-label">FAQ</p>
          <h2 className={`mt-5 ${H2}`}>Questions</h2>
          {/* a specimen of the field that answers the open question in points */}
          <div className="m-specimen mt-10">
            <MiniField board={board} mode={open == null ? "all" : SHOWS[open]} max={6} className="h-[220px] min-[900px]:h-[250px]" />
            <span className="m-refresh-line" aria-hidden="true" data-running={open === 1 || undefined} data-shown={open === 1}>
              <i key={reads} />
            </span>
          </div>
        </div>
        <div>
          {QUESTIONS.map(([q, a], i) => (
            <div key={q} className="m-q">
              <button type="button" aria-expanded={open === i} aria-controls={`${base}-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                <span>{q}</span>
                <span className="m-q-icon" aria-hidden="true" />
              </button>
              <div id={`${base}-${i}`} role="region" className="m-open" data-open={open === i}>
                <div>
                  <p className="px-6 pb-6 leading-relaxed text-soft">{a}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Band>
  );
}
