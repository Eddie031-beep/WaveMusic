import { normKey } from "@/lib/art";
import type { Album, Artist, Playlist, Track } from "@/lib/types";

/**
 * Accent/case-insensitive, word-based matching.
 * "que vamos hacer" matches "Qué Vamos a Hacer"; "bad bun" matches "Bad Bunny".
 */
export function makeMatcher(query: string) {
  const tokens = normKey(query).split(" ").filter(Boolean);
  const full = tokens.join(" ");

  /** Returns 0 when it doesn't match; higher is better. */
  function score(primary: string, secondary: string[] = []) {
    if (!tokens.length) return 0;
    const p = normKey(primary);
    const rest = secondary.map(normKey).join(" ");
    const hay = `${p} ${rest}`;
    const words = hay.split(" ");
    // every token must match the start of some word (or be inside a longer one)
    for (const t of tokens) {
      if (!words.some((w) => w.startsWith(t)) && !(t.length >= 3 && hay.includes(t))) return 0;
    }
    let s = 10;
    if (p === full) s += 100;
    else if (p.startsWith(full)) s += 60;
    else if (p.includes(full)) s += 40;
    const inPrimary = tokens.filter((t) => p.split(" ").some((w) => w.startsWith(t))).length;
    s += (inPrimary / tokens.length) * 30;
    return s;
  }

  return { tokens, score };
}

export type SearchResults = {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
};

function rank<T>(items: T[], scoreOf: (item: T) => number, limit: number) {
  return items
    .map((item, i) => ({ item, s: scoreOf(item), i }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.item);
}

export function searchCatalog(
  query: string,
  data: { tracks: Track[]; albums: Album[]; artists: Artist[]; playlists: Playlist[] }
): SearchResults {
  const { score } = makeMatcher(query);

  // The same song can exist twice (e.g. built-in + imported): keep the best copy.
  const byKey = new Map<string, Track>();
  for (const t of data.tracks) {
    const key = `${normKey(t.title)}|${normKey(t.artist)}`;
    const prev = byKey.get(key);
    const better = !prev || (!prev.audio && !!t.audio) || (prev.id.startsWith("fam-") && t.id.startsWith("sp-"));
    if (better) byKey.set(key, t);
  }

  return {
    // A song ranks well if the query matches its title OR its artist ("bad bunny" -> his songs first).
    tracks: rank(
      Array.from(byKey.values()),
      (t) => Math.max(score(t.title, [t.artist, t.album]), score(t.artist, [t.title, t.album]) - 5),
      50
    ),
    albums: rank(data.albums, (a) => score(a.title, [a.artist]), 24),
    artists: rank(data.artists, (a) => score(a.name, a.genres), 12),
    playlists: rank(data.playlists, (p) => score(p.title, [p.description]), 12),
  };
}
