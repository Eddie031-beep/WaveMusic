import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const cache = new Map();
const searchCache = new Map();
const TTL = 1000 * 60 * 60 * 4;

// ---- yt-dlp scheduler ---------------------------------------------------------
// Background work (prefetch of the next songs, videos, searches) uses at most SEM slots.
// The song the user just asked for is "urgent": it jumps the line and has extra slots,
// so it never waits behind prefetches (that wait was the multi-second delay on skip).
const SEM = 3;
const SEM_URGENT = 5;
let active = 0;
const waiting = []; // { go, urgent, key }, urgent ones first

function enqueue(item) {
  if (!item.urgent) return waiting.push(item);
  const i = waiting.findIndex(w => !w.urgent);
  i < 0 ? waiting.push(item) : waiting.splice(i, 0, item);
}
function pump() {
  while (waiting.length && active < (waiting[0].urgent ? SEM_URGENT : SEM)) waiting.shift().go();
}
const acquire = (urgent, key) => new Promise(res => {
  const go = () => { active++; res(); };
  if (active < (urgent ? SEM_URGENT : SEM)) go();
  else enqueue({ go, urgent, key });
});
const release = () => { active--; pump(); };
/** A queued background job is now wanted by the user: move it to the front. */
function promote(key) {
  const i = waiting.findIndex(w => w.key === key);
  if (i < 0) return;
  const [w] = waiting.splice(i, 1);
  w.urgent = true;
  enqueue(w);
  pump();
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
  'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

let lastUrgent = 0;
let urgentRunning = 0;
/** True while the user is waiting for songs (or did in the last few seconds): background work waits. */
export const userBusy = () => urgentRunning > 0 || Date.now() - lastUrgent < 8000;

export async function ytdlp(args, { timeout = 25000, urgent = false, key } = {}) {
  if (urgent) {
    lastUrgent = Date.now();
    urgentRunning++;
  }
  try {
    return await ytdlpRun(args, { timeout, urgent, key });
  } finally {
    if (urgent) {
      urgentRunning--;
      lastUrgent = Date.now();
    }
  }
}

async function ytdlpRun(args, { timeout, urgent, key }) {
  await acquire(urgent, key);
  try {
    const { stdout } = await run('yt-dlp', ['--no-warnings', ...args],
      { timeout, maxBuffer: 32 * 1024 * 1024 });
    return stdout;
  } finally { release(); }
}

// ---- Stream URLs saved on disk ------------------------------------------------
// The server restarts often; without this every song is "cold" (~3-4 s) again after it.
const CACHE_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '.stream-cache.json');
/** YouTube links say when they expire (?expire=unix seconds); stop using them 30 min before. */
function expiryOf(url) {
  const e = Number(/[?&]expire=(\d+)/.exec(url)?.[1]);
  return e ? Math.min(e * 1000 - 30 * 60 * 1000, Date.now() + 1000 * 60 * 60 * 6) : Date.now() + TTL;
}
try {
  const saved = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  // Keys are "<id>|<quality>"; older files used the bare id (= the "auto" quality).
  for (const [id, v] of Object.entries(saved)) if (v?.url && v.exp > Date.now()) cache.set(id.includes('|') ? id : `${id}|auto`, v);
} catch { /* first run */ }
let saveTimer = null;
function saveCache() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const now = Date.now();
    const out = {};
    for (const [id, v] of cache) if (v.exp > now) out[id] = v;
    // Write a temp file, then rename: a server killed mid-write must not leave a broken
    // file (it would be discarded on start and every song would be cold again).
    fs.writeFile(CACHE_FILE + '.tmp', JSON.stringify(out), (err) => {
      if (!err) fs.rename(CACHE_FILE + '.tmp', CACHE_FILE, () => {});
    });
  }, 2000);
}
/** @param {AudioQuality} [quality] */
function remember(id, url, quality = 'auto') {
  cache.set(`${id}|${quality}`, { url, exp: expiryOf(url) });
  saveCache();
}

const clean = (entries, skip) => entries
  .filter(e => e && e.id && e.id !== skip)
  .filter(e => e.ie_key === 'Youtube' || e.url?.includes('watch?v='))
  .filter(e => !e.duration || (e.duration > 45 && e.duration < 900))
  .map(e => ({
    id: 'yt:' + e.id,
    title: (e.title || '').slice(0, 120),
    artist: (e.channel || e.uploader || 'YouTube')
      .replace(/ - Topic$/, '').slice(0, 80),
    album: null,
    genre: 'En línea',
    duration: e.duration || 0,
    license: 'YouTube',
    attributionURL: 'https://music.youtube.com/watch?v=' + e.id,
    // Medium thumbnail (320x180, no letterbox): ~15 KB instead of ~100 KB for hq720.
    artworkURL: 'https://i.ytimg.com/vi/' + e.id + '/mqdefault.jpg',
    streamURL: '/v1/yt/stream?id=' + e.id
  }));

// Audio quality formats (YouTube Music doesn't offer FLAC; highest is 256kbps AAC = format 141)
const AUDIO_QUALITIES = {
  high: '141/251',      // 256kbps AAC / 160kbps Opus (best available)
  medium: '251/140',    // 160kbps Opus / 128kbps AAC
  low: '250/249',       // 70kbps Opus / 50kbps Opus
  auto: '141/251/140/250/249/bestaudio', // let yt-dlp pick best available
};

/** @typedef {keyof typeof AUDIO_QUALITIES} AudioQuality */

const resolving = new Map();

// Concurrent requests for the same id+quality share one yt-dlp call.
// urgent = the user is waiting for this song right now (see the scheduler above).
/** @param {AudioQuality} [quality] */
export function resolve(id, urgent = false, quality = 'auto') {
  const key = `${id}|${quality}`;
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return Promise.resolve(hit.url);
  if (resolving.has(key)) {
    if (urgent) promote('a:' + key);
    return resolving.get(key);
  }
  const job = resolveUncached(id, urgent, quality).finally(() => resolving.delete(key));
  resolving.set(key, job);
  return job;
}

/** True when the stream URL of a video is cached and still valid for a while (>45 min). */
/** @param {AudioQuality} [quality] */
export function isCached(id, quality = 'auto') {
  const hit = cache.get(`${id}|${quality}`);
  return Boolean(hit && hit.exp > Date.now() + 45 * 60 * 1000);
}

/** Drops a cached stream URL (expired or rejected by YouTube). */
/** @param {AudioQuality} [quality] without it, every quality of this id */
export function forget(id, quality) {
  if (quality) {
    cache.delete(`${id}|${quality}`);
  } else {
    // Delete all qualities for this id
    for (const k of cache.keys()) {
      if (k.startsWith(`${id}|`)) cache.delete(k);
    }
  }
  saveCache();
}

/** Resolve in the background so the stream is ready when the user hits play. */
/** @param {AudioQuality} [quality] */
export function warm(id, quality = 'auto') {
  resolve(id, false, quality).catch(() => {});
}

/** @param {AudioQuality} quality */
async function resolveUncached(id, urgent, quality) {
  const format = AUDIO_QUALITIES[quality];
  const args = [
    '-f', format, '-g',
    '--add-header', 'user-agent:' + UA,
    'https://music.youtube.com/watch?v=' + id
  ];
  let out;
  try {
    // A normal resolve takes ~3 s; one that hangs is retried instead of waited on for 25 s.
    out = await ytdlp(args, { timeout: urgent ? 12000 : 25000, urgent, key: 'a:' + id });
  } catch (e) {
    if (!urgent) throw e;
    out = await ytdlp(args, { timeout: 25000, urgent, key: 'a:' + id });
  }
  const url = out.trim().split(/\r?\n/)[0];
  if (!url.startsWith('http')) throw new Error('sin url');
  remember(id, url, quality);
  return url;
}

// Video only (no sound: the audio player provides it), best quality up to `height`.
// Browsers play H.264/VP9/AV1; YouTube serves every resolution as a separate video-only stream.
const videoCache = new Map();
const videoResolving = new Map();
export function resolveVideo(id, height) {
  const key = id + "|" + height;
  const hit = videoCache.get(key);
  if (hit && hit.exp > Date.now()) return Promise.resolve(hit);
  if (videoResolving.has(key)) return videoResolving.get(key);
  const job = ytdlp([
    "-f", `bv*[height<=${height}][ext=mp4]/bv*[height<=${height}]/b[height<=${height}]`,
    "--print", "%(height)s %(ext)s %(url)s",
    "--add-header", "user-agent:" + UA,
    "https://www.youtube.com/watch?v=" + id,
  ]).then((out) => {
    const [h, ext, url] = out.trim().split(/\r?\n/)[0].split(" ");
    if (!url?.startsWith("http")) throw new Error("sin url");
    const v = { url, height: Number(h) || null, type: ext === "webm" ? "video/webm" : "video/mp4", exp: Date.now() + TTL };
    videoCache.set(key, v);
    return v;
  }).finally(() => videoResolving.delete(key));
  videoResolving.set(key, job);
  return job;
}
export function forgetVideo(id, height) {
  videoCache.delete(id + "|" + height);
}

const quickCache = new Map();

/**
 * Search + resolve in ONE yt-dlp call (~half the time of search then resolve).
 * Returns the top hit and caches its stream URL, so /v1/yt/stream answers instantly.
 */
/** @param {AudioQuality} [quality] */
export async function quick(q, urgent = false, quality = 'auto') {
  const key = `${q.toLowerCase().trim()}|${quality}`;
  const hit = quickCache.get(key);
  const cacheKey = hit?.id?.replace(/^yt:/, '');
  if (hit && cacheKey && cache.get(`${cacheKey}|${quality}`)?.exp > Date.now()) return hit;

  const format = AUDIO_QUALITIES[quality];
  const out = await ytdlp([
    '-f', format,
    '-O', '%(id)s', '-O', '%(duration)s', '-O', '%(title)s', '-O', '%(channel)s', '-O', 'urls',
    '--add-header', 'user-agent:' + UA,
    'ytsearch1:' + q
  ], { urgent });
  const [id, duration, title, channel, url] = out.trim().split(/\r?\n/);
  if (!id || !url?.startsWith('http')) throw new Error('sin resultado');
  remember(id, url, quality);
  const result = {
    id: 'yt:' + id,
    title: title || '',
    artist: (channel || 'YouTube').replace(/ - Topic$/, ''),
    duration: Number(duration) || 0,
    streamURL: `/v1/yt/stream?id=${id}&quality=${quality}`
  };
  quickCache.set(key, result);
  return result;
}

export async function search(q) {
  const key = q.toLowerCase().trim();
  const hit = searchCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.tracks;

  const out = await ytdlp(['--flat-playlist', '-J', 'ytsearch12:' + key]);
  const tracks = clean(JSON.parse(out).entries || []);
  searchCache.set(key, { tracks, exp: Date.now() + 1000 * 60 * 10 });
  return tracks;
}

export async function radio(id) {
  const out = await ytdlp([
    '--flat-playlist', '-J', '--playlist-end', '15',
    'https://music.youtube.com/watch?v=' + id + '&list=RDAMVM' + id
  ]);
  return clean(JSON.parse(out).entries || [], id);
}

export async function charts() {
  const hit = searchCache.get('__charts');
  if (hit && hit.exp > Date.now()) return hit.tracks;

  const seed = ['exitos 2026', 'hits latin 2026', 'top pop 2026'];
  const all = [];
  for (const s of seed) {
    try { all.push(...(await search(s)).slice(0, 8)); } catch {}
  }
  const seen = new Set();
  const tracks = all.filter(t => !seen.has(t.id) && seen.add(t.id)).slice(0, 24);
  searchCache.set('__charts', { tracks, exp: Date.now() + 1000 * 60 * 60 });
  return tracks;
}