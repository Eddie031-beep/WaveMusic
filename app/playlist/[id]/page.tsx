"use client";

import { use } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Clock3, Heart, MoreHorizontal, Play, Pause, Shuffle, Download, Share2, ListMusic } from "lucide-react";
import { getTracks, playlistMap } from "@/lib/data";
import { usePlayer } from "@/lib/player-context";
import { cn, formatTotal } from "@/lib/utils";
import { TrackListHeader, TrackRow } from "@/components/track-row";
import { CollectionActions } from "@/components/collection-actions";
import { PlaylistCover } from "@/components/playlist-cover";
import { UserPlaylistView } from "@/components/user-playlist-view";
import { isUserPlaylistId } from "@/lib/playlists-context";
import { useProgressiveCount } from "@/lib/use-progressive";
import type { Track } from "@/lib/types";

/** Rows rendered in batches, so a long playlist opens instantly. */
function PlaylistRows({ tracks, ids }: { tracks: Track[]; ids: string[] }) {
  const shown = useProgressiveCount(tracks.length);
  return tracks.slice(0, shown).map((t, i) => <TrackRow key={t.id} track={t} index={i} contextIds={ids} />);
}

export default function PlaylistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return isUserPlaylistId(id) ? <UserPlaylistView id={id} /> : <CatalogPlaylist id={id} />;
}

function CatalogPlaylist({ id }: { id: string }) {
  const playlist = playlistMap.get(id);
  const { currentTrack, isPlaying, playContext, togglePlay, toggleShuffle, toast, isLiked, toggleLike, shuffle } = usePlayer();
  const [scrolled, setScrolled] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current?.closest("section");
    if (!el) return;
    const onScroll = () => setScrolled(el.scrollTop > 200);
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  if (!playlist) notFound();

  const listTracks = getTracks(playlist.trackIds);
  const totalDuration = listTracks.reduce((s, t) => s + t.duration, 0);
  const isThisPlaying = Boolean(currentTrack && playlist.trackIds.includes(currentTrack.id) && isPlaying);

  return (
    <div className="relative min-h-full pb-10">
      <div
        className="absolute inset-x-0 top-0 h-[340px]"
        style={{
          background: `linear-gradient(to bottom, ${playlist.accent} 0%, rgba(18,18,18,0.85) 70%, #121212 100%)`,
        }}
      />

      <div
        className={cn(
          "sticky top-0 z-20 flex h-16 items-center gap-3 px-6 transition-colors duration-300",
          scrolled ? "bg-[#1a1a1a]/95 backdrop-blur" : "bg-transparent"
        )}
      >
        {scrolled ? (
          <>
            <button
              onClick={() => (isThisPlaying ? togglePlay() : playContext(playlist.trackIds))}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-spotify text-black shadow-lg transition hover:scale-105"
              aria-label={isThisPlaying ? "Pause" : "Play"}
            >
              {isThisPlaying ? (
                <Pause size={20} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={20} fill="currentColor" strokeWidth={0} className="ml-0.5" />
              )}
            </button>
            <span className="text-2xl font-extrabold">{playlist.title}</span>
          </>
        ) : null}
      </div>

      <div ref={containerRef} className="relative px-6 pt-2">
        <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-end">
          <PlaylistCover
            trackIds={playlist.trackIds}
            accent={playlist.accent}
            alt={playlist.title}
            className="w-36 shrink-0 shadow-2xl @lg:w-48 @2xl:w-[232px]"
            rounded="rounded"
          />
          <div className="min-w-0 pb-2">
            <p className="text-xs font-bold uppercase tracking-wide">Playlist</p>
            <h1 className="mt-2 break-words text-4xl font-extrabold leading-tight tracking-tighter @2xl:text-6xl @5xl:text-7xl">
              {playlist.title}
            </h1>
            <p className="mt-4 text-sm text-white/70">{playlist.description}</p>
            <div className="mt-3 flex flex-wrap items-center gap-1 text-sm">
              <span className="font-bold text-white">{playlist.owner}</span>
              <span className="text-muted">•</span>
              <span className="text-muted">{listTracks.length} songs,</span>
              <span className="text-muted">{formatTotal(totalDuration)}</span>
            </div>
          </div>
        </div>

        <CollectionActions ids={playlist.trackIds} title={playlist.title} cover={listTracks[0]?.cover ?? ""} />

        <div className="pb-10">
          <TrackListHeader />
          <PlaylistRows tracks={listTracks} ids={playlist.trackIds} />
        </div>

        <div className="border-t border-white/10 pt-6">
          <p className="text-xs text-muted">
            {listTracks.length} songs · {formatTotal(totalDuration)} · Made with ♥ for this demo
          </p>
        </div>
      </div>
    </div>
  );
}
