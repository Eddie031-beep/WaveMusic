"use client";

import { use, useEffect, useMemo, useState } from "react";
import { notFound } from "next/navigation";
import { Play, Pause, MoreHorizontal, BadgeCheck, ExternalLink, Loader2 } from "lucide-react";
import Link from "next/link";
import { artistIdForName, artistMap, getAlbumsForArtist, getTracks, onlineArtistName, trackMap, tracks as allTracks } from "@/lib/data";
import { normKey } from "@/lib/art";
import { cn } from "@/lib/utils";
import { fetchTrackList } from "@/lib/wave-api";
import { usePlayer } from "@/lib/player-context";
import { useLibrary } from "@/lib/library-context";
import { CoverImage } from "@/components/cover-image";
import { TrackRow } from "@/components/track-row";
import { MediaCard } from "@/components/media-card";
import type { Artist, Track } from "@/lib/types";
import { formatFans, ytAlbumId, ytTracks, type ArtistInfo, type YtArtist, type YtRelease } from "@/lib/discover";
import { DzAlbumShelf, DzArtistShelf, useDz } from "@/components/discover-shelves";

const songKey = (title: string) => normKey(title.replace(/\(.*?\)|\[.*?\]|-.*$/g, " "));

export default function ArtistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { currentTrack, isPlaying, playContext, togglePlay, toast } = usePlayer();
  const { isFollowing, toggleFollow } = useLibrary();

  // Library artist, or an online-only artist page (wm-artist-<slug>) reached from search.
  const base = useMemo<Artist | null>(() => {
    const known = artistMap.get(id);
    if (known) return known;
    if (!id.startsWith("wm-artist-")) return null;
    const name = onlineArtistName(id);
    return name ? { id, name, image: "", accent: "#535353", genres: [] } : null;
  }, [id]);

  // Popular songs from YouTube Music, so every artist has music even if it's not in your library.
  const [online, setOnline] = useState<{ name: string; ids: string[]; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!base) return;
    const ctrl = new AbortController();
    fetchTrackList(`/yt/search?warm=0&q=${encodeURIComponent(base.name)}`, ctrl.signal)
      .then((ids) => setOnline({ name: base.name, ids }))
      .catch(() => !ctrl.signal.aborted && setOnline({ name: base.name, ids: [], failed: true }));
    return () => ctrl.abort();
  }, [base]);

  const [showAll, setShowAll] = useState(false);
  // Photo, followers, discography, similar artists and bio from the online catalog.
  const info = useDz<{ artist: ArtistInfo | null }>(base ? `/artist?name=${encodeURIComponent(base.name)}` : null).data?.artist;
  // Real monthly listeners, play counts and the up-to-date discography (YouTube Music).
  // A song we know is theirs tells apart artists with the same name (there are many "F600").
  const hintSong = useMemo(() => allTracks.find((t) => t.artistId === id && !t.id.startsWith("wm-yt:"))?.title ?? "", [id]);
  const ytState = useDz<{ artist: YtArtist | null }>(
    base ? `/yt/artist?name=${encodeURIComponent(base.name)}${hintSong ? `&song=${encodeURIComponent(hintSong)}` : ""}` : null
  );
  const yt = ytState.data?.artist ?? null;
  const [discTab, setDiscTab] = useState<"albums" | "singles">("albums");

  const artistAlbums = base ? getAlbumsForArtist(base.id).filter((a) => !a.id.startsWith("dz-")) : [];
  const localTracks = getTracks(artistAlbums.flatMap((a) => a.trackIds));

  const popular = useMemo(() => {
    if (!base) return [];
    const who = normKey(base.name);
    const onlineTracks =
      online?.name === base.name
        ? online.ids
            .map((tid) => trackMap.get(tid))
            .filter((t): t is Track => Boolean(t) && normKey(t!.artist).includes(who))
        : [];
    // Online order = popularity. Use your library's copy when you already have the song.
    const local = new Map(localTracks.map((t) => [songKey(t.title), t]));
    const seen = new Set<string>();
    const out: Track[] = [];
    // The artist's most played songs, with real play counts and their album.
    if (yt?.top.length) {
      for (const t of ytTracks(yt.top).map((tid) => trackMap.get(tid)).filter((t): t is Track => Boolean(t))) {
        const key = songKey(t.title);
        if (seen.has(key)) continue;
        seen.add(key);
        const mine = local.get(key);
        if (mine && t.plays) mine.plays = t.plays;
        out.push(mine ?? t);
      }
      return out;
    }
    for (const t of [...onlineTracks, ...localTracks]) {
      const key = songKey(t.title);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(local.get(key) ?? t);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, online, yt]);

  if (!base) notFound();
  const artist = base;

  const displayName = yt && normKey(yt.name) === normKey(artist.name) ? yt.name : artist.name;
  const image = info?.picture || yt?.picture || artist.image || popular[0]?.cover || "";
  const genres = artist.genres.length ? artist.genres : (info?.genres ?? []);
  const bio = artist.bio || info?.bio?.text || "";
  const loading = online?.name !== artist.name && !yt?.top.length;
  const visible = showAll ? popular : popular.slice(0, 10);
  const ids = popular.map((t) => t.id);
  const isThisPlaying = Boolean(currentTrack && ids.includes(currentTrack.id) && isPlaying);

  return (
    <div className="min-h-full pb-12">
      <div
        className="relative flex min-h-[300px] items-end px-6 pt-10 pb-6"
        style={{
          background: `linear-gradient(to bottom, ${artist.accent} 0%, rgba(18,18,18,0.9) 90%, #121212 100%)`,
        }}
      >
        <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-end">
          <CoverImage
            src={image}
            alt={artist.name}
            rounded="rounded-full"
            className="h-36 w-36 shrink-0 shadow-2xl @lg:h-48 @lg:w-48 @2xl:h-[232px] @2xl:w-[232px]"
          />
          <div className="min-w-0 pb-2">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold">
              <BadgeCheck size={20} className="text-[#3d91f4]" fill="#3d91f4" strokeWidth={1} />
              <span className="text-white/90">Artista</span>
            </div>
            <h1 className="break-words text-4xl font-extrabold tracking-tighter @2xl:text-7xl @5xl:text-8xl">
              {displayName}
            </h1>
            <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-white/80">
              {yt?.monthly ? (
                <span>{yt.monthly} oyentes mensuales</span>
              ) : yt?.subscribers ? (
                <span>{yt.subscribers} suscriptores</span>
              ) : info?.fans ? (
                <span>{formatFans(info.fans)} seguidores</span>
              ) : null}
              {genres.length ? <span className="text-white/60">{genres.join(" / ")}</span> : null}
              {artist.spotifyUrl ? (
                <a
                  href={artist.spotifyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white transition hover:bg-white/20"
                >
                  <ExternalLink size={12} />
                  Abrir en Spotify
                </a>
              ) : null}
            </p>
          </div>
        </div>
      </div>

      <div className="px-6">
        <div className="flex items-center gap-5 py-6">
          <button
            onClick={() => (isThisPlaying ? togglePlay() : ids.length && playContext(ids))}
            disabled={!ids.length}
            aria-label={isThisPlaying ? "Pausar" : "Reproducir"}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-spotify text-black shadow-xl transition hover:scale-105 hover:bg-spotify-hover disabled:opacity-50"
          >
            {isThisPlaying ? (
              <Pause size={24} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={24} fill="currentColor" strokeWidth={0} className="ml-1" />
            )}
          </button>
          <button
            onClick={() => {
              const now = toggleFollow({ id: artist.id, name: displayName, image });
              toast(now ? `Sigues a ${displayName}` : `Dejaste de seguir a ${displayName}`);
            }}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-bold transition hover:scale-105",
              isFollowing(artist.id) ? "border-white text-white" : "border-white/40 hover:border-white"
            )}
          >
            {isFollowing(artist.id) ? "Siguiendo" : "Seguir"}
          </button>
          <button
            onClick={() => toast("Más opciones llegarán pronto")}
            aria-label="Más opciones"
            className="text-muted transition hover:scale-105 hover:text-white"
          >
            <MoreHorizontal size={28} />
          </button>
        </div>

        <section>
          <h2 className="mb-4 flex items-center gap-3 text-2xl font-extrabold">
            Populares
            {loading ? <Loader2 size={18} className="animate-spin text-muted" /> : null}
          </h2>
          {visible.length ? (
            <>
              {visible.map((t, i) => (
                <TrackRow key={t.id} track={t} index={i} contextIds={ids} showAdded={false} showPlays={Boolean(yt?.top.length)} />
              ))}
              {popular.length > 10 ? (
                <button
                  onClick={() => setShowAll((v) => !v)}
                  className="mt-3 px-4 text-sm font-bold text-muted hover:text-white"
                >
                  {showAll ? "Mostrar menos" : "Ver más"}
                </button>
              ) : null}
            </>
          ) : loading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2">
                  <div className="h-10 w-10 animate-pulse rounded bg-highlight" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-highlight" />
                </div>
              ))}
            </div>
          ) : (
            <p className="px-4 text-sm text-muted">
              {online?.failed
                ? "No se pudieron cargar sus canciones. Revisa que el servidor de WaveMusic esté encendido."
                : "No encontramos canciones de este artista."}
            </p>
          )}
        </section>

        {artistAlbums.length ? (
          <section className="mt-10">
            <h2 className="mb-3 text-2xl font-extrabold">En tu biblioteca</h2>
            <div className="grid grid-cols-2 gap-4 @xl:grid-cols-3 @3xl:grid-cols-4 @6xl:grid-cols-6">
              {artistAlbums.map((a) => (
                <MediaCard
                  key={a.id}
                  href={`/album/${a.id}`}
                  title={a.title}
                  subtitle={a.year ? `${a.year} • ${a.type}` : a.type}
                  image={a.cover}
                  trackIds={a.trackIds}
                />
              ))}
            </div>
          </section>
        ) : null}

        {yt?.latest ? (
          <section className="mt-10">
            <h2 className="mb-4 text-2xl font-extrabold">Lanzamiento más reciente</h2>
            <Link href={`/album/${ytAlbumId(yt.latest.id)}`} className="group flex max-w-xl items-center gap-5 rounded-lg p-2 transition hover:bg-white/10">
              <CoverImage src={yt.latest.cover || ""} alt={yt.latest.title} className="h-32 w-32 shrink-0 shadow-xl" />
              <div className="min-w-0">
                <p className="truncate text-lg font-bold group-hover:underline">{yt.latest.title}</p>
                <p className="mt-1 text-sm text-muted">{releaseLabel(yt.latest)}</p>
              </div>
            </Link>
          </section>
        ) : null}

        {yt && (yt.albums.length || yt.singles.length) ? (
          <section className="mt-10">
            <h2 className="mb-4 text-2xl font-extrabold">Discografía</h2>
            <div className="mb-4 flex gap-2">
              {([["albums", "Álbumes", yt.albums], ["singles", "Sencillos y EP", yt.singles]] as const).map(([k, label, list]) =>
                list.length ? (
                  <button
                    key={k}
                    onClick={() => setDiscTab(k)}
                    className={cn("rounded-full px-4 py-1.5 text-sm font-medium transition", discTab === k ? "bg-white text-black" : "bg-white/10 hover:bg-white/20")}
                  >
                    {label}
                  </button>
                ) : null
              )}
            </div>
            <div className="grid grid-cols-2 gap-4 @xl:grid-cols-3 @3xl:grid-cols-4 @6xl:grid-cols-6">
              {(discTab === "albums" && yt.albums.length ? yt.albums : yt.singles.length ? yt.singles : yt.albums).map((a) => (
                <Link key={a.id} href={`/album/${ytAlbumId(a.id)}`} className="group rounded-lg p-3 transition hover:bg-white/10">
                  <CoverImage src={a.cover || ""} alt={a.title} className="mb-3 aspect-square w-full shadow-lg" />
                  <p className="truncate text-[15px] font-bold">{a.title}</p>
                  <p className="truncate text-sm text-muted">{releaseLabel(a)}</p>
                </Link>
              ))}
            </div>
          </section>
        ) : info?.albums.length ? (
          <div className="-mx-3 mt-10">
            <DzAlbumShelf title="Discografía" albums={info.albums} />
          </div>
        ) : null}

        {yt?.related.length ? (
          <section className="mt-10">
            <h2 className="mb-4 text-2xl font-extrabold">A los fans también les gusta</h2>
            <div className="grid grid-cols-2 gap-4 @xl:grid-cols-3 @3xl:grid-cols-4 @6xl:grid-cols-6">
              {yt.related.slice(0, 12).map((r) => (
                <Link key={r.id} href={`/artist/${artistIdForName(r.name)}`} className="group rounded-lg p-3 transition hover:bg-white/10">
                  <CoverImage src={r.picture || ""} alt={r.name} rounded="rounded-full" className="mb-3 aspect-square w-full shadow-lg" />
                  <p className="truncate text-[15px] font-bold">{r.name}</p>
                  <p className="truncate text-sm text-muted">{r.monthly ? `${r.monthly} oyentes mensuales` : r.subscribers ? `${r.subscribers} suscriptores` : "Artista"}</p>
                </Link>
              ))}
            </div>
          </section>
        ) : info?.related.length ? (
          <div className="-mx-3">
            <DzArtistShelf title="A los fans también les gusta" artists={info.related} />
          </div>
        ) : null}

        {bio ? (
          <section className="mt-6 rounded-lg bg-elevated p-6">
            <h2 className="text-2xl font-extrabold">Acerca de</h2>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">{bio}</p>
            {info?.bio?.url && !artist.bio ? (
              <a href={info.bio.url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs text-muted hover:text-white hover:underline">
                Fuente: Wikipedia
              </a>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}

function releaseLabel(a: YtRelease) {
  const kind = a.type === "single" ? "Sencillo" : a.type === "ep" ? "EP" : "Álbum";
  return a.year ? `${a.year} • ${kind}` : kind;
}
