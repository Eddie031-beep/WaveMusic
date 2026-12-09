// Artist and album pages from YouTube Music: real monthly listeners, play counts per song,
// and the complete, up-to-date discography (newest releases first).
// Mounted under /v1/dz/yt/* so the app caches them like the other discovery answers.

const CLIENT = { clientName: 'WEB_REMIX', clientVersion: '1.20241211.01.00', hl: 'es', gl: 'US' };
const ARTISTS_FILTER = 'EgWKAQIgAWoMEA4QChADEAQQCRAF';
const TTL = 6 * 60 * 60 * 1000;
const cache = new Map();

async function call(path, body) {
  const key = path + JSON.stringify(body);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const res = await fetch(`https://music.youtube.com/youtubei/v1/${path}?prettyPrint=false`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://music.youtube.com' },
    body: JSON.stringify({ context: { client: CLIENT }, ...body }),
  });
  if (!res.ok) throw new Error('youtube music ' + res.status);
  const data = await res.json();
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  return data;
}

const runs = (t) => (t?.runs || []).map((r) => r.text).join('');
const flex = (r, i) => r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text;
const fixed = (r, i) => runs(r.fixedColumns?.[i]?.musicResponsiveListItemFixedColumnRenderer?.text);
const thumb = (thumbs, size = 544) => {
  const url = thumbs?.at(-1)?.url;
  return url ? url.replace(/=w\d+-h\d+.*$/, `=w${size}-h${size}-l90-rj`) : null;
};
const browseIdOf = (run) => run?.navigationEndpoint?.browseEndpoint?.browseId || null;
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const seconds = (s) => String(s || '').split(':').map(Number).reduce((a, n) => (Number.isNaN(n) ? a : a * 60 + n), 0);
// "102 M reproducciones" -> "102 M"
const playsOf = (s) => (/reproducci|plays|views|vistas/i.test(s) ? s.replace(/\s*(reproducciones|reproducción|plays|views|vistas)\s*$/i, '').trim() : null);

function collect(node, key, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node[key]) out.push(node[key]);
  for (const v of Object.values(node)) collect(v, key, out);
  return out;
}

/** A song row from an artist's song list or an album tracklist. */
function song(r, fallback = {}) {
  const videoId = r.playlistItemData?.videoId || r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
  if (!videoId) return null;
  const cols = (r.flexColumns || []).map((_, i) => flex(r, i));
  let plays = null, album = fallback.album || null, albumId = fallback.albumId || null;
  for (const c of cols.slice(1)) {
    const t = runs(c);
    const p = playsOf(t);
    if (p) plays = p;
    const albumRun = (c?.runs || []).find((x) => browseIdOf(x)?.startsWith('MPRE'));
    if (albumRun) { album = albumRun.text; albumId = browseIdOf(albumRun); }
  }
  const artistRuns = (cols[1]?.runs || []).filter((x) => x.text.trim() && x.text !== ' • ');
  const artist = runs(cols[1]).split(' • ')[0] || fallback.artist || '';
  return {
    videoId,
    title: runs(cols[0]),
    artist: playsOf(artist) ? fallback.artist || '' : artist,
    artistIds: artistRuns.map(browseIdOf).filter((b) => b?.startsWith('UC')),
    album,
    albumId,
    plays,
    duration: seconds(fixed(r, 0)),
    cover: thumb(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 226) || fallback.cover || null,
  };
}

function card(r) {
  const id = browseIdOf(r) || r.navigationEndpoint?.browseEndpoint?.browseId;
  const sub = runs(r.subtitle);
  const year = Number((sub.match(/\b(19|20)\d{2}\b/) || [])[0]) || null;
  return {
    id,
    title: runs(r.title),
    subtitle: sub,
    year,
    type: /single/i.test(sub) ? 'single' : /\bEP\b/.test(sub) ? 'ep' : 'album',
    cover: thumb(r.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails),
  };
}

const SONGS_FILTER = 'EgWKAQIIAWoMEA4QChADEAQQCRAF';
const ALBUMS_FILTER = 'EgWKAQIYAWoMEA4QChADEAQQCRAF';
const COMMUNITY_FILTER = 'EgeKAQQoAEABagwQDhAKEAMQBBAJEAU=';
const FEATURED_FILTER = 'EgeKAQQoADgBagwQDhAKEAMQBBAJEAU=';
const PLAYLISTS_FILTER = 'EgWKAQIQAWoMEA4QChADEAQQCRAF';
const PODCASTS_FILTER = 'EgWKAQJQAWoQEAoQAxAFEAQQCRAVEBAQEQ==';

const ANIME_KEYWORDS = ['anime', 'opening', 'ending', 'op ', 'ed ', 'ost', 'soundtrack', 'tema', 'cancion de anime', 'canciones de anime'];
const GENRE_KEYWORDS = ['rock', 'pop', 'jazz', 'metal', 'classical', 'hip hop', 'rap', 'electronic', 'ambient', 'lofi', 'chill', 'indie', 'folk', 'country', 'blues', 'reggae', 'salsa', 'bachata', 'cumbia', 'corridos', 'kpop', 'jpop', 'gaming', 'videojuegos', 'videojuego'];

function isAnimeOrGenreQuery(q) {
  const nq = q.toLowerCase();
  return ANIME_KEYWORDS.some(k => nq.includes(k)) || GENRE_KEYWORDS.some(k => nq.includes(k));
}
const exact = (a, b) => String(a || '').toLowerCase().replace(/\s+/g, ' ').trim() === String(b || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Artist channels credited on song results whose name is the one we want, most credited first. */
async function artistFromSongs(query, name) {
  const res = await call('search', { query, params: SONGS_FILTER });
  const counts = new Map();
  for (const r of collect(res, 'musicResponsiveListItemRenderer')) {
    for (const run of flex(r, 1)?.runs || []) {
      const id = browseIdOf(run);
      if (!id?.startsWith('UC') || norm(run.text) !== norm(name)) continue;
      // "DJ EXE" must not become "DJ.Exe": exact spelling counts double
      counts.set(id, (counts.get(id) || 0) + (exact(run.text, name) ? 2 : 1));
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

/**
 * The right channel for an artist name. A song we know is theirs is the strongest hint
 * (there are many "F600" or "DJ EXE"); otherwise the artist credited on most songs,
 * then an exact name in the artist results. Never just the first result.
 */
/** "778 K suscriptores" -> 778000 */
function count(text) {
  const m = /([\d.,]+)\s*(K|M|mil)?\s*(suscriptores|subscribers|usuarios)/i.exec(text || '');
  if (!m) return 0;
  const n = Number(m[1].replace(/\./g, '').replace(',', '.'));
  return n * ({ k: 1e3, mil: 1e3, m: 1e6 }[String(m[2] || '').toLowerCase()] || 1);
}

async function findArtistId(name, song) {
  if (song) {
    const id = await artistFromSongs(`${name} ${song}`, name).catch(() => null);
    if (id) return id;
  }
  const fromSongs = await artistFromSongs(name, name).catch(() => null);
  if (fromSongs) return fromSongs;
  const res = await call('search', { query: name, params: ARTISTS_FILTER });
  const want = norm(name);
  const list = collect(res, 'musicResponsiveListItemRenderer')
    .map((r) => ({ id: r.navigationEndpoint?.browseEndpoint?.browseId, name: runs(flex(r, 0)), subs: count(runs(flex(r, 1))) }))
    .filter((a) => a.id?.startsWith('UC'));
  const same = list.filter((a) => norm(a.name) === want).sort((a, b) => b.subs - a.subs);
  if (same.length) return (same.find((a) => exact(a.name, name) && a.subs >= same[0].subs / 10) || same[0]).id;
  // "tosite sigure" -> "Ling tosite sigure" (shortest name that contains it)
  // the real one is the big channel, not a fan or topic copy
  const containing = list.filter((a) => norm(a.name).includes(want)).sort((a, b) => b.subs - a.subs);
  return containing[0]?.id || null;
}

/** Artist channels named exactly like `name` (same spelling once normalized), biggest first. */
async function sameNameChannels(name) {
  const res = await call('search', { query: name, params: ARTISTS_FILTER });
  const want = norm(name);
  return collect(res, 'musicResponsiveListItemRenderer')
    .map((r) => ({ id: r.navigationEndpoint?.browseEndpoint?.browseId, name: runs(flex(r, 0)), subs: count(runs(flex(r, 1))) }))
    .filter((a) => a.id?.startsWith('UC') && (want ? norm(a.name) === want : a.name.trim() === name.trim()))
    .sort((a, b) => b.subs - a.subs);
}

/** The first same-name channel (other than `skip`) whose page has a monthly listener figure. */
async function officialWithMonthly(name, skip) {
  for (const c of (await sameNameChannels(name)).filter((c) => c.id !== skip).slice(0, 3)) {
    const page = await artistPage(c.id).catch(() => null);
    if (page?.monthly) return page;
  }
  return null;
}

/** Every release of a carousel ("Singles y EPs" shows 10; the full list is one more page). */
async function fullList(carousel, items) {
  const more = carousel.header?.musicCarouselShelfBasicHeaderRenderer?.moreContentButton?.buttonRenderer?.navigationEndpoint?.browseEndpoint;
  if (!more?.browseId) return items.map(card);
  try {
    const page = await call('browse', { browseId: more.browseId, params: more.params });
    const all = collect(page, 'musicTwoRowItemRenderer').map(card).filter((a) => a.id?.startsWith('MPRE'));
    return all.length >= items.length ? all : items.map(card);
  } catch {
    return items.map(card);
  }
}

async function artistPage(id) {
  const res = await call('browse', { browseId: id });
  const h = res.header?.musicImmersiveHeaderRenderer || res.header?.musicVisualHeaderRenderer || {};
  const sections = res.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
  const name = runs(h.title);
  const monthly = runs(h.monthlyListenerCount).replace(/\s*(usuarios|oyentes) mensuales/i, '').trim() || null;
  const subscribers = runs(h.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText) || null;
  const picture = thumb(h.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 900);

  let top = [], allSongs = null;
  const albums = [], singles = [], related = [];
  for (const s of sections) {
    if (s.musicShelfRenderer) {
      const shelf = s.musicShelfRenderer;
      top = shelf.contents.map((c) => c.musicResponsiveListItemRenderer && song(c.musicResponsiveListItemRenderer, { artist: name })).filter(Boolean);
      allSongs = shelf.bottomEndpoint?.browseEndpoint || browseIdOf(shelf.title?.runs?.[0]) && shelf.title.runs[0].navigationEndpoint.browseEndpoint;
    }
    const c = s.musicCarouselShelfRenderer;
    if (!c) continue;
    const title = norm(runs(c.header?.musicCarouselShelfBasicHeaderRenderer?.title));
    const items = c.contents.map((x) => x.musicTwoRowItemRenderer).filter(Boolean);
    if (title.startsWith('album')) albums.push(...(await fullList(c, items)));
    else if (title.startsWith('single')) singles.push(...(await fullList(c, items)));
    else if (title.includes('tambien te guste') || title.includes('fans might also like')) {
      for (const r of items) {
        const sub = runs(r.subtitle);
        related.push({
          id: browseIdOf(r) || r.navigationEndpoint?.browseEndpoint?.browseId,
          name: runs(r.title),
          monthly: /mensuales/.test(sub) ? sub.replace(/\s*(de\s+)?(usuarios|oyentes) mensuales/, '') : null,
          subscribers: /suscriptores|subscribers/i.test(sub) ? sub.replace(/^.*?([\d.,]+\s*(K|M|mil)?)\s*(de\s+)?(suscriptores|subscribers).*$/i, '$1') : null,
          picture: thumb(r.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails, 400),
        });
      }
    }
  }

  // The full "Canciones" list has the 100 most played songs, with album and length.
  if (allSongs?.browseId) {
    try {
      const pl = await call('browse', { browseId: allSongs.browseId, params: allSongs.params });
      const rows = collect(pl, 'musicResponsiveListItemRenderer').map((r) => song(r, { artist: name })).filter(Boolean);
      if (rows.length >= top.length) top = rows.slice(0, 30);
    } catch { /* keep the 5 from the artist page */ }
  }

  const releases = [...albums, ...singles].filter((a) => a.year).sort((a, b) => b.year - a.year);
  return { id, name, monthly, subscribers, picture, top, albums, singles, latest: releases[0] || null, related };
}

async function albumPage(id) {
  const res = await call('browse', { browseId: id });
  const h = collect(res, 'musicResponsiveHeaderRenderer')[0] || {};
  const sub = runs(h.subtitle);
  const artistRun = (h.straplineTextOne?.runs || [])[0];
  const cover = thumb(h.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 900);
  const artist = runs(h.straplineTextOne);
  const tracks = collect(res, 'musicShelfRenderer')[0]?.contents
    ?.map((c) => c.musicResponsiveListItemRenderer && song(c.musicResponsiveListItemRenderer, { artist, cover, album: runs(h.title), albumId: id }))
    .filter(Boolean)
    .map((t) => ({ ...t, artist: t.artist || artist, cover, album: runs(h.title), albumId: id })) || [];
  return {
    id,
    title: runs(h.title),
    artist,
    artistId: browseIdOf(artistRun),
    cover,
    year: Number((sub.match(/\b(19|20)\d{2}\b/) || [])[0]) || null,
    type: /single/i.test(sub) ? 'single' : /\bEP\b/.test(sub) ? 'ep' : 'album',
    info: runs(h.secondSubtitle),
    tracks,
  };
}

/** A row of the "up next" list that YouTube Music builds for a song (its radio). */
function radioSong(v) {
  if (!v?.videoId) return null;
  const by = v.longBylineText?.runs || [];
  const cut = by.findIndex((r) => r.text === ' • ');
  const artistRuns = (cut === -1 ? by : by.slice(0, cut)).filter((r) => r.text.trim() && !/^\s*[,&y]\s*$/.test(r.text));
  const albumRun = by.find((r) => browseIdOf(r)?.startsWith('MPRE'));
  const t = v.thumbnail?.thumbnails?.at(-1)?.url || null;
  return {
    videoId: v.videoId,
    title: runs(v.title),
    artist: artistRuns.map((r) => r.text).join(', '),
    artistIds: artistRuns.map(browseIdOf).filter((b) => b?.startsWith('UC')),
    album: albumRun?.text || null,
    albumId: browseIdOf(albumRun),
    plays: null,
    duration: seconds(runs(v.lengthText)),
    cover: t && /googleusercontent/.test(t) ? thumb(v.thumbnail.thumbnails, 226) : t,
  };
}

const wrap = (fn) => async (req, res) => {
  try {
    res.set('cache-control', 'public, max-age=1800');
    res.json(await fn(req));
  } catch (e) {
    res.status(502).json({ error: String(e?.message || e) });
  }
};

export function mountYtArtist(app) {
  // ?name=Anuel AA [&song=a song of theirs]  or  ?id=UC...
  app.get('/v1/dz/yt/artist', wrap(async (req) => {
    if (/^UC[\w-]{22}$/.test(String(req.query.id || ''))) return { artist: await artistPage(req.query.id) };
    const name = String(req.query.name || '').trim();
    const id = await findArtistId(name, String(req.query.song || '').trim());
    let artist = id ? await artistPage(id) : null;
    // The channel credited on a song is sometimes a copy (topic/old channel) with no monthly
    // figure, while the official artist channel with the same name has it: prefer that one.
    if (name && !artist?.monthly) {
      const better = await officialWithMonthly(name, id).catch(() => null);
      if (better) artist = better;
    }
    return { artist };
  }));
  // The YouTube Music copy of any album (library, Spotify import, Deezer): full tracklist + plays.
  // ?title=Un Verano Sin Ti&artist=Bad Bunny
  app.get('/v1/dz/yt/album-find', wrap(async (req) => {
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    if (!title) return { album: null };
    const res = await call('search', { query: `${artist} ${title}`, params: ALBUMS_FILTER });
    const wantT = norm(title.replace(/\(.*?\)|\[.*?\]/g, ' '));
    const wantA = norm(artist.split(/,| y | & | feat/i)[0]);
    const hit = collect(res, 'musicResponsiveListItemRenderer')
      .map((r) => ({ id: r.navigationEndpoint?.browseEndpoint?.browseId, t: norm(runs(flex(r, 0))), meta: norm(runs(flex(r, 1))) }))
      .find((a) => a.id?.startsWith('MPRE') && (a.t === wantT || a.t.startsWith(wantT) || wantT.startsWith(a.t)) && (!wantA || a.meta.includes(wantA)));
    return { album: hit ? await albumPage(hit.id) : null };
  }));
  // Song radio: songs like this one, as YouTube Music queues them. ?id=<videoId> or ?title=&artist=
  app.get('/v1/dz/yt/radio', wrap(async (req) => {
    let id = String(req.query.id || '');
    if (!/^[\w-]{11}$/.test(id)) {
      const q = `${req.query.artist || ''} ${req.query.title || ''}`.trim();
      if (!q) return { seed: null, tracks: [] };
      const res = await call('search', { query: q, params: SONGS_FILTER });
      id = collect(res, 'musicResponsiveListItemRenderer').map((r) => song(r)).find(Boolean)?.videoId;
      if (!id) return { seed: null, tracks: [] };
    }
    const res = await call('next', { videoId: id, playlistId: 'RDAMVM' + id, isAudioOnly: true });
    const seen = new Set([id]);
    const tracks = collect(res, 'playlistPanelVideoRenderer')
      .map(radioSong)
      .filter((t) => t && !seen.has(t.videoId) && seen.add(t.videoId));
    return { seed: id, tracks };
  }));
  // Search: albums and public playlists (made and shared by people, plus YouTube Music's own).
  // For anime/genre queries, also search playlists filter to find user-created collections.
  app.get('/v1/dz/yt/collections', wrap(async (req) => {
    const q = String(req.query.q || '').trim().slice(0, 200);
    if (!q) return { albums: [], playlists: [] };
    const list = async (params) => collect(await call('search', { query: q, params }), 'musicResponsiveListItemRenderer')
      .map((r) => ({
        id: r.navigationEndpoint?.browseEndpoint?.browseId,
        title: runs(flex(r, 0)),
        meta: runs(flex(r, 1)),
        cover: thumb(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 400),
      }))
      .filter((x) => x.id && x.title);
    // Albums: two pages (about 40), so older releases show up too, not only this year's.
    const albumPages = async () => {
      const first = await call('search', { query: q, params: ALBUMS_FILTER });
      const token = collect(first, 'nextContinuationData')[0]?.continuation || collect(first, 'continuationCommand')[0]?.token;
      const second = token ? await call('search', { continuation: token }).catch(() => null) : null;
      return [first, second].flatMap((res) => collect(res, 'musicResponsiveListItemRenderer'))
        .map((r) => ({
          id: r.navigationEndpoint?.browseEndpoint?.browseId,
          title: runs(flex(r, 0)),
          meta: runs(flex(r, 1)),
          cover: thumb(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 400),
        }))
        .filter((x) => x.id && x.title);
    };
    const isAnimeGenre = isAnimeOrGenreQuery(q);
    const searches = [
      albumPages().catch(() => list(ALBUMS_FILTER).catch(() => [])),
      list(COMMUNITY_FILTER).catch(() => []),
      list(FEATURED_FILTER).catch(() => []),
    ];
    // For anime/genre queries, also search the playlists filter to find relevant user playlists
    if (isAnimeGenre) {
      searches.push(list(PLAYLISTS_FILTER).catch(() => []));
    }
    const [albums, community, featured, playlistsExtra] = await Promise.all(searches);
    const playlist = (x, byPeople) => {
      const [owner, ...rest] = x.meta.split(' • ');
      return { id: x.id.replace(/^VL/, ''), title: x.title, owner: owner || '', info: rest.join(' • '), cover: x.cover, community: byPeople };
    };
    // Combine playlists from all sources, deduplicate by id
    const allPlaylists = [
      ...community.filter((p) => p.id.startsWith('VL')),
      ...featured.filter((p) => p.id.startsWith('VL')),
      ...(playlistsExtra?.filter((p) => p.id.startsWith('VL')) || []),
    ];
    const seenIds = new Set();
    const uniquePlaylists = allPlaylists.filter((p) => {
      if (seenIds.has(p.id)) return false;
      seenIds.add(p.id);
      return true;
    });
    return {
      albums: albums
        .filter((a, i, all) => a.id.startsWith('MPRE') && all.findIndex((b) => b.id === a.id) === i)
        .slice(0, 40)
        .map((a) => {
          // "Álbum • Yoshimasa Terui • 2026" / "Single • Rifti Beats • 2021"
          const parts = a.meta.split(' • ');
          const year = Number(parts.find((p) => /^(19|20)\d{2}$/.test(p.trim()))) || null;
          const kind = parts[0] || '';
          const artist = parts.filter((p, i) => i > 0 && !/^(19|20)\d{2}$/.test(p.trim())).join(' • ');
          return { id: a.id, title: a.title, subtitle: a.meta, cover: a.cover, year, artist, type: /single|sencillo/i.test(kind) ? 'single' : /\bEP\b/.test(kind) ? 'ep' : 'album' };
        }),
      playlists: uniquePlaylists.slice(0, 16).map((p) => playlist(p, true)),
    };
  }));
  // Search: podcasts and shows (YouTube Music's "Pódcasts" filter). ?q=
  app.get('/v1/dz/yt/podcasts', wrap(async (req) => {
    const q = String(req.query.q || '').trim().slice(0, 200);
    if (!q) return { podcasts: [] };
    const res = await call('search', { query: q, params: PODCASTS_FILTER });
    const podcasts = collect(res, 'musicResponsiveListItemRenderer')
      .map((r) => ({
        id: r.navigationEndpoint?.browseEndpoint?.browseId || '',
        title: runs(flex(r, 0)),
        author: runs(flex(r, 1)).split(' • ').filter((p) => !/^p[oó]dcast$/i.test(p.trim())).join(' • '),
        cover: thumb(r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 400),
      }))
      .filter((p) => p.id && p.title)
      .slice(0, 30);
    return { podcasts };
  }));
  // A public playlist: its songs (first page, up to ~100) and who made it.
  app.get('/v1/dz/yt/playlist/:id', wrap(async (req) => {
    const id = String(req.params.id);
    if (!/^[\w-]{10,80}$/.test(id)) throw new Error('id invalido');
    const res = await call('browse', { browseId: 'VL' + id });
    const h = collect(res, 'musicResponsiveHeaderRenderer')[0] || collect(res, 'musicDetailHeaderRenderer')[0] || {};
    const thumbs = h.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || h.thumbnail?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails;
    const tracks = collect(res, 'musicResponsiveListItemRenderer').map((r) => song(r)).filter(Boolean);
    return {
      id,
      title: runs(h.title),
      owner: runs(h.straplineTextOne) || runs(h.subtitle).split(' • ').slice(-1)[0] || '',
      info: runs(h.secondSubtitle),
      description: runs(h.description?.musicDescriptionShelfRenderer?.description) || '',
      cover: thumbs?.at(-1)?.url || tracks[0]?.cover || null,
      tracks,
    };
  }));
  app.get('/v1/dz/yt/album/:id', wrap(async (req) => {
    if (!/^MPRE[\w-]+$/.test(req.params.id)) throw new Error('id invalido');
    return await albumPage(req.params.id);
  }));
}
