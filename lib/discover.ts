// Discovery data (genres, charts, albums, related artists) from the music server's /v1/dz routes.
// Answers are cached in localStorage for 6 h, so Home and Explore paint instantly next time.
import { API_DIRECT } from "@/lib/resolve-audio";
import { registerLazyTrack, registerOnlineAlbum, registerWaveMusicTracks } from "@/lib/data";
import { WAVEMUSIC_ORIGIN } from "@/lib/resolve-audio";
import type { Album, Track } from "@/lib/types";

export type DzTrack = { title: string; artist: string; album: string | null; cover: string | null; duration: number };
export type DzAlbum = { id: number; title: string; artist: string; cover: string; year: number | null; type: string };
export type DzArtist = { id: number; name: string; picture: string; fans: number; because?: string };
export type DzGenre = { id: number; name: string; picture: string; because?: string[] };

export type GenrePage = {
  id: number;
  name: string;
  picture: string | null;
  tracks: DzTrack[];
  albums: DzAlbum[];
  releases: DzAlbum[];
  artists: DzArtist[];
};
export type ArtistInfo = {
  id: number;
  name: string;
  picture: string;
  fans: number;
  albumsCount: number;
  genres: string[];
  bio: { text: string; url: string | null } | null;
  top: DzTrack[];
  albums: DzAlbum[];
  related: DzArtist[];
};
export type Taste = { genres: DzGenre[]; related: DzArtist[]; tracks: DzTrack[] };

const CACHE_KEY = "wavemusic:discover-cache-v2";
const TTL = 6 * 60 * 60 * 1000;
const memory = new Map<string, unknown>();

function readCache(): Record<string, { at: number; data: unknown }> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
  } catch {
    return {};
  }
}

/** Last good answer for a path, even if old (shown while the fresh one loads). */
export function cachedDz<T>(path: string): T | null {
  if (memory.has(path)) return memory.get(path) as T;
  if (typeof window === "undefined") return null;
  const hit = readCache()[path];
  return hit ? (hit.data as T) : null;
}

export async function dzGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const cache = readCache();
  const hit = cache[path];
  if (hit && Date.now() - hit.at < TTL) {
    memory.set(path, hit.data);
    return hit.data as T;
  }
  try {
    const res = await fetch(`${API_DIRECT}/dz${path}`, { signal });
    if (!res.ok) throw new Error("request failed");
    const data = (await res.json()) as T;
    memory.set(path, data);
    // A degraded answer (no genres, no songs) isn't worth keeping for 6 h.
    const d = data as { genres?: unknown[]; tracks?: unknown[] };
    if (d.genres?.length === 0 || d.tracks?.length === 0) return data;
    cache[path] = { at: Date.now(), data };
    // keep the cache small: drop expired entries and the oldest beyond 60
    const entries = Object.entries(cache)
      .filter(([, v]) => Date.now() - v.at < TTL * 4)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 60);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      /* ignore */
    }
    return data;
  } catch (e) {
    if (hit) return hit.data as T; // server down: an old answer is better than an empty page
    throw e;
  }
}

/** Songs that play like any other (the stream is found on first play). */
export function dzTracks(list: DzTrack[]): Track[] {
  return list.filter((t) => t.title && t.artist).map((t) => registerLazyTrack(t));
}

export const dzAlbumId = (a: DzAlbum) => `dz-${a.id}`;

export async function loadDzAlbum(id: string, signal?: AbortSignal): Promise<Album> {
  const num = id.replace(/^dz-/, "");
  const a = await dzGet<DzAlbum & { tracks: DzTrack[] }>(`/album/${num}`, signal);
  return registerOnlineAlbum({ ...a, id, tracks: a.tracks });
}

// ---- YouTube Music: real monthly listeners, play counts and the full discography ----

export type YtSong = {
  videoId: string;
  title: string;
  artist: string;
  album: string | null;
  albumId: string | null;
  plays: string | null;
  duration: number;
  cover: string | null;
};
export type YtRelease = { id: string; title: string; subtitle: string; year: number | null; type: string; cover: string | null };
export type YtArtist = {
  id: string;
  name: string;
  /** e.g. "80,5 M" */
  monthly: string | null;
  subscribers: string | null;
  picture: string | null;
  top: YtSong[];
  albums: YtRelease[];
  singles: YtRelease[];
  latest: YtRelease | null;
  related: { id: string; name: string; monthly: string | null; subscribers?: string | null; picture: string | null }[];
};
export type YtAlbum = {
  id: string;
  title: string;
  artist: string;
  cover: string | null;
  year: number | null;
  type: string;
  info: string;
  tracks: YtSong[];
};

export const ytAlbumId = (browseId: string) => `yt-${browseId}`;

/** Registers YouTube Music songs (they play straight from their video) and returns their track ids. */
export function ytTracks(list: YtSong[]): string[] {
  return registerWaveMusicTracks(
    list.map((s) => ({
      id: `yt:${s.videoId}`,
      title: s.title,
      artist: s.artist,
      album: s.album,
      albumId: s.albumId ? ytAlbumId(s.albumId) : undefined,
      plays: s.plays,
      duration: s.duration,
      cover: s.cover,
      audio: `${WAVEMUSIC_ORIGIN}/v1/yt/stream?id=${s.videoId}`,
    }))
  ).map((t) => t.id);
}

export async function loadYtAlbum(id: string, signal?: AbortSignal): Promise<Album> {
  const a = await dzGet<YtAlbum>(`/yt/album/${id.replace(/^yt-/, "")}`, signal);
  return registerOnlineAlbum({
    id,
    title: a.title,
    artist: a.artist,
    cover: a.cover || "",
    year: a.year,
    type: a.type,
    tracks: [],
    trackIds: ytTracks(a.tracks),
  });
}

export const formatFans = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")} M` : n >= 1000 ? `${Math.round(n / 1000)} mil` : String(n);

const GENRE_COLORS = ["#e8115b", "#148a08", "#bc5900", "#e13300", "#7358ff", "#1e3264", "#608108", "#8d67ab", "#477d95", "#e1118c", "#27856a", "#ba5d07", "#0d73ec", "#509bf5", "#af2896", "#777777"];
/** A stable color per genre, for Explore cards and genre page headers. */
export const genreColor = (id: number) => GENRE_COLORS[Math.abs(id * 7) % GENRE_COLORS.length];
