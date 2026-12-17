// WaveMusic, prueba sin PC. Corre dentro de la app (Capacitor): fetch va por la red nativa del
// teléfono, así que puede hablar con Deezer y JioSaavn directamente, sin tu servidor.
//  - Catálogo mundial y vista previa de 30 s: API pública de Deezer (sin cuenta).
//  - Canción completa en 96/160/320 kbps (M4A/AAC, el iPhone la abre tal cual): JioSaavn.
//  - Prueba: una cola de 3 canciones que debe seguir sola con la pantalla bloqueada.
"use strict";

const $ = (id) => document.getElementById(id);
const audio = $("audio");
let quality = localStorage.getItem("wm:quality") || "320";
let results = [];
let queue = [];
let index = -1;

// ---------------------------------------------------------------------------------------------
// Deezer: catálogo y vista previa
async function searchDeezer(q) {
  const res = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=20`);
  if (!res.ok) throw new Error(`Deezer respondió ${res.status}`);
  const data = await res.json();
  return (data.data || []).map((t) => ({
    id: `dz:${t.id}`,
    title: t.title,
    artist: t.artist?.name || "",
    album: t.album?.title || "",
    cover: t.album?.cover_medium || t.album?.cover || "",
    duration: t.duration || 0,
    preview: t.preview || "",
  }));
}

// ---------------------------------------------------------------------------------------------
// JioSaavn: la canción completa en la calidad elegida
async function saavn(call, params) {
  const url = new URL("https://www.jiosaavn.com/api.php");
  const all = { __call: call, _format: "json", _marker: "0", api_version: "4", ctx: "web6dot0", ...params };
  for (const [k, v] of Object.entries(all)) url.searchParams.append(k, String(v));
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`JioSaavn respondió ${res.status}`);
  return res.json();
}

/** The link JioSaavn hides with DES (same key every app uses), at the quality asked for. */
function decryptLink(encrypted, kbps) {
  const decipher = forge.cipher.createDecipher("DES-ECB", forge.util.createBuffer("38346591"));
  decipher.start({ iv: forge.util.createBuffer("00000000") });
  decipher.update(forge.util.createBuffer(forge.util.decode64(encrypted)));
  decipher.finish();
  return decipher.output.getBytes().replace("_96", `_${kbps}`).replace(/^http:/, "https:");
}

const norm = (s) =>
  (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)|\[.*?\]|feat\.?.*$/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Finds the same song on JioSaavn: its own search is weak, so check title, artist and length. */
async function findOnSaavn(track) {
  const data = await saavn("search.getResults", { q: `${track.title} ${track.artist}`, p: 1, n: 10 });
  const want = norm(track.title);
  const artist = norm(track.artist);
  let best = null;
  let bestScore = 0;
  for (const s of data.results || []) {
    const info = s.more_info || {};
    if (!info.encrypted_media_url) continue;
    const names = norm((info.artistMap?.primary_artists || []).map((a) => a.name).join(" ") + " " + (info.music || ""));
    const title = norm(s.title);
    let score = 0;
    if (title === want) score += 3;
    else if (title.includes(want) || want.includes(title)) score += 2;
    if (artist && names.includes(artist.split(" ")[0])) score += 2;
    const secs = Number(info.duration) || 0;
    if (track.duration && secs && Math.abs(secs - track.duration) <= 4) score += 1;
    if (score > bestScore) {
      best = { s, info };
      bestScore = score;
    }
  }
  // Title alone is not enough: too many songs share a name.
  if (!best || bestScore < 4) return null;
  const has320 = best.info["320kbps"] === "true" || best.info["320kbps"] === true;
  const kbps = quality === "320" && !has320 ? "160" : quality;
  return { url: decryptLink(best.info.encrypted_media_url, kbps), kbps };
}

// ---------------------------------------------------------------------------------------------
// Reproductor
function setMini(track, playing) {
  $("mini").classList.add("show");
  $("miniCover").src = track.cover || $("miniCover").src;
  $("miniTitle").textContent = track.title;
  $("miniArtist").textContent = track.artist + (track.note ? ` · ${track.note}` : "");
  $("miniPlay").textContent = playing ? "⏸" : "▶";
  document.querySelectorAll("#results li").forEach((li) => li.classList.toggle("active", li.dataset.id === track.id));
}

function mediaSession(track) {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album,
    artwork: track.cover ? [{ src: track.cover.replace("250x250", "500x500"), sizes: "500x500", type: "image/jpeg" }] : [],
  });
  navigator.mediaSession.setActionHandler("play", () => audio.play());
  navigator.mediaSession.setActionHandler("pause", () => audio.pause());
  navigator.mediaSession.setActionHandler("nexttrack", () => playIndex(index + 1));
  navigator.mediaSession.setActionHandler("previoustrack", () => playIndex(index - 1));
}

async function playTrack(track, mode) {
  $("msg").textContent = "";
  let src = track.preview;
  track.note = "vista previa 30 s";
  if (mode === "full") {
    $("msg").textContent = `Buscando «${track.title}» completa…`;
    const found = await findOnSaavn(track).catch((e) => {
      $("msg").textContent = `No se pudo buscar la canción completa (${e.message}).`;
      return null;
    });
    if (found) {
      src = found.url;
      track.note = `completa · ${found.kbps} kbps`;
      $("msg").textContent = "";
    } else if (!$("msg").textContent) {
      $("msg").textContent = "No está completa en JioSaavn: suena la vista previa.";
    }
  }
  if (!src) {
    $("msg").textContent = "Esta canción no tiene audio disponible.";
    return false;
  }
  audio.src = src;
  setMini(track, true);
  mediaSession(track);
  try {
    await audio.play();
  } catch (e) {
    $("msg").textContent = `No pudo empezar: ${e.message}`;
    return false;
  }
  return true;
}

async function playIndex(i) {
  if (!queue.length) return;
  index = (i + queue.length) % queue.length;
  const t = queue[index];
  log(`${t.title}${document.hidden ? " (pantalla bloqueada)" : ""}`, document.hidden ? "ok" : "");
  await playTrack(t, "full");
}

audio.addEventListener("ended", () => {
  if (queue.length) playIndex(index + 1);
});
audio.addEventListener("play", () => $("miniPlay").textContent = "⏸");
audio.addEventListener("pause", () => $("miniPlay").textContent = "▶");
audio.addEventListener("timeupdate", () => {
  const part = audio.duration ? audio.currentTime / audio.duration : 0;
  $("bar").firstElementChild.style.width = `${part * 100}%`;
});
audio.addEventListener("error", () => {
  log("No se pudo abrir el audio", "bad");
  if (queue.length) setTimeout(() => playIndex(index + 1), 800);
});

$("miniPlay").onclick = () => (audio.paused ? audio.play() : audio.pause());
$("miniNext").onclick = () => (queue.length ? playIndex(index + 1) : null);
$("miniPrev").onclick = () => (audio.currentTime > 3 ? (audio.currentTime = 0) : queue.length ? playIndex(index - 1) : null);

// ---------------------------------------------------------------------------------------------
// Registro de la prueba: se guarda, así se ve al volver aunque iOS haya recargado la página.
function log(text, cls = "") {
  const items = JSON.parse(localStorage.getItem("wm:log") || "[]");
  items.unshift({ at: new Date().toLocaleTimeString("es"), text, cls });
  localStorage.setItem("wm:log", JSON.stringify(items.slice(0, 30)));
  renderLog();
}
function renderLog() {
  const items = JSON.parse(localStorage.getItem("wm:log") || "[]");
  $("log").innerHTML = "";
  for (const it of items) {
    const li = document.createElement("li");
    li.className = it.cls;
    li.textContent = `${it.at} · ${it.text}`;
    $("log").appendChild(li);
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    const locked = JSON.parse(localStorage.getItem("wm:log") || "[]").filter((x) => x.cls === "ok").length;
    if (locked) $("msg").textContent = "";
  }
});

// ---------------------------------------------------------------------------------------------
// Pantalla
function renderResults() {
  const ul = $("results");
  ul.innerHTML = "";
  for (const t of results) {
    const li = document.createElement("li");
    li.dataset.id = t.id;
    const img = document.createElement("img");
    img.src = t.cover;
    img.alt = "";
    const text = document.createElement("div");
    text.className = "t";
    const b = document.createElement("b");
    b.textContent = t.title;
    const span = document.createElement("span");
    span.textContent = t.artist;
    text.append(b, span);
    const prev = document.createElement("button");
    prev.className = "small";
    prev.textContent = "30 s";
    prev.disabled = !t.preview;
    prev.onclick = () => {
      queue = [];
      playTrack(t, "preview");
    };
    const full = document.createElement("button");
    full.className = "small";
    full.textContent = "Completa";
    full.onclick = () => {
      queue = [];
      playTrack(t, "full");
    };
    li.append(img, text, prev, full);
    ul.appendChild(li);
  }
}

$("search").onsubmit = async (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (!q) return;
  $("q").blur();
  $("msg").textContent = "Buscando…";
  try {
    results = await searchDeezer(q);
    $("msg").textContent = results.length ? "" : "No hay resultados.";
  } catch (err) {
    $("msg").textContent = `Sin conexión con el catálogo (${err.message}).`;
    results = [];
  }
  renderResults();
};

document.querySelectorAll(".pill[data-q]").forEach((b) => {
  b.classList.toggle("on", b.dataset.q === quality);
  b.onclick = () => {
    quality = b.dataset.q;
    localStorage.setItem("wm:quality", quality);
    document.querySelectorAll(".pill[data-q]").forEach((x) => x.classList.toggle("on", x === b));
  };
});

$("lockTest").onclick = () => {
  if (results.length < 3) {
    $("msg").textContent = "Busca algo primero: la prueba usa las 3 primeras canciones.";
    return;
  }
  localStorage.removeItem("wm:log");
  renderLog();
  // Short songs would be best, but any 3 work: wait for 2 changes with the screen off.
  queue = results.slice(0, 3);
  log("Cola lista: bloquea el iPhone ahora");
  playIndex(0);
};

renderLog();
