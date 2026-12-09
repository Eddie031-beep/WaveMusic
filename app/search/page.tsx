"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Heart, Pause, Play } from "lucide-react";
import { albums, artistIdForName, artistMap, artists, primaryArtist, tracks as allTracks } from "@/lib/data";
import { searchCatalog } from "@/lib/search";
import { normKey } from "@/lib/art";
import { usePlaylists } from "@/lib/playlists-context";
import { MediaCard } from "@/components/media-card";
import { CoverImage } from "@/components/cover-image";
import { usePlayer } from "@/lib/player-context";
import { cn, formatTime } from "@/lib/utils";
import type { Track } from "@/lib/types";
import { cachedSearch, searchOnline } from "@/lib/wave-api";
import { TrackRow } from "@/components/track-row";
import { trackMap } from "@/lib/data";
import { loadYtAlbum, ytAlbumId, type ArtistInfo, type DzGenre } from "@/lib/discover";
import { loadMixIds } from "@/lib/mix-loader";
import { mixHref, publicPlaylistMixId, publicPlaylists } from "@/lib/mixes";
import { useDz } from "@/components/discover-shelves";
import { addRecentSearch } from "@/lib/recent-searches";

// "Explorar todo": genre cards open the genre page (Deezer id); the rest search for their query.
type Category = { title: string; color: string; genre?: number; href?: string; q?: string };
const categories: Category[] = [
  { title: "Música", color: "#dc148c", href: "/genre/0", q: "top hits 2026" },
  { title: "Creado para ti", color: "#1e3264", href: "/", q: "pop mix" },
  { title: "Nuevos lanzamientos", color: "#608108", q: "new music friday" },
  { title: "Rankings", color: "#8d67ab", href: "/genre/0", q: "top 50 global" },
  { title: "Latina", color: "#0d73ec", genre: 197 },
  { title: "Música Mexicana", color: "#777777", genre: 65 },
  { title: "Pop", color: "#477d95", genre: 132 },
  { title: "Reggaetón", color: "#e8115b", genre: 122 },
  { title: "Hip hop", color: "#477d95", genre: 116 },
  { title: "Salsa", color: "#e13300", q: "salsa" },
  { title: "Rock", color: "#006450", genre: 152 },
  { title: "Estado de ánimo", color: "#e1118c", q: "musica para animarse" },
  { title: "Descubre", color: "#8d67ab", q: "descubre musica nueva" },
  { title: "Música cristiana y góspel", color: "#0d73ec", genre: 186 },
  { title: "Música para entrenar", color: "#777777", q: "musica para entrenar" },
  { title: "Dance /Electrónica", color: "#477d95", genre: 113 },
  { title: "Rhythm & Blues", color: "#ba5d07", genre: 165 },
  { title: "Pop coreano", color: "#e91429", q: "kpop" },
  { title: "Para relajarse", color: "#b06239", q: "musica para relajarse" },
  { title: "Dormir", color: "#1e3264", q: "musica para dormir" },
  { title: "Fiesta", color: "#8d67ab", q: "musica para fiesta" },
  { title: "En casa", color: "#5179a1", q: "musica chill en casa" },
  { title: "Décadas", color: "#a56752", q: "exitos de los 80 y 90" },
  { title: "Amor", color: "#dc148c", q: "canciones de amor" },
  { title: "Metal", color: "#e91429", genre: 464 },
  { title: "Jazz", color: "#8d67ab", genre: 129 },
  { title: "Indie", color: "#e91429", q: "indie" },
  { title: "En el auto", color: "#2d46b9", q: "musica para manejar" },
  { title: "Bachata", color: "#a56752", q: "bachata" },
  { title: "Cumbia", color: "#148a08", genre: 71 },
  { title: "Clásica", color: "#7d4b32", genre: 98 },
  { title: "Folk & acústica", color: "#bc5900", genre: 466 },
  { title: "Enfoque", color: "#a56752", q: "musica para concentrarse" },
  { title: "Soul", color: "#dc148c", genre: 169 },
  { title: "Infantil y familiar", color: "#0d73ec", genre: 95 },
  { title: "Gaming", color: "#e8115b", q: "gaming music" },
  { title: "Anime", color: "#0d73ec", q: "anime openings" },
  { title: "Televisión y películas", color: "#148a08", genre: 173 },
  { title: "Instrumental", color: "#537aa1", q: "musica instrumental" },
  { title: "Punk", color: "#e91429", q: "punk rock" },
  { title: "Ambient", color: "#148a08", q: "ambient" },
  { title: "Blues", color: "#0d73ec", genre: 153 },
  { title: "Hora de la comida", color: "#bc5900", q: "musica para cenar" },
  { title: "Alternativa", color: "#e13300", genre: 85 },
  { title: "Viajes", color: "#0d73ec", q: "musica para viajar" },
  { title: "Corridos", color: "#608108", q: "corridos tumbados" },
  { title: "Música caribeña", color: "#0d73ec", q: "musica caribeña" },
  { title: "Afro", color: "#8c1932", genre: 2 },
  { title: "Baladas", color: "#8c1932", q: "baladas romanticas en español" },
  { title: "Naturaleza y sonidos para relajarse", color: "#477d95", q: "sonidos de la naturaleza" },
  { title: "Funk", color: "#af2896", q: "funk" },
  { title: "Electro", color: "#777777", genre: 106 },
  { title: "Country", color: "#e13300", q: "country" },
  { title: "Música brasileña", color: "#bc5900", genre: 75 },
  { title: "Bienestar", color: "#148a08", q: "meditacion" },
  { title: "Flamenco", color: "#e91429", q: "flamenco" },
  { title: "Francófona", color: "#e13300", q: "chanson francaise" },
  { title: "J-pop", color: "#8c1932", q: "jpop" },
  { title: "Karaoke", color: "#1e3264", q: "karaoke" },
  { title: "Lo-fi", color: "#0d73ec", q: "lofi para estudiar" },
  { title: "Música asiática", color: "#148a08", genre: 16 },
  { title: "Reggae", color: "#006450", genre: 144 },
  { title: "Universitario", color: "#af2896", q: "musica universitaria" },
  { title: "Tendencias", color: "#af2896", q: "viral hits" },
];
const coverQueries = categories.filter((c) => !c.genre && c.q).map((c) => c.q!);

// Filter chips above the results (like the "Todo / Canciones / Álbumes…" row in music apps).
type Filter = "all" | "playlists" | "songs" | "albums" | "artists" | "podcasts" | "genres" | "audiobooks";
const FILTERS: Array<[Filter, string]> = [
  ["all", "Todo"],
  ["playlists", "Playlists"],
  ["songs", "Canciones"],
  ["albums", "Álbumes"],
  ["artists", "Artistas"],
  ["podcasts", "Podcasts y programas"],
  ["genres", "Géneros y estados de ánimo"],
  ["audiobooks", "Audiolibros"],
];

type OnlineAlbum = { id: string; title: string; subtitle: string; cover: string | null; year?: number | null; artist?: string; type?: string };
type OnlinePlaylist = { id: string; title: string; owner: string; info: string; cover: string | null; community: boolean };
type Collections = { albums: OnlineAlbum[]; playlists: OnlinePlaylist[] };

/** "2026 • Zyfex" (and "Sencillo"/"EP" when it is one), like album cards in music apps. */
function albumSubtitle(a: OnlineAlbum) {
  const kind = a.type === "single" ? "Sencillo" : a.type === "ep" ? "EP" : "";
  const parts = [a.year ? String(a.year) : "", a.artist || "", kind && !a.year ? kind : ""].filter(Boolean);
  return parts.length ? parts.join(" • ") : a.subtitle;
}

export default function SearchPage() {
  const params = useSearchParams();
  const query = params.get("q") ?? "";

  const q = query.trim().toLowerCase();
  const genres = useDz<{ genres: DzGenre[] }>("/genres").data?.genres;

  // Songs not in your library: search online (YouTube via the WaveMusic API).
  const [online, setOnline] = useState<{ q: string; ids: string[] }>({ q: "", ids: [] });
  const [onlineError, setOnlineError] = useState(false);
  useEffect(() => {
    if (!q) return;
    // The search box already waits for you to pause typing before changing the URL: search right away.
    const cached = cachedSearch(q);
    if (cached) {
      setOnline({ q, ids: cached });
      return;
    }
    const ctrl = new AbortController();
    setOnlineError(false);
    searchOnline(query.trim(), ctrl.signal)
      .then((ids) => setOnline({ q, ids }))
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setOnline({ q, ids: [] });
          setOnlineError(true);
        }
      });
    return () => ctrl.abort();
  }, [q, query]);
  const onlineLoading = Boolean(q) && online.q !== q && !onlineError;
  const onlineTracks = online.q === q ? online.ids.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t)) : [];

  const { playContext, toast } = usePlayer();
  // Albums and public playlists (made and shared by people) found online.
  const collections = useDz<Collections>(q ? `/yt/collections?q=${encodeURIComponent(query.trim())}` : null).data;

  const [filter, setFilter] = useState<Filter>("all");
  const show = (f: Filter) => filter === "all" || filter === f;
  // "Todo" shows a few of each kind; a chip shows the whole list.
  const cap = <T,>(list: T[], n: number) => (filter === "all" ? list.slice(0, n) : list);
  const podcasts = useDz<{ podcasts: { id: string; title: string; author: string; cover: string | null }[] }>(
    q && filter === "podcasts" ? `/yt/podcasts?q=${encodeURIComponent(query.trim())}` : null
  ).data?.podcasts;
  const audiobooks = useDz<Collections>(
    q && filter === "audiobooks" ? `/yt/collections?q=${encodeURIComponent(`audiolibro ${query.trim()}`)}` : null
  ).data;
  const moods = useMemo(() => {
    const nq = normKey(query);
    const hit = categories.filter((c) => {
      const t = normKey(`${c.title} ${c.q ?? ""}`);
      return nq && (t.includes(nq) || nq.split(" ").some((w) => w.length > 2 && t.includes(w)));
    });
    return hit.length ? hit : categories;
  }, [query]);
  const openPublicPlaylist = (p: { id: string; title: string; owner: string; info: string; cover: string | null }) =>
    publicPlaylists.set(p.id, { id: p.id, title: p.title, owner: p.owner, info: p.info, cover: p.cover });
  const playPublicPlaylist = (id: string) =>
    loadMixIds(publicPlaylistMixId(id), { likedTracks: [], topArtists: [] })
      .then((ids) => (ids.length ? playContext(ids) : toast("Esta lista está vacía")))
      .catch(() => toast("No se pudo abrir esta lista"));
  const playOnlineAlbum = (id: string) =>
    loadYtAlbum(ytAlbumId(id))
      .then((al) => (al.trackIds.length ? playContext(al.trackIds) : toast("Este álbum no tiene canciones")))
      .catch(() => toast("No se pudo abrir este álbum"));

  const { playlists: myPlaylists } = usePlaylists();
  const results = useMemo(() => {
    if (!q) return null;
    const mine = myPlaylists.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description || `Playlist • ${p.trackIds.length} canciones`,
      owner: "Tú",
      trackIds: p.trackIds,
      accent: "#3a3a5c",
    }));
    return searchCatalog(query, {
      tracks: allTracks.filter((t) => !t.id.startsWith("wm-")), // online songs have their own section
      albums,
      artists,
      playlists: mine,
    });
  }, [q, query, myPlaylists]);

  const hasResults =
    results && (results.tracks.length || results.albums.length || results.artists.length || results.playlists.length);

  // An artist you searched for by name, even when they're not in your library ("sabrina carpenter").
  // Every singer that appears in the online results, not only the ones in your library.
  const moreArtists = useMemo(() => {
    const known = new Set((results?.artists ?? []).map((a) => normKey(a.name)));
    const out: { id: string; name: string; image: string }[] = [];
    for (const t of onlineTracks) {
      const name = primaryArtist(t.artist);
      const key = normKey(name);
      if (!key || known.has(key)) continue;
      known.add(key);
      const id = artistIdForName(name);
      out.push({ id, name, image: artistMap.get(id)?.image || t.cover });
      if (out.length >= 12) break;
    }
    return out;
  }, [onlineTracks, results]);

  const onlineArtist = useMemo(() => {
    const nq = normKey(query);
    if (nq.length < 3) return null;
    const hit = onlineTracks.find((t) => normKey(primaryArtist(t.artist)).startsWith(nq));
    return hit ? { id: artistIdForName(hit.artist), name: primaryArtist(hit.artist), image: hit.cover } : null;
  }, [onlineTracks, query]);

  const top = useMemo(() => {
    if (!results) return null;
    const nq = normKey(query);
    const a =
      results.artists.find((x) => normKey(x.name).startsWith(nq)) ??
      (onlineArtist ? { ...onlineArtist, image: artistMap.get(onlineArtist.id)?.image || onlineArtist.image } : undefined) ??
      (results.tracks.length ? undefined : results.artists[0]);
    if (a) return { href: `/artist/${a.id}`, title: a.name, subtitle: "Artista", image: a.image, round: true };
    const t = results.tracks[0];
    if (t)
      return { href: `/album/${t.albumId}`, title: t.title, subtitle: `Canción • ${t.artist}`, image: t.cover, round: false };
    const al = results.albums[0];
    if (al)
      return { href: `/album/${al.id}`, title: al.title, subtitle: `Álbum • ${al.artist}`, image: al.cover, round: false };
    const p = results.playlists[0];
    if (p) return { href: `/playlist/${p.id}`, title: p.title, subtitle: "Playlist", image: p.accent, round: false };
    return null;
  }, [results, query, onlineArtist]);
  // A real photo for an artist top result (online results only have song covers).
  const topArtistInfo = useDz<{ artist: ArtistInfo | null }>(
    top?.round ? `/artist?name=${encodeURIComponent(top.title)}` : null
  ).data?.artist;
  const topImage = top?.round && topArtistInfo?.picture ? topArtistInfo.picture : top?.image;

  return (
    <div className="px-6 pt-6 pb-12">
      {!q ? (
        <ExploreAll genres={genres} />
      ) : !hasResults && !onlineLoading && !onlineTracks.length ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <p className="text-2xl font-extrabold">No hay resultados para &ldquo;{query}&rdquo;</p>
          <p className="mt-2 max-w-md text-sm text-muted">
            Revisa la ortografía o prueba con menos palabras o palabras distintas.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          <div role="tablist" aria-label="Filtrar resultados" className="sticky top-0 z-20 -mx-6 -mt-6 flex gap-2 overflow-x-auto bg-[#121212]/95 px-6 py-3 backdrop-blur scrollbar-none">
            {FILTERS.map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={filter === id}
                onClick={() => setFilter(id)}
                className={cn(
                  "shrink-0 rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition",
                  filter === id ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/20"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {filter === "all" && (top || results?.tracks.length) ? (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              {top ? (
                <section>
                  <h2 className="mb-3 text-xl font-bold">Resultado principal</h2>
                  <Link
                    href={top.href}
                    className="group relative flex min-h-[240px] flex-col justify-end gap-4 overflow-hidden rounded-lg bg-elevated p-5 transition hover:bg-highlight"
                  >
                    {!/^(#|hsl|rgb)/.test(topImage ?? top.image) ? (
                      <CoverImage
                        src={topImage ?? top.image}
                        alt={top.title}
                        rounded={top.round ? "rounded-full" : "rounded-md"}
                        className="h-24 w-24 shadow-xl"
                      />
                    ) : (
                      <div
                        className={cn("h-24 w-24 shadow-xl", top.round ? "rounded-full" : "rounded-md")}
                        style={{ background: `linear-gradient(135deg, ${top.image}, #121212)` }}
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-3xl font-extrabold tracking-tight">{top.title}</p>
                      <p className="mt-2 text-sm text-muted">{top.subtitle}</p>
                    </div>
                    <span className="absolute right-5 bottom-5 flex h-12 w-12 items-center justify-center rounded-full bg-spotify text-black opacity-0 shadow-lg transition group-hover:opacity-100">
                      <Play size={20} fill="currentColor" strokeWidth={0} className="ml-0.5" />
                    </span>
                  </Link>
                </section>
              ) : null}
              {results?.tracks.length ? (
                <section>
                  <h2 className="mb-3 text-xl font-bold">Canciones</h2>
                  <div>
                    {results.tracks.slice(0, 5).map((t) => (
                      <SongRow key={t.id} track={t} contextIds={results.tracks.slice(0, 50).map((x) => x.id)} />
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}

          {show("songs") ? (
          <section>
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-xl font-bold">{filter === "songs" ? "Canciones" : hasResults ? "Más canciones" : "Canciones"}</h2>
              {filter === "all" && onlineTracks.length > 10 ? (
                <button onClick={() => setFilter("songs")} className="text-sm font-bold text-muted hover:text-white">Mostrar todo</button>
              ) : null}
            </div>
            <p className="mb-3 text-sm text-muted">Encontradas en línea según lo que escribiste. Dale play para escucharlas.</p>
            {filter === "songs" && results?.tracks.length ? (
              <div className="mb-2">
                {results.tracks.slice(0, 50).map((t, i) => (
                  <TrackRow key={t.id} track={t} index={i} contextIds={results.tracks.slice(0, 50).map((x) => x.id)} showAdded={false} />
                ))}
              </div>
            ) : null}
            {onlineLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 p-2">
                    <div className="h-10 w-10 animate-pulse rounded bg-highlight" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/3 animate-pulse rounded bg-highlight" />
                      <div className="h-3 w-1/5 animate-pulse rounded bg-highlight" />
                    </div>
                  </div>
                ))}
              </div>
            ) : onlineTracks.length ? (
              <div>
                {cap(onlineTracks, 10).map((t, i) => (
                  <TrackRow
                    key={t.id}
                    track={t}
                    index={i}
                    contextIds={onlineTracks.map((x) => x.id)}
                    showAlbum={false}
                    showAdded={false}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">
                {onlineError
                  ? "No se pudo buscar en línea. Revisa que el servidor de WaveMusic esté encendido."
                  : "Sin resultados en línea."}
              </p>
            )}
          </section>
          ) : null}

          {show("albums") && results?.albums.length ? (
            <ResultSection title="Álbumes en tu biblioteca" onShowAll={filter === "all" && results.albums.length > 6 ? () => setFilter("albums") : undefined}>
              {cap(results.albums, 6).map((a) => (
                <MediaCard
                  key={a.id}
                  href={`/album/${a.id}`}
                  title={a.title}
                  subtitle={a.year ? `${a.year} • ${a.artist}` : a.artist}
                  image={a.cover}
                  trackIds={a.trackIds}
                />
              ))}
            </ResultSection>
          ) : null}

          {show("albums") && collections?.albums.length ? (
            <ResultSection title={results?.albums.length ? "Más álbumes" : "Álbumes"} onShowAll={filter === "all" && collections.albums.length > 6 ? () => setFilter("albums") : undefined}>
              {cap(collections.albums, 6).map((a) => (
                <MediaCard
                  key={a.id}
                  href={`/album/${ytAlbumId(a.id)}`}
                  title={a.title}
                  subtitle={albumSubtitle(a)}
                  image={a.cover || ""}
                  trackIds={[]}
                  onPlay={() => playOnlineAlbum(a.id)}
                />
              ))}
            </ResultSection>
          ) : null}

          {show("playlists") && results?.playlists.length ? (
            <ResultSection title="Tus playlists">
              {results.playlists.map((p) => (
                <MediaCard
                  key={p.id}
                  href={`/playlist/${p.id}`}
                  title={p.title}
                  subtitle={p.description}
                  image={p.accent}
                  trackIds={p.trackIds}
                  mosaic
                />
              ))}
            </ResultSection>
          ) : null}

          {show("playlists") && collections?.playlists.length ? (
            <ResultSection title="Playlists" onShowAll={filter === "all" && collections.playlists.length > 6 ? () => setFilter("playlists") : undefined}>
              {cap(collections.playlists, 6).map((p) => (
                <div key={p.id} onClickCapture={() => openPublicPlaylist(p)}>
                  <MediaCard
                    href={mixHref(publicPlaylistMixId(p.id))}
                    title={p.title}
                    subtitle={p.community ? `De ${p.owner}` : `Playlist • ${p.owner}`}
                    image={p.cover || ""}
                    trackIds={[]}
                    onPlay={() => playPublicPlaylist(p.id)}
                  />
                </div>
              ))}
            </ResultSection>
          ) : null}

          {filter === "podcasts" ? (
            podcasts === undefined ? (
              <p className="text-sm text-muted">Buscando podcasts…</p>
            ) : podcasts.length ? (
              <ResultSection title="Podcasts y programas">
                {podcasts.map((p) => {
                  const pl = { id: p.id.replace(/^MPSP/, ""), title: p.title, owner: p.author, info: "Podcast", cover: p.cover };
                  return (
                    <div key={p.id} onClickCapture={() => openPublicPlaylist(pl)}>
                      <MediaCard
                        href={mixHref(publicPlaylistMixId(pl.id))}
                        title={p.title}
                        subtitle={p.author || "Podcast"}
                        image={p.cover || ""}
                        trackIds={[]}
                        onPlay={() => playPublicPlaylist(pl.id)}
                      />
                    </div>
                  );
                })}
              </ResultSection>
            ) : (
              <p className="text-sm text-muted">No hay podcasts para &ldquo;{query}&rdquo;.</p>
            )
          ) : null}

          {filter === "genres" ? (
            <section>
              <h2 className="mb-3 text-xl font-bold">Géneros y estados de ánimo</h2>
              <div className="grid grid-cols-2 gap-5 @2xl:grid-cols-3 @5xl:grid-cols-4">
                {moods.map((c) => (
                  <ExploreCard
                    key={c.title}
                    href={c.genre ? `/genre/${c.genre}` : c.href ?? `/search?q=${encodeURIComponent(c.q ?? c.title)}`}
                    title={c.title}
                    color={c.color}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {filter === "audiobooks" ? (
            audiobooks == null ? (
              <p className="text-sm text-muted">Buscando audiolibros…</p>
            ) : audiobooks.albums.length || audiobooks.playlists.length ? (
              <ResultSection title="Audiolibros">
                {audiobooks.albums.map((a) => (
                  <MediaCard key={a.id} href={`/album/${ytAlbumId(a.id)}`} title={a.title} subtitle={albumSubtitle(a)} image={a.cover || ""} trackIds={[]} onPlay={() => playOnlineAlbum(a.id)} />
                ))}
                {audiobooks.playlists.map((p) => (
                  <div key={p.id} onClickCapture={() => openPublicPlaylist(p)}>
                    <MediaCard href={mixHref(publicPlaylistMixId(p.id))} title={p.title} subtitle={`De ${p.owner}`} image={p.cover || ""} trackIds={[]} onPlay={() => playPublicPlaylist(p.id)} />
                  </div>
                ))}
              </ResultSection>
            ) : (
              <p className="text-sm text-muted">No hay audiolibros para &ldquo;{query}&rdquo;.</p>
            )
          ) : null}

          {show("artists") && moreArtists.length ? (
            <ResultSection title={results?.artists.length ? "Más artistas" : "Artistas"}>
              {moreArtists.map((a) => (
                <div key={a.id} onClickCapture={() => addRecentSearch({ kind: "artist", id: a.id, name: a.name, image: a.image })}>
                  <MediaCard href={`/artist/${a.id}`} title={a.name} subtitle="Artista" image={a.image} round trackIds={[]} />
                </div>
              ))}
            </ResultSection>
          ) : null}

          {show("artists") && results?.artists.length ? (
            <ResultSection title="Artistas">
              {results.artists.map((a) => (
                <MediaCard
                  key={a.id}
                  href={`/artist/${a.id}`}
                  title={a.name}
                  subtitle="Artista"
                  image={a.image}
                  round
                  trackIds={albums.filter((al) => al.artistId === a.id).flatMap((al) => al.trackIds)}
                />
              ))}
            </ResultSection>
          ) : null}

        </div>
      )}
    </div>
  );
}

function ExploreAll({ genres }: { genres?: DzGenre[] }) {
  const covers = useDz<{ covers: Record<string, string> }>(
    `/covers?q=${encodeURIComponent(coverQueries.join("|"))}`
  ).data?.covers;
  const genrePic = new Map((genres ?? []).map((g) => [g.id, g.picture]));
  return (
    <section>
      <h2 className="mb-5 text-2xl font-extrabold tracking-tight">Explorar todo</h2>
      <div className="grid grid-cols-2 gap-5 @2xl:grid-cols-3 @5xl:grid-cols-4">
        {categories.map((c) => (
          <ExploreCard
            key={c.title}
            href={c.genre ? `/genre/${c.genre}` : c.href ?? `/search?q=${encodeURIComponent(c.q ?? c.title)}`}
            title={c.title}
            color={c.color}
            image={c.genre ? genrePic.get(c.genre) : covers?.[c.q ?? ""]}
          />
        ))}
      </div>
    </section>
  );
}

function ExploreCard({ href, title, color, image }: { href: string; title: string; color: string; image?: string }) {
  return (
    <Link
      href={href}
      className="group relative aspect-[1.8] overflow-hidden rounded-lg p-4 transition hover:brightness-110"
      style={{ backgroundColor: color }}
    >
      <p className="relative z-10 max-w-[62%] text-xl font-extrabold leading-tight tracking-tight @5xl:text-2xl">{title}</p>
      {image ? (
        <span className="absolute -right-[6%] -bottom-[8%] aspect-square w-[42%] rotate-[25deg] overflow-hidden rounded-md shadow-[0_4px_16px_rgba(0,0,0,0.5)] transition duration-300 group-hover:scale-105 group-hover:rotate-[20deg] block">
          <CoverImage src={image} alt="" rounded="rounded-none" className="h-full w-full block" />
        </span>
      ) : null}
    </Link>
  );
}

function ResultSection({ title, children, onShowAll }: { title: string; children: React.ReactNode; onShowAll?: () => void }) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-bold">{title}</h2>
        {onShowAll ? (
          <button onClick={onShowAll} className="text-sm font-bold text-muted hover:text-white">
            Mostrar todo
          </button>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">{children}</div>
    </section>
  );
}

function SongRow({ track, contextIds }: { track: Track; contextIds?: string[] }) {
  const { playTrack, currentTrack, isPlaying, togglePlay, isLiked, toggleLike } = usePlayer();
  const active = currentTrack?.id === track.id;
  const liked = isLiked(track.id);

  return (
    <div className="group flex w-full items-center gap-3 rounded-md p-2 transition hover:bg-white/10">
      <button
        onClick={() => (active && isPlaying ? togglePlay() : playTrack(track.id, contextIds))}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <div className="relative shrink-0">
          <CoverImage src={track.cover} alt={track.album} className="h-10 w-10" />
          <span className="absolute inset-0 hidden items-center justify-center rounded bg-black/50 group-hover:flex">
            {active && isPlaying ? (
              <Pause size={14} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={14} fill="currentColor" strokeWidth={0} className="ml-0.5" />
            )}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-sm font-medium", active ? "text-spotify" : "text-white")}>{track.title}</p>
          <p className="truncate text-xs text-muted">{track.artist}</p>
        </div>
      </button>
      <button
        onClick={() => toggleLike(track.id)}
        aria-label={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
        className={cn(
          "shrink-0 p-1 transition hover:text-white",
          liked ? "text-spotify" : "text-muted opacity-0 group-hover:opacity-100"
        )}
      >
        <Heart size={15} fill={liked ? "currentColor" : "none"} />
      </button>
      <span className="shrink-0 text-xs tabular-nums text-muted">{track.duration ? formatTime(track.duration) : "—"}</span>
    </div>
  );
}
