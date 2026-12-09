import type { Track } from "@/lib/types";
import { trackMap } from "@/lib/data";
import { API_DIRECT } from "@/lib/resolve-audio";

/**
 * Sends the whole library (liked songs, your playlists and the built-in catalog) to the music
 * server, which finds and keeps every song ready in the background: a song you never played
 * starts as fast as one you did. The server remembers the list, so this is cheap to repeat.
 */
export function syncLibraryToServer(likedIds: Iterable<string>) {
  const ids = new Set(likedIds);
  try {
    const playlists = JSON.parse(localStorage.getItem("wavemusic:playlists") || "[]") as { trackIds?: string[] }[];
    for (const p of playlists) for (const id of p.trackIds ?? []) ids.add(id);
  } catch {
    /* no playlists */
  }
  // The built-in catalog too (every song that plays from YouTube and isn't found yet).
  for (const t of trackMap.values()) if (!t.audio) ids.add(t.id);

  const items: { q: string; t: string; a: string; d: number }[] = [];
  for (const id of ids) {
    const t: Track | undefined = trackMap.get(id);
    // Songs with their own audio (local files, YouTube songs with a known video) need no search.
    if (!t || t.audio) continue;
    // Same query as resolveTrackAudio, so the server's answer is reused when the song is played.
    items.push({ q: `${t.artist} ${t.title}`.trim(), t: t.title, a: t.artist, d: t.duration ? Math.round(t.duration) : 0 });
  }
  if (!items.length) return;
  fetch(`${API_DIRECT}/yt/warm-list`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ items }),
  }).catch(() => {});
}
