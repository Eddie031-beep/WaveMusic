"use client";

import { use, useMemo, useState } from "react";
import { Pause, Play } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { dzTracks, genreColor, type GenrePage } from "@/lib/discover";
import { DzAlbumShelf, DzArtistShelf, useDz } from "@/components/discover-shelves";
import { TrackRow } from "@/components/track-row";
import { CoverImage } from "@/components/cover-image";

export default function GenrePageView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const num = Number(id) || 0;
  const { data, error } = useDz<GenrePage>(`/genre/${num}`);
  const { currentTrack, isPlaying, playContext, togglePlay } = usePlayer();
  const [showAll, setShowAll] = useState(false);
  const color = genreColor(num);

  const tracks = useMemo(() => (data ? dzTracks(data.tracks) : []), [data]);
  const ids = tracks.map((t) => t.id);
  const isThis = Boolean(currentTrack && ids.includes(currentTrack.id));

  return (
    <div className="relative min-h-full pb-12">
      <div className="absolute inset-x-0 top-0 h-[360px]" style={{ background: `linear-gradient(to bottom, ${color}, #121212)` }} />
      <div className="relative px-6 pt-10">
        <div className="flex items-end gap-6">
          {data?.picture ? (
            <CoverImage src={data.picture} alt={data.name} rounded="rounded-md" className="hidden aspect-square w-40 shadow-2xl @2xl:block @5xl:w-52" />
          ) : null}
          <div className="min-w-0 pb-2">
            <p className="text-xs font-bold uppercase tracking-wide">Género</p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tighter @2xl:text-6xl @5xl:text-7xl">
              {data?.name ?? (error ? "Género" : "Cargando…")}
            </h1>
            <p className="mt-3 text-sm text-white/80">Lo más escuchado, novedades y artistas del momento.</p>
          </div>
        </div>

        <div className="flex items-center gap-5 py-6">
          <button
            disabled={!ids.length}
            onClick={() => (isThis ? togglePlay() : playContext(ids))}
            aria-label={isThis && isPlaying ? "Pausar" : "Reproducir"}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-spotify text-black shadow-xl transition hover:scale-105 hover:bg-spotify-hover disabled:opacity-50"
          >
            {isThis && isPlaying ? (
              <Pause size={24} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={24} fill="currentColor" strokeWidth={0} className="ml-1" />
            )}
          </button>
        </div>

        {error && !data ? (
          <p className="rounded-md bg-elevated px-4 py-3 text-sm text-muted">
            No se pudo cargar este género. Revisa que el servidor de música esté encendido.
          </p>
        ) : null}

        {tracks.length ? (
          <section className="mb-10">
            <h2 className="mb-3 text-2xl font-bold tracking-tight">Lo más escuchado</h2>
            {(showAll ? tracks : tracks.slice(0, 10)).map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} contextIds={ids} showAdded={false} />
            ))}
            {tracks.length > 10 ? (
              <button onClick={() => setShowAll((v) => !v)} className="mt-3 px-4 text-sm font-bold text-muted hover:text-white">
                {showAll ? "Ver menos" : "Ver más"}
              </button>
            ) : null}
          </section>
        ) : !data && !error ? (
          <div className="mb-10 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="h-10 w-10 animate-pulse rounded bg-highlight" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-highlight" />
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="relative px-3">
        <DzAlbumShelf title="Novedades" subtitle="Lanzamientos recientes" albums={data?.releases} />
        <DzAlbumShelf title="Álbumes populares" albums={data?.albums} />
        <DzArtistShelf title="Artistas populares" artists={data?.artists} />
      </div>
    </div>
  );
}
