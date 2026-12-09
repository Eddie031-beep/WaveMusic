// The user's library on the music server:
//  - which YouTube song each library track is (remembered on disk, so it's looked up only once);
//  - a background warmer that keeps every library song ready to play instantly;
//  - downloads: the original audio saved on disk, played from there (no network needed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolve, search, quick, ytdlp, isCached, forget, userBusy } from './yt.js';
import { musicSearch } from './ytmusic.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MATCH_FILE = path.join(HERE, '.match-cache.json');
const LIST_FILE = path.join(HERE, '.warm-list.json');
export const OFFLINE_DIR = path.join(HERE, 'media', 'offline');

const readJson = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
};
const timers = new Map();
/** Writes a JSON file at most every 2 s. */
function saveLater(file, get) {
  if (timers.has(file)) return;
  timers.set(file, setTimeout(() => {
    timers.delete(file);
    // Temp file + rename: a server killed mid-write never leaves a broken file.
    fs.writeFile(file + '.tmp', JSON.stringify(get()), (err) => {
      if (!err) fs.rename(file + '.tmp', file, () => {});
    });
  }, 2000));
}

// ---- Matching a library track to a YouTube song ------------------------------

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Best song result for the wanted title/artist/length, or null when none is close enough. */
export function bestMatch(list, { d = 0, t = '', a = '' }) {
  const wantT = norm(t.replace(/\(.*?\)|\[.*?\]/g, ' '));
  const wantA = norm(a.split(/,| y | & | feat/i)[0]);
  let best = null;
  list.forEach((r, i) => {
    const title = norm(r.title);
    const artist = norm(r.artist);
    let s = -i * 0.3; // keep YouTube Music's ranking as a tie-breaker
    const titleOk = wantT && (title.includes(wantT) || (title.length > 3 && wantT.includes(title)));
    const artistOk = wantA && (artist.includes(wantA) || title.includes(wantA));
    // Same length is not enough: another artist's song with a similar name is a different song.
    if ((wantT || wantA) && !titleOk && !artistOk) return;
    if (titleOk) s += 4;
    if (artistOk) s += 3;
    else if (wantA) s -= 2;
    if (d && r.duration) {
      const diff = Math.abs(d - r.duration);
      s += diff <= 5 ? 5 : diff <= 15 ? 3 : diff <= 30 ? 0 : -6;
    }
    if (/\b(live|en vivo|cover|karaoke|reaction|8d|slowed|sped up|nightcore)\b/.test(title) && !/\b(live|slowed|sped up)\b/.test(wantT)) s -= 3;
    if (!best || s > best.s) best = { r, s };
  });
  if (!best) return null;
  // With hints, demand a plausible match; without them, trust the top song result.
  if ((wantT || d) && best.s < 3) return null;
  return best.r;
}

// key -> the chosen song ({ id: 'yt:...', title, artist, duration, streamURL })
const matches = readJson(MATCH_FILE, {});
const matchKey = (q, { d = 0 } = {}) => `${norm(q)}|${Math.round(d) || 0}`;

/**
 * The YouTube song for a search (+ title/artist/length hints), resolved and ready to stream.
 * Remembered on disk: the next time it costs nothing (only the stream URL may need refreshing).
 */
export async function findSong(q, hints, urgent) {
  const key = matchKey(q, hints);
  const known = matches[key];
  if (known) {
    await resolve(known.id.replace(/^yt:/, ''), urgent);
    return known;
  }
  let track = null;
  // YouTube Music's song results are the studio versions; plain YouTube's first hit is often
  // a live show, a clip or a fan edit with a different length.
  try {
    const best = bestMatch(await musicSearch(q, 10), hints);
    if (best) track = best;
  } catch { /* fall back to plain YouTube */ }
  // Not on YouTube Music as a song (remixes, edits, small artists): plain YouTube videos,
  // with the same rules, never just the first hit.
  if (!track && (hints.t || hints.a)) {
    try {
      const best = bestMatch(await search(q), hints);
      if (best) track = { ...best, streamURL: '/v1/yt/stream?id=' + best.id.replace(/^yt:/, '') };
    } catch { /* last resort below */ }
  }
  if (track) await resolve(track.id.replace(/^yt:/, ''), urgent);
  else track = await quick(q, urgent);
  matches[key] = { id: track.id, title: track.title, artist: track.artist, duration: track.duration, streamURL: track.streamURL };
  saveLater(MATCH_FILE, () => matches);
  return matches[key];
}

// ---- Background warmer ---------------------------------------------------------
// Every library song (sent by the app: liked songs, playlists, saved albums) is matched once
// and its stream URL kept fresh, so a never-played song starts as fast as a played one.

/** key -> { q, t, a, d } */
const list = readJson(LIST_FILE, {});
const failed = new Set();
let running = false;

export function addToWarmList(items) {
  let added = 0;
  for (const it of items || []) {
    const q = String(it?.q || '').trim().slice(0, 200);
    if (!q) continue;
    const hints = { d: Number(it.d) || 0, t: String(it.t || '').slice(0, 200), a: String(it.a || '').slice(0, 200) };
    const key = matchKey(q, hints);
    if (!list[key]) { list[key] = { q, ...hints }; added++; }
  }
  if (added) saveLater(LIST_FILE, () => list);
  startWarmer();
  return added;
}

function isReady(key) {
  const m = matches[key];
  return Boolean(m && isCached(m.id.replace(/^yt:/, '')));
}

export function warmStatus() {
  const keys = Object.keys(list);
  return { total: keys.length, matched: keys.filter((k) => matches[k]).length, ready: keys.filter(isReady).length, failed: failed.size, running };
}

async function warmPass() {
  const keys = Object.keys(list).filter((k) => !isReady(k) && !failed.has(k));
  let i = 0;
  // One at a time: leaves the server free for the songs the user plays and their prefetch.
  const worker = async () => {
    while (i < keys.length) {
      // The user is playing/skipping right now: yt-dlp is CPU heavy, let their songs go first.
      while (userBusy()) await new Promise((r) => setTimeout(r, 1000));
      const key = keys[i++];
      const { q, ...hints } = list[key];
      // A URL about to expire is still "cached": drop it so it's resolved again now, in the background.
      const known = matches[key]?.id.replace(/^yt:/, '');
      if (known && !isCached(known)) forget(known);
      try { await findSong(q, hints, false); }
      catch { failed.add(key); }
    }
  };
  await worker();
}

function startWarmer() {
  if (running) return;
  running = true;
  (async () => {
    try {
      // Stream URLs last ~6 h: go over the list again every 20 min to refresh the ones expiring.
      for (;;) {
        await warmPass();
        failed.clear();
        await new Promise((r) => setTimeout(r, 20 * 60 * 1000));
      }
    } finally { running = false; }
  })();
}
if (Object.keys(list).length) setTimeout(startWarmer, 5000);

// ---- Downloads -------------------------------------------------------------------

fs.mkdirSync(OFFLINE_DIR, { recursive: true });
const downloading = new Map(); // id -> promise
const dlQueue = [];
let dlActive = 0;

/** Path of the downloaded audio of a video, or null. */
export function offlineFile(id) {
  for (const ext of ['webm', 'm4a', 'opus', 'mp4']) {
    const f = path.join(OFFLINE_DIR, `${id}.${ext}`);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

export function offlineIds() {
  try {
    return fs.readdirSync(OFFLINE_DIR).filter((f) => /^[\w-]{6,20}\.(webm|m4a|opus|mp4)$/.test(f)).map((f) => f.replace(/\.\w+$/, ''));
  } catch { return []; }
}

function pumpDownloads() {
  while (dlActive < 2 && dlQueue.length) {
    const { id, done } = dlQueue.shift();
    dlActive++;
    // The original audio stream, saved as is (no re-encoding: it sounds exactly the same).
    ytdlp([
      '-f', '251/250/141/140/bestaudio',
      '--no-playlist', '--no-mtime',
      '-o', path.join(OFFLINE_DIR, '%(id)s.%(ext)s'),
      'https://music.youtube.com/watch?v=' + id,
    ], { timeout: 180000 })
      .then(() => done(Boolean(offlineFile(id))), () => done(false))
      .finally(() => { dlActive--; pumpDownloads(); });
  }
}

export function download(id) {
  if (offlineFile(id)) return Promise.resolve(true);
  if (downloading.has(id)) return downloading.get(id);
  const job = new Promise((done) => { dlQueue.push({ id, done }); pumpDownloads(); })
    .finally(() => downloading.delete(id));
  downloading.set(id, job);
  return job;
}

export function downloadStatus() {
  return { ids: offlineIds(), pending: [...downloading.keys()] };
}

export function removeDownload(id) {
  const f = offlineFile(id);
  if (f) fs.unlinkSync(f);
}
