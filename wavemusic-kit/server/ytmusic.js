// Song search through YouTube Music's web API (the same one music.youtube.com uses).
// ~0.8 s vs ~5 s for a yt-dlp search, understands free text ("algo para entrenar",
// "canciones tristes") and returns real songs with artist, album, duration, square
// artwork and play count.

const ENDPOINT = 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false';
const SONGS_FILTER = 'EgWKAQIIAWoMEA4QChADEAQQCRAF';
const cache = new Map();
const TTL = 1000 * 60 * 30;

const text = (col) =>
  (col?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((r) => r.text).join('');

function parseDuration(s) {
  const parts = String(s || '').split(':').map(Number);
  if (!parts.length || parts.some(Number.isNaN)) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function collect(node, out) {
  if (!node || typeof node !== 'object') return;
  if (node.musicResponsiveListItemRenderer) out.push(node.musicResponsiveListItemRenderer);
  for (const v of Object.values(node)) collect(v, out);
}

function toTrack(r) {
  const id = r.playlistItemData?.videoId;
  if (!id) return null;
  const title = text(r.flexColumns?.[0]);
  // second column: "Artist(s) • Album • 3:26"
  const meta = text(r.flexColumns?.[1]).split(' • ');
  const duration = parseDuration(meta.at(-1));
  const artist = meta.length >= 3 ? meta[0] : meta[0] || 'YouTube Music';
  const album = meta.length >= 3 ? meta.slice(1, -1).join(' • ') : null;
  const plays = text(r.flexColumns?.[2]) || null;
  const thumb = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.at(-1)?.url || null;
  return {
    id: 'yt:' + id,
    title: title.slice(0, 120),
    artist: artist.slice(0, 80),
    album,
    genre: 'En línea',
    duration,
    plays,
    license: 'YouTube',
    attributionURL: 'https://music.youtube.com/watch?v=' + id,
    artworkURL: thumb ? thumb.replace(/=w\d+-h\d+/, '=w400-h400') : 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg',
    streamURL: '/v1/yt/stream?id=' + id,
  };
}

const CLIENT = { clientName: 'WEB_REMIX', clientVersion: '1.20241211.01.00', hl: 'es', gl: 'US' };
const suggestCache = new Map();

const runsText = (col) => (col?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((r) => r.text).join('');
const bigThumb = (r, size) => {
  const url = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.at(-1)?.url;
  return url ? url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`) : null;
};

/**
 * Type-ahead for the search box (~0.4 s): query completions, matching artists and the
 * most popular matching songs, straight from YouTube Music.
 */
export async function suggest(q) {
  const key = q.toLowerCase().trim();
  const hit = suggestCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.data;

  const res = await fetch('https://music.youtube.com/youtubei/v1/music/get_search_suggestions?prettyPrint=false', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0', origin: 'https://music.youtube.com' },
    body: JSON.stringify({ context: { client: CLIENT }, input: key }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error('suggest ' + res.status);
  const json = await res.json();

  const data = { suggestions: [], artists: [], tracks: [] };
  for (const section of json.contents || []) {
    for (const c of section.searchSuggestionsSectionRenderer?.contents || []) {
      if (c.searchSuggestionRenderer) {
        data.suggestions.push(c.searchSuggestionRenderer.suggestion.runs.map((r) => r.text).join(''));
        continue;
      }
      const r = c.musicResponsiveListItemRenderer;
      if (!r) continue;
      const cols = (r.flexColumns || []).map(runsText);
      const pageType = r.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
        ?.browseEndpointContextMusicConfig?.pageType;
      const videoId = r.playlistItemData?.videoId || r.navigationEndpoint?.watchEndpoint?.videoId;
      if (pageType === 'MUSIC_PAGE_TYPE_ARTIST') {
        data.artists.push({ name: cols[0], listeners: cols[1] || null, image: bigThumb(r, 226) });
      } else if (videoId) {
        // "Canción • Artista • 771 M reproducciones"
        const meta = (cols[1] || '').split(' • ');
        if (meta.length < 2 || !/^canci[oó]n$/i.test(meta[0])) continue;
        data.tracks.push({
          id: 'yt:' + videoId,
          title: cols[0].slice(0, 120),
          artist: meta[1].slice(0, 80),
          album: cols[2] || null,
          genre: 'En línea',
          duration: 0,
          plays: meta[2] || null,
          license: 'YouTube',
          attributionURL: 'https://music.youtube.com/watch?v=' + videoId,
          artworkURL: bigThumb(r, 400) || 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
          streamURL: '/v1/yt/stream?id=' + videoId,
        });
      }
    }
  }
  // YouTube Music's type-ahead has nothing for long or niche titles ("im a star jumpstyle"),
  // although the full search finds the song first: show those songs instead of an empty list.
  if (!data.tracks.length && key.length >= 3) {
    try {
      data.tracks = (await musicSearch(key, 5)).slice(0, 4);
      if (!data.suggestions.length) data.suggestions = [key];
    } catch { /* keep the empty answer */ }
  }
  suggestCache.set(key, { data, exp: Date.now() + TTL });
  if (suggestCache.size > 500) suggestCache.delete(suggestCache.keys().next().value);
  return data;
}

const VIDEOS_FILTER = 'EgWKAQIQAWoMEA4QChADEAQQCRAF';
const videoCache = new Map();
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * The music video for a song ("Cambiar a video"). Songs on YouTube Music are usually the
 * audio-only upload (still image), so look up the video separately: prefer the artist's own upload.
 */
export async function findVideo(title, artist) {
  const key = norm(`${artist} ${title}`).trim();
  const hit = videoCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.video;

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0', origin: 'https://music.youtube.com' },
    body: JSON.stringify({ context: { client: CLIENT }, query: key, params: VIDEOS_FILTER }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('ytmusic ' + res.status);
  const items = [];
  collect(await res.json(), items);
  const firstArtist = norm(artist).split(/,| y | & | x | feat/)[0].trim();
  const videos = items
    .map((r) => {
      const id = r.playlistItemData?.videoId;
      const meta = runsText(r.flexColumns?.[1]).split(' • ');
      return id ? { id, title: runsText(r.flexColumns?.[0]), channel: meta[0] || '', duration: parseDuration(meta.at(-1)) } : null;
    })
    .filter(Boolean);
  const titleWord = norm(title).replace(/\(.*?\)|\[.*?\]/g, '').trim().split(' ')[0];
  const best =
    videos.find((v) => firstArtist && norm(v.channel).includes(firstArtist) && norm(v.title).includes(titleWord)) ||
    videos.find((v) => norm(v.title).includes(titleWord)) ||
    videos[0] ||
    null;
  videoCache.set(key, { video: best, exp: Date.now() + TTL * 4 });
  return best;
}

export async function musicSearch(q, limit = 20) {
  const key = q.toLowerCase().trim();
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.tracks.slice(0, limit);

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'user-agent': 'Mozilla/5.0',
      origin: 'https://music.youtube.com',
    },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241211.01.00', hl: 'es', gl: 'US' } },
      query: key,
      params: SONGS_FILTER,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('ytmusic ' + res.status);
  const items = [];
  collect(await res.json(), items);
  const seen = new Set();
  const tracks = items
    .map(toTrack)
    .filter((t) => t && !seen.has(t.id) && seen.add(t.id))
    .filter((t) => !t.duration || (t.duration > 45 && t.duration < 900)); // skip hour-long mixes
  if (!tracks.length) throw new Error('ytmusic sin resultados');
  cache.set(key, { tracks, exp: Date.now() + TTL });
  return tracks.slice(0, limit);
}
