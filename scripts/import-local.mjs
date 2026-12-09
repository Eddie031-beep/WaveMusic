#!/usr/bin/env node
/**
 * Imports your local audio files (MP3/M4A/FLAC/OGG/WAV) into the clone.
 *
 * 1. Drop your files in ./import/mp3/ (subfolders allowed)
 * 2. Run: node scripts/import-local.mjs
 *
 * Copies audio to public/audio/local/, extracts embedded cover art to
 * public/covers/local/, and writes data/local-tracks.json.
 * Songs matching your imported Spotify "Liked Songs" (by title+artist)
 * become playable inside the clone.
 */

import fs from "fs";
import path from "path";
import url from "url";
import * as mm from "music-metadata";

const root = path.join(path.dirname(url.fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "import", "mp3");
const outJson = path.join(root, "data", "local-tracks.json");
const audioDir = path.join(root, "public", "audio", "local");
const coverDir = path.join(root, "public", "covers", "local");

if (!fs.existsSync(srcDir)) {
  console.log("No files yet. Create the folder and drop your audio files inside:");
  console.log("  " + srcDir);
  fs.mkdirSync(srcDir, { recursive: true });
  process.exit(0);
}

const exts = new Set([".mp3", ".m4a", ".flac", ".ogg", ".wav"]);
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (exts.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

const slug = (s, fallback) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || fallback;

const results = [];
const files = walk(srcDir);
const usedIds = new Set();

for (const file of files) {
  let meta;
  try {
    meta = await mm.parseFile(file, { duration: true });
  } catch (err) {
    console.log("Skipped (unreadable): " + path.basename(file));
    continue;
  }

  const common = meta.common ?? {};
  const baseName = path.basename(file, path.extname(file));
  const title = (common.title ?? "").trim() || baseName;
  const rawArtist = (common.artist ?? common.albumartist ?? "").trim() || "Unknown Artist";
  const artist = rawArtist.split(/;|\||,/)[0].trim();
  const album = (common.album ?? "").trim() || title;

  let id = slug(`${artist}-${title}`, "track");
  while (usedIds.has(id)) id = `${id}-${usedIds.size + 1}`;

  const ext = path.extname(file).toLowerCase().slice(1);
  const audioDest = path.join(audioDir, `${id}.${ext}`);
  fs.mkdirSync(audioDir, { recursive: true });
  fs.copyFileSync(file, audioDest);

  let coverDest = "";
  const pic = (common.picture ?? [])[0];
  if (pic) {
    const imgExt = pic.format?.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg";
    const imgPath = path.join(coverDir, `${id}.${imgExt}`);
    fs.mkdirSync(coverDir, { recursive: true });
    fs.writeFileSync(imgPath, Buffer.from(pic.data));
    coverDest = `/covers/local/${id}.${imgExt}`;
  }

  results.push({
    id,
    file: `/audio/local/${id}.${ext}`,
    title,
    artist,
    album,
    duration: Math.round(meta.format.duration ?? 0),
    cover: coverDest,
  });
}

fs.mkdirSync(path.dirname(outJson), { recursive: true });
fs.writeFileSync(outJson, JSON.stringify(results, null, 2));
console.log(`\nImported ${results.length} file(s):`);
for (const r of results) console.log(`  ${r.artist} — ${r.title} [${r.album}] (${Math.floor(r.duration / 60)}:${String(r.duration % 60).padStart(2, "0")})${r.cover ? " +cover" : ""}`);
console.log(`\nWritten: ${outJson}`);
