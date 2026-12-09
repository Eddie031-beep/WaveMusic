import { Readable } from 'node:stream';
import { resolve, search, radio, charts, warm, forget, resolveVideo, forgetVideo } from './yt.js';
import { findSong, addToWarmList, warmStatus, download, downloadStatus, removeDownload, offlineFile } from './library.js';
import { musicSearch, suggest, findVideo } from './ytmusic.js';

export function mountYt(app) {
  app.get('/v1/yt/health', async (_, res) => {
    try {
      const { stdout } = await import('node:child_process')
        .then(m => m.execFile('yt-dlp', ['--version'], {}));
      res.json({ ok: true, version: String(stdout).trim() });
    } catch { res.status(503).json({ ok: false }); }
  });

  app.get('/v1/yt/search', async (req, res) => {
    const q = (req.query.q || '').trim();
    if (!q) return res.json({ tracks: [] });
    try {
      // YouTube Music understands free text ("musica para entrenar"); yt-dlp is the fallback.
      const tracks = await musicSearch(q, 24).catch(() => search(q));
      // The top hit is almost always the one that gets played: start resolving it now.
      if (req.query.warm !== '0' && tracks[0]) warm(tracks[0].id.replace(/^yt:/, ''));
      res.json({ tracks });
    }
    catch { res.status(502).json({ tracks: [], error: 'yt-dlp fallo' }); }
  });

  app.get('/v1/yt/suggest', async (req, res) => {
    const q = (req.query.q || '').trim();
    if (!q) return res.json({ suggestions: [], artists: [], tracks: [] });
    try { res.json(await suggest(q)); }
    catch { res.status(502).json({ suggestions: [], artists: [], tracks: [] }); }
  });

  app.get('/v1/yt/video', async (req, res) => {
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    if (!title) return res.status(400).json({ video: null });
    try { res.json({ video: await findVideo(title, artist) }); }
    catch { res.status(502).json({ video: null }); }
  });

  // Finds the song and resolves its stream in one call.
  // ?q=artist title  &d=expected seconds  &t=title  &a=artist  (d/t/a are optional hints)
  app.get('/v1/yt/quick', async (req, res) => {
    const q = (req.query.q || '').trim();
    if (!q) return res.status(400).json({ error: 'falta q' });
    const hints = { d: Number(req.query.d) || 0, t: String(req.query.t || ''), a: String(req.query.a || '') };
    // warm=1: background prefetch. Otherwise the user is waiting for this song.
    const urgent = req.query.warm !== '1';
    try { res.json({ track: await findSong(q, hints, urgent) }); }
    catch { res.status(404).json({ track: null }); }
  });

  // The app sends its whole library ([{ q, t, a, d }]); the server keeps every song ready.
  app.post('/v1/yt/warm-list', (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 20000) : [];
    res.json({ added: addToWarmList(items), ...warmStatus() });
  });
  app.get('/v1/yt/warm-status', (_, res) => res.json(warmStatus()));

  // Downloads: the original audio saved on this computer.
  app.get('/v1/yt/downloads', (_, res) => res.json(downloadStatus()));
  app.post('/v1/yt/download', async (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter((id) => /^[\w-]{6,20}$/.test(String(id)));
    if (!ids.length) return res.status(400).json({ error: 'sin ids' });
    for (const id of ids) download(id);
    if (req.query.wait === '1') {
      const ok = await Promise.all(ids.map(download));
      return res.json({ ok: ok.every(Boolean), ...downloadStatus() });
    }
    res.json(downloadStatus());
  });
  app.delete('/v1/yt/download', (req, res) => {
    const id = String(req.query.id || '');
    if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ error: 'id invalido' });
    try { removeDownload(id); } catch { /* already gone */ }
    res.json(downloadStatus());
  });

  app.get('/v1/yt/radio/:id', async (req, res) => {
    try { res.json({ tracks: await radio(req.params.id) }); }
    catch { res.json({ tracks: [] }); }
  });

  app.get('/v1/yt/charts', async (_, res) => {
    try {
      // YouTube Music answers in <1 s; the yt-dlp version took ~15 s.
      const seeds = ['top canciones 2026', 'exitos latinos 2026', 'top global hits 2026'];
      const lists = await Promise.all(seeds.map((s) => musicSearch(s, 10).catch(() => [])));
      const seen = new Set();
      const tracks = lists.flat().filter((t) => !seen.has(t.id) && seen.add(t.id)).slice(0, 24);
      res.json({ tracks: tracks.length ? tracks : await charts() });
    }
    catch { res.json({ tracks: [] }); }
  });

  // Which height a quality choice really gives (the badge shows it), without streaming.
  app.get('/v1/yt/vinfo', async (req, res) => {
    const id = String(req.query.id || '');
    const h = Math.min(2160, Math.max(144, Number(req.query.h) || 720));
    if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ error: 'id invalido' });
    try { const v = await resolveVideo(id, h); res.json({ height: v.height, type: v.type }); }
    catch { res.status(502).json({ height: null }); }
  });

  // The music video as a muted stream at the chosen quality (?id=&h=1080).
  app.get('/v1/yt/vstream', async (req, res) => {
    const id = String(req.query.id || '');
    const h = Math.min(2160, Math.max(144, Number(req.query.h) || 720));
    if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ error: 'id invalido' });
    const ctrl = new AbortController();
    res.on('close', () => ctrl.abort());
    const open = (url) => fetch(url, { headers: { range: req.headers.range || 'bytes=0-', 'user-agent': 'Mozilla/5.0' }, signal: ctrl.signal });
    try {
      let v = await resolveVideo(id, h);
      let up = await open(v.url);
      if (!up.ok) {
        up.body?.cancel().catch(() => {});
        forgetVideo(id, h);
        v = await resolveVideo(id, h);
        up = await open(v.url);
      }
      if (!up.ok) {
        up.body?.cancel().catch(() => {});
        forgetVideo(id, h);
        return res.status(502).json({ error: 'youtube ' + up.status });
      }
      res.status(up.status);
      for (const k of ['content-range', 'content-length', 'accept-ranges']) {
        const val = up.headers.get(k);
        if (val) res.setHeader(k, val);
      }
      res.setHeader('content-type', v.type);
      const body = Readable.fromWeb(up.body);
      body.on('error', () => res.destroy());
      res.on('error', () => body.destroy());
      body.pipe(res);
    } catch {
      if (!res.headersSent) res.status(502).json({ error: 'no se pudo resolver' });
      else res.destroy();
    }
  });

  app.get('/v1/yt/stream', async (req, res) => {
    const id = String(req.query.id || '');
    if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ error: 'id invalido' });
    // Downloaded: straight from disk (instant, works without internet). sendFile handles Range.
    const file = offlineFile(id);
    if (file) {
      return res.sendFile(file, { headers: { 'content-type': file.endsWith('.webm') ? 'audio/webm' : 'audio/mp4' } }, (err) => {
        if (err && !res.headersSent) res.status(500).end();
      });
    }
    const quality = (req.query.quality === 'high' || req.query.quality === 'medium' || req.query.quality === 'low' || req.query.quality === 'auto')
      ? req.query.quality
      : 'auto';
    const urgent = req.query.warm !== '1'; // warm=1: background prefetch
    const ctrl = new AbortController();
    res.on('close', () => ctrl.abort()); // the browser skipped/closed: stop downloading
    const open = (url) => fetch(url, {
      headers: { range: req.headers.range || 'bytes=0-', 'user-agent': 'Mozilla/5.0' },
      signal: ctrl.signal,
    });
    try {
      let up = await open(await resolve(id, urgent, quality));
      // YouTube links expire after a few hours (403/410): get a fresh one and try again.
      if (!up.ok) {
        up.body?.cancel().catch(() => {});
        forget(id, quality);
        up = await open(await resolve(id, urgent, quality));
      }
      if (!up.ok) {
        up.body?.cancel().catch(() => {});
        forget(id, quality);
        return res.status(502).json({ error: 'youtube ' + up.status });
      }
      res.status(up.status);
      for (const h of ['content-range', 'content-length', 'accept-ranges']) {
        const v = up.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      res.setHeader('content-type', 'audio/mp4');
      const body = Readable.fromWeb(up.body);
      // A dropped connection mid-song must never crash the server.
      body.on('error', () => res.destroy());
      res.on('error', () => body.destroy());
      body.pipe(res);
    } catch {
      if (!res.headersSent) res.status(502).json({ error: 'no se pudo resolver' });
      else res.destroy();
    }
  });
}
