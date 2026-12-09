import type { Album, Artist, BrowseCategory, Playlist, Track } from "./types";
import { famousAlbums, famousArtists, famousTracks } from "./famous";
import {
  localAlbums,
  localArtistFromEntry,
  localArtists,
  localAlbumFromEntry,
  localEntries,
  localIndex,
  localKey,
  localTrackFromEntry,
  localTracks,
  type LocalEntry,
} from "./local";
import { importedAlbums, importedArtists, importedLiked } from "./imported";
import { gradientCover, normKey } from "./art";

const cover = (name: string) => `/covers/${name}.jpg`;
const audio = (name: string) => `/audio/${name}.mp3`;

const baseTracks: Track[] = [
  {
    id: "midnight-drive",
    title: "Midnight Drive",
    artistId: "nova-kane",
    artist: "Nova Kane",
    albumId: "neon-district",
    album: "Neon District",
    cover: cover("midnight-drive"),
    audio: audio("midnight-drive"),
    duration: 188,
    explicit: true,
  },
  {
    id: "neon-skyline",
    title: "Neon Skyline",
    artistId: "nova-kane",
    artist: "Nova Kane",
    albumId: "neon-district",
    album: "Neon District",
    cover: cover("neon-skyline"),
    audio: audio("neon-skyline"),
    duration: 162,
  },
  {
    id: "velvet-hours",
    title: "Velvet Hours",
    artistId: "lila-monroe",
    artist: "Lila Monroe",
    albumId: "velvet-hours",
    album: "Velvet Hours",
    cover: cover("velvet-hours"),
    audio: audio("velvet-hours"),
    duration: 175,
  },
  {
    id: "paper-planes",
    title: "Paper Planes",
    artistId: "juniper-row",
    artist: "Juniper Row",
    albumId: "paper-skies",
    album: "Paper Skies",
    cover: cover("paper-planes"),
    audio: audio("paper-planes"),
    duration: 146,
  },
  {
    id: "afterglow",
    title: "Afterglow",
    artistId: "sable",
    artist: "Sable",
    albumId: "afterglow",
    album: "Afterglow",
    cover: cover("afterglow"),
    audio: audio("afterglow"),
    duration: 193,
  },
  {
    id: "golden-hour",
    title: "Golden Hour",
    artistId: "iris-vale",
    artist: "Iris Vale",
    albumId: "golden-hour",
    album: "Golden Hour",
    cover: cover("golden-hour"),
    audio: audio("golden-hour"),
    duration: 168,
  },
  {
    id: "static-hearts",
    title: "Static Hearts",
    artistId: "wired-youth",
    artist: "Wired Youth",
    albumId: "static-hearts",
    album: "Static Hearts",
    cover: cover("static-hearts"),
    audio: audio("static-hearts"),
    duration: 154,
    explicit: true,
  },
  {
    id: "slow-burn",
    title: "Slow Burn",
    artistId: "ember-and-ash",
    artist: "Ember & Ash",
    albumId: "slow-burn",
    album: "Slow Burn",
    cover: cover("slow-burn"),
    audio: audio("slow-burn"),
    duration: 201,
  },
  {
    id: "sunroom",
    title: "Sunroom",
    artistId: "iris-vale",
    artist: "Iris Vale",
    albumId: "golden-hour",
    album: "Golden Hour",
    cover: cover("sunroom"),
    audio: audio("sunroom"),
    duration: 158,
  },
  {
    id: "glass-ocean",
    title: "Glass Ocean",
    artistId: "atlas-bloom",
    artist: "Atlas Bloom",
    albumId: "glass-ocean",
    album: "Glass Ocean",
    cover: cover("glass-ocean"),
    audio: audio("glass-ocean"),
    duration: 184,
  },
  {
    id: "honeycomb",
    title: "Honeycomb",
    artistId: "sable",
    artist: "Sable",
    albumId: "afterglow",
    album: "Afterglow",
    cover: cover("honeycomb"),
    audio: audio("honeycomb"),
    duration: 149,
  },
  {
    id: "last-train-home",
    title: "Last Train Home",
    artistId: "atlas-bloom",
    artist: "Atlas Bloom",
    albumId: "glass-ocean",
    album: "Glass Ocean",
    cover: cover("last-train-home"),
    audio: audio("last-train-home"),
    duration: 171,
  },
];

const baseAlbums: Album[] = [
  {
    id: "neon-district",
    title: "Neon District",
    artistId: "nova-kane",
    artist: "Nova Kane",
    cover: cover("midnight-drive"),
    year: 2025,
    trackIds: ["midnight-drive", "neon-skyline"],
    accent: "#3d2a6b",
    type: "Album",
  },
  {
    id: "velvet-hours",
    title: "Velvet Hours",
    artistId: "lila-monroe",
    artist: "Lila Monroe",
    cover: cover("velvet-hours"),
    year: 2024,
    trackIds: ["velvet-hours"],
    accent: "#5b2544",
    type: "Album",
  },
  {
    id: "paper-skies",
    title: "Paper Skies",
    artistId: "juniper-row",
    artist: "Juniper Row",
    cover: cover("paper-planes"),
    year: 2023,
    trackIds: ["paper-planes"],
    accent: "#1e4d4a",
    type: "EP",
  },
  {
    id: "afterglow",
    title: "Afterglow",
    artistId: "sable",
    artist: "Sable",
    cover: cover("afterglow"),
    year: 2025,
    trackIds: ["afterglow", "honeycomb"],
    accent: "#5e2418",
    type: "Album",
  },
  {
    id: "golden-hour",
    title: "Golden Hour",
    artistId: "iris-vale",
    artist: "Iris Vale",
    cover: cover("golden-hour"),
    year: 2024,
    trackIds: ["golden-hour", "sunroom"],
    accent: "#6b4a12",
    type: "Album",
  },
  {
    id: "static-hearts",
    title: "Static Hearts",
    artistId: "wired-youth",
    artist: "Wired Youth",
    cover: cover("static-hearts"),
    year: 2026,
    trackIds: ["static-hearts"],
    accent: "#1d2b45",
    type: "Single",
  },
  {
    id: "slow-burn",
    title: "Slow Burn",
    artistId: "ember-and-ash",
    artist: "Ember & Ash",
    cover: cover("slow-burn"),
    year: 2023,
    trackIds: ["slow-burn"],
    accent: "#43243c",
    type: "Album",
  },
  {
    id: "glass-ocean",
    title: "Glass Ocean",
    artistId: "atlas-bloom",
    artist: "Atlas Bloom",
    cover: cover("glass-ocean"),
    year: 2025,
    trackIds: ["glass-ocean", "last-train-home"],
    accent: "#124b5a",
    type: "Album",
  },
];

const baseArtists: Artist[] = [
  {
    id: "nova-kane",
    name: "Nova Kane",
    image: cover("neon-skyline"),
    accent: "#2b1b52",
    monthlyListeners: "4,182,904",
    genres: ["Synthwave", "Electropop"],
  },
  {
    id: "lila-monroe",
    name: "Lila Monroe",
    image: cover("velvet-hours"),
    accent: "#4a1e39",
    monthlyListeners: "2,904,117",
    genres: ["R&B", "Neo Soul"],
  },
  {
    id: "juniper-row",
    name: "Juniper Row",
    image: cover("paper-planes"),
    accent: "#16403e",
    monthlyListeners: "1,338,562",
    genres: ["Indie Folk", "Acoustic"],
  },
  {
    id: "sable",
    name: "Sable",
    image: cover("afterglow"),
    accent: "#4d1d14",
    monthlyListeners: "3,671,208",
    genres: ["Alt Pop", "Dream Pop"],
  },
  {
    id: "iris-vale",
    name: "Iris Vale",
    image: cover("golden-hour"),
    accent: "#5c3f0e",
    monthlyListeners: "5,024,771",
    genres: ["Pop", "Singer-Songwriter"],
  },
  {
    id: "wired-youth",
    name: "Wired Youth",
    image: cover("static-hearts"),
    accent: "#16233a",
    monthlyListeners: "918,443",
    genres: ["Indie Rock", "Garage"],
  },
  {
    id: "ember-and-ash",
    name: "Ember & Ash",
    image: cover("slow-burn"),
    accent: "#382034",
    monthlyListeners: "1,775,390",
    genres: ["Soul", "Blues"],
  },
  {
    id: "atlas-bloom",
    name: "Atlas Bloom",
    image: cover("glass-ocean"),
    accent: "#0e3f4c",
    monthlyListeners: "2,219,684",
    genres: ["Chillwave", "Ambient Pop"],
  },
];

export const playlists: Playlist[] = [
  {
    id: "daily-mix-1",
    title: "Daily Mix 1",
    description: "Nova Kane, Wired Youth, Atlas Bloom and more",
    owner: "WaveMusic",
    trackIds: [
      "midnight-drive",
      "static-hearts",
      "glass-ocean",
      "neon-skyline",
      "last-train-home",
      "afterglow",
    ],
    accent: "#33254f",
  },
  {
    id: "late-night-drive",
    title: "Late Night Drive",
    description: "Windows down, city lights, nowhere to be.",
    owner: "WaveMusic",
    trackIds: [
      "midnight-drive",
      "neon-skyline",
      "glass-ocean",
      "last-train-home",
      "static-hearts",
      "slow-burn",
    ],
    accent: "#1b2a4a",
  },
  {
    id: "chill-vibes",
    title: "Chill Vibes",
    description: "Soft edges only. Lean back and let it play.",
    owner: "WaveMusic",
    trackIds: [
      "velvet-hours",
      "sunroom",
      "paper-planes",
      "honeycomb",
      "afterglow",
      "golden-hour",
    ],
    accent: "#3f2c4d",
  },
  {
    id: "focus-flow",
    title: "Focus Flow",
    description: "Instrumental-leaning calm for deep work.",
    owner: "WaveMusic",
    trackIds: [
      "paper-planes",
      "glass-ocean",
      "sunroom",
      "slow-burn",
      "afterglow",
      "honeycomb",
    ],
    accent: "#1f3a3a",
  },
  {
    id: "feel-good-friday",
    title: "Feel Good Friday",
    description: "The weekend starts right here.",
    owner: "WaveMusic",
    trackIds: [
      "golden-hour",
      "neon-skyline",
      "honeycomb",
      "sunroom",
      "velvet-hours",
      "paper-planes",
    ],
    accent: "#5a3a12",
  },
  {
    id: "discover-weekly",
    title: "Discover Weekly",
    description: "Your weekly mixtape of fresh finds.",
    owner: "WaveMusic",
    trackIds: [
      "static-hearts",
      "slow-burn",
      "paper-planes",
      "glass-ocean",
      "velvet-hours",
      "honeycomb",
    ],
    accent: "#2d1f45",
  },
];

export const browseCategories: BrowseCategory[] = [
  { id: "podcasts", title: "Podcasts", color: "#e13300" },
  { id: "live-events", title: "Live Events", color: "#7358ff" },
  { id: "made-for-you", title: "Made For You", color: "#1e3264" },
  { id: "new-releases", title: "New Releases", color: "#e8115b" },
  { id: "pop", title: "Pop", color: "#148a08" },
  { id: "hip-hop", title: "Hip-Hop", color: "#bc5900" },
  { id: "indie", title: "Indie", color: "#608108" },
  { id: "rock", title: "Rock", color: "#e91429" },
  { id: "mood", title: "Mood", color: "#e1118c" },
  { id: "chill", title: "Chill", color: "#477d95" },
  { id: "electronic", title: "Electronic", color: "#8d67ab" },
  { id: "sleep", title: "Sleep", color: "#1e3264" },
];

const famousByKey = new Map(famousTracks.map((t) => [localKey(t.title, t.artist), t]));

function attachLocalAudio(track: Track, entry: LocalEntry) {
  track.audio = entry.file;
  track.duration = entry.duration || track.duration;
  if (entry.cover) track.cover = entry.cover;
}

for (const entry of localEntries) {
  const match = famousByKey.get(localKey(entry.title, entry.artist));
  if (match) attachLocalAudio(match, entry);
}

export const tracks = [...baseTracks, ...famousTracks, ...localTracks, ...importedLiked];
export const albums = [...baseAlbums, ...famousAlbums, ...localAlbums, ...importedAlbums];
export const artists = [...baseArtists, ...famousArtists, ...localArtists, ...importedArtists];

export const trackMap = new Map(tracks.map((t) => [t.id, t]));
export const albumMap = new Map(albums.map((a) => [a.id, a]));
export const artistMap = new Map(artists.map((a) => [a.id, a]));
export const playlistMap = new Map(playlists.map((p) => [p.id, p]));

export function registerLocalEntry(entry: LocalEntry): Track {
  const track = localTrackFromEntry(entry);
  const existingTrack = trackMap.get(track.id);
  if (existingTrack) {
    Object.assign(existingTrack, track);
  } else {
    tracks.push(track);
    trackMap.set(track.id, track);
  }

  const album = localAlbumFromEntry(entry, [entry]);
  const existingAlbum = albumMap.get(album.id);
  if (existingAlbum) {
    if (!existingAlbum.trackIds.includes(track.id)) existingAlbum.trackIds.push(track.id);
  } else {
    albums.push(album);
    albumMap.set(album.id, album);
  }

  const artist = localArtistFromEntry(entry.artist);
  if (!artistMap.has(artist.id)) {
    artists.push(artist);
    artistMap.set(artist.id, artist);
  }

  const match = famousByKey.get(localKey(entry.title, entry.artist));
  if (match) attachLocalAudio(match, entry);

  const key = localKey(entry.title, entry.artist);
  for (const imported of importedLiked) {
    if (localKey(imported.title, imported.artist) === key) {
      attachLocalAudio(imported, entry);
    }
  }

  return existingTrack ?? track;
}

export function getTracks(ids: string[]) {
  return ids.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t));
}

export function getAlbumsForArtist(artistId: string) {
  return albums.filter((a) => a.artistId === artistId);
}

export function getPlaylistDuration(ids: string[]) {
  return getTracks(ids).reduce((sum, t) => sum + t.duration, 0);
}

export function getAlbumDuration(trackIds: string[]) {
  return getPlaylistDuration(trackIds);
}

export function registerWaveMusicTrack(t: {
  id: string;
  title: string;
  artist: string;
  album?: string | null;
  duration: number;
  cover?: string | null;
  audio: string;
  albumId?: string;
  plays?: string | null;
}): Track {
  // A file you added yourself wins over the online stream ("BbY WOW" by KAROL G, Judeline y rusowsky
  // is your KAROL G file): same title and lead artist.
  const local = localIndex.get(localKey(t.title, t.artist)) ?? localIndex.get(localKey(t.title, primaryArtist(t.artist)));
  const track: Track = {
    id: `wm-${t.id}`,
    title: t.title,
    artistId: artistIdForName(t.artist),
    artist: t.artist,
    albumId: t.albumId || (t.album ? `wm-album-${t.album}` : "wm-album-unknown"),
    album: t.album || "Unknown Album",
    cover: t.cover || gradientCover(`${t.album || t.title}|${t.artist}`, t.album || t.title),
    audio: local ? local.file : t.audio,
    duration: local?.duration || t.duration || 180,
    explicit: false,
    ...(t.plays ? { plays: t.plays } : {}),
  };
  // a later, poorer source (search) must not drop the album link or the play count
  const prev = trackMap.get(track.id);
  if (!t.albumId && prev?.albumId.startsWith("yt-")) track.albumId = prev.albumId;
  if (!t.plays && prev?.plays) track.plays = prev.plays;
  rememberOnlineTrack(track);
  const existing = trackMap.get(track.id);
  if (existing) {
    Object.assign(existing, track);
  } else {
    tracks.push(track);
    trackMap.set(track.id, track);
  }
  return track;
}

export function registerWaveMusicTracks(tracksData: Array<Parameters<typeof registerWaveMusicTrack>[0]>): Track[] {
  return tracksData.map(registerWaveMusicTrack);
}

// ---- Online tracks survive reloads -------------------------------------------
// Tracks from the WaveMusic API / YouTube only exist after a fetch. Keep a copy so
// liked songs, playlists and the last session still show them after a reload.
const ONLINE_KEY = "wavemusic:online-tracks";
let onlineCache: Record<string, Track> | null = null;

function loadOnlineCache() {
  if (onlineCache) return onlineCache;
  onlineCache = {};
  if (typeof window === "undefined") return onlineCache;
  try {
    onlineCache = JSON.parse(localStorage.getItem(ONLINE_KEY) || "{}");
  } catch {
    /* ignore */
  }
  return onlineCache!;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function rememberOnlineTrack(track: Track) {
  if (typeof window === "undefined") return;
  const cache = loadOnlineCache();
  cache[track.id] = { ...track };
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const entries = Object.entries(cache);
    const trimmed = Object.fromEntries(entries.slice(-1500)); // keep the most recent ones
    try {
      localStorage.setItem(ONLINE_KEY, JSON.stringify(trimmed));
    } catch {
      /* ignore */
    }
  }, 500);
}

/**
 * Adds a song we only know by name (e.g. from someone else's blend). It has no audio yet:
 * the player finds the stream on first play, like any other catalog song.
 */
export function registerLazyTrack(t: {
  title: string;
  artist: string;
  album?: string | null;
  cover?: string | null;
  duration?: number;
  albumId?: string;
}): Track {
  let h = 0;
  for (const ch of `${normKey(t.title)}|${normKey(t.artist)}`) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const id = `bl-${(h >>> 0).toString(36)}`;
  const existing = trackMap.get(id);
  if (existing) {
    // Fill in what an earlier, poorer source didn't know.
    if (!existing.duration && t.duration) existing.duration = t.duration;
    if (t.albumId && existing.albumId === "wm-album-unknown") existing.albumId = t.albumId;
    if (t.cover && /^data:|^linear/.test(existing.cover)) existing.cover = t.cover;
    return existing;
  }
  const track: Track = {
    id,
    title: t.title,
    artistId: artistIdForName(t.artist),
    artist: t.artist,
    albumId: t.albumId || "wm-album-unknown",
    album: t.album || t.title,
    cover: t.cover || gradientCover(`${t.title}|${t.artist}`, t.title),
    audio: "",
    duration: t.duration || 0,
    explicit: false,
  };
  tracks.push(track);
  trackMap.set(id, track);
  rememberOnlineTrack(track);
  return track;
}

/** "Sabrina Carpenter y Dolly Parton" -> "Sabrina Carpenter". */
export function primaryArtist(name: string) {
  return name.split(/\s+(?:y|&|x|and|feat\.?|ft\.?|con)\s+|,\s*/i)[0].trim() || name;
}

let artistByKey: Map<string, string> | null = null;

/**
 * Artist page id for a (possibly online) artist name: the library artist when one matches,
 * otherwise an online artist page `wm-artist-<slug>` (see app/artist/[id]).
 */
export function artistIdForName(name: string) {
  const primary = primaryArtist(name);
  const key = normKey(primary);
  if (!artistByKey) artistByKey = new Map(artists.map((a) => [normKey(a.name), a.id]));
  const known = artistByKey.get(key);
  if (known) return known;
  let slug = key.replace(/ /g, "-");
  if (!slug) {
    let h = 0;
    for (const ch of primary) h = (h * 31 + ch.charCodeAt(0)) | 0;
    slug = `u${(h >>> 0).toString(36)}`;
  }
  return `wm-artist-${slug}`;
}

/** Name for an online artist page id, recovered from the songs we've seen. */
export function onlineArtistName(id: string) {
  for (const t of tracks) if (t.artistId === id) return primaryArtist(t.artist);
  const slug = id.replace(/^wm-artist-/, "");
  return /^u[0-9a-z]+$/.test(slug) ? null : slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

if (typeof window !== "undefined") {
  for (const t of Object.values(loadOnlineCache())) {
    t.artistId = artistIdForName(t.artist); // older caches stored the raw artist string
    // Songs saved before you added your own file play that file now.
    const local = localIndex.get(localKey(t.title, t.artist)) ?? localIndex.get(localKey(t.title, primaryArtist(t.artist)));
    if (local) {
      t.audio = local.file;
      t.duration = local.duration || t.duration;
    }
    if (!trackMap.has(t.id)) {
      tracks.push(t);
      trackMap.set(t.id, t);
    }
  }
}

/** An album from the online catalog (Deezer metadata); its songs resolve to audio on first play. */
export function registerOnlineAlbum(a: {
  id: string;
  title: string;
  artist: string;
  cover: string;
  year?: number | null;
  type?: string;
  tracks: Array<{ title: string; artist: string; album?: string | null; cover?: string | null; duration?: number }>;
  /** Songs already registered (e.g. YouTube Music tracks with their own audio). */
  trackIds?: string[];
}): Album {
  const trackIds = a.trackIds ?? a.tracks.map((t) => registerLazyTrack({ ...t, cover: t.cover || a.cover, albumId: a.id }).id);
  const album: Album = {
    id: a.id,
    title: a.title,
    artistId: artistIdForName(a.artist),
    artist: a.artist,
    cover: a.cover,
    year: a.year || 0,
    trackIds,
    accent: "#3a3a5c",
    type: a.type === "single" ? "Single" : a.type === "ep" ? "EP" : "Album",
  };
  const existing = albumMap.get(a.id);
  if (existing) Object.assign(existing, album);
  else {
    albums.push(album);
    albumMap.set(a.id, album);
  }
  return existing ?? album;
}
