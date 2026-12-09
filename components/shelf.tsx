"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { CoverImage } from "@/components/cover-image";
import { cn } from "@/lib/utils";
import { prefetchTracks } from "@/lib/resolve-audio";
import type { Track } from "@/lib/types";

/** A titled, horizontally scrolling row of cards. */
export function Shelf({
  title,
  subtitle,
  href,
  leading,
  children,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  /** Shown left of the title (e.g. the artist's photo in "Similares a …"). */
  leading?: ReactNode;
  children: ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = () => {
    const el = rowRef.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };

  useEffect(() => {
    update();
    const el = rowRef.current;
    if (!el) return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);

  const scrollBy = (dir: 1 | -1) => {
    const el = rowRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <section className="group/shelf mb-8">
      <div className="mb-2 flex items-end justify-between gap-4 px-3">
        <div className="flex min-w-0 items-center gap-3">
        {leading}
        <div className="min-w-0">
          {subtitle ? <p className="text-xs font-medium text-muted">{subtitle}</p> : null}
          <h2 className="truncate text-2xl font-bold tracking-tight">
            {href ? (
              <Link href={href} className="hover:underline">
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
        </div>
        </div>
        {href ? (
          <Link href={href} className="shrink-0 text-sm font-bold text-muted transition hover:text-white hover:underline">
            Mostrar todo
          </Link>
        ) : null}
      </div>
      <div className="relative">
        <div
          ref={rowRef}
          onScroll={update}
          className="flex snap-x gap-1 overflow-x-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {children}
        </div>
        {edges.left ? <ScrollButton side="left" onClick={() => scrollBy(-1)} /> : null}
        {edges.right ? <ScrollButton side="right" onClick={() => scrollBy(1)} /> : null}
      </div>
    </section>
  );
}

function ScrollButton({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label={side === "left" ? "Anterior" : "Siguiente"}
      className={cn(
        "absolute top-[38%] z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-[#1f1f1f]/95 text-white opacity-0 shadow-xl transition group-hover/shelf:opacity-100 hover:scale-105 hover:bg-[#2a2a2a]",
        side === "left" ? "left-1" : "right-1"
      )}
    >
      {side === "left" ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
    </button>
  );
}

export function PlayBadge({ playing, onClick, label }: { playing: boolean; onClick: (e: React.MouseEvent) => void; label: string }) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className={cn(
        "absolute right-2 bottom-2 flex h-11 w-11 translate-y-2 items-center justify-center rounded-full bg-spotify text-black opacity-0 shadow-xl transition duration-300 group-hover:translate-y-0 group-hover:opacity-100 hover:scale-105 hover:bg-spotify-hover",
        playing && "translate-y-0 opacity-100"
      )}
    >
      {playing ? (
        <Pause size={18} fill="currentColor" strokeWidth={0} />
      ) : (
        <Play size={18} fill="currentColor" strokeWidth={0} className="ml-0.5" />
      )}
    </button>
  );
}

export const cardClass = "group w-[168px] shrink-0 snap-start rounded-lg p-3 transition-colors duration-300 hover:bg-highlight lg:w-[184px]";

/** Song card: clicking anywhere plays the song inside its row. */
export function SongCard({ track, contextIds }: { track: Track; contextIds: string[] }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const active = currentTrack?.id === track.id;
  const play = () => (active ? togglePlay() : playTrack(track.id, contextIds));
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  return (
    <div
      onClick={play}
      onMouseEnter={() => {
        hoverTimer.current = setTimeout(() => prefetchTracks([track], true), 250);
      }}
      onMouseLeave={() => hoverTimer.current && clearTimeout(hoverTimer.current)}
      className={cn(cardClass, "cursor-pointer")}
    >
      <div className="relative mb-3">
        <CoverImage src={track.cover} alt={track.album} rounded="rounded-md" className="aspect-square w-full shadow-lg" />
        <PlayBadge
          playing={active && isPlaying}
          label={active && isPlaying ? "Pausar" : `Reproducir ${track.title}`}
          onClick={(e) => {
            e.stopPropagation();
            play();
          }}
        />
      </div>
      <p className={cn("line-clamp-1 text-[15px] font-bold", active ? "text-spotify" : "text-white")}>{track.title}</p>
      <p className="mt-1 line-clamp-1 text-sm text-muted">{track.artist}</p>
    </div>
  );
}

/** Album / artist card: opens its page; the badge plays it. */
export function CollectionCard({
  href,
  title,
  subtitle,
  image,
  trackIds,
  round,
}: {
  href: string;
  title: string;
  subtitle: string;
  image: string;
  trackIds: string[];
  round?: boolean;
}) {
  const { currentTrack, isPlaying, playContext, togglePlay } = usePlayer();
  const isThis = Boolean(currentTrack && trackIds.includes(currentTrack.id));
  return (
    <Link href={href} className={cn(cardClass, "block")}>
      <div className="relative mb-3">
        <CoverImage
          src={image}
          alt={title}
          rounded={round ? "rounded-full" : "rounded-md"}
          className="aspect-square w-full shadow-lg"
        />
        {trackIds.length ? (
          <PlayBadge
            playing={isThis && isPlaying}
            label={isThis && isPlaying ? "Pausar" : `Reproducir ${title}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (isThis) togglePlay();
              else playContext(trackIds);
            }}
          />
        ) : null}
      </div>
      <p className="line-clamp-1 text-[15px] font-bold text-white">{title}</p>
      <p className="mt-1 line-clamp-1 text-sm text-muted">{subtitle}</p>
    </Link>
  );
}

export function ShelfSkeleton({ title }: { title: string }) {
  return (
    <section className="mb-8">
      <h2 className="mb-2 px-3 text-2xl font-bold tracking-tight text-muted">{title}</h2>
      <div className="flex gap-1 overflow-hidden">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="w-[168px] shrink-0 p-3 lg:w-[184px]">
            <div className="mb-3 aspect-square w-full animate-pulse rounded-md bg-highlight" />
            <div className="mb-2 h-3 w-3/4 animate-pulse rounded bg-highlight" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-highlight" />
          </div>
        ))}
      </div>
    </section>
  );
}
