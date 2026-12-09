import { registerWaveMusicTracks, trackMap } from "@/lib/data";
import { gradientCover } from "@/lib/art";
import { API_DIRECT, WAVEMUSIC_ORIGIN } from "@/lib/resolve-audio";

export const API_BASE = API_DIRECT;
const MEDIA_BASE = process.env.NEXT_PUBLIC_WAVEMUSIC_MEDIA || `${WAVEMUSIC_ORIGIN}/media`;

/** Track as returned by the WaveMusic API (local library or YouTube). */
export type WaveTrack = {
  id: string;
  title: string;
  artist: string;
  album: string | null;
  duration: number;
  artworkURL: string | null;
  streamURL: string;
};

/** Adds API tracks to the app catalog and returns their app track ids. */
export function registerApiTracks(list: WaveTrack[]): string[] {
  return registerWaveMusicTracks(
    list.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      album: t.album,
      // type-ahead results have no duration: keep the one we already know
      duration: t.duration || trackMap.get(`wm-${t.id}`)?.duration || 180,
      cover: t.artworkURL || gradientCover(`${t.album || t.title}|${t.artist}`, t.album || t.title),
      audio: t.streamURL.startsWith("/v1/yt/")
        ? `${WAVEMUSIC_ORIGIN}${t.streamURL}`
        : `${MEDIA_BASE}/${t.streamURL.split("/").pop()}`,
    }))
  ).map((t) => t.id);
}

const SHELF_CACHE = "wavemusic:shelf-cache";
const SHELF_TTL = 1000 * 60 * 60 * 6;

/**
 * Fetches a track list from the API, cached in localStorage for 6 h so Home renders
 * instantly on later visits. Returns registered app track ids.
 */
export async function fetchTrackList(path: string, signal?: AbortSignal): Promise<string[]> {
  let cache: Record<string, { at: number; tracks: WaveTrack[] }> = {};
  try {
    cache = JSON.parse(localStorage.getItem(SHELF_CACHE) || "{}");
  } catch {
    /* ignore */
  }
  const hit = cache[path];
  if (hit && Date.now() - hit.at < SHELF_TTL) return registerApiTracks(hit.tracks);

  const res = await fetch(`${API_BASE}${path}`, { signal });
  if (!res.ok) throw new Error("request failed");
  const tracks = ((await res.json()) as { tracks?: WaveTrack[] }).tracks ?? [];
  if (tracks.length) {
    cache[path] = { at: Date.now(), tracks };
    for (const [k, v] of Object.entries(cache)) if (Date.now() - v.at >= SHELF_TTL) delete cache[k];
    try {
      localStorage.setItem(SHELF_CACHE, JSON.stringify(cache));
    } catch {
      /* ignore */
    }
  }
  return registerApiTracks(tracks);
}

// Same query twice in a session (typing back, re-opening a page) answers instantly.
const searchCache = new Map<string, string[]>();

/** Searches YouTube Music through the API. */
export async function searchOnline(query: string, signal?: AbortSignal): Promise<string[]> {
  const key = query.trim().toLowerCase();
  const hit = searchCache.get(key);
  if (hit) return hit;
  const res = await fetch(`${API_BASE}/yt/search?q=${encodeURIComponent(query)}`, { signal });
  if (!res.ok) throw new Error("search failed");
  const data = (await res.json()) as { tracks?: WaveTrack[] };
  const ids = registerApiTracks(data.tracks ?? []);
  if (ids.length) searchCache.set(key, ids);
  return ids;
}

export function cachedSearch(query: string) {
  return searchCache.get(query.trim().toLowerCase()) ?? null;
}

export type Suggestions = {
  suggestions: string[];
  artists: { name: string; listeners: string | null; image: string | null }[];
  trackIds: string[];
};

const suggestCache = new Map<string, Suggestions>();

/** Type-ahead for the search box (~0.4 s, cached per query). */
export async function suggestOnline(query: string, signal?: AbortSignal): Promise<Suggestions> {
  const key = query.trim().toLowerCase();
  const hit = suggestCache.get(key);
  if (hit) return hit;
  const res = await fetch(`${API_BASE}/yt/suggest?q=${encodeURIComponent(key)}`, { signal });
  if (!res.ok) throw new Error("suggest failed");
  const data = (await res.json()) as {
    suggestions?: string[];
    artists?: Suggestions["artists"];
    tracks?: WaveTrack[];
  };
  const out = {
    suggestions: data.suggestions ?? [],
    artists: data.artists ?? [],
    trackIds: registerApiTracks(data.tracks ?? []),
  };
  suggestCache.set(key, out);
  return out;
}
