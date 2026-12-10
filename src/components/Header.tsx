import { useEffect, useState } from "react";
import { ConnectWallet, type WalletClassNames } from "@/kit";
import { ticker } from "@/project";
import { Mark } from "@/murmur/mark";

// The header: the mark and the name, three plain links, Connect wallet. Clear over the field, black with a hairline
// once the page scrolls. QA expects a <header> with Connect wallet in it.

export const WALLET: WalletClassNames = {
  button: "m-btn min-h-11! px-4! data-[wallet-state=connected]:border-[var(--m-muted)]",
  panel: "z-50 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 border border-line-2 bg-[var(--m-raise)] p-4 text-ink",
  title: "m-caps",
  option: "flex min-h-11 w-full items-center gap-3 border border-line-2 px-3 text-left text-ink hover:border-[var(--m-muted)]",
  icon: "size-6 shrink-0",
  link: "flex min-h-11 items-center border border-line-2 px-3 text-ink hover:border-[var(--m-muted)]",
  note: "text-sm text-quiet",
  menu: "z-50 flex w-64 max-w-[calc(100vw-2rem)] flex-col gap-1 border border-line-2 bg-[var(--m-raise)] p-2 text-ink",
  menuLabel: "flex flex-col gap-0.5 px-2 py-1 text-sm text-quiet",
  menuItem: "flex min-h-11 cursor-default select-none items-center px-2 outline-none data-[highlighted]:bg-[#161616]",
};

export function Header() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header data-scrolled={scrolled} className="fixed inset-x-0 top-0 z-40 border-b border-transparent transition-[background-color,border-color] duration-300 data-[scrolled=true]:border-line data-[scrolled=true]:bg-black">
      <div className="m-hero-wide flex h-[72px] items-center justify-between gap-4">
        <a href="/#field" className="flex min-h-11 items-center gap-3 text-ink" aria-label="Murmur Map, back to the field">
          <Mark size={30} ink="#ebebeb" />
          <span className="text-[0.95rem] font-medium tracking-[0.26em] uppercase">Murmur Map</span>
        </a>
        <nav className="flex items-center gap-1 min-[900px]:gap-2" aria-label="Sections">
          {[
            ["Board", "/#board"],
            ["App", "/#app"],
            [ticker, "/#coin"],
          ].map(([label, href]) => (
            <a key={href} href={href} className="hidden min-h-11 items-center px-3 font-mono text-[0.75rem] tracking-[0.07em] text-soft uppercase hover:text-ink min-[900px]:inline-flex">
              {label}
            </a>
          ))}
          <ConnectWallet unstyled classNames={WALLET} className="ml-2" />
        </nav>
      </div>
    </header>
  );
}
