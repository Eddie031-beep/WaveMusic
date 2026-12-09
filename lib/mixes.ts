import type { Track } from "@/lib/types";
import type { PlayStats } from "@/lib/player-context";
import { trackMap } from "@/lib/data";
import { hue } from "@/lib/art";

/**
 * Mixes made for you, Home's "Creado para ti", "Tus mixes", stations and playlists of the day.
 * Each one has a page at /mix/<id>:
 *   daily-1..6      your liked songs, grouped by the artists you listen to most (changes daily)
 *   discover        songs you don't have from artists like yours (changes weekly)
 *   artist-<name>   an artist's radio (their top song and songs like it)
 *   q-<query>       a playlist for a mood or style, from YouTube Music
 */
export type Mix = {
  id: string;
  title: string;
  /** Text of the colored band on the cover ("Mix diario 1"). */
  label?: string;
  color: string;
  description: string;
  /** Cover photo (album or artist); text covers have none. */
  image?: string;
};

export const mixHref = (id: string) => `/mix/${encodeURIComponent(id)}`;
export const artistMixId = (name: string) => `artist-${name}`;
export const queryMixId = (q: string) => `q-${q}`;

const BAND_COLORS = ["#19e68c", "#2bd9fe", "#ffd400", "#ff4632", "#f573a0", "#d2f062", "#b49bc8", "#ff9e3d"];
export const bandColor = (seed: string) => BAND_COLORS[hue(seed) % BAND_COLORS.length];

/** Same order all day, different the next day. */
export function seededShuffle<T>(items: T[], salt = "", days = 1) {
  const d = new Date();
  let seed = Math.floor(d.getTime() / (86400000 * days));
  for (const ch of salt) seed = (seed * 31 + ch.charCodeAt(0)) & 0x7fffffff;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Liked songs (newest first). */
export function likedTracksOf(liked: Set<string>) {
  return Array.from(liked)
    .reverse()
    .map((id) => trackMap.get(id))
    .filter((t): t is Track => Boolean(t));
}

/** Artists you listen to most (plays count 5x), then by number of liked songs. */
export function topArtistsOf(likedTracks: Track[], plays: PlayStats) {
  const score = new Map<string, number>();
  for (const r of Object.values(plays)) score.set(r.artist, (score.get(r.artist) ?? 0) + r.count * 5);
  for (const t of likedTracks) score.set(t.artist, (score.get(t.artist) ?? 0) + 1);
  return Array.from(score.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
}

export type DailyMix = Mix & { ids: string[]; artists: string[] };

/**
 * Six daily mixes: the top 36 artists dealt round-robin into 6 groups (so each mix has a
 * different lead artist), each mix = those artists' liked songs, shuffled for today.
 */
export function dailyMixes(likedTracks: Track[], topArtists: string[]): DailyMix[] {
  const byArtist = new Map<string, Track[]>();
  for (const t of likedTracks) byArtist.set(t.artist, [...(byArtist.get(t.artist) ?? []), t]);
  const ranked = topArtists.filter((a) => byArtist.has(a)).slice(0, 36);
  const mixes: DailyMix[] = [];
  for (let k = 0; k < 6; k++) {
    const artists = ranked.filter((_, i) => i % 6 === k);
    if (!artists.length) break;
    const tracks = seededShuffle(artists.flatMap((a) => byArtist.get(a) ?? []), `daily${k}`);
    if (tracks.length < 3) continue;
    const lead = byArtist.get(artists[0])![0];
    const id = `daily-${mixes.length + 1}`;
    mixes.push({
      id,
      title: `Mix diario ${mixes.length + 1}`,
      label: `Mix diario ${mixes.length + 1}`,
      color: BAND_COLORS[(mixes.length * 3) % BAND_COLORS.length],
      description: `${artists.slice(0, 3).join(", ")} y más`,
      image: lead.cover,
      ids: tracks.slice(0, 50).map((t) => t.id),
      artists,
    });
  }
  return mixes;
}

/** Playlists of the day and instrumental ones: a mood or style searched on YouTube Music. */
export const FEATURED: { q: string; title: string; description: string }[] = [
  { q: "musica para dormir profundo", title: "Sueño Profundo", description: "Música ambiental para un sueño profundo." },
  { q: "piano para dormir", title: "Piano para Dormir", description: "Música serena de piano para dormir." },
  { q: "ruido blanco para dormir", title: "Ruido Blanco", description: "Ruido blanco para ayudarte a dormir." },
  { q: "sonido de lluvia para dormir", title: "Lluvia para Dormir", description: "Lluvia suave para desconectar." },
  { q: "musica ambiental noche estrellas", title: "Bajo las Estrellas", description: "Música ambiental para noches tranquilas." },
  { q: "musica para meditar", title: "Música para Meditar", description: "Respira profundamente y relaja tu mente." },
];
export const INSTRUMENTAL: { q: string; title: string; description: string }[] = [
  { q: "chill lofi hip hop", title: "Chill Lofi", description: "Ritmos lofi para relajarte." },
  { q: "lofi beats study", title: "Lofi Beats", description: "Beats tranquilos para concentrarte." },
  { q: "melodic focus instrumental", title: "Melodic Focus", description: "Melodías para mantener el foco." },
  { q: "musica clasica relajante", title: "Clásica Serena", description: "Las obras más tranquilas de la música clásica." },
  { q: "synthwave chill", title: "Synthwave Chill", description: "Sintetizadores retro para ir sin prisa." },
  { q: "musica clasica ligera", title: "Clásica Ligera", description: "Clásicos ligeros para cualquier momento." },
  { q: "soundtracks para estudiar", title: "Soundtracks para Estudiar", description: "Bandas sonoras épicas para estudiar." },
  { q: "jazz instrumental relajante", title: "Jazz Instrumental", description: "Jazz suave, sin voces." },
];

/** Public playlists (pl-<id>) found in search: title, author and cover, filled when loaded. */
export type PublicPlaylist = { id: string; title: string; owner: string; info?: string; description?: string; cover: string | null };
export const publicPlaylists = new Map<string, PublicPlaylist>();
export const publicPlaylistMixId = (id: string) => `pl-${id}`;

/** Title/description of a mix id that isn't a daily mix. */
export function describeMix(id: string): Mix {
  if (id.startsWith("pl-")) {
    const p = publicPlaylists.get(id.slice(3));
    return {
      id,
      title: p?.title || "Playlist",
      color: bandColor(id),
      description: p ? [p.description, p.owner ? `Creada por ${p.owner}` : "", p.info].filter(Boolean).join(" • ") : "",
      image: p?.cover ?? undefined,
    };
  }
  if (id === "discover") {
    return { id, title: "Descubrimiento semanal", color: "#ff4632", description: "Tu atajo a joyas ocultas, recomendaciones y canciones nuevas para ti. Se actualiza cada semana." };
  }
  if (id.startsWith("artist-")) {
    const name = id.slice(7);
    return { id, title: `Radio de ${name}`, label: name, color: bandColor(name), description: `Con ${name} y artistas parecidos.` };
  }
  if (id.startsWith("genre-")) {
    const name = id.slice(6);
    return { id, title: `Mix de ${name}`, label: `Mix de ${name}`, color: bandColor(name), description: `Lo mejor de ${name}, para ti.` };
  }
  const q = id.startsWith("q-") ? id.slice(2) : id;
  const known = [...FEATURED, ...INSTRUMENTAL].find((f) => f.q === q);
  return { id, title: known?.title ?? q.replace(/^\w/, (c) => c.toUpperCase()), color: bandColor(q), description: known?.description ?? "" };
}
