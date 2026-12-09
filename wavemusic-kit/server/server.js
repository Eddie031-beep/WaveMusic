import express from 'express';
import cors from 'cors';
import { db, init, bumpAffinity } from './db.js';
import { mountYt } from './yt-routes.js';
import { mountImg } from './img.js';
import { mountDz } from './dz.js';
import { mountYtArtist } from './ytartist.js';

init();
const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" })); // the library list for the warmer can be large
app.use("/media", express.static("./media", { maxAge: "1h" }));
app.use(express.static("./public"));

mountYt(app);
mountImg(app);
mountYtArtist(app);
mountDz(app);

const toTrack = r => ({
  id: r.id, title: r.title, artist: r.artist, album: r.album, genre: r.genre,
  duration: r.duration, license: r.license, attributionURL: r.attribution_url,
  artworkURL: r.artwork_url || null, streamURL: "/media/" + r.file
});
const uid = req => req.query.userId || req.body?.userId || "local";

app.get("/v1/health", (_, res) => res.json({ ok: true }));

app.get("/v1/home", (req, res) => {
  const user = uid(req);
  const shelves = [];
  shelves.push({
    id: "novedades", title: "Novedades",
    tracks: db.prepare("SELECT * FROM tracks ORDER BY added_at DESC LIMIT 12").all().map(toTrack)
  });
  const genres = db.prepare("SELECT genre, count(*) c FROM tracks WHERE genre IS NOT NULL GROUP BY genre HAVING c > 1 ORDER BY c DESC LIMIT 3").all();
  for (const g of genres) {
    shelves.push({
      id: "g-" + g.genre, title: g.genre,
      tracks: db.prepare("SELECT * FROM tracks WHERE genre = ? ORDER BY random() LIMIT 10").all(g.genre).map(toTrack)
    });
  }
  const recent = db.prepare("SELECT DISTINCT track_id FROM plays WHERE user_id = ? ORDER BY played_at DESC LIMIT 3").all(user);
  for (const r of recent) {
    const seed = db.prepare("SELECT * FROM tracks WHERE id = ?").get(r.track_id);
    if (!seed) continue;
    shelves.push({
      id: "por-" + seed.id, title: "Porque escuchaste " + seed.artist,
      tracks: radioFor(seed.id, user, 8).map(toTrack)
    });
  }
  res.json({ shelves: shelves.filter(s => s.tracks.length) });
});

app.get("/v1/search", (req, res) => {
  const q = "%" + (req.query.q || "").trim() + "%";
  if (q === "%%") return res.json({ tracks: [] });
  const rows = db.prepare(`
    SELECT * FROM tracks WHERE title LIKE ? OR artist LIKE ? OR genre LIKE ? LIMIT 30
  `).all(q, q, q);
  res.json({ tracks: rows.map(toTrack) });
});

app.get("/v1/radio/:seed", (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 10, 25);
  res.json({ tracks: radioFor(req.params.seed, uid(req), limit).map(toTrack) });
});

function radioFor(seed, user, limit) {
  return db.prepare(`
    SELECT t.*,
      COALESCE(a.weight, 0) AS aff,
      (SELECT count(*) FROM track_tags x
         JOIN track_tags y ON x.tag = y.tag
        WHERE x.track_id = ? AND y.track_id = t.id) AS taghits,
      (CASE WHEN t.id IN (
          SELECT track_id FROM plays WHERE user_id = ? ORDER BY played_at DESC LIMIT 30
       ) THEN 1 ELSE 0 END) AS reciente
    FROM tracks t
    LEFT JOIN affinity a ON a.seed = ? AND a.target = t.id
    WHERE t.id <> ?
    ORDER BY (COALESCE(a.weight,0) * 0.5 + taghits * 0.25 - reciente * 0.2) DESC, random()
    LIMIT ?
  `).all(seed, user, seed, seed, limit);
}

app.post("/v1/plays", (req, res) => {
  const { trackId, prevTrackId } = req.body || {};
  if (!trackId) return res.status(400).json({ error: "trackId requerido" });
  db.prepare("INSERT INTO plays (user_id,track_id,played_at) VALUES (?,?,?)")
    .run(uid(req), trackId, Date.now());
  bumpAffinity(prevTrackId, trackId);
  res.json({ ok: true });
});

app.get("/v1/library", (req, res) => {
  const rows = db.prepare(`
    SELECT t.* FROM likes l JOIN tracks t ON t.id = l.track_id
    WHERE l.user_id = ? ORDER BY l.created_at DESC
  `).all(uid(req));
  res.json({ tracks: rows.map(toTrack) });
});

app.post("/v1/library/like", (req, res) => {
  const { trackId } = req.body || {};
  if (!trackId) return res.status(400).json({ error: "trackId requerido" });
  const user = uid(req);
  const has = db.prepare("SELECT 1 FROM likes WHERE user_id = ? AND track_id = ?").get(user, trackId);
  if (has) db.prepare("DELETE FROM likes WHERE user_id = ? AND track_id = ?").run(user, trackId);
  else db.prepare("INSERT INTO likes (user_id,track_id,created_at) VALUES (?,?,?)").run(user, trackId, Date.now());
  res.json({ liked: !has });
});

// One bad request (a dropped stream, a YouTube hiccup) must never take the whole server down.
process.on("uncaughtException", (e) => console.error("[error no capturado]", e?.message || e));
process.on("unhandledRejection", (e) => console.error("[promesa rechazada]", e?.message || e));

const port = process.env.PORT || 8787;
const server = app.listen(port, () => console.log("WaveMusic API en http://localhost:" + port));
server.keepAliveTimeout = 65_000;