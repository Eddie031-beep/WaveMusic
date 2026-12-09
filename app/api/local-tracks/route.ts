import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { parseBuffer } from "music-metadata";
import { localKey } from "@/lib/local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LocalEntry = {
  id: string;
  file: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string;
};

const DATA_FILE = path.join(process.cwd(), "data", "local-tracks.json");
const AUDIO_DIR = path.join(process.cwd(), "public", "audio", "local");
const COVER_DIR = path.join(process.cwd(), "public", "covers", "local");

const MAX_FILE_SIZE = 250 * 1024 * 1024;
const MAX_TOTAL_SIZE = 1024 * 1024 * 1024;
const MAX_FILES = 50;

const AUDIO_MIME: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

const slug = (s: string, fallback: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || fallback;

async function readEntries(): Promise<LocalEntry[]> {
  try {
    const raw = await readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalEntry[]) : [];
  } catch {
    return [];
  }
}

export async function GET() {
  return NextResponse.json(await readEntries());
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "No se pudo leer el formulario." }, { status: 400 });
  }

  const files = form.getAll("files").filter((value): value is File => value instanceof File);
  if (!files.length) {
    return NextResponse.json({ error: "Selecciona al menos un archivo de audio." }, { status: 400 });
  }
  if (files.length > MAX_FILES) {
    return NextResponse.json({ error: `Máximo ${MAX_FILES} archivos por subida.` }, { status: 400 });
  }

  const totalSize = files.reduce((sum, file) => sum + file.size, 0);
  if (totalSize > MAX_TOTAL_SIZE) {
    return NextResponse.json({ error: "La subida supera el límite de 1 GB." }, { status: 413 });
  }

  const entries = await readEntries();
  const existing = new Set(entries.map((e) => localKey(e.title, e.artist)));
  const usedIds = new Set(entries.map((e) => e.id));
  const added: LocalEntry[] = [];
  const skipped: { name: string; reason: string }[] = [];

  for (const file of files) {
    const ext = path.extname(file.name).toLowerCase();
    if (!AUDIO_MIME[ext]) {
      skipped.push({ name: file.name, reason: "Formato no soportado" });
      continue;
    }
    if (file.size > MAX_FILE_SIZE) {
      skipped.push({ name: file.name, reason: "Supera 250 MB" });
      continue;
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let meta;
    try {
      meta = await parseBuffer(buffer, { mimeType: AUDIO_MIME[ext], size: file.size }, { duration: true });
    } catch {
      skipped.push({ name: file.name, reason: "No se pudieron leer los metadatos" });
      continue;
    }

    const common = meta.common ?? {};
    const baseName = path.basename(file.name, ext);
    const title = (common.title ?? "").trim() || baseName;
    const rawArtist = (common.artist ?? common.albumartist ?? "").trim() || "Unknown Artist";
    const artist = rawArtist.split(/;|\||,/)[0].trim();
    const album = (common.album ?? "").trim() || title;
    const key = localKey(title, artist);

    if (existing.has(key)) {
      skipped.push({ name: file.name, reason: "Ya está en tu biblioteca" });
      continue;
    }

    let id = slug(`${artist}-${title}`, "track");
    while (usedIds.has(id)) id = `${id}-${randomUUID().slice(0, 4)}`;
    usedIds.add(id);
    existing.add(key);

    const audioName = `${id}${ext}`;
    try {
      await mkdir(AUDIO_DIR, { recursive: true });
      await writeFile(path.join(AUDIO_DIR, audioName), buffer);
    } catch {
      skipped.push({ name: file.name, reason: "No se pudo guardar el audio" });
      continue;
    }

    let cover = "";
    const pic = (common.picture ?? [])[0];
    if (pic) {
      const imgExt = pic.format?.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg";
      try {
        await mkdir(COVER_DIR, { recursive: true });
        await writeFile(path.join(COVER_DIR, `${id}.${imgExt}`), Buffer.from(pic.data));
        cover = `/covers/local/${id}.${imgExt}`;
      } catch {
        cover = "";
      }
    }

    added.push({
      id,
      file: `/audio/local/${audioName}`,
      title,
      artist,
      album,
      duration: Math.round(meta.format.duration ?? 0),
      cover,
    });
  }

  if (added.length) {
    try {
      await mkdir(path.dirname(DATA_FILE), { recursive: true });
      await writeFile(DATA_FILE, JSON.stringify([...entries, ...added], null, 2));
    } catch {
      return NextResponse.json({ error: "No se pudo actualizar la biblioteca." }, { status: 500 });
    }
  }

  return NextResponse.json({ added, skipped, total: added.length });
}
