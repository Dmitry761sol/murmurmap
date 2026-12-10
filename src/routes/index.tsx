import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Board } from "@/murmur/Board";
import { Hero } from "@/murmur/Hero";
import { App, Coin, Faq } from "@/murmur/Sections";
import { Statement } from "@/murmur/Statement";
import { useMetas } from "@/murmur/useMetas";

// Murmur: the field (live), why a flock, the board, the app, the coin, questions.
export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const { state, board, example, retry } = useMetas();
  const [pinned, setPinned] = useState<string | null>(null);
  const pin = useCallback((slug: string) => setPinned(slug), []);
  // each read of DexScreener (every 60 s): restarts the refresh lines
  const [reads, setReads] = useState(0);
  const last = useRef(board);
  useEffect(() => {
    if (board && board !== last.current) setReads((n) => n + 1);
    last.current = board;
  }, [board]);
  return (
    <>
      <Header />
      <main>
        <Hero board={board} state={state} retry={retry} pinned={pinned} setPinned={setPinned} example={example} />
        <div className="m-frame">
          <Statement board={board} />
          <Board board={board} state={state} example={example} retry={retry} pin={pin} reads={reads} />
          <App board={board} reads={reads} />
          <Coin board={board} />
          <Faq board={board} reads={reads} />
        </div>
      </main>
      <div className="m-frame">
        <Footer board={board} />
      </div>
    </>
  );
}
