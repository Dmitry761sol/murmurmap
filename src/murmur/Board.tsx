import { useMemo, useState } from "react";
import { usd, pct } from "@/kit";
import { Band, Change, tone } from "./bits";
import { maxCapOf } from "./flock";
import { Flight } from "./Flight";
import { Wire } from "./Wire";
import { useRead } from "./read";
import type { Meta, MetaBoard } from "./types";
import type { MetasState } from "./useMetas";

// The board: the hour as a flight line (every meta as a flock, placed by its 1 h move), then every meta on one list,
// ranked by the last hour. Point at a flock or a row and the other lights up with it. A row opens to the coins
// leading it and the read; "Show in the field" pins that flock up top.

const FIRST = 8;

export function Board({ board, state, example, retry, pin, reads }: { board: MetaBoard | null; state: MetasState; example: boolean; retry: () => void; pin: (slug: string) => void; reads: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const ranked = useMemo(() => (board ? [...board.metas].sort((a, b) => (b.change.h1 ?? -1e9) - (a.change.h1 ?? -1e9)) : []), [board]);
  const rows = all ? ranked : ranked.slice(0, FIRST);
  const at = board ? new Date(board.at) : null;
  const time = at ? `${String(at.getUTCHours()).padStart(2, "0")}:${String(at.getUTCMinutes()).padStart(2, "0")} UTC` : null;
  const maxCap = useMemo(() => (board ? maxCapOf(board) : 1), [board]);

  return (
    <Band id="board" kind="board">
      <div className="m-col m-pad pt-24 pb-20 min-[900px]:pt-32 min-[900px]:pb-28">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
          <div>
            <p className="m-label">The board</p>
            <h2 className="mt-5 text-[clamp(2rem,1.2rem+2.6vw,3.25rem)] leading-[1.02] tracking-[-0.025em] text-ink">Metas, ranked by the hour.</h2>
          </div>
          <div className="m-refresh" data-state={state}>
            <p className="m-caps">
              {board && (state === "ready" || state === "empty" || state === "error") ? (
                <>
                  {example ? "Example · " : ""}
                  {time} · every 60 s
                </>
              ) : state === "error" ? (
                "Offline"
              ) : (
                "Reading DexScreener"
              )}
            </p>
            {/* fills over the 60 s until the next read, and starts again when new numbers land */}
            <span className="m-refresh-line" aria-hidden="true" data-running={state === "ready" || undefined}>
              <i key={reads} />
            </span>
          </div>
        </div>

        {state === "error" && (
          <div role="alert" className="mt-10 flex flex-wrap items-center justify-between gap-4 border border-line-2 px-5 py-4">
            <p className="text-soft">{board ? "Couldn't refresh. These are the last numbers we read." : "Couldn't reach DexScreener just now."}</p>
            <button type="button" className="m-btn" data-size="sm" onClick={retry}>
              Try again
            </button>
          </div>
        )}

        {board && state !== "loading" && state !== "slow" && board.metas.length > 0 && (
          <div className="mt-10 min-[900px]:mt-12">
            <Flight
              board={board}
              focus={focus}
              setFocus={setFocus}
              onPick={(slug) => {
                const i = ranked.findIndex((m) => m.slug === slug);
                if (i >= FIRST) setAll(true);
                setOpen(slug);
                window.setTimeout(() => document.querySelector(`#board [data-meta="${slug}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
              }}
            />
          </div>
        )}

        <div className="mt-8 min-[900px]:mt-10" data-state={state}>
          <div className="m-board-row m-caps min-h-10! border-line-2" aria-hidden="true">
            <span className="hidden min-[760px]:block">#</span>
            <span>Meta</span>
            <span className="hidden text-right min-[760px]:block">Coins</span>
            <span className="hidden text-right min-[760px]:block">Mkt cap</span>
            <span className="text-right">1 h</span>
            <span className="text-right max-[759px]:hidden">24 h</span>
            <span className="text-right min-[760px]:pl-4 min-[760px]:text-left">
              <span className="min-[760px]:hidden">Path</span>
              <span className="max-[759px]:hidden">24 h path</span>
            </span>
            <span className="hidden min-[760px]:block">Leads</span>
          </div>

          {(state === "loading" || state === "slow") &&
            Array.from({ length: FIRST }, (_, i) => (
              <div key={i} className="m-board-row" aria-hidden="true">
                <span className="m-skel hidden w-4 min-[760px]:block" />
                <span className="m-skel" style={{ width: `${40 + ((i * 37) % 40)}%` }} />
                <span className="m-skel ml-auto hidden w-8 min-[760px]:block" />
                <span className="m-skel ml-auto hidden w-14 min-[760px]:block" />
                <span className="m-skel ml-auto w-12" />
                <span className="m-skel ml-auto w-12 max-[759px]:hidden" />
                <span className="m-skel ml-auto w-16 min-[760px]:ml-0" />
                <span className="m-skel hidden w-14 min-[760px]:block" />
              </div>
            ))}
          {state === "slow" && <p className="mt-6 text-quiet">Still reading. DexScreener is slow right now.</p>}
          {state === "empty" && (
            <div className="border-b border-line py-14 text-center">
              <p className="text-lg text-ink">No Solana metas are moving right now.</p>
              <p className="mt-2 text-quiet">The board checks again every minute.</p>
            </div>
          )}
          {state === "error" && !board && (
            <div className="border-b border-line py-14 text-center">
              <p className="text-quiet">Nothing to rank until DexScreener answers.</p>
            </div>
          )}

          {board &&
            rows.map((m, i) => (
              <Row key={m.slug} meta={m} maxCap={maxCap} rank={i + 1} lit={m.slug === board.lit} open={open === m.slug} hotFromField={focus === m.slug} setFocus={setFocus} toggle={() => setOpen(open === m.slug ? null : m.slug)} pin={() => pin(m.slug)} />
            ))}
        </div>

        {board && ranked.length > FIRST && (
          <button type="button" className="m-btn mt-8" onClick={() => setAll(!all)} aria-expanded={all}>
            {all ? "Show fewer" : `Show all ${ranked.length}`}
          </button>
        )}
      </div>
    </Band>
  );
}

function Row({ meta, maxCap, rank, lit, open, hotFromField, setFocus, toggle, pin }: { meta: Meta; maxCap: number; rank: number; lit: boolean; open: boolean; hotFromField: boolean; setFocus: (slug: string | null) => void; toggle: () => void; pin: () => void }) {
  const id = `meta-${meta.slug}`;
  // hovered or focused: the row's coins lift off the wire and gather
  const [hot, setHot] = useState(false);
  // keep the detail mounted once opened, so closing animates
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  return (
    <div data-meta={meta.slug} data-lit={lit || undefined} data-hot={hot || hotFromField || open || undefined}>
      <button
        type="button"
        className="m-board-row"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          setHot(true);
          setFocus(meta.slug);
        }}
        onPointerLeave={() => {
          setHot(false);
          setFocus(null);
        }}
        onFocus={(e) => {
          if (!e.currentTarget.matches(":focus-visible")) return;
          setHot(true);
          setFocus(meta.slug);
        }}
        onBlur={() => {
          setHot(false);
          setFocus(null);
        }}
      >
        <span className="m-mono hidden text-quiet min-[760px]:block">{String(rank).padStart(2, "0")}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-2.5">
            {lit && <span className="size-[7px] shrink-0 bg-violet" aria-label="Up most this hour" />}
            <span className="truncate text-[0.98rem] text-ink">{meta.name}</span>
            {meta.isNew && <span className="m-caps shrink-0 border border-line-2 px-1.5 py-1 leading-none">New</span>}
          </span>
          <span className="m-mono mt-1 block truncate text-[0.75rem] text-quiet min-[760px]:hidden">
            {usd(meta.marketCap)} · 24 h <span className={tone(meta.change.h24)}>{fmt(meta.change.h24)}</span>
          </span>
        </span>
        <span className="m-mono hidden text-right text-soft min-[760px]:block">{meta.coins}</span>
        <span className="m-mono hidden text-right text-soft min-[760px]:block">{usd(meta.marketCap)}</span>
        <Change value={meta.change.h1} className="text-right" />
        <Change value={meta.change.h24} className="text-right max-[759px]:hidden" />
        <span className="flex justify-end min-[760px]:justify-start min-[760px]:pl-4">
          <Wire meta={meta} maxCap={maxCap} lit={lit} gathered={hot || hotFromField || open} className="m-wire" />
        </span>
        <span className="m-mono hidden truncate text-[0.8125rem] text-soft min-[760px]:block">{meta.leaders[0]?.symbol ?? "–"}</span>
      </button>
      <div id={id} className="m-open border-b border-line bg-[var(--m-raise)]" data-open={open} style={{ borderBottomWidth: open ? 1 : 0 }}>
        <div>{seen && <Detail meta={meta} maxCap={maxCap} lit={lit} pin={pin} />}</div>
      </div>
    </div>
  );
}

const fmt = pct;

function Detail({ meta, maxCap, lit, pin }: { meta: Meta; maxCap: number; lit: boolean; pin: () => void }) {
  const read = useRead(meta);
  const lead = meta.leaders[0];
  const [hot, setHot] = useState(false);
  return (
    <div className="grid gap-8 px-3 pt-4 pb-7 min-[760px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] min-[760px]:px-[3.5rem]">
      {/* the wire, large: the meta's coins on its 24 h path; point at it and they gather over now */}
      <div className="m-bigwire min-[760px]:col-span-2" onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)}>
        <Wire meta={meta} maxCap={maxCap} lit={lit} gathered={hot} size="big" className="block h-[136px] w-full" />
        <div className="m-bigwire-marks" aria-hidden="true">
          {["24 h", "6 h", "1 h", "5 m", "now"].map((k) => (
            <span key={k}>{k}</span>
          ))}
        </div>
      </div>
      <div>
        <p className="m-caps">Leading coins</p>
        <ul className="mt-3">
          {meta.leaders.map((c) => (
            <li key={c.mint} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-0">
              <span className="min-w-0 truncate">
                <span className="m-mono text-ink">{c.symbol}</span> <span className="text-[0.8125rem] text-quiet">{c.name}</span>
              </span>
              <span className="m-mono shrink-0 text-[0.8125rem] text-soft">
                {usd(c.marketCap)} <Change value={c.change1h} className="ml-2" />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col">
        <p className="m-caps">Read</p>
        <p className="mt-3 leading-snug text-soft">{read.status === "done" || read.status === "failed" ? read.text : <span className="m-skel mt-1.5 w-4/5" />}</p>
        <div className="mt-auto flex flex-wrap gap-3 pt-6">
          <a href="#field" className="m-btn" data-size="sm" onClick={pin}>
            Show in the field
          </a>
          {lead?.url && (
            <a href={lead.url} target="_blank" rel="noopener noreferrer" className="m-btn" data-size="sm">
              {lead.symbol} on DexScreener
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
