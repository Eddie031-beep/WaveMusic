"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowDown, CirclePlus, CircleCheck, ListPlus, MoreHorizontal, Share, Volume2, VolumeX, X } from "lucide-react";
import { trackMap } from "@/lib/data";
import { usePlayer, useProgress } from "@/lib/player-context";
import { useLibrary } from "@/lib/library-context";
import { useDz } from "@/components/discover-shelves";
import { CoverImage, viaServer } from "@/components/cover-image";
import { TrackMenu } from "@/components/track-row";
import type { YtArtist } from "@/lib/discover";
import type { Track } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * "Explorar" an album or playlist: one tall card per song, scrolled like short videos.
 * The song in view plays; scrolling (or "Siguiente") moves to the next one.
 */
export function ExploreView({ ids, title, onClose }: { ids: string[]; title: string; onClose: () => void }) {
  const { currentTrack, playTrack, isPlaying, isLiked, toggleLike, addToQueue, toast, muted, toggleMute } = usePlayer();
  const tracks = ids.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t));
  const playingIndex = currentTrack ? ids.indexOf(currentTrack.id) : -1;
  const [index, setIndex] = useState(Math.max(0, playingIndex));
  const scroller = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const fromScroll = useRef(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  // Opening it plays the album (unless it's already playing).
  useEffect(() => {
    if (playingIndex < 0 && ids[0]) playTrack(ids[0], ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The card in view becomes the song that plays.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const i = Number((e.target as HTMLElement).dataset.i);
          setIndex(i);
          if (ids[i] && ids[i] !== currentIdRef.current) {
            fromScroll.current = true;
            playTrack(ids[i], ids);
          }
        }
      },
      { root, threshold: 0.6 }
    );
    cards.current.forEach((c) => c && io.observe(c));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join("|")]);

  const currentIdRef = useRef(currentTrack?.id);
  currentIdRef.current = currentTrack?.id;

  // A song ended (or was skipped from the player bar): bring its card into view.
  useEffect(() => {
    if (playingIndex < 0) return;
    if (fromScroll.current) {
      fromScroll.current = false;
      return;
    }
    if (playingIndex !== index) cards.current[playingIndex]?.scrollIntoView({ behavior: "smooth", block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !menu) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, menu]);

  const track = tracks[index] ?? tracks[0];
  const goNext = () => cards.current[Math.min(index + 1, tracks.length - 1)]?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (!track) return null;
  const liked = isLiked(track.id);

  return createPortal(
    <div className="fixed inset-x-2 top-[72px] bottom-[88px] z-[80] overflow-hidden rounded-lg bg-[#121212] fade-in">
      {/* Soft color from the current cover */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40 blur-3xl transition-[background-image] duration-700"
        style={{ backgroundImage: `url(${viaServer(track.cover)})`, backgroundSize: "cover", backgroundPosition: "center" }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#121212] via-[#121212]/80 to-[#121212]/40" />

      <p className="absolute top-6 left-6 z-10 text-lg font-extrabold">{title}</p>
      <div className="absolute top-5 right-5 z-10 flex items-center gap-4">
        <button onClick={toggleMute} aria-label={muted ? "Activar sonido" : "Silenciar"} className="text-white/80 transition hover:text-white">
          {muted ? <VolumeX size={22} /> : <Volume2 size={22} />}
        </button>
        <button onClick={onClose} aria-label="Cerrar" className="text-white/80 transition hover:text-white">
          <X size={24} />
        </button>
      </div>

      {/* Song info (left) */}
      <div className="absolute top-1/2 left-14 z-10 hidden w-[30%] -translate-y-1/2 @container lg:block">
        <h2 key={track.id} className="slide-up line-clamp-2 text-5xl font-extrabold tracking-tight">
          {track.title}
        </h2>
        <p className="mt-3 flex items-center gap-1.5 text-[15px] text-white/80">
          {track.explicit ? (
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-[2px] bg-white/30 text-[9px] font-bold">E</span>
          ) : null}
          {track.artist}
        </p>
        <div className="mt-8 flex items-center gap-4">
          <CoverImage src={track.cover} alt={track.album} className="h-12 w-12 shrink-0 rounded" />
          <ExploreProgress active={currentTrack?.id === track.id} playing={isPlaying} />
        </div>
      </div>
      <ArtistFooter track={track} />

      {/* Cards */}
      <div ref={scroller} className="relative z-0 h-full snap-y snap-mandatory overflow-y-auto scrollbar-none">
        {tracks.map((t, i) => (
          <div
            key={t.id}
            data-i={i}
            ref={(el) => {
              cards.current[i] = el;
            }}
            className="flex h-full snap-center items-center justify-center py-6"
          >
            <div
              className={cn(
                "relative aspect-[9/16] h-full max-h-[calc(100%-8px)] overflow-hidden rounded-xl bg-black shadow-2xl transition duration-500",
                i === index ? "scale-100 opacity-100" : "scale-[0.94] opacity-50"
              )}
            >
              {/* Blurred fill + the cover, slowly moving while it plays */}
              <img src={viaServer(t.cover)} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover blur-2xl brightness-75" />
              <img
                src={viaServer(t.cover)}
                alt={t.album}
                className={cn("absolute inset-x-0 top-1/2 w-full -translate-y-1/2 object-cover shadow-2xl", i === index && isPlaying && "kenburns")}
              />
              <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/70 to-transparent" />
              <p className="absolute bottom-5 left-5 right-5 truncate text-sm font-bold text-white/90 lg:hidden">
                {t.title} · {t.artist}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Actions (right of the card) */}
      <div className="absolute top-1/2 right-[calc(50%-min(25vh,22vw)-64px)] z-10 flex -translate-y-1/2 flex-col items-center gap-6">
        <button
          onClick={(e) => setMenu({ x: Math.min(e.clientX - 240, window.innerWidth - 240), y: e.clientY })}
          aria-label="Más opciones"
          className="text-white/80 transition hover:scale-105 hover:text-white"
        >
          <MoreHorizontal size={26} />
        </button>
        <button
          onClick={() => {
            navigator.clipboard?.writeText(track.spotifyUrl || `${window.location.origin}/album/${track.albumId}`).catch(() => {});
            toast("Enlace copiado");
          }}
          aria-label="Compartir"
          className="text-white/80 transition hover:scale-105 hover:text-white"
        >
          <Share size={24} />
        </button>
        <button onClick={() => addToQueue(track.id)} aria-label="Agregar a la fila" className="text-white/80 transition hover:scale-105 hover:text-white">
          <ListPlus size={26} />
        </button>
        <button
          onClick={() => toggleLike(track.id)}
          aria-label={liked ? "Quitar de Tus me gusta" : "Agregar a Tus me gusta"}
          className={cn("transition hover:scale-105", liked ? "text-spotify" : "text-white/80 hover:text-white")}
        >
          {liked ? <CircleCheck size={28} /> : <CirclePlus size={28} />}
        </button>
      </div>

      {index < tracks.length - 1 ? (
        <button
          onClick={goNext}
          className="absolute right-8 bottom-8 z-10 flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-bold text-black shadow-xl transition hover:scale-105"
        >
          Siguiente <ArrowDown size={20} />
        </button>
      ) : null}

      {menu ? <TrackMenu track={track} x={menu.x} y={menu.y} onClose={() => setMenu(null)} /> : null}
    </div>,
    document.body
  );
}

function ExploreProgress({ active, playing }: { active: boolean; playing: boolean }) {
  const progress = useProgress();
  const { duration } = usePlayer();
  const pct = active && duration ? Math.min(100, (progress / duration) * 100) : 0;
  return (
    <div className="h-1 w-56 overflow-hidden rounded-full bg-white/25" aria-label={playing ? "Reproduciendo" : "En pausa"}>
      <div className="h-full rounded-full bg-white transition-[width] duration-300 ease-linear" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Artist avatar, real monthly listeners and follow button, at the bottom left. */
function ArtistFooter({ track }: { track: Track }) {
  const { isFollowing, toggleFollow } = useLibrary();
  const { toast } = usePlayer();
  const yt = useDz<{ artist: YtArtist | null }>(`/yt/artist?name=${encodeURIComponent(track.artist.split(/, | & /)[0])}`).data?.artist;
  const following = isFollowing(track.artistId);
  const figure = yt?.monthly ?? yt?.subscribers ?? null;
  return (
    <div className="absolute bottom-8 left-8 z-10 hidden items-center gap-3 lg:flex">
      <Link href={`/artist/${track.artistId}`} className="flex items-center gap-3">
        <CoverImage src={yt?.picture || track.cover} alt={track.artist} rounded="rounded-full" className="h-9 w-9" />
        <span className="text-[15px] font-bold hover:underline">{yt?.name || track.artist.split(/, | & /)[0]}</span>
      </Link>
      {figure ? <span className="text-sm text-white/70">• {figure}</span> : null}
      <button
        onClick={() => {
          const now = toggleFollow({ id: track.artistId, name: track.artist, image: yt?.picture || track.cover });
          toast(now ? `Sigues a ${track.artist}` : `Dejaste de seguir a ${track.artist}`);
        }}
        className="ml-1 rounded-full border border-white/50 px-4 py-1 text-sm font-bold transition hover:scale-105 hover:border-white"
      >
        {following ? "Siguiendo" : "Seguir"}
      </button>
    </div>
  );
}
