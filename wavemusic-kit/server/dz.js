// Music metadata from Deezer's public API (no key needed): genres, charts, albums, artists and
// "related artists". Only metadata: the songs still play through YouTube (see yt-routes.js).
//   GET /v1/dz/genres               genres with pictures (Explore page)
//   GET /v1/dz/genre/:id            charts + new releases of a genre (0 = all)
//   GET /v1/dz/album/:id            an album with its tracks
//   GET /v1/dz/artist?name=         artist info: picture, fans, genres, bio, top songs, albums, related
//   GET /v1/dz/taste?artists=a|b|c  your genres and recommended artists from the artists you listen to
//   POST /v1/dz/artist-genres {artists:[...]}  main genres of many artists (style chips of "Tus me gusta")

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.deezer.com';
const TTL = 6 * 60 * 60 * 1000;
const cache = new Map(); // path -> { at, data }
const inflight = new Map();

// Deezer allows ~50 requests per 5 s. Space them out instead of failing when a page asks for many.
const WINDOW = 5000;
const MAX_PER_WINDOW = 40;
const sent = [];
async function slot() {
  for (;;) {
    const now = Date.now();
    while (sent.length && now - sent[0] > WINDOW) sent.shift();
    if (sent.length < MAX_PER_WINDOW) {
      sent.push(now);
      return;
    }
    await new Promise((r) => setTimeout(r, WINDOW - (now - sent[0]) + 20));
  }
}

async function fetchDz(path) {
  for (let attempt = 0; ; attempt++) {
    await slot();
    const r = await fetch(API + path, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      if (attempt < 2 && (r.status === 429 || r.status >= 500)) continue;
      throw new Error('deezer ' + r.status);
    }
    const data = await r.json();
    if (data?.error) {
      if (data.error.code === 4 && attempt < 3) {
        await new Promise((res) => setTimeout(res, 1500 * (attempt + 1))); // quota: wait and retry
        continue;
      }
      throw new Error('deezer ' + (data.error.message || 'error'));
    }
    return data;
  }
}

async function dz(path) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  if (inflight.has(path)) return inflight.get(path);
  const p = (async () => {
    try {
      const data = await fetchDz(path);
      cache.set(path, { at: Date.now(), data });
      if (cache.size > 3000) cache.delete(cache.keys().next().value);
      return data;
    } catch (e) {
      if (hit) return hit.data; // stale beats nothing
      throw e;
    } finally {
      inflight.delete(path);
    }
  })();
  inflight.set(path, p);
  return p;
}

const track = (t, album) => ({
  title: t.title_short || t.title,
  artist: t.artist?.name || album?.artist || '',
  album: t.album?.title || album?.title || null,
  cover: t.album?.cover_xl || t.album?.cover_big || album?.cover || null,
  duration: t.duration || 0,
});
const album = (a) => ({
  id: a.id,
  title: a.title,
  artist: a.artist?.name || '',
  cover: a.cover_xl || a.cover_big || a.cover_medium,
  year: a.release_date ? Number(a.release_date.slice(0, 4)) : null,
  type: a.record_type || 'album',
});
const artist = (a) => ({ id: a.id, name: a.name, picture: a.picture_xl || a.picture_big, fans: a.nb_fan || 0 });

let genreNames = null;
async function genres() {
  if (genreNames) return genreNames;
  const list = (await dz('/genre')).data.filter((g) => g.id !== 0);
  genreNames = new Map(list.map((g) => [g.id, g]));
  return genreNames;
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function findArtist(name) {
  const res = await dz(`/search/artist?q=${encodeURIComponent(name)}&limit=5`);
  const list = res.data || [];
  return list.find((a) => norm(a.name) === norm(name)) || list[0] || null;
}

// An artist's genres hardly change: kept on disk for 30 days.
const GENRE_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '.artist-genres.json');
const GENRE_TTL = 30 * 24 * 60 * 60 * 1000;
let artistGenreCache = {};
try {
  artistGenreCache = JSON.parse(fs.readFileSync(GENRE_FILE, 'utf8'));
} catch {
  /* first run */
}
let genreSaveTimer = null;
function saveArtistGenres() {
  clearTimeout(genreSaveTimer);
  genreSaveTimer = setTimeout(() => {
    fs.writeFile(GENRE_FILE + '.tmp', JSON.stringify(artistGenreCache), (err) => {
      if (!err) fs.rename(GENRE_FILE + '.tmp', GENRE_FILE, () => {});
    });
  }, 2000);
}

/** Most common genre ids of an artist's albums. */
async function artistGenres(id) {
  const albums = (await dz(`/artist/${id}/albums?limit=25`)).data || [];
  const count = new Map();
  for (const a of albums) if (a.genre_id > 0) count.set(a.genre_id, (count.get(a.genre_id) || 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
}

/** Newest albums and singles of the given artists (charts' artists = what's hot right now). */
async function latestReleases(list) {
  const ids = [...new Map(list.map((a) => [a.id, a])).values()].slice(0, 14);
  const per = await Promise.all(ids.map((a) =>
    dz(`/artist/${a.id}/albums?limit=6`).then((r) => (r.data || []).map((x) => ({ ...album(x), artist: a.name, date: x.release_date || '' }))).catch(() => [])));
  const seen = new Set();
  return per
    .flat()
    .sort((x, y) => (y.date > x.date ? 1 : y.date < x.date ? -1 : 0))
    .filter((a) => {
      const k = `${a.title}|${a.artist}`.toLowerCase();
      return a.cover && !seen.has(k) && seen.add(k);
    })
    .slice(0, 24)
    .map(({ date, ...a }) => a);
}

async function wikiBio(name) {
  for (const lang of ['es', 'en']) {
    try {
      const r = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.replace(/ /g, '_'))}`, {
        headers: { 'user-agent': 'WaveMusic/1.0 (personal music player)' },
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) continue;
      const d = await r.json();
      // Only keep pages about musicians, not a city or a film that shares the name.
      if (d.type === 'standard' && d.extract && /(cantante|músic|rapero|banda|grupo|compositor|singer|rapper|band|musician|DJ|productor|producer)/i.test(d.extract))
        return { text: d.extract, url: d.content_urls?.desktop?.page || null };
    } catch {
      /* try the next language */
    }
  }
  return null;
}
const bioCache = new Map();

const wrap = (fn) => async (req, res) => {
  try {
    res.set('cache-control', 'public, max-age=1800');
    res.json(await fn(req));
  } catch (e) {
    res.status(502).json({ error: String(e?.message || e) });
  }
};

export function mountDz(app) {
  app.get('/v1/dz/genres', wrap(async () => ({
    genres: [...(await genres()).values()].map((g) => ({ id: g.id, name: g.name, picture: g.picture_xl || g.picture_big })),
  })));

  // Artwork for the "Explorar todo" cards: the first album cover found for each query.
  // ?q=salsa|musica para dormir|...
  app.get('/v1/dz/covers', wrap(async (req) => {
    const qs = String(req.query.q || '').split('|').map((s) => s.trim()).filter(Boolean).slice(0, 80);
    const covers = {};
    await Promise.all(qs.map(async (q) => {
      try {
        const r = await dz(`/search/album?q=${encodeURIComponent(q)}&limit=3`);
        const a = (r.data || []).find((x) => x.cover_xl || x.cover_big);
        if (a) covers[q] = a.cover_xl || a.cover_big;
      } catch { /* leave this card without a picture */ }
    }));
    return { covers };
  }));

  app.get('/v1/dz/genre/:id', wrap(async (req) => {
    const id = Number(req.params.id) || 0;
    const [charts, releases] = await Promise.all([
      dz(`/chart/${id}?limit=40`),
      dz(`/editorial/${id}/releases?limit=24`).catch(() => ({ data: [] })),
    ]);
    const g = id ? (await genres()).get(id) : null;
    const chartTracks = charts.tracks?.data || [];
    // The artist chart ignores the genre; the song chart doesn't. For a genre, use the songs' artists.
    const fromTracks = [...new Map(chartTracks.filter((t) => t.artist?.id).map((t) => [t.artist.id, t.artist])).values()];
    const chartArtists = id ? fromTracks : charts.artists?.data || fromTracks;

    // Album and release charts come back empty in many regions: build them from the songs.
    let albums = (charts.albums?.data || []).map(album);
    if (albums.length < 6) {
      const seen = new Set(albums.map((a) => a.id));
      for (const t of chartTracks) {
        if (!t.album?.id || seen.has(t.album.id)) continue;
        seen.add(t.album.id);
        albums.push({ id: t.album.id, title: t.album.title, artist: t.artist?.name || '', cover: t.album.cover_xl || t.album.cover_big, year: null, type: t.album.type || 'album' });
      }
    }
    let rel = (releases.data || []).map(album);
    if (rel.length < 6) rel = await latestReleases(chartArtists);

    return {
      id,
      name: g?.name || 'Listas de éxitos',
      picture: g ? g.picture_xl || g.picture_big : null,
      tracks: chartTracks.map((t) => track(t)),
      albums: albums.slice(0, 24),
      releases: rel,
      artists: chartArtists.map(artist),
    };
  }));

  app.get('/v1/dz/album/:id', wrap(async (req) => {
    const a = await dz(`/album/${Number(req.params.id)}`);
    const info = album(a);
    return { ...info, genres: (a.genres?.data || []).map((g) => g.name), tracks: (a.tracks?.data || []).map((t) => track(t, info)) };
  }));

  app.get('/v1/dz/artist', wrap(async (req) => {
    const name = String(req.query.name || '').trim();
    if (!name) throw new Error('name requerido');
    const a = await findArtist(name);
    if (!a) return { artist: null };
    const [full, top, albums, related, genreIds] = await Promise.all([
      dz(`/artist/${a.id}`),
      dz(`/artist/${a.id}/top?limit=10`).catch(() => ({ data: [] })),
      dz(`/artist/${a.id}/albums?limit=25`).catch(() => ({ data: [] })),
      dz(`/artist/${a.id}/related?limit=12`).catch(() => ({ data: [] })),
      artistGenres(a.id).catch(() => []),
    ]);
    if (!bioCache.has(a.name)) bioCache.set(a.name, await wikiBio(a.name));
    const names = await genres();
    return {
      artist: {
        ...artist(full),
        albumsCount: full.nb_album || 0,
        genres: genreIds.slice(0, 3).map((g) => names.get(g)?.name).filter(Boolean),
        bio: bioCache.get(a.name),
        top: (top.data || []).map((t) => track(t)),
        albums: (albums.data || []).map((x) => ({ ...album(x), artist: a.name })),
        related: (related.data || []).map(artist),
      },
    };
  }));

  app.post('/v1/dz/artist-genres', wrap(async (req) => {
    const wanted = [...new Set((Array.isArray(req.body?.artists) ? req.body.artists : [])
      .map((s) => String(s || '').trim().slice(0, 120)).filter(Boolean))].slice(0, 80);
    const names = await genres();
    const out = {};
    await Promise.all(wanted.map(async (name) => {
      const key = name.toLowerCase();
      const known = artistGenreCache[key];
      if (known && Date.now() - known.at < GENRE_TTL) return (out[name] = known.g);
      try {
        const a = await findArtist(name);
        const ids = a ? await artistGenres(a.id) : [];
        const g = ids.slice(0, 2).map((id) => names.get(id)?.name).filter(Boolean);
        artistGenreCache[key] = { g, at: Date.now() };
        out[name] = g;
      } catch {
        out[name] = known?.g ?? []; // try again next time
      }
    }));
    saveArtistGenres();
    return { genres: out };
  }));

  app.get('/v1/dz/taste', wrap(async (req) => {
    const wanted = String(req.query.artists || '').split('|').map((s) => s.trim()).filter(Boolean).slice(0, 8);
    const found = (await Promise.all(wanted.map((n) => findArtist(n).catch(() => null)))).filter(Boolean);
    const mine = new Set(found.map((a) => a.id));
    const names = await genres();

    const genreScore = new Map(); // genre id -> { score, because: Set }
    const relatedScore = new Map(); // artist id -> { a, score, because }
    await Promise.all(found.map(async (a, i) => {
      const weight = found.length - i; // the artists you listen to most count more
      const [gs, rel] = await Promise.all([
        artistGenres(a.id).catch(() => []),
        dz(`/artist/${a.id}/related?limit=10`).then((r) => r.data || []).catch(() => []),
      ]);
      gs.slice(0, 2).forEach((g, j) => {
        const e = genreScore.get(g) || { score: 0, because: new Set() };
        e.score += weight / (j + 1);
        e.because.add(a.name);
        genreScore.set(g, e);
      });
      rel.forEach((r, j) => {
        if (mine.has(r.id)) return;
        const e = relatedScore.get(r.id) || { a: r, score: 0, because: a.name };
        e.score += weight * (1 - j / 12);
        relatedScore.set(r.id, e);
      });
    }));

    const related = [...relatedScore.values()].sort((x, y) => y.score - x.score).slice(0, 16);
    // A couple of top songs from each recommended artist.
    const tops = await Promise.all(related.slice(0, 10).map((r) =>
      dz(`/artist/${r.a.id}/top?limit=3`).then((t) => (t.data || []).slice(0, 2).map((x) => track(x))).catch(() => [])));
    const tracks = [];
    for (let k = 0; k < 2; k++) for (const list of tops) if (list[k]) tracks.push(list[k]);

    return {
      genres: [...genreScore.entries()]
        .sort((x, y) => y[1].score - x[1].score)
        .filter(([g]) => names.has(g))
        .slice(0, 4)
        .map(([g, e]) => ({ id: g, name: names.get(g).name, picture: names.get(g).picture_xl, because: [...e.because].slice(0, 3) })),
      related: related.map((r) => ({ ...artist(r.a), because: r.because })),
      tracks,
    };
  }));
}
