"use client";

import { use } from "react";
import Link from "next/link";
import { albumPreview } from "@/lib/album-preview";
import { notFound } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, Disc3 } from "lucide-react";
import { CollectionActions } from "@/components/collection-actions";
import { albumMap, albums, artistMap, getTracks, trackMap } from "@/lib/data";
import { normKey } from "@/lib/art";
import { useDz } from "@/components/discover-shelves";
import type { Track } from "@/lib/types";
import { usePlayer } from "@/lib/player-context";
import { useLibrary } from "@/lib/library-context";
import { cn, formatTotal } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { TrackListHeader, TrackRow } from "@/components/track-row";
import { MediaCard } from "@/components/media-card";
import { loadDzAlbum, loadYtAlbum, ytTracks, type YtAlbum } from "@/lib/discover";

const songKey = (title: string) => normKey(title.replace(/(.*?)|[.*?]|-.*$/g, " "));

export default function AlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  // Online albums (Explore, Home, artist pages) are fetched the first time they're opened.
  const [, setLoaded] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const online = id.startsWith("dz-") || id.startsWith("yt-");
  useEffect(() => {
    const known = albumMap.get(id);
    if (!online || (known && known.trackIds.length)) return;
    const ctrl = new AbortController();
    (id.startsWith("yt-") ? loadYtAlbum(id, ctrl.signal) : loadDzAlbum(id, ctrl.signal))
      .then(() => setLoaded((n) => n + 1))
      .catch(() => !ctrl.signal.aborted && setLoadFailed(true));
    return () => ctrl.abort();
  }, [id, online]);
  const album = albumMap.get(id);
  // Any album (your library, the Spotify import, Deezer) gets its YouTube Music copy:
  // the complete tracklist (imports only had the songs you liked) and real play counts.
  const ytCopy = useDz<{ album: YtAlbum | null }>(
    album && !id.startsWith("yt-")
      ? `/yt/album-find?title=${encodeURIComponent(album.title)}&artist=${encodeURIComponent(album.artist)}`
      : null
  ).data?.album;
  const trackCount = album?.trackIds.length ?? 0;
  const ids = useMemo(() => {
    const own = album?.trackIds ?? [];
    if (!ytCopy?.tracks.length) return own;
    const mine = new Map(getTracks(own).map((t) => [songKey(t.title), t]));
    const used = new Set<string>();
    const out: string[] = [];
    for (const tid of ytTracks(ytCopy.tracks)) {
      const t = trackMap.get(tid) as Track;
      const key = songKey(t.title);
      const local = mine.get(key);
      if (local && t.plays) local.plays = t.plays;
      if (local) used.add(local.id);
      if (!out.includes(local?.id ?? tid)) out.push(local?.id ?? tid);
    }
    for (const tid of own) if (!used.has(tid) && !out.includes(tid)) out.push(tid);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album, ytCopy, trackCount]);
  const { currentTrack, isPlaying, playContext, togglePlay, toggleShuffle, toast } = usePlayer();
  const { isSaved, toggleSaveAlbum } = useLibrary();
  const [scrolled, setScrolled] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current?.closest("section");
    if (!el) return;
    const onScroll = () => setScrolled(el.scrollTop > 200);
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, [album?.trackIds.length]);

  // Same name as the card that was clicked: its cover glides into this one.
  const preview = albumPreview.get(id);
  const coverProps = {
    "data-album-cover": id,
    className: "album-morph shrink-0",
    style: preview ? { viewTransitionName: preview.transition } : undefined,
  };

  if (online && (!album || !album.trackIds.length)) {
    if (preview && !loadFailed) {
      // The card already told us the cover and title: show the header now, the songs when they arrive.
      return (
        <div className="relative min-h-full px-6 pt-[72px] pb-10">
          <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-end">
            <div {...coverProps}>
              <CoverImage src={preview.cover} alt={preview.title} rounded="rounded" className="aspect-square w-36 shadow-2xl @lg:w-48 @2xl:w-[232px]" />
            </div>
            <div className="min-w-0 pb-2 fade-in">
              <p className="text-xs font-bold uppercase tracking-wide">Álbum</p>
              <h1 className="mt-2 text-4xl font-extrabold leading-tight tracking-tighter @2xl:text-6xl @5xl:text-7xl">{preview.title}</h1>
              <p className="mt-4 text-sm font-bold">{preview.artist}</p>
            </div>
          </div>
          <div className="mt-10 flex items-center gap-3 text-sm text-muted">
            <Disc3 size={20} className="animate-spin" /> Cargando canciones…
          </div>
        </div>
      );
    }
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-3 py-24 text-sm text-muted">
        {loadFailed ? (
          <>
            <p className="text-[16px] font-bold text-white">No se pudo abrir este álbum</p>
            <p>Revisa que el servidor de música esté encendido e inténtalo de nuevo.</p>
          </>
        ) : (
          <>
            <Disc3 size={36} className="animate-spin" />
            Cargando álbum…
          </>
        )}
      </div>
    );
  }
  if (!album) notFound();

  const artist = artistMap.get(album.artistId);
  const albumTracks = getTracks(ids);
  const totalDuration = albumTracks.reduce((s, t) => s + t.duration, 0);
  const hasPlays = albumTracks.some((t) => t.plays);
  const isThisPlaying = Boolean(currentTrack && ids.includes(currentTrack.id) && isPlaying);
  const saved = isSaved(album.id);
  const moreAlbums = albums.filter((a) => a.id !== album.id && a.artistId === album.artistId);

  return (
    <div className="relative min-h-full pb-10">
      <div
        className="absolute inset-x-0 top-0 h-[340px] transition-colors"
        style={{
          background: `linear-gradient(to bottom, ${album.accent} 0%, rgba(18,18,18,0.85) 70%, #121212 100%)`,
        }}
      />

      <div
        ref={scrollRef}
        className={cn(
          "sticky top-0 z-20 flex h-16 items-center gap-3 px-6 transition-colors duration-300",
          scrolled ? "bg-[#1a1a1a]/95 backdrop-blur" : "bg-transparent"
        )}
      >
        {scrolled ? (
          <>
            <button
              onClick={() => (isThisPlaying ? togglePlay() : playContext(ids))}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-spotify text-black shadow-lg transition hover:scale-105"
              aria-label={isThisPlaying ? "Pause" : "Play"}
            >
              {isThisPlaying ? (
                <Pause size={20} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={20} fill="currentColor" strokeWidth={0} className="ml-0.5" />
              )}
            </button>
            <span className="text-2xl font-extrabold">{album.title}</span>
          </>
        ) : null}
      </div>

      <div className="relative px-6 pt-2">
        <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-end">
          <div {...coverProps}>
            <CoverImage
              src={album.cover}
              alt={album.title}
              rounded="rounded"
              className="aspect-square w-36 shadow-2xl @lg:w-48 @2xl:w-[232px]"
            />
          </div>
          <div className="min-w-0 pb-2">
            <p className="text-xs font-bold uppercase tracking-wide">{album.type}</p>
            <h1 className="mt-2 text-4xl font-extrabold leading-tight tracking-tighter @2xl:text-6xl @5xl:text-7xl">
              {album.title}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-1 text-sm">
              <Link href={`/artist/${album.artistId}`} className="font-bold text-white hover:underline">
                {album.artist}
              </Link>
              {album.year ? (
                <>
                  <span className="text-muted">•</span>
                  <span className="text-muted">{album.year}</span>
                </>
              ) : null}
              <span className="text-muted">•</span>
              <span className="text-muted">{albumTracks.length} {albumTracks.length === 1 ? "canción" : "canciones"}</span>
              {totalDuration > 0 ? (
                <>
                  <span className="text-muted">,</span>
                  <span className="text-muted">{formatTotal(totalDuration)}</span>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <CollectionActions
          ids={ids}
          title={album.title}
          cover={album.cover}
          artist={album.artist}
          saved={saved}
          onToggleSave={() => {
            const now = toggleSaveAlbum({ id: album.id, title: album.title, artist: album.artist, cover: album.cover });
            toast(now ? "Álbum guardado en Tu biblioteca" : "Álbum quitado de Tu biblioteca");
          }}
        />

        <div className="pb-8">
          <TrackListHeader showPlays={hasPlays} />
          {albumTracks.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} contextIds={ids} showAlbum={false} showPlays={hasPlays} showCover={false} />
          ))}
        </div>

        <div className="border-t border-white/10 pt-6">
          <p className="text-xs text-muted">
            {album.year ? `© ${album.year} ` : "© "}
            {album.artist}
          </p>
        </div>

        <section className={cn("mt-10", !moreAlbums.length && "hidden")}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-2xl font-extrabold">Más de {album.artist}</h2>
            <Link href={`/artist/${album.artistId}`} className="text-sm font-bold text-muted hover:text-white">
              Mostrar todo
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {moreAlbums.map((a) => (
              <MediaCard
                key={a.id}
                href={`/album/${a.id}`}
                title={a.title}
                subtitle={a.year ? `${a.year} • ${a.artist}` : a.artist}
                image={a.cover}
                trackIds={a.trackIds}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
