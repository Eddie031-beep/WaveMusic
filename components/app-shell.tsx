"use client";

import { Suspense } from "react";
import { usePlayer } from "@/lib/player-context";
import { Sidebar } from "@/components/sidebar";
import { TopBar } from "@/components/top-bar";
import { PlayerBar } from "@/components/player-bar";
import { NowPlayingPanel } from "@/components/now-playing-panel";
import { MobileNav } from "@/components/mobile-nav";
import { MiniPlayer } from "@/components/mini-player";
import { FullscreenView } from "@/components/fullscreen-view";
import { QueuePanel, DevicesPanel } from "@/components/side-panels";
import { setRightView, usePlayingSheet, useRightView } from "@/lib/right-panel";
import { ChevronLeft } from "lucide-react";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { showNowPlaying, setShowNowPlaying } = usePlayer();
  const view = useRightView();
  const sheetOpen = usePlayingSheet();

  return (
    // dvh: on phones the browser bars come and go; the player must stay on screen.
    <div className="flex h-dvh flex-col bg-black">
      <div className="flex min-h-0 flex-1 gap-2 p-2 max-md:pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col gap-2">
          {/* TopBar reads the URL query (useSearchParams), which needs a Suspense boundary. */}
          <Suspense fallback={<div className="h-16 shrink-0 rounded-lg bg-base" />}>
            <TopBar />
          </Suspense>
          <div className="flex min-h-0 flex-1 gap-2">
            <section className="@container relative min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain rounded-lg bg-base">
              {children}
            </section>
            {/* Side panels only fit next to the content from tablet width up; phones use the sheet. */}
            <div className="hidden md:contents">
              {view === "queue" || view === "recent" ? (
                <QueuePanel key="queue" tab={view} onClose={() => setRightView("playing")} />
              ) : view === "devices" ? (
                <DevicesPanel key="devices" onClose={() => setRightView("playing")} />
              ) : showNowPlaying ? (
                <NowPlayingPanel key="playing" className="panel-in flex" />
              ) : (
                // Hidden panel leaves a thin strip: click it to bring the panel back where it was.
                <button
                  onClick={() => setShowNowPlaying(true)}
                  aria-label="Mostrar panel de reproducción"
                  title="Mostrar panel de reproducción"
                  className="group flex w-11 shrink-0 flex-col items-center justify-center gap-3 rounded-lg bg-base text-[#b3b3b3] transition hover:bg-elevated hover:text-white"
                >
                  <ChevronLeft size={22} strokeWidth={2.5} className="transition group-hover:-translate-x-0.5" />
                </button>
              )}
            </div>
          </div>
        </main>
      </div>
      <MiniPlayer />
      <FullscreenView />
      <PlayerBar />
      <MobileNav />
      {sheetOpen ? <NowPlayingPanel key="sheet" mobile className="flex md:hidden" /> : null}
    </div>
  );
}
