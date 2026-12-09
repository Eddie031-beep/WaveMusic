import importedData from "@/data/imported-liked.json";
import coversData from "@/data/covers.json";
import type { Album, Artist, Track } from "@/lib/types";
import { gradientCover, hue, normKey } from "@/lib/art";
import { localIndex } from "@/lib/local";
import { famousArtists } from "@/lib/famous";

const famousByName = new Map(famousArtists.map((a) => [normKey(a.name), a.id]));

type ImportedEntry = {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  spotifyUrl: string | null;
};

const covers = coversData as Record<string, string>;
// Non-Latin names (Japanese, Korean…) normalize to "", so fall back to a hash of the raw text.
const hash = (s: string) => {
  let h = 0;
  for (const ch of s) h = (Math.imul(h, 31) + ch.codePointAt(0)!) >>> 0;
  return h.toString(36);
};
const slug = (s: string) => normKey(s).replace(/ /g, "-") || `u${hash(s)}`;

export const importedKey = (title: string, artist: string) => `${normKey(title)}|${normKey(artist)}`;
export const importedArtistId = (name: string) => famousByName.get(normKey(name)) ?? `imp-artist-${slug(name)}`;
export const importedAlbumId = (album: string, artist: string) => `imp-${slug(album)}--${slug(artist)}`;

export const importedLiked: Track[] = (importedData as ImportedEntry[]).map((e, i) => {
  const local = localIndex.get(importedKey(e.title, e.artist));
  const artist = e.artist || "Unknown artist";
  const album = e.album || e.title;
  return {
    id: `sp-${e.id || `track-${i}`}`,
    title: e.title,
    artistId: importedArtistId(artist),
    artist,
    albumId: importedAlbumId(album, artist),
    album,
    cover: local?.cover || covers[`sp-${e.id}`] || gradientCover(`${album}|${artist}`, album),
    audio: local?.file ?? "",
    duration: local ? local.duration || e.duration : e.duration,
    spotifyUrl: e.spotifyUrl ?? undefined,
  };
});

export const importedMap = new Map(importedLiked.map((t) => [t.id, t]));
export const importedPlayableCount = importedLiked.filter((t) => t.audio).length;

/** One album per (album, artist) pair found in the import. */
export const importedAlbums: Album[] = Array.from(
  importedLiked
    .reduce((map, t) => {
      const existing = map.get(t.albumId);
      if (existing) existing.trackIds.push(t.id);
      else
        map.set(t.albumId, {
          id: t.albumId,
          title: t.album,
          artistId: t.artistId,
          artist: t.artist,
          cover: t.cover,
          year: 0,
          trackIds: [t.id],
          accent: `hsl(${hue(t.albumId)} 45% 24%)`,
          type: "Album" as const,
        });
      return map;
    }, new Map<string, Album>())
    .values()
).map((a) => ({ ...a, type: a.trackIds.length === 1 ? ("Single" as const) : ("Album" as const) }));

export const importedArtists: Artist[] = Array.from(
  importedLiked
    .reduce((map, t) => {
      if (!map.has(t.artistId) && !famousByName.has(normKey(t.artist)))
        map.set(t.artistId, {
          id: t.artistId,
          name: t.artist,
          image: t.cover,
          accent: `hsl(${hue(t.artistId)} 45% 22%)`,
          genres: [],
          bio: "Artista de tus Liked Songs importadas de Spotify.",
        });
      return map;
    }, new Map<string, Artist>())
    .values()
);
