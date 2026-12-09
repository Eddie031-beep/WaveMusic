"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Shelf, CollectionCard, ShelfSkeleton, cardClass } from "@/components/shelf";
import { CoverImage } from "@/components/cover-image";
import { useDz } from "@/components/discover-shelves";
import { MixCard, RadioCard, SpotlightCard } from "@/components/mix-cards";
import { dzGet, ytAlbumId, type YtArtist, type YtRelease } from "@/lib/discover";
import { artistIdForName } from "@/lib/data";
import { FEATURED, INSTRUMENTAL, artistMixId, bandColor, describeMix, queryMixId, seededShuffle, type DailyMix, type Mix } from "@/lib/mixes";
import type { Track } from "@/lib/types";

/** "Nuevos lanzamientos para ti": the latest releases of the artists you listen to most. */
export function NewReleasesForYou({ artists }: { artists: string[] }) {
  const key = artists.slice(0, 10).join("|");
  const [releases, setReleases] = useState<(YtRelease & { artist: string })[] | null>(null);
  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    const names = key.split("|");
    Promise.all(
      names.map((n) =>
        dzGet<{ artist: YtArtist | null }>(`/yt/artist?name=${encodeURIComponent(n)}`, ctrl.signal)
          .then((r) => r.artist)
          .catch(() => null)
      )
    ).then((list) => {
      if (ctrl.signal.aborted) return;
      const year = new Date().getFullYear();
      const seen = new Set<string>();
      const out: (YtRelease & { artist: string })[] = [];
      // Newest first; at most two per artist so the row is varied.
      for (const a of list) {
        if (!a) continue;
        const recent = [...a.singles, ...a.albums]
          .filter((r) => r.year && r.year >= year - 1 && r.id)
          .sort((x, y) => (y.year ?? 0) - (x.year ?? 0))
          .slice(0, 2);
        for (const r of recent) if (!seen.has(r.id) && seen.add(r.id)) out.push({ ...r, artist: a.name });
      }
      setReleases(out.sort((x, y) => (y.year ?? 0) - (x.year ?? 0)).slice(0, 16));
    });
    return () => ctrl.abort();
  }, [key]);

  if (!key) return null;
  if (!releases) return <ShelfSkeleton title="Nuevos lanzamientos para ti" />;
  if (!releases.length) return null;
  return (
    <Shelf title="Nuevos lanzamientos para ti" subtitle="Música nueva de tus artistas favoritos.">
      {releases.map((r) => (
        <CollectionCard
          key={r.id}
          href={`/album/${ytAlbumId(r.id)}`}
          title={r.title}
          subtitle={`${r.type === "single" ? "Sencillo" : r.type === "ep" ? "EP" : "Álbum"} • ${r.artist}`}
          image={r.cover || ""}
          trackIds={[]}
        />
      ))}
    </Shelf>
  );
}

/** "Creado para ti": Descubrimiento semanal and the six daily mixes. */
export function MadeForYouShelf({ daily, hasTaste }: { daily: DailyMix[]; hasTaste: boolean }) {
  if (!daily.length && !hasTaste) return null;
  return (
    <Shelf title="Creado para ti">
      {hasTaste ? <MixCard mix={describeMix("discover")} /> : null}
      {daily.map((m) => (
        <MixCard key={m.id} mix={m} ids={m.ids} />
      ))}
    </Shelf>
  );
}

/** Mood and style playlists (searched on YouTube Music when opened). */
export function MoodShelf({ title, items }: { title: string; items: typeof FEATURED }) {
  return (
    <Shelf title={title}>
      {items.map((f) => (
        <MixCard key={f.q} mix={describeMix(queryMixId(f.q))} />
      ))}
    </Shelf>
  );
}
export const FeaturedShelf = () => <MoodShelf title="Nuestros playlists destacados para hoy" items={FEATURED} />;
export const InstrumentalShelf = () => <MoodShelf title="Instrumental" items={INSTRUMENTAL} />;

/** "Estaciones recomendadas": radios of your favorite artists. */
export function StationsShelf({ artists, coverOf }: { artists: string[]; coverOf: (a: string) => string | undefined }) {
  if (!artists.length) return null;
  return (
    <Shelf title="Estaciones recomendadas" subtitle="Música sin interrupciones basada en tus canciones y tus artistas favoritos.">
      {artists.slice(0, 8).map((a) => (
        <RadioCard key={a} artist={a} fallbackImage={coverOf(a)} />
      ))}
    </Shelf>
  );
}

/** Artist photo for an artist mix card (real photo from YouTube Music, library cover meanwhile). */
function ArtistMixCard({ artist, fallback }: { artist: string; fallback?: string }) {
  const yt = useDz<{ artist: YtArtist | null }>(`/yt/artist?name=${encodeURIComponent(artist)}`).data?.artist;
  const others = (yt?.related ?? []).slice(0, 2).map((r) => r.name);
  const mix: Mix = {
    id: artistMixId(artist),
    title: `${artist} Mix`,
    label: `${yt?.name || artist} Mix`,
    color: bandColor(artist),
    description: others.length ? `${others.join(", ")} y ${artist}` : `Lo mejor de ${artist}`,
    image: yt?.picture || fallback,
  };
  return <MixCard mix={mix} />;
}

/** "Tus mixes más escuchados": artist mixes and genre mixes. */
export function TopMixesShelf({ artists, genres, coverOf }: { artists: string[]; genres: string[]; coverOf: (a: string) => string | undefined }) {
  const cards: React.ReactNode[] = [];
  const a = artists.slice(0, 5);
  const g = genres.slice(0, 3);
  // Alternate artist and genre mixes, like the screenshot of the row.
  for (let i = 0; i < Math.max(a.length, g.length); i++) {
    if (a[i]) cards.push(<ArtistMixCard key={`a${a[i]}`} artist={a[i]} fallback={coverOf(a[i])} />);
    if (g[i]) {
      const m = describeMix(`genre-${g[i]}`);
      cards.push(<MixCard key={`g${g[i]}`} mix={{ ...m, label: `Mix de ${g[i].toLowerCase()}`, description: `Lo más escuchado de ${g[i].toLowerCase()}` }} />);
    }
  }
  if (!cards.length) return null;
  return <Shelf title="Tus mixes más escuchados">{cards}</Shelf>;
}

/** "Similares a <artist>": their related artists and their radio. */
export function SimilarToShelf({ artist, fallback }: { artist: string; fallback?: string }) {
  const yt = useDz<{ artist: YtArtist | null }>(`/yt/artist?name=${encodeURIComponent(artist)}`).data?.artist;
  if (!yt?.related.length) return null;
  return (
    <Shelf
      title={yt.name}
      subtitle="Similares a"
      leading={<CoverImage src={yt.picture || fallback || ""} alt={yt.name} rounded="rounded-full" className="h-12 w-12 shrink-0" />}
    >
      <RadioCard artist={yt.name} fallbackImage={yt.picture || fallback} />
      {yt.related.slice(0, 10).map((r) => (
        <Link key={r.id} href={`/artist/${artistIdForName(r.name)}`} className={`${cardClass} block`}>
          <CoverImage src={r.picture || ""} alt={r.name} rounded="rounded-full" className="mb-3 aspect-square w-full shadow-lg" />
          <p className="line-clamp-1 text-[15px] font-bold text-white">{r.name}</p>
          <p className="mt-1 line-clamp-1 text-sm text-muted">
            {r.monthly ? `${r.monthly} oyentes mensuales` : r.subscribers ? `${r.subscribers} suscriptores` : "Artista"}
          </p>
        </Link>
      ))}
    </Shelf>
  );
}

/** The big cards grid ("Creado para ti" spotlight). */
export function SpotlightGrid({ daily, topArtists, coverOf }: { daily: DailyMix[]; topArtists: string[]; coverOf: (a: string) => string | undefined }) {
  const cards = useMemo(() => {
    const out: { mix: Mix; kicker: string; ids?: string[]; footer: string }[] = [];
    const picks = seededShuffle(daily, "spot").slice(0, 3);
    for (const m of picks) out.push({ mix: { ...m, title: `${m.artists[0]} Mix`, label: undefined }, kicker: "Creado para ti", ids: m.ids, footer: `${m.artists.slice(0, 3).join(", ")} y más` });
    for (const a of topArtists.slice(0, 3)) {
      const img = coverOf(a);
      out.push({ mix: { ...describeMix(artistMixId(a)), image: img }, kicker: `Similares a ${a}`, footer: `Con ${a} y artistas parecidos` });
    }
    return out.slice(0, 6);
  }, [daily, topArtists, coverOf]);
  if (!cards.length) return null;
  return (
    <section className="mb-8 px-3">
      <div className="grid grid-cols-2 gap-5 @4xl:grid-cols-3">
        {cards.map((c) => (
          <SpotlightCard key={c.mix.id + c.kicker} {...c} />
        ))}
      </div>
    </section>
  );
}

/** First liked-song cover of each artist (fallback images while the real photo loads). */
export function useArtistCovers(likedTracks: Track[]) {
  return useMemo(() => {
    const m = new Map<string, string>();
    for (const t of likedTracks) if (!m.has(t.artist) && t.cover) m.set(t.artist, t.cover);
    return (a: string) => m.get(a);
  }, [likedTracks]);
}
