import { project, ticker } from "@/project";
import { FlockMark } from "@/murmur/FlockMark";
import type { MetaBoard } from "@/murmur/types";

// The footer: the mark, three short columns (only links that are set), the risk line. The X link comes from
// `x.username` when it is set (so a renamed account is one edit in project.json), else from links.x.
const xUser = (project.x as { username?: string } | undefined)?.username ?? null;
const xHref = xUser ? `https://x.com/${xUser}` : project.links.x;

type Link = { label: string; href: string; external?: boolean };

export function Footer({ board = null }: { board?: MetaBoard | null }) {
  const follow: Link[] = [
    ...(xHref ? [{ label: xUser ? `@${xUser}` : "X", href: xHref, external: true }] : []),
    ...(project.links.telegram ? [{ label: "Telegram", href: project.links.telegram, external: true }] : []),
  ];
  const columns: { title: string; links: Link[]; note?: string }[] = [
    {
      title: "Site",
      links: [
        { label: "The field", href: "/#field" },
        { label: "The board", href: "/#board" },
        { label: ticker, href: "/#coin" },
        { label: "FAQ", href: "/#faq" },
      ],
    },
    { title: "Data", links: [{ label: "DexScreener", href: "https://dexscreener.com", external: true }] },
    { title: "Follow", links: follow, note: follow.length ? undefined : "Soon" },
  ];
  return (
    <footer className="m-band">
      <span className="m-plus" data-at="l" aria-hidden="true" />
      <span className="m-plus" data-at="r" aria-hidden="true" />
      <div className="m-col m-pad pt-14 pb-10">
        {/* the page's last beat: the whole board lands as the mark */}
        <FlockMark board={board} className="mx-auto h-[220px] w-full max-w-[560px] min-[760px]:h-[320px]" />
        <div className="mt-10 grid gap-10 border-t border-line pt-10 min-[760px]:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,0.7fr))]">
          <p className="max-w-[18rem] text-[0.9375rem] leading-relaxed text-soft">Every narrative starts as a murmur. Watch it here first.</p>
          {columns.map((c) => (
            <div key={c.title}>
              <p className="m-caps">{c.title}</p>
              <ul className="mt-4">
                {c.links.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="flex min-h-11 items-center text-soft hover:text-ink">
                      {l.label}
                    </a>
                  </li>
                ))}
                {c.note && <li className="flex min-h-11 items-center text-quiet">{c.note}</li>}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-14 flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-line pt-6 text-[0.8125rem] text-quiet">
          <p>© 2026 {project.name}</p>
          <p>Market data, not advice. {ticker} is a meme coin.</p>
        </div>
      </div>
    </footer>
  );
}
