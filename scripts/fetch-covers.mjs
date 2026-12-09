// Fetches real cover art once and caches it in data/covers.json.
//  - Imported Spotify likes: Spotify oEmbed (exact match via the track URL).
//  - Built-in famous albums: iTunes Search API.
// Re-running only fetches what is missing. Usage: node scripts/fetch-covers.mjs
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const COVERS = path.join(root, "data", "covers.json");
const IMPORTED = path.join(root, "data", "imported-liked.json");
const FAMOUS = path.join(root, "lib", "famous.ts");

const readJson = async (file, fallback) => {
  try {
    return JSON.parse((await readFile(file, "utf8")).replace(/^﻿/, ""));
  } catch {
    return fallback;
  }
};

const covers = await readJson(COVERS, {});
const save = () => writeFile(COVERS, JSON.stringify(covers, null, 2) + "\n");

async function pool(items, limit, fn) {
  let i = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (i < items.length) {
        const item = items[i++];
        await fn(item).catch(() => {});
        if (++done % 50 === 0) {
          console.log(`  ${done}/${items.length}`);
          await save();
        }
      }
    })
  );
}

async function getJson(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": "WaveMusic/1.0" } });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    if (!res.ok) return null;
    return res.json();
  }
  return null;
}

// 1) Imported Spotify likes
const imported = await readJson(IMPORTED, []);
const todo = imported.filter((e) => e.spotifyUrl && !covers[`sp-${e.id}`]);
console.log(`Imported: ${todo.length} to fetch (${imported.length - todo.length} cached)`);
await pool(todo, 2, async (e) => {
  const data = await getJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(e.spotifyUrl)}`);
  const thumb = data?.thumbnail_url;
  // 300px thumbnail id -> 640px variant of the same image
  if (thumb) covers[`sp-${e.id}`] = thumb.replace("ab67616d00001e02", "ab67616d0000b273");
});
await save();

// 2) Famous albums (parsed from lib/famous.ts specs)
const src = await readFile(FAMOUS, "utf8");
const albums = [];
const artistRe = /name: "([^"]+)",[\s\S]*?albums: \[([\s\S]*?)\n    \],/g;
for (const m of src.matchAll(artistRe)) {
  for (const a of m[2].matchAll(/id: "([^"]+)",\s*title: "([^"]+)"/g)) {
    albums.push({ key: `fam-${a[1].replace(/[^a-z0-9-]/gi, "")}`, artist: m[1], title: a[2] });
  }
}
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "");
// Best source: your own imported Spotify songs from the same album (exact artwork).
for (const a of albums) {
  const match = imported.find(
    (e) => norm(e.album) === norm(a.title) && norm(e.artist) === norm(a.artist) && covers[`sp-${e.id}`]
  );
  if (match) covers[a.key] = covers[`sp-${match.id}`];
}
const famTodo = albums.filter((a) => !covers[a.key]);
console.log(`Famous albums: ${famTodo.length} to fetch`);
await pool(famTodo, 2, async (a) => {
  const term = encodeURIComponent(`${a.artist} ${a.title}`);
  const data = await getJson(`https://itunes.apple.com/search?term=${term}&entity=album&limit=5`);
  const results = data?.results ?? [];
  // Only accept the same album title: a different album's cover is worse than none.
  const best = results.find(
    (r) => norm(r.artistName).includes(norm(a.artist)) && norm(r.collectionName).startsWith(norm(a.title))
  );
  if (best?.artworkUrl100) covers[a.key] = best.artworkUrl100.replace("100x100bb", "600x600bb");
});
await save();

console.log(`Done. ${Object.keys(covers).length} covers in data/covers.json`);
