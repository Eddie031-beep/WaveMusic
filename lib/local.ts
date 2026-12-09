import localData from "@/data/local-tracks.json";
import type { Album, Artist, Track } from "@/lib/types";
import { gradientCover, hue, normKey } from "@/lib/art";

export type LocalEntry = {
  id: string;
  file: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string;
};

export const localEntries = localData as LocalEntry[];

export const localKey = (title: string, artist: string) => `${normKey(title)}|${normKey(artist)}`;

export const localIndex = new Map(localEntries.map((e) => [localKey(e.title, e.artist), e]));

const artistSlug = (name: string) => `local-${normKey(name).replace(/ /g, "-") || "artist"}`;
const albumSlug = (name: string) => `local-${normKey(name).replace(/ /g, "-") || "album"}`;

export function localTrackFromEntry(e: LocalEntry): Track {
  return {
    id: `loc-${e.id}`,
    title: e.title,
    artistId: artistSlug(e.artist),
    artist: e.artist,
    albumId: albumSlug(e.album),
    album: e.album,
    cover: e.cover || gradientCover(`${e.album}|${e.artist}`, e.album || e.title),
    audio: e.file,
    duration: e.duration,
  };
}

export function localAlbumFromEntry(e: LocalEntry, entries: LocalEntry[] = localEntries): Album {
  return {
    id: albumSlug(e.album),
    title: e.album,
    artistId: artistSlug(e.artist),
    artist: e.artist,
    cover: e.cover || gradientCover(`${e.album}|${e.artist}`, e.album || e.title),
    year: 2024,
    trackIds: entries
      .filter((x) => normKey(x.album) === normKey(e.album) && normKey(x.artist) === normKey(e.artist))
      .map((x) => `loc-${x.id}`),
    accent: `hsl(${hue(`${e.artist}|${e.album}`)} 45% 22%)`,
    type: "Album" as const,
  };
}

export function localArtistFromEntry(name: string): Artist {
  return {
    id: artistSlug(name),
    name,
    image: gradientCover(`${name}|local`, name),
    accent: `hsl(${hue(`${name}|local`)} 45% 22%)`,
    genres: ["Local music"],
    bio: "Added by you. These files are stored locally, so they play inside the app.",
  };
}

export const localTracks: Track[] = localEntries.map(localTrackFromEntry);

export const localAlbums: Album[] = Array.from(
  new Map(localEntries.map((e) => [`${normKey(e.artist).replace(/ /g, "-")}-${normKey(e.album)}`, e])).values()
).map((e) => localAlbumFromEntry(e));

export const localArtists: Artist[] = Array.from(new Set(localEntries.map((e) => e.artist))).map(localArtistFromEntry);
