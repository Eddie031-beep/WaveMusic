import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';

mkdirSync("./media", { recursive: true });
export const db = new DatabaseSync("./wavemusic.db");

export function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tracks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      genre TEXT,
      duration REAL NOT NULL DEFAULT 0,
      license TEXT,
      attribution_url TEXT,
      artwork_url TEXT,
      file TEXT NOT NULL,
      added_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS track_tags (
      track_id TEXT NOT NULL, tag TEXT NOT NULL,
      PRIMARY KEY (track_id, tag)
    );
    CREATE TABLE IF NOT EXISTS plays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      track_id TEXT NOT NULL,
      played_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS likes (
      user_id TEXT NOT NULL, track_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, track_id)
    );
    CREATE TABLE IF NOT EXISTS affinity (
      seed TEXT NOT NULL, target TEXT NOT NULL, weight REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (seed, target)
    );
    CREATE INDEX IF NOT EXISTS idx_plays_user ON plays(user_id, played_at DESC);
  `);
}

export function upsertTrack(t) {
  db.prepare(`
    INSERT INTO tracks (id,title,artist,album,genre,duration,license,attribution_url,artwork_url,file,added_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO NOTHING
  `).run(t.id, t.title, t.artist, t.album || null, t.genre || null, t.duration || 0,
         t.license || null, t.attributionURL || null, t.artworkURL || null, t.file, Date.now());
  for (const tag of (t.tags || [])) {
    db.prepare("INSERT OR IGNORE INTO track_tags (track_id,tag) VALUES (?,?)").run(t.id, tag.toLowerCase());
  }
}

export function bumpAffinity(a, b) {
  if (!a || !b || a === b) return;
  for (const [x, y] of [[a, b], [b, a]]) {
    db.prepare(`
      INSERT INTO affinity (seed,target,weight) VALUES (?,?,1)
      ON CONFLICT(seed,target) DO UPDATE SET weight = weight + 1
    `).run(x, y);
  }
}