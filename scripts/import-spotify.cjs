#!/usr/bin/env node
/**
 * Imports your Spotify "Liked Songs" metadata into the clone.
 *
 * Supported sources (place files in the `import/` folder):
 *  1. spotify-liked.csv  — CSV exported from https://exportify.net
 *  2. YourLibrary.json   — official Spotify privacy export
 *                          (spotify.com > Account > Privacy > Download your data)
 *
 * Output: data/imported-liked.json  (consumed by lib/imported.ts)
 * Run: node scripts/import-spotify.cjs
 */

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const importDir = path.join(root, "import");
const outPath = path.join(root, "data", "imported-liked.json");

function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }

  const header = rows.shift().map((h) => h.trim().toLowerCase());
  return rows
    .filter((r) => r.some((c) => c.trim().length))
    .map((r) => {
      const obj = {};
      header.forEach((h, i) => {
        obj[h] = (r[i] ?? "").trim();
      });
      return obj;
    });
}

function slugId(base, index) {
  const clean = String(base).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return clean.slice(0, 60) || `track-${index}`;
}

function toEntry(e, index) {
  return {
    id: e.id || slugId(`${e.artist}-${e.title}`, index),
    title: e.title,
    artist: e.artist,
    album: e.album,
    duration: Math.round(e.durationMs / 1000) || 0,
    spotifyUrl: e.spotifyUrl || null,
  };
}

const results = [];
const seen = new Set();

function push(entry) {
  const key = entry.spotifyUrl || `${entry.artist.toLowerCase()}|${entry.title.toLowerCase()}`;
  if (seen.has(key)) return;
  seen.add(key);
  results.push(entry);
}

// Source 1: any CSV export (e.g. Exportify "Liked Songs.csv")
const csvFiles = fs.existsSync(importDir)
  ? fs.readdirSync(importDir).filter((f) => f.toLowerCase().endsWith(".csv"))
  : [];
for (const file of csvFiles) {
  const csvPath = path.join(importDir, file);
  const rows = parseCsv(fs.readFileSync(csvPath, "utf8"));
  let used = 0;
  rows.forEach((r, i) => {
    const title = r["track name"] || r["trackname"] || r["song name"];
    if (!title) return;
    const rawId = r["track id"] || r["track uri"] || "";
    const id = rawId.startsWith("spotify:track:") ? rawId.slice("spotify:track:".length) : rawId;
    push(
      toEntry(
        {
          id,
          title,
          artist: (r["artist name(s)"] || r["artist name"] || r["artist"] || "").split(/;|\||,/)[0],
          album: r["album name"] || r["album"] || "",
          durationMs: Number(r["duration (ms)"] ?? r["duration"] ?? 0) || 0,
          spotifyUrl: id ? `https://open.spotify.com/track/${id}` : null,
        },
        i
      )
    );
    used++;
  });
  console.log(`${file}: ${used} rows processed`);
}

// Source 2: official Spotify privacy export
const libJsonPath = path.join(importDir, "YourLibrary.json");
if (fs.existsSync(libJsonPath)) {
  const lib = JSON.parse(fs.readFileSync(libJsonPath, "utf8"));
  const rawTracks = Array.isArray(lib.tracks) ? lib.tracks : [];
  rawTracks.forEach((t, i) => {
    if (typeof t === "string") return; // bare URI — no metadata available
    const uri = t.trackUri || t.uri || "";
    const id = uri.startsWith("spotify:track:") ? uri.slice("spotify:track:".length) : uri.replace(/^spotify.*:/, "");
    push(
      toEntry(
        {
          id,
          title: t.trackName || t.track || "",
          artist: t.artistName || t.artist || "",
          album: t.albumName || t.album || "",
          durationMs: Number(t.durationMs ?? t.duration_ms ?? 0),
          spotifyUrl: id ? `https://open.spotify.com/track/${id}` : null,
        },
        i
      )
    );
  });
  console.log(`YourLibrary.json: ${rawTracks.length} tracks processed`);
}

if (!results.length) {
  console.log("\nNo files found. Place one of these in ./import/ :");
  console.log("  import/spotify-liked.csv   (from https://exportify.net, instant)");
  console.log("  import/YourLibrary.json    (from spotify.com > Account > Privacy > Download your data)");
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
console.log(`\nWritten: ${outPath} (${results.length} tracks)`);
