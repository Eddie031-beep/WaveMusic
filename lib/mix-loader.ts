import type { Track } from "@/lib/types";
import { primaryArtist } from "@/lib/data";
import { normKey } from "@/lib/art";
import { dzGet, dzTracks, ytTracks, type Taste, type YtSong } from "@/lib/discover";
import { publicPlaylists, type PublicPlaylist } from "@/lib/mixes";
import { fetchTrackList } from "@/lib/wave-api";
import { artistRadioIds } from "@/lib/radio";
import { dailyMixes, seededShuffle } from "@/lib/mixes";

const songKey = (title: string) => normKey(title.replace(/\(.*?\)|\[.*?\]|-.*$/g, " "));

/** The artists Home asks "taste" about (same list, so the answer is shared from cache). */
export function tasteArtistsOf(topArtists: string[]) {
  const seen = new Set<string>();
  return topArtists
    .map(primaryArtist)
    .filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()))
    .slice(0, 6);
}

/** The songs of a mix (see lib/mixes.ts for the kinds of mixes). */
export async function loadMixIds(id: string, ctx: { likedTracks: Track[]; topArtists: string[] }, signal?: AbortSignal): Promise<string[]> {
  if (id.startsWith("daily-")) return dailyMixes(ctx.likedTracks, ctx.topArtists).find((m) => m.id === id)?.ids ?? [];
  if (id === "discover") {
    const artists = tasteArtistsOf(ctx.topArtists);
    if (!artists.length) return [];
    const taste = await dzGet<Taste>(`/taste?artists=${encodeURIComponent(artists.join("|"))}`, signal);
    const known = new Set(ctx.likedTracks.map((t) => songKey(t.title)));
    // New to you, a few per artist, a new selection every week.
    const perArtist = new Map<string, number>();
    return seededShuffle(dzTracks(taste.tracks).filter((t) => !known.has(songKey(t.title))), "discover", 7)
      .filter((t) => {
        const n = perArtist.get(t.artist) ?? 0;
        perArtist.set(t.artist, n + 1);
        return n < 3;
      })
      .slice(0, 30)
      .map((t) => t.id);
  }
  if (id.startsWith("artist-")) return artistRadioIds(id.slice(7));
  if (id.startsWith("pl-")) {
    const p = await dzGet<PublicPlaylist & { tracks: YtSong[] }>(`/yt/playlist/${encodeURIComponent(id.slice(3))}`, signal);
    publicPlaylists.set(p.id, { id: p.id, title: p.title, owner: p.owner, info: p.info, description: p.description, cover: p.cover });
    return ytTracks(p.tracks);
  }
  if (id.startsWith("genre-")) return fetchTrackList(`/yt/search?warm=0&q=${encodeURIComponent(`${id.slice(6)} mix`)}`, signal);
  const q = id.startsWith("q-") ? id.slice(2) : id;
  return fetchTrackList(`/yt/search?warm=0&q=${encodeURIComponent(q)}`, signal);
}
