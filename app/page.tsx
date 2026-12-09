"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { albumPreview, openAlbumWithTransition } from "@/lib/album-preview";
import { Heart, Pause, Play } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { CoverImage } from "@/components/cover-image";
import { CollectionCard, Shelf, ShelfSkeleton, SongCard } from "@/components/shelf";
import { albumMap, artistMap, primaryArtist, trackMap } from "@/lib/data";
import { ytAlbumId, type DzGenre, type GenrePage, type Taste, type YtArtist } from "@/lib/discover";
import { useLibrary } from "@/lib/library-context";
import { DzAlbumShelf, DzArtistShelf, DzTrackShelf, useDz } from "@/components/discover-shelves";
import { localAlbums, localTracks } from "@/lib/local";
import { normKey } from "@/lib/art";
import { prefetchTracks, youtubeIdOf } from "@/lib/resolve-audio";
import { fetchTrackList } from "@/lib/wave-api";
import { cn } from "@/lib/utils";
import type { Album, Track } from "@/lib/types";
import { dailyMixes, seededShuffle } from "@/lib/mixes";
import {
  FeaturedShelf,
  InstrumentalShelf,
  MadeForYouShelf,
  NewReleasesForYou,
  SimilarToShelf,
  SpotlightGrid,
  StationsShelf,
  TopMixesShelf,
  useArtistCovers,
} from "@/components/home-made-for-you";

const songKey = (title: string) => normKey(title.replace(/\(.*?\)|\[.*?\]|-.*$/g, " "));
function greetingFor(hour: number) {
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

/** Deterministic shuffle that changes once a day (so the page doesn't reshuffle on every render). */
function dailyShuffle<T>(items: T[]) {
  const d = new Date();
  let seed = d.getFullYear() * 1000 + d.getMonth() * 40 + d.getDate();
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

type HomeFilter = "all" | "music" | "following" | "albums" | "artists";
const filters: { id: HomeFilter; label: string }[] = [
  { id: "all", label: "Todo" },
  { id: "music", label: "Música" },
  { id: "albums", label: "Álbumes" },
  { id: "artists", label: "Artistas" },
];

export default function HomePage() {
  const { recents, liked, plays } = usePlayer();
  const [greeting, setGreeting] = useState("Inicio");
  const [apiDown, setApiDown] = useState(false);
  const [filter, setFilter] = useState<HomeFilter>("all");
  const show = (kind: HomeFilter) => filter === "all" || filter === kind;
  const { following } = useLibrary();

  useEffect(() => setGreeting(greetingFor(new Date().getHours())), []);

  const likedTracks = useMemo(
    () =>
      Array.from(liked)
        .reverse()
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t)),
    [liked]
  );

  // Artists you listen to most (plays), then the ones you have the most liked songs from.
  const topArtists = useMemo(() => {
    const score = new Map<string, number>();
    for (const r of Object.values(plays)) score.set(r.artist, (score.get(r.artist) ?? 0) + r.count * 5);
    for (const t of likedTracks) score.set(t.artist, (score.get(t.artist) ?? 0) + 1);
    return Array.from(score.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }, [plays, likedTracks]);

  const recommended = useMemo(() => {
    const favorite = new Set(topArtists.slice(0, 12));
    const played = new Set(Object.keys(plays));
    const fromFavorites = dailyShuffle(likedTracks.filter((t) => favorite.has(t.artist) && !played.has(t.id)));
    const rest = dailyShuffle(likedTracks.filter((t) => !favorite.has(t.artist)));
    const picked: Track[] = [];
    const perArtist = new Map<string, number>();
    for (const t of [...fromFavorites, ...rest]) {
      const n = perArtist.get(t.artist) ?? 0;
      if (n >= 2) continue; // keep the row varied
      perArtist.set(t.artist, n + 1);
      picked.push(t);
      if (picked.length >= 20) break;
    }
    return picked;
  }, [likedTracks, topArtists, plays]);

  const yourAlbums = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of likedTracks) counts.set(t.albumId, (counts.get(t.albumId) ?? 0) + 1);
    const fromLiked = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => albumMap.get(id))
      .filter((a): a is Album => Boolean(a));
    const seen = new Set<string>();
    return [...localAlbums, ...fromLiked].filter((a) => !seen.has(a.id) && seen.add(a.id)).slice(0, 20);
  }, [likedTracks]);

  const yourArtists = useMemo(() => {
    const byName = new Map(likedTracks.map((t) => [t.artist, t.artistId]));
    return topArtists
      .map((name) => artistMap.get(byName.get(name) ?? ""))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .slice(0, 16);
  }, [topArtists, likedTracks]);

  // Warm the first recommendations in the background so they start instantly.
  useEffect(() => {
    if (recommended.length) prefetchTracks(recommended.slice(0, 3));
  }, [recommended]);

  // Songs you already have, so discovery shelves only show new ones.
  const known = useMemo(() => new Set(likedTracks.map((t) => songKey(t.title))), [likedTracks]);

  // "Because you listened to…": YouTube radio of the latest song we know the video of.
  const radioSeed = useMemo(() => {
    for (const id of recents) {
      const t = trackMap.get(id);
      const yt = t && youtubeIdOf(t);
      if (t && yt) return { track: t, yt };
    }
    return null;
  }, [recents]);

  const discoverArtists = topArtists.slice(0, 3);

  // Your taste in genres and artists you don't know yet, from the artists you listen to most.
  const tasteArtists = useMemo(() => {
    const seen = new Set<string>();
    return topArtists
      .map(primaryArtist)
      .filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()))
      .slice(0, 6);
  }, [topArtists]);
  const taste = useDz<Taste>(tasteArtists.length ? `/taste?artists=${encodeURIComponent(tasteArtists.join("|"))}` : null);
  const isKnown = useMemo(() => (t: Track) => known.has(songKey(t.title)), [known]);
  const news = useDz<GenrePage>("/genre/0");

  const recentIds = useMemo(() => recents.filter((id) => trackMap.has(id)).slice(0, 7), [recents]);
  const localIds = useMemo(() => localTracks.map((t) => t.id), []);
  // Always 8 tiles: recent songs first, then your albums and artists.
  const fillers = useMemo(() => {
    const free = Math.max(0, 7 - recentIds.length);
    const pool = [
      ...yourAlbums.map((a) => ({ href: `/album/${a.id}`, title: a.title, image: a.cover })),
      ...yourArtists.map((a) => ({ href: `/artist/${a.id}`, title: a.name, image: a.image })),
    ];
    // alternate albums and artists
    const al = pool.filter((x) => x.href.startsWith("/album")), ar = pool.filter((x) => x.href.startsWith("/artist"));
    const mixed: typeof pool = [];
    for (let i = 0; mixed.length < free && (i < al.length || i < ar.length); i++) {
      if (al[i]) mixed.push(al[i]);
      if (ar[i] && mixed.length < free) mixed.push(ar[i]);
    }
    return mixed;
  }, [recentIds.length, yourAlbums, yourArtists]);
  const daily = useMemo(() => dailyMixes(likedTracks, topArtists), [likedTracks, topArtists]);
  const coverOf = useArtistCovers(likedTracks);
  // "Similares a": one of your top 5 artists, a different one each day.
  const similarSeed = useMemo(() => seededShuffle(tasteArtists.slice(0, 5), "similar")[0], [tasteArtists]);
  const tracksOf = (ids: string[]) => ids.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t));

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[340px] bg-gradient-to-b from-[#3f2d7c] via-[#2a1f55]/60 to-transparent" />
      <div className="relative px-3 pt-5 pb-12">
        <h1 className="sr-only">{greeting}</h1>
        <div className="mb-5 flex gap-2 px-3" role="tablist" aria-label="Filtrar inicio">
          {filters.map((f) =>
            f.id === "music" && (filter === "music" || filter === "following") ? (
              // Like Spotify: once in Música, "Siguiendo" opens attached to it.
              <div key={f.id} className="flex rounded-full bg-white/10">
                <button
                  role="tab"
                  aria-selected={filter === "music"}
                  onClick={() => setFilter(filter === "music" ? "all" : "music")}
                  className={cn("rounded-full px-4 py-1.5 text-sm font-medium transition", filter === "music" ? "bg-white text-black" : "text-white hover:bg-white/20")}
                >
                  {f.label}
                </button>
                <button
                  role="tab"
                  aria-selected={filter === "following"}
                  onClick={() => setFilter(filter === "following" ? "music" : "following")}
                  className={cn("rounded-full px-4 py-1.5 text-sm font-medium transition", filter === "following" ? "bg-white text-black" : "text-white hover:bg-white/20")}
                >
                  Siguiendo
                </button>
              </div>
            ) : (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(filter === f.id && f.id !== "all" ? "all" : f.id)}
                className={cn(
                  "rounded-full px-4 py-1.5 text-sm font-medium transition",
                  filter === f.id ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/20"
                )}
              >
                {f.label}
              </button>
            )
          )}
        </div>

        <div className="mb-10 grid grid-cols-2 gap-2 px-3 xl:grid-cols-4">
          <QuickTile
            href="/collection/tracks"
            title="Tus me gusta"
            image={
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#450af5] to-[#8e8ee5]">
                <Heart size={22} fill="currentColor" strokeWidth={0} className="text-white" />
              </div>
            }
          />
          {recentIds.map((id) => (
            <RecentTile key={id} track={trackMap.get(id)!} contextIds={recentIds} />
          ))}
          {fillers.map((x) => (
            <QuickTile
              key={x.href}
              href={x.href}
              title={x.title}
              image={<CoverImage src={x.image} alt="" rounded="rounded-none" className="h-full w-full" />}
            />
          ))}
        </div>

        {filter === "following" ? (
          following.length ? (
            following.slice(0, 12).map((a) => <FollowedShelf key={a.id} name={a.name} />)
          ) : (
            <p className="mx-3 rounded-md bg-white/5 px-4 py-6 text-sm text-muted">
              Aún no sigues a ningún artista. Pulsa <b className="text-white">Seguir</b> en la página de un artista y aquí verás
              sus lanzamientos más recientes.
            </p>
          )
        ) : null}

        {show("albums") && yourAlbums.length ? (
          <Shelf title="Álbumes con canciones que te gustan">
            {yourAlbums.map((a) => (
              <CollectionCard
                key={a.id}
                href={`/album/${a.id}`}
                title={a.title}
                subtitle={a.artist}
                image={a.cover}
                trackIds={a.trackIds}
              />
            ))}
          </Shelf>
        ) : null}

        {show("albums") ? <NewReleasesForYou artists={topArtists.map(primaryArtist)} /> : null}

        {show("music") ? <MadeForYouShelf daily={daily} hasTaste={tasteArtists.length > 0} /> : null}
        {show("music") ? <FeaturedShelf /> : null}
        {show("music") ? <InstrumentalShelf /> : null}

        {show("music") ? <StationsShelf artists={topArtists.map(primaryArtist).filter((a, i, all) => all.indexOf(a) === i)} coverOf={coverOf} /> : null}
        {show("music") ? (
          <TopMixesShelf artists={topArtists.slice(0, 5)} genres={(taste.data?.genres ?? []).map((g) => g.name)} coverOf={coverOf} />
        ) : null}

        {show("music") && recommended.length ? (
          <Shelf title="Sugerencias para hoy" subtitle="Inspirado en tu actividad reciente">
            {recommended.map((t) => (
              <SongCard key={t.id} track={t} contextIds={recommended.map((x) => x.id)} />
            ))}
          </Shelf>
        ) : null}

        {show("artists") && similarSeed ? <SimilarToShelf artist={similarSeed} fallback={coverOf(similarSeed)} /> : null}

        {show("albums") ? <DzAlbumShelf title="Mejores selecciones de música nueva" albums={news.data?.releases} /> : null}

        {show("music") ? <SpotlightGrid daily={daily} topArtists={topArtists.slice(0, 3)} coverOf={coverOf} /> : null}

        {taste.data?.genres[0] ? <GenreShelves genre={taste.data.genres[0]} exclude={isKnown} withAlbums filter={filter} /> : null}

        {show("artists") ? <DzArtistShelf title="Artistas recomendados para ti" subtitle="Parecidos a los que escuchas" artists={taste.data?.related} /> : null}

        {show("music") ? <DzTrackShelf
          title="Canciones de artistas que te recomendamos"
          subtitle="Descubre algo nuevo"
          tracks={taste.data?.tracks}
          exclude={isKnown}
          loading={taste.loading && tasteArtists.length > 0}
        /> : null}

        {show("music") && radioSeed ? (
          <OnlineShelf
            title={`Porque escuchaste ${radioSeed.track.title}`}
            subtitle={radioSeed.track.artist}
            path={`/yt/radio/${radioSeed.yt}`}
            keep={(t) => t.id !== `wm-yt:${radioSeed.yt}`}
            onDown={setApiDown}
          />
        ) : null}

        {show("music") && discoverArtists.map((artist) => (
          <OnlineShelf
            key={artist}
            title={`Más de ${artist}`}
            subtitle="Canciones que aún no tienes"
            path={`/yt/search?warm=0&q=${encodeURIComponent(artist)}`}
            keep={(t) => normKey(t.artist).includes(normKey(artist)) && !known.has(songKey(t.title))}
            onDown={setApiDown}
          />
        ))}

        {taste.data?.genres.slice(1, 3).map((g) => (
          <GenreShelves key={g.id} genre={g} exclude={isKnown} withAlbums={filter === "albums"} filter={filter} />
        ))}

        {show("artists") && yourArtists.length ? (
          <Shelf title="Tus artistas">
            {yourArtists.map((a) => (
              <CollectionCard
                key={a.id}
                href={`/artist/${a.id}`}
                title={a.name}
                subtitle="Artista"
                image={a.image}
                trackIds={likedTracks.filter((t) => t.artistId === a.id).map((t) => t.id)}
                round
              />
            ))}
          </Shelf>
        ) : null}

        {show("music") && localIds.length ? (
          <Shelf title="Tu música" subtitle="Archivos guardados en tu equipo">
            {tracksOf(localIds).map((t) => (
              <SongCard key={t.id} track={t} contextIds={localIds} />
            ))}
          </Shelf>
        ) : null}

        {show("music") ? <OnlineShelf title="Tendencias" subtitle="Lo más escuchado ahora" path="/yt/charts" onDown={setApiDown} /> : null}

        {apiDown ? (
          <p className="mx-3 mt-6 rounded-md bg-elevated px-4 py-3 text-sm text-muted">
            No se pudo conectar con el servidor de WaveMusic. Inícialo en <code>wavemusic-kit/server</code> para ver
            novedades y tendencias.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** "Because you like <genre>": that genre's most played songs, plus its new albums. */
function GenreShelves({ genre, exclude, withAlbums, filter = "all" }: { genre: DzGenre; exclude: (t: Track) => boolean; withAlbums?: boolean; filter?: HomeFilter }) {
  const { data, loading } = useDz<GenrePage>(`/genre/${genre.id}`);
  const because = genre.because?.length ? `Porque escuchas a ${genre.because.join(", ")}` : undefined;
  return (
    <>
      {filter === "all" || filter === "music" ? <DzTrackShelf title={`Porque te gusta ${genre.name}`} subtitle={because} tracks={data?.tracks} exclude={exclude} loading={loading} /> : null}
      {withAlbums && (filter === "all" || filter === "albums") ? <DzAlbumShelf title={`Álbumes de ${genre.name} para ti`} subtitle="Lo nuevo y lo más escuchado" albums={data ? [...data.releases.slice(0, 10), ...data.albums] : null} /> : null}
    </>
  );
}

/** A shelf filled from the WaveMusic API (cached 6 h); hides itself when there's nothing to show. */
function OnlineShelf({
  title,
  subtitle,
  path,
  keep,
  onDown,
}: {
  title: string;
  subtitle?: string;
  path: string;
  keep?: (t: Track) => boolean;
  onDown?: (down: boolean) => void;
}) {
  const [state, setState] = useState<{ path: string; ids: string[] } | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchTrackList(path, ctrl.signal)
      .then((ids) => {
        setState({ path, ids });
        onDown?.(false);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setState({ path, ids: [] });
        onDown?.(true);
      });
    return () => ctrl.abort();
  }, [path, onDown]);

  const tracks = useMemo(() => {
    if (state?.path !== path) return null;
    const all = state.ids.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t));
    const filtered = keep ? all.filter(keep) : all;
    return (filtered.length >= 4 ? filtered : all).slice(0, 20);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, path]);

  if (!tracks) return <ShelfSkeleton title={title} />;
  if (!tracks.length) return null;
  const ids = tracks.map((t) => t.id);
  return (
    <Shelf title={title} subtitle={subtitle}>
      {tracks.map((t) => (
        <SongCard key={t.id} track={t} contextIds={ids} />
      ))}
    </Shelf>
  );
}

function QuickTile({ href, title, image }: { href: string; title: string; image: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex h-14 items-center gap-3 overflow-hidden rounded-md bg-white/10 pr-3 backdrop-blur-sm transition hover:bg-white/20"
    >
      <div className="h-14 w-14 shrink-0 shadow-[0_4px_12px_rgba(0,0,0,0.4)]">{image}</div>
      <p className="line-clamp-2 min-w-0 text-[13px] leading-tight font-bold text-white">{title}</p>
    </Link>
  );
}

function RecentTile({ track, contextIds }: { track: Track; contextIds: string[] }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const router = useRouter();
  const active = currentTrack?.id === track.id;
  // The tile opens the song's album (its artist when the album has no page); the round button plays.
  const hasAlbum = albumMap.has(track.albumId) || /^(yt|dz)-/.test(track.albumId);
  const href = hasAlbum ? `/album/${track.albumId}` : `/artist/${track.artistId}`;
  const vtName = `tile-cover-${track.id.replace(/[^\w-]/g, "_")}`;
  return (
    <div className="group relative h-14 overflow-hidden rounded-md bg-white/10 backdrop-blur-sm transition hover:bg-white/20">
      <Link
        href={href}
        onClick={(e) => {
          if (!hasAlbum || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          albumPreview.set(track.albumId, { cover: track.cover, title: track.album, artist: track.artist, transition: vtName });
          e.preventDefault();
          openAlbumWithTransition(track.albumId, () => router.push(href));
        }}
        className="flex h-full items-center gap-3 pr-12 text-left"
        title={hasAlbum ? `Ir al álbum ${track.album}` : `Ir a ${track.artist}`}
      >
        <div className="album-morph h-14 w-14 shrink-0" style={{ viewTransitionName: vtName }}>
          <CoverImage src={track.cover} alt={track.album} rounded="rounded-none" className="h-14 w-14 shadow-[0_4px_12px_rgba(0,0,0,0.4)]" />
        </div>
        <p className={cn("line-clamp-2 min-w-0 flex-1 text-[13px] leading-tight font-bold", active ? "text-spotify" : "text-white")}>
          {track.title} • {track.artist}
        </p>
      </Link>
      <button
        onClick={() => (active ? togglePlay() : playTrack(track.id, contextIds))}
        aria-label={active && isPlaying ? `Pausar ${track.title}` : `Reproducir ${track.title}`}
        className={cn(
          "absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-spotify text-black opacity-0 shadow-lg transition group-hover:opacity-100 hover:scale-105 focus-visible:opacity-100",
          active && isPlaying && "opacity-100"
        )}
      >
        {active && isPlaying ? (
          <Pause size={14} fill="currentColor" strokeWidth={0} />
        ) : (
          <Play size={14} fill="currentColor" strokeWidth={0} className="ml-0.5" />
        )}
      </button>
    </div>
  );
}

/** "Siguiendo": the newest releases of an artist you follow (YouTube Music, newest first). */
function FollowedShelf({ name }: { name: string }) {
  const { data, loading } = useDz<{ artist: YtArtist | null }>(`/yt/artist?name=${encodeURIComponent(name)}`);
  const a = data?.artist;
  if (loading) return <ShelfSkeleton title={`Lo nuevo de ${name}`} />;
  if (!a) return null;
  const releases = [...a.albums, ...a.singles]
    .filter((r) => r.id)
    .sort((x, y) => (y.year ?? 0) - (x.year ?? 0))
    .slice(0, 20);
  if (!releases.length) return null;
  return (
    <Shelf title={`Lo nuevo de ${a.name}`} subtitle={a.monthly ? `${a.monthly} oyentes mensuales` : a.subscribers ? `${a.subscribers} suscriptores` : undefined}>
      {releases.map((r) => (
        <CollectionCard
          key={r.id}
          href={`/album/${ytAlbumId(r.id)}`}
          title={r.title}
          subtitle={`${r.year ?? ""}${r.year ? " • " : ""}${r.type === "single" ? "Sencillo" : r.type === "ep" ? "EP" : "Álbum"}`}
          image={r.cover ?? ""}
          trackIds={[]}
        />
      ))}
    </Shelf>
  );
}
