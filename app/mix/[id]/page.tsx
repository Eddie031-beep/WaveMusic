"use client";

import { use, useEffect, useMemo, useState } from "react";
import { Disc3 } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { getTracks } from "@/lib/data";
import { formatTotal } from "@/lib/utils";
import { hue } from "@/lib/art";
import { dailyMixes, describeMix, likedTracksOf, publicPlaylists, topArtistsOf, type Mix } from "@/lib/mixes";
import { loadMixIds } from "@/lib/mix-loader";
import { MixCover } from "@/components/mix-cards";
import { CollectionActions } from "@/components/collection-actions";
import { TrackListHeader, TrackRow } from "@/components/track-row";

/** A mix made for you (daily mixes, Descubrimiento semanal, radios, moods). See lib/mixes.ts. */
export default function MixPage({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeURIComponent(use(params).id);
  const { liked, plays } = usePlayer();
  const likedTracks = useMemo(() => likedTracksOf(liked), [liked]);
  const topArtists = useMemo(() => topArtistsOf(likedTracks, plays), [likedTracks, plays]);
  const daily = useMemo(() => dailyMixes(likedTracks, topArtists).find((m) => m.id === id), [id, likedTracks, topArtists]);
  const mix: Mix = daily ?? describeMix(id);

  const [state, setState] = useState<{ id: string; ids: string[]; failed?: boolean } | null>(null);
  useEffect(() => {
    if (daily) return;
    if (id === "discover" && !topArtists.length) return; // wait for your library to load
    const ctrl = new AbortController();
    loadMixIds(id, { likedTracks, topArtists }, ctrl.signal)
      .then((ids) => setState({ id, ids }))
      .catch(() => !ctrl.signal.aborted && setState({ id, ids: [], failed: true }));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, daily ? "daily" : topArtists.slice(0, 6).join("|")]);

  const ids = daily?.ids ?? (state?.id === id ? state.ids : []);
  const tracks = getTracks(ids);
  const cover = mix.image ?? tracks[0]?.cover;
  const shownMix = id.startsWith("artist-") && cover ? { ...mix, image: cover } : mix;
  const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);
  const accent = `hsl(${hue(id)} 45% 28%)`;
  const loading = !daily && state?.id !== id;

  return (
    <div className="relative min-h-full pb-10">
      <div className="absolute inset-x-0 top-0 h-[340px]" style={{ background: `linear-gradient(to bottom, ${accent} 0%, rgba(18,18,18,0.85) 70%, #121212 100%)` }} />
      <div className="relative px-6 pt-8">
        <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-end">
          <MixCover mix={shownMix} big className="w-36 shrink-0 shadow-2xl @lg:w-48 @2xl:w-[232px]" />
          <div className="min-w-0 pb-2">
            <p className="text-xs font-bold">Playlist</p>
            <h1 className="mt-2 text-4xl font-extrabold leading-tight tracking-tighter @2xl:text-6xl @5xl:text-7xl">{mix.title}</h1>
            {mix.description ? <p className="mt-3 line-clamp-2 text-sm text-white/70">{mix.description}</p> : null}
            <p className="mt-2 text-sm">
              <span className="font-bold">{id.startsWith("pl-") ? publicPlaylists.get(id.slice(3))?.owner || "Comunidad" : "WaveMusic"}</span>
              {tracks.length ? (
                <span className="text-muted">
                  {" "}
                  • {tracks.length} canciones{total ? `, ${formatTotal(total)}` : ""}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        {tracks.length ? (
          <>
            <CollectionActions ids={ids} title={mix.title} cover={cover ?? ""} artist={id.startsWith("artist-") ? id.slice(7) : undefined} />
            <TrackListHeader />
            {tracks.map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} contextIds={ids} />
            ))}
          </>
        ) : (
          <div className="flex flex-col items-center gap-3 py-24 text-sm text-muted">
            {loading ? (
              <>
                <Disc3 size={36} className="animate-spin" />
                Preparando tu mix…
              </>
            ) : (
              <>
                <p className="text-[16px] font-bold text-white">No se pudo cargar este mix</p>
                <p>Revisa que el servidor de música esté encendido e inténtalo de nuevo.</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
