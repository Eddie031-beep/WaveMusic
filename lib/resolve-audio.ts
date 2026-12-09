import type { Track } from "@/lib/types";
import { normKey } from "@/lib/art";

const CONFIGURED_ORIGIN = (process.env.NEXT_PUBLIC_WAVEMUSIC_API || "http://localhost:8787/v1").replace(/\/v1\/?$/, "");
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/**
 * Origin of the WaveMusic API (without /v1), used to build stream URLs.
 * "localhost" only means this computer: opened from a phone on the network (http://192.168.x.x:3000)
 * the music server is on the computer that served the page, so use that host instead.
 */
export const WAVEMUSIC_ORIGIN = (() => {
  if (typeof window === "undefined") return CONFIGURED_ORIGIN;
  try {
    const u = new URL(CONFIGURED_ORIGIN);
    if (LOOPBACK.test(u.hostname) && !LOOPBACK.test(window.location.hostname)) u.hostname = window.location.hostname;
    return u.origin;
  } catch {
    return CONFIGURED_ORIGIN;
  }
})();

/** Saved URLs may point at another host's "localhost" (e.g. a queue saved before): point them here. */
export function fixServerUrl(url: string) {
  if (!url || WAVEMUSIC_ORIGIN === CONFIGURED_ORIGIN) return url;
  return url.startsWith(CONFIGURED_ORIGIN) ? WAVEMUSIC_ORIGIN + url.slice(CONFIGURED_ORIGIN.length) : url;
}

type YtResult = {
  id: string;
  title: string;
  artist: string;
  duration: number;
  artworkURL: string | null;
  streamURL: string;
};

/**
 * The music server, called directly (CORS is open) instead of through the Next.js proxy:
 * an open tab keeps playing even if the Next dev server is stopped.
 */
export const API_DIRECT = `${WAVEMUSIC_ORIGIN}/v1`;

/** True when the music server answers. Used to explain playback errors. */
export async function musicServerOnline() {
  try {
    const r = await fetch(`${API_DIRECT}/yt/health`, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}

const MAP_KEY = "wavemusic:yt-map";
const pending = new Map<string, { job: Promise<boolean>; urgent: boolean }>();

// trackId -> stream path, remembered across sessions so the YouTube search runs only once per song.
// checked = picked with the length check (keep it even if no exact-length version exists)
// v = matcher version: v2 also requires the right artist or title (v1 trusted length alone).
let streamMap: Record<string, { path: string; duration: number; checked?: boolean; v?: number }> | null = null;
function getMap() {
  if (streamMap) return streamMap;
  try {
    streamMap = JSON.parse(localStorage.getItem(MAP_KEY) || "{}");
  } catch {
    streamMap = {};
  }
  return streamMap!;
}
function remember(trackId: string, path: string, duration: number, checked = true) {
  const map = getMap();
  map[trackId] = { path, duration, checked, v: 2 };
  try {
    localStorage.setItem(MAP_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/** YouTube video id behind a track, if it has been played/resolved before. */
export function youtubeIdOf(track: Track): string | null {
  const src = track.audio || getMap()[track.id]?.path || "";
  return /stream\?id=([\w-]{6,})/.exec(src)?.[1] ?? null;
}

/** True when a found song is clearly another version (clip, live show, edit) than the one we want. */
function wrongLength(track: Track, duration: number) {
  if (!track.duration || !duration) return false;
  return Math.abs(track.duration - duration) > Math.max(20, track.duration * 0.12);
}

function score(result: YtResult, track: Track) {
  const title = normKey(result.title);
  const artist = normKey(result.artist);
  const wantTitle = normKey(track.title.replace(/\(.*?\)|\[.*?\]/g, " "));
  const wantArtist = normKey(track.artist);
  let s = 0;
  if (wantTitle && title.includes(wantTitle)) s += 4;
  if (wantArtist && (artist.includes(wantArtist) || title.includes(wantArtist))) s += 3;
  if (track.duration && result.duration) {
    const diff = Math.abs(track.duration - result.duration);
    s += diff <= 5 ? 5 : diff <= 15 ? 3 : wrongLength(track, result.duration) ? -6 : 0;
  }
  if (/\b(live|en vivo|cover|karaoke|reaction|8d|slowed|sped up)\b/.test(title)) s -= 2;
  return s;
}

function apply(track: Track, path: string, duration: number) {
  track.audio = `${WAVEMUSIC_ORIGIN}${path}`;
  if (!track.duration && duration) track.duration = duration;
}

/**
 * Finds a playable stream for a track that has no local audio file.
 * Mutates the track in place (audio, and duration when unknown) so every view sees it.
 */
export function resolveTrackAudio(track: Track, urgent = true): Promise<boolean> {
  if (track.audio) return Promise.resolve(true);
  const known = getMap()[track.id];
  // Matches saved before the length check may be the wrong version, and v1 checked matches
  // could be another artist's song of the same length: find those again.
  const stale = known && ((known.checked && known.v !== 2) || (!known.checked && wrongLength(track, known.duration)));
  if (known && !stale) {
    apply(track, known.path, known.duration);
    return Promise.resolve(true);
  }
  const existing = pending.get(track.id);
  // A background prefetch may still be queued on the server: when the user now wants the song,
  // ask again as urgent (the server moves the queued job to the front and shares it).
  if (existing && (existing.urgent || !urgent)) return existing.job;

  const query = `${track.artist} ${track.title}`.trim();
  const attempt = () =>
    // Fast path: search + resolve in one server call; stream is ready when it returns.
    fetch(
      `${API_DIRECT}/yt/quick?q=${encodeURIComponent(query)}&t=${encodeURIComponent(track.title)}&a=${encodeURIComponent(track.artist)}` +
        (track.duration ? `&d=${Math.round(track.duration)}` : "") +
        (urgent ? "" : "&warm=1")
    )
      .then((response) => (response.ok ? response.json() : { track: null }))
      .then((data: { track?: YtResult | null }) => {
        const t = data.track;
        if (!t?.streamURL || wrongLength(track, t.duration)) return searchAndPick(track, query);
        remember(track.id, t.streamURL, t.duration);
        apply(track, t.streamURL, t.duration);
        warmedAt.set(track.audio, Date.now());
        return true;
      })
      .catch(() => searchAndPick(track, query));

  const job = attempt()
    .then(async (ok) => {
      if (ok || (await musicServerOnline())) return ok;
      // The music server is restarting: wait for it (up to ~45 s) instead of failing the song.
      for (let i = 0; i < 15; i++) {
        await new Promise((res) => setTimeout(res, 3000));
        if (await musicServerOnline()) return attempt();
      }
      return false;
    })
    .finally(() => {
      if (pending.get(track.id)?.job === job) pending.delete(track.id);
    });

  pending.set(track.id, { job, urgent });
  return job;
}

/** Slower fallback: full search, then pick the best match by title/artist/duration. */
function searchAndPick(track: Track, query: string): Promise<boolean> {
  return fetch(`${API_DIRECT}/yt/search?q=${encodeURIComponent(query)}`)
    .then((response) => (response.ok ? response.json() : { tracks: [] }))
    .then((data: { tracks?: YtResult[] }) => {
      const results = (data.tracks ?? []).filter((r) => r.streamURL);
      if (!results.length) return false;
      const best = results
        .map((r, i) => ({ r, s: score(r, track) - i * 0.1 }))
        .sort((a, b) => b.s - a.s)[0].r;
      remember(track.id, best.streamURL, best.duration);
      apply(track, best.streamURL, best.duration);
      return true;
    })
    .catch(() => false);
}

// ---- Prefetch ---------------------------------------------------------------
// Resolving a YouTube stream takes ~5 s the first time. Warming it ahead of time
// (next songs in the queue, cards under the mouse) makes play feel instant.

const WARM_TTL = 1000 * 60 * 60 * 3; // server keeps resolved URLs for 4 h
const warmedAt = new Map<string, number>();
const queue: Track[] = [];
let running = 0;

function isYoutubeStream(url: string) {
  return url.includes("/v1/yt/stream");
}

async function warmTrack(track: Track) {
  const ok = await resolveTrackAudio(track, false);
  if (!ok || !isYoutubeStream(track.audio)) return;
  const last = warmedAt.get(track.audio);
  if (last && Date.now() - last < WARM_TTL) return;
  warmedAt.set(track.audio, Date.now());
  // Asking for 2 bytes makes the server resolve and cache the stream URL (as background work).
  await fetch(`${track.audio}&warm=1`, { headers: { Range: "bytes=0-1" } })
    .then((r) => r.body?.cancel())
    .catch(() => warmedAt.delete(track.audio));
}

function pump() {
  while (running < 3 && queue.length) {
    const track = queue.shift()!;
    running++;
    warmTrack(track).finally(() => {
      running--;
      pump();
    });
  }
}

/** Queue tracks to be resolved in the background. `urgent` jumps the line (e.g. hover). */
export function prefetchTracks(tracks: (Track | null | undefined)[], urgent = false) {
  for (const track of tracks) {
    if (!track) continue;
    const needsWork = !track.audio || (isYoutubeStream(track.audio) && !warmedAt.has(track.audio));
    if (!needsWork || queue.includes(track)) continue;
    if (urgent) queue.unshift(track);
    else queue.push(track);
  }
  if (queue.length > 12) queue.length = 12;
  pump();
}
