"use client";

import Link from "next/link";
import { Play, Pause } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { cn } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { PlaylistCover } from "@/components/playlist-cover";

type Props = {
  href: string;
  title: string;
  subtitle: string;
  image: string;
  trackIds: string[];
  round?: boolean;
  showPlay?: boolean;
  size?: "sm" | "md";
  mosaic?: boolean;
  /** Plays something not loaded yet (online album or playlist) when trackIds is empty. */
  onPlay?: () => void;
};

export function MediaCard({
  href,
  title,
  subtitle,
  image,
  trackIds,
  round,
  size = "md",
  showPlay = true,
  mosaic,
  onPlay,
}: Props) {
  const { currentTrack, isPlaying, playContext, togglePlay } = usePlayer();
  const isCurrent = Boolean(currentTrack && trackIds.includes(currentTrack.id));
  const isThisPlaying = isCurrent && isPlaying;

  return (
    <div className="group relative rounded-lg bg-elevated p-4 transition-colors duration-300 hover:bg-highlight">
      <Link href={href} className="block">
        <div className="relative mb-4">
          {mosaic && !round ? (
            <PlaylistCover
              trackIds={trackIds}
              accent={image}
              alt={title}
              className={cn("w-full shadow-lg", size === "sm" && "max-w-[160px]")}
            />
          ) : (
            <CoverImage
              src={image}
              alt={title}
              rounded={round ? "rounded-full" : "rounded-md"}
              className={cn("aspect-square w-full shadow-lg", size === "sm" && "max-w-[160px]")}
            />
          )}
          {showPlay && (trackIds.length || onPlay) ? (
            <button
              aria-label={isThisPlaying ? "Pause" : `Play ${title}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isThisPlaying) togglePlay();
                else if (trackIds.length) playContext(trackIds);
                else onPlay?.();
              }}
              className={cn(
                "absolute bottom-2 right-2 flex h-12 w-12 translate-y-2 items-center justify-center rounded-full bg-spotify text-black opacity-0 shadow-xl transition duration-300 hover:scale-105 hover:bg-spotify-hover group-hover:translate-y-0 group-hover:opacity-100",
                isThisPlaying && "translate-y-0 opacity-100"
              )}
            >
              {isThisPlaying ? (
                <Pause size={20} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={20} fill="currentColor" strokeWidth={0} className="ml-0.5" />
              )}
            </button>
          ) : null}
        </div>
        <p className="line-clamp-1 text-[16px] font-bold text-white">{title}</p>
        <p className="mt-1 line-clamp-2 text-sm text-muted">{subtitle}</p>
      </Link>
    </div>
  );
}
