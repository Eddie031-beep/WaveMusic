// Starts WaveMusic: the music server (port 8787) and the web app (port 3000) together.
// If either one crashes it is restarted, so playback keeps working.
//
//   node scripts/start.mjs        -> app in production mode (fast, stable; builds when needed)
//   node scripts/start.mjs dev    -> app in development mode (hot reload)
//
// Ctrl+C stops both.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dev = process.argv.includes("dev");
const openBrowser = process.argv.includes("--open");
const isWin = process.platform === "win32";
const npx = isWin ? "npx.cmd" : "npx";
const children = new Set();
let stopping = false;

function log(name, msg) {
  console.log(`[${new Date().toLocaleTimeString()}] ${name.padEnd(6)} ${msg}`);
}

async function portBusy(port) {
  try {
    await fetch(`http://localhost:${port}`, { signal: AbortSignal.timeout(1500) });
    return true;
  } catch (e) {
    return e.name === "TimeoutError";
  }
}

/** Runs a process and restarts it when it exits unexpectedly (with backoff). */
function keepAlive(name, cmd, args, cwd) {
  let restarts = 0;
  const start = () => {
    const startedAt = Date.now();
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"], shell: isWin });
    children.add(child);
    const pipe = (stream) =>
      stream.on("data", (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => log(name, l)));
    pipe(child.stdout);
    pipe(child.stderr);
    child.on("exit", (code) => {
      children.delete(child);
      if (stopping) return;
      restarts = Date.now() - startedAt > 60_000 ? 0 : restarts + 1;
      const wait = Math.min(30, 2 ** restarts);
      log(name, `se detuvo (código ${code}). Reiniciando en ${wait}s…`);
      setTimeout(start, wait * 1000);
    });
  };
  start();
}

function newestMtime(dir) {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const p = join(dir, entry.name);
    newest = Math.max(newest, entry.isDirectory() ? newestMtime(p) : statSync(p).mtimeMs);
  }
  return newest;
}

function needsBuild() {
  const id = join(root, ".next", "BUILD_ID");
  if (!existsSync(id)) return true;
  const built = statSync(id).mtimeMs;
  return ["app", "components", "lib", "data"].some((d) => existsSync(join(root, d)) && newestMtime(join(root, d)) > built);
}

function stopAll() {
  stopping = true;
  for (const c of children) {
    if (isWin) spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { stdio: "ignore" });
    else c.kill("SIGTERM");
  }
  process.exit(0);
}
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);

// 1. Music server
if (await portBusy(8787)) log("musica", "ya estaba encendido en el puerto 8787");
else keepAlive("musica", "node", ["server.js"], join(root, "wavemusic-kit", "server"));

// 2. Web app
if (await portBusy(3000)) {
  log("app", "ya estaba encendida en el puerto 3000");
} else if (dev) {
  keepAlive("app", npx, ["next", "dev"], root);
} else {
  if (needsBuild()) {
    log("app", "compilando la app (solo cuando hay cambios, ~1 min)…");
    const r = spawnSync(npx, ["next", "build"], { cwd: root, stdio: "inherit", shell: isWin });
    if (r.status !== 0) {
      log("app", "la compilación falló; arrancando en modo desarrollo");
      keepAlive("app", npx, ["next", "dev"], root);
    } else keepAlive("app", npx, ["next", "start"], root);
  } else keepAlive("app", npx, ["next", "start"], root);
}

log("listo", "WaveMusic en http://localhost:3000  (Ctrl+C para cerrar)");

if (openBrowser) {
  for (let i = 0; i < 60 && !(await portBusy(3000)); i++) await new Promise((r) => setTimeout(r, 1000));
  spawn(isWin ? "cmd" : "open", isWin ? ["/c", "start", "", "http://localhost:3000"] : ["http://localhost:3000"], {
    stdio: "ignore",
    detached: true,
  }).unref();
}
