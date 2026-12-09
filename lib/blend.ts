import { primaryArtist, registerLazyTrack, registerWaveMusicTrack, trackMap } from "@/lib/data";
import { normKey } from "@/lib/art";
import { WAVEMUSIC_ORIGIN, youtubeIdOf } from "@/lib/resolve-audio";
import type { Track } from "@/lib/types";
import type { PlayStats } from "@/lib/player-context";

/** One song in a taste profile: [title, artist, cover, youtubeId]. Kept short so links stay small. */
type Entry = [string, string, string, string];
export type Taste = { v: 1; name: string; songs: Entry[] };

const SCDN = "https://i.scdn.co/image/";

/** Your taste: most played songs first, then your most recent likes. */
export function buildTaste(name: string, liked: Set<string>, plays: PlayStats, max = 80): Taste {
  const byPlays = Object.entries(plays)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([id]) => id);
  const recentLikes = Array.from(liked).reverse();
  const ids: string[] = [];
  for (const id of [...byPlays.slice(0, 40), ...recentLikes]) {
    if (!ids.includes(id) && trackMap.has(id)) ids.push(id);
    if (ids.length >= max) break;
  }
  const songs = ids.map((id): Entry => {
    const t = trackMap.get(id)!;
    const cover = t.cover.startsWith(SCDN) ? t.cover.slice(SCDN.length) : t.cover.startsWith("http") ? t.cover : "";
    return [t.title, t.artist, cover, youtubeIdOf(t) ?? ""];
  });
  return { v: 1, name: name.trim() || "Alguien", songs };
}

const toB64url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeTaste(taste: Taste) {
  const json = new TextEncoder().encode(JSON.stringify(taste));
  return toB64url(await pipe(json, new CompressionStream("deflate-raw")));
}

/** Accepts the code itself or a whole link containing ?c=… */
export async function decodeTaste(input: string): Promise<Taste> {
  const raw = input.trim();
  const code = /[?&]c=([\w-]+)/.exec(raw)?.[1] ?? raw;
  const json = new TextDecoder().decode(await pipe(fromB64url(code), new DecompressionStream("deflate-raw")));
  const taste = JSON.parse(json) as Taste;
  if (taste.v !== 1 || !Array.isArray(taste.songs)) throw new Error("código no válido");
  return taste;
}

const songKey = (title: string, artist: string) =>
  `${normKey(title.replace(/\(.*?\)|\[.*?\]/g, " "))}|${normKey(primaryArtist(artist))}`;

/** How similar two tastes are, 0–100 (shared artists matter most, shared songs add a bonus). */
export function matchScore(a: Taste, b: Taste) {
  const artists = (t: Taste) => new Set(t.songs.map((s) => normKey(primaryArtist(s[1]))));
  const songs = (t: Taste) => new Set(t.songs.map((s) => songKey(s[0], s[1])));
  const aa = artists(a);
  const ba = artists(b);
  const sharedArtists = [...aa].filter((x) => ba.has(x)).length;
  const as = songs(a);
  const sharedSongs = [...songs(b)].filter((x) => as.has(x)).length;
  const base = Math.sqrt(sharedArtists / Math.max(1, Math.min(aa.size, ba.size)));
  const bonus = Math.min(0.25, sharedSongs / 40);
  return Math.max(3, Math.min(99, Math.round((base * 0.85 + bonus) * 100)));
}

export function sharedArtistNames(a: Taste, b: Taste) {
  const theirs = new Set(b.songs.map((s) => normKey(primaryArtist(s[1]))));
  const out: string[] = [];
  for (const s of a.songs) {
    const name = primaryArtist(s[1]);
    if (theirs.has(normKey(name)) && !out.includes(name)) out.push(name);
  }
  return out;
}

/** Turns a taste entry into a playable app track. */
function toTrack([title, artist, cover, yt]: Entry): Track {
  // Already in this library under the same name?
  const key = songKey(title, artist);
  for (const t of trackMap.values()) if (songKey(t.title, t.artist) === key) return t;
  const fullCover = cover ? (cover.startsWith("http") ? cover : SCDN + cover) : null;
  if (yt) {
    return registerWaveMusicTrack({
      id: `yt:${yt}`,
      title,
      artist,
      duration: 0,
      cover: fullCover,
      audio: `${WAVEMUSIC_ORIGIN}/v1/yt/stream?id=${yt}`,
    });
  }
  return registerLazyTrack({ title, artist, cover: fullCover });
}

/** The blend: songs you both like first, then alternating between the two of you. */
export function blendTracks(mine: Taste, theirs: Taste, size = 50): string[] {
  const theirKeys = new Set(theirs.songs.map((s) => songKey(s[0], s[1])));
  const shared = mine.songs.filter((s) => theirKeys.has(songKey(s[0], s[1])));
  const sharedKeys = new Set(shared.map((s) => songKey(s[0], s[1])));
  const onlyMine = mine.songs.filter((s) => !sharedKeys.has(songKey(s[0], s[1])));
  const onlyTheirs = theirs.songs.filter((s) => !sharedKeys.has(songKey(s[0], s[1])));
  const order: Entry[] = [...shared];
  for (let i = 0; order.length < size && (i < onlyMine.length || i < onlyTheirs.length); i++) {
    if (onlyTheirs[i]) order.push(onlyTheirs[i]);
    if (onlyMine[i] && order.length < size) order.push(onlyMine[i]);
  }
  const ids: string[] = [];
  for (const e of order) {
    const id = toTrack(e).id;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, size);
}
