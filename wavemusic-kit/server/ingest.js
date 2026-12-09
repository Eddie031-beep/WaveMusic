import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { db, init, upsertTrack } from './db.js';

const LIMIT = Number(process.argv[process.argv.indexOf("--limit") + 1]) || 20;
const GENRES = ["ambient", "jazz", "electronic", "classical", "folk"];

init();

async function json(url) {
  const r = await fetch(url, { headers: { "User-Agent": "WaveMusic/0.1" } });
  if (!r.ok) throw new Error(r.status + " en " + url);
  return r.json();
}

async function ingestArchive(genre, perGenre) {
  const q = encodeURIComponent('collection:netlabels AND mediatype:audio AND subject:"' + genre + '"');
  const search = "https://archive.org/advancedsearch.php?q=" + q +
    "&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=licenseurl" +
    "&rows=" + perGenre + "&page=1&output=json";
  const data = await json(search);
  let n = 0;
  for (const doc of data.response.docs) {
    if (!doc.licenseurl) continue;
    try {
      const meta = await json("https://archive.org/metadata/" + doc.identifier);
      const mp3 = (meta.files || []).find(f =>
        f.name && f.name.endsWith(".mp3") && (f.format || "").match(/MP3/i));
      if (!mp3) continue;
      const remote = "https://archive.org/download/" + doc.identifier + "/" + encodeURIComponent(mp3.name);
      const file = randomUUID() + ".mp3";
      const res = await fetch(remote);
      if (!res.ok) continue;
      await pipeline(Readable.fromWeb(res.body), createWriteStream("./media/" + file));
      upsertTrack({
        id: doc.identifier + "#" + mp3.name,
        title: doc.title || mp3.name.replace(/\.mp3$/i, ""),
        artist: doc.creator || "Desconocido",
        genre,
        license: doc.licenseurl,
        attributionURL: "https://archive.org/details/" + doc.identifier,
        file,
        tags: [genre]
      });
      n++;
      process.stdout.write(".");
    } catch (e) { /* sigue con el siguiente */ }
  }
  return n;
}

const perGenre = Math.max(2, Math.ceil(LIMIT / GENRES.length));
let total = 0;
for (const g of GENRES) {
  process.stdout.write("\n" + g + " ");
  total += await ingestArchive(g, perGenre);
}
console.log("\n" + total + " pistas ingeridas. Total en base: " +
  db.prepare("SELECT count(*) c FROM tracks").get().c);