"use client";

import { useEffect, useMemo, useState } from "react";
import { artistIdForName } from "@/lib/data";
import { cachedDz, dzAlbumId, dzGet, dzTracks, formatFans, type DzAlbum, type DzArtist, type DzTrack } from "@/lib/discover";
import { CollectionCard, Shelf, ShelfSkeleton, SongCard } from "@/components/shelf";
import type { Track } from "@/lib/types";

// The server has no saved answers (they live in the browser), so during the first page load the
// browser must render like the server did (no cached data), or React reports a hydration mismatch.
// After that first load, pages opened in the app start straight from the cache.
let hydrated = false;

/** Fetches a /v1/dz path; starts from the last cached answer so the page paints at once. */
export function useDz<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: boolean }>(() => ({
    path,
    data: path && hydrated ? cachedDz<T>(path) : null,
    error: false,
  }));
  useEffect(() => {
    hydrated = true;
    if (!path) return;
    const ctrl = new AbortController();
    // Right after the first paint: show the cached answer while the fresh one loads.
    setState((s) => (s.path === path && s.data ? s : { path, data: cachedDz<T>(path), error: false }));
    dzGet<T>(path, ctrl.signal)
      .then((data) => setState({ path, data, error: false }))
      .catch(() => !ctrl.signal.aborted && setState((s) => ({ ...s, path, error: true })));
    return () => ctrl.abort();
  }, [path]);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current && state.error, loading: current ? !state.data && !state.error : true };
}

export function DzTrackShelf({
  title,
  subtitle,
  tracks,
  exclude,
  loading,
}: {
  title: string;
  subtitle?: string;
  tracks: DzTrack[] | null | undefined;
  exclude?: (t: Track) => boolean;
  loading?: boolean;
}) {
  const list = useMemo(() => {
    if (!tracks) return null;
    const all = dzTracks(tracks);
    const kept = exclude ? all.filter((t) => !exclude(t)) : all;
    return (kept.length >= 4 ? kept : all).slice(0, 20);
  }, [tracks, exclude]);
  if (!list) return loading ? <ShelfSkeleton title={title} /> : null;
  if (!list.length) return null;
  const ids = list.map((t) => t.id);
  return (
    <Shelf title={title} subtitle={subtitle}>
      {list.map((t) => (
        <SongCard key={t.id} track={t} contextIds={ids} />
      ))}
    </Shelf>
  );
}

export function DzAlbumShelf({ title, subtitle, albums }: { title: string; subtitle?: string; albums: DzAlbum[] | null | undefined }) {
  if (!albums?.length) return null;
  // The same album can come from two lists (a genre's new releases and its top albums), with the
  // artist written differently: skip repeats by id as well as by title and artist.
  const seen = new Set<string>();
  const unique = albums.filter((a) => {
    const k = `${a.title}|${a.artist}`.toLowerCase();
    const id = `id:${a.id}`;
    if (seen.has(k) || seen.has(id)) return false;
    seen.add(k).add(id);
    return true;
  });
  return (
    <Shelf title={title} subtitle={subtitle}>
      {unique.slice(0, 20).map((a) => (
        <CollectionCard
          key={a.id}
          href={`/album/${dzAlbumId(a)}`}
          title={a.title}
          subtitle={`${a.type === "single" ? "Sencillo" : a.type === "ep" ? "EP" : "Álbum"} • ${a.artist}`}
          image={a.cover}
          trackIds={[]}
        />
      ))}
    </Shelf>
  );
}

export function DzArtistShelf({ title, subtitle, artists }: { title: string; subtitle?: string; artists: DzArtist[] | null | undefined }) {
  if (!artists?.length) return null;
  return (
    <Shelf title={title} subtitle={subtitle}>
      {artists.slice(0, 16).map((a) => (
        <CollectionCard
          key={a.id}
          href={`/artist/${artistIdForName(a.name)}`}
          title={a.name}
          subtitle={a.because ? `Porque escuchas a ${a.because}` : a.fans ? `${formatFans(a.fans)} seguidores` : "Artista"}
          image={a.picture}
          trackIds={[]}
          round
        />
      ))}
    </Shelf>
  );
}
