// Artwork proxy: GET /v1/img?u=<url>
// Google image hosts rate-limit (HTTP 429) browsers that load many covers from another site,
// which turned covers into placeholders. The server fetches each image once, keeps it in
// memory and lets the browser cache it for a week.

const ALLOWED = /^https:\/\/([\w-]+\.)*(googleusercontent\.com|ytimg\.com|ggpht\.com|scdn\.co)\//;
const MAX_BYTES = 80 * 1024 * 1024; // memory budget for the cache
const cache = new Map(); // url -> { type, body }
let used = 0;
const inflight = new Map();

function remember(url, entry) {
  cache.set(url, entry);
  used += entry.body.length;
  while (used > MAX_BYTES && cache.size) {
    const [oldest, e] = cache.entries().next().value;
    cache.delete(oldest);
    used -= e.body.length;
  }
}

async function load(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) });
    const type = r.headers.get('content-type') || '';
    if (r.ok && type.startsWith('image/')) return { type, body: Buffer.from(await r.arrayBuffer()) };
    await r.body?.cancel().catch(() => {});
    if (r.status !== 429 && r.status < 500) throw new Error('img ' + r.status);
    await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
  }
  throw new Error('img unavailable');
}

export function mountImg(app) {
  app.get('/v1/img', async (req, res) => {
    const url = String(req.query.u || '');
    if (!ALLOWED.test(url)) return res.status(400).end();
    try {
      let entry = cache.get(url);
      if (entry) {
        cache.delete(url); // refresh LRU position
        cache.set(url, entry);
      } else {
        if (!inflight.has(url)) inflight.set(url, load(url).finally(() => inflight.delete(url)));
        entry = await inflight.get(url);
        if (!cache.has(url)) remember(url, entry);
      }
      res.setHeader('content-type', entry.type);
      res.setHeader('cache-control', 'public, max-age=604800, immutable');
      res.end(entry.body);
    } catch {
      res.status(502).end();
    }
  });
}
