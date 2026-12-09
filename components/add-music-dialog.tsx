"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Loader2, Music2, Upload, X } from "lucide-react";
import { registerLocalEntry } from "@/lib/data";
import type { LocalEntry } from "@/lib/local";
import { usePlayer } from "@/lib/player-context";
import { cn } from "@/lib/utils";

type Skipped = { name: string; reason: string };
type UploadResult = { added: LocalEntry[]; skipped: Skipped[] };

const ACCEPT = ".mp3,.m4a,.flac,.ogg,.wav,audio/*";

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AddMusicButton({ variant = "sidebar" }: { variant?: "sidebar" | "nav" }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {variant === "nav" ? (
        <button
          onClick={() => setOpen(true)}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-medium text-muted transition hover:text-white"
        >
          <Upload size={22} strokeWidth={2} />
          Añadir
        </button>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="group flex w-full items-center gap-3 rounded-md p-2 text-left transition hover:bg-highlight"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#1ed760] to-[#0f8a3d] text-black">
            <Upload size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium text-white">Añadir música</p>
            <p className="truncate text-[13px] text-muted">MP3, FLAC, WAV y más</p>
          </div>
        </button>
      )}
      {open ? <AddMusicDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function AddMusicDialog({ onClose }: { onClose: () => void }) {
  const { playContext, toast } = usePlayer();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !uploading) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, uploading]);

  const addFiles = (list: FileList | File[]) => {
    const incoming = Array.from(list).filter(
      (file) => file.type.startsWith("audio/") || /\.(mp3|m4a|flac|ogg|wav)$/i.test(file.name)
    );
    if (!incoming.length) {
      toast("Formato no soportado. Usa MP3, M4A, FLAC, OGG o WAV.");
      return;
    }
    setFiles((prev) => {
      const seen = new Set(prev.map((file) => `${file.name}:${file.size}`));
      return [...prev, ...incoming.filter((file) => !seen.has(`${file.name}:${file.size}`))];
    });
  };

  const upload = () => {
    if (!files.length || uploading) return;
    setUploading(true);
    setProgress(0);
    setError(null);
    setResult(null);

    const form = new FormData();
    for (const file of files) form.append("files", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/local-tracks");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      setUploading(false);
      try {
        const data = JSON.parse(xhr.responseText) as UploadResult & { error?: string };
        if (xhr.status < 200 || xhr.status >= 300) {
          setError(data.error ?? "No se pudo subir la música.");
          return;
        }
        const added = data.added ?? [];
        for (const entry of added) registerLocalEntry(entry);
        setResult({ added, skipped: data.skipped ?? [] });
        setFiles([]);
        toast(`${added.length} canción(es) añadida(s)`);
      } catch {
        setError("Respuesta inesperada del servidor.");
      }
    };
    xhr.onerror = () => {
      setUploading(false);
      setError("Error de red al subir los archivos.");
    };
    xhr.send(form);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4"
      onClick={() => !uploading && onClose()}
    >
      <div
        className="fade-up w-full max-w-lg rounded-xl bg-elevated p-5 shadow-2xl ring-1 ring-white/10"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-extrabold">Añadir música</p>
            <p className="text-xs text-muted">
              Sube archivos de tu PC o iPhone. Leemos título, artista, álbum y carátula.
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={uploading}
            aria-label="Cerrar"
            className="rounded-full p-1.5 text-muted transition hover:bg-highlight hover:text-white disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            addFiles(event.dataTransfer.files);
          }}
          className={cn(
            "rounded-lg border-2 border-dashed p-6 text-center transition",
            dragging ? "border-[#1ed760] bg-[#1ed760]/10" : "border-white/15 bg-white/[0.03]"
          )}
        >
          <Music2 size={28} className="mx-auto mb-2 text-muted" />
          <p className="text-sm font-semibold">Arrastra tus canciones aquí</p>
          <p className="mt-1 text-xs text-muted">o</p>
          <button
            onClick={() => inputRef.current?.click()}
            className="mt-2 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-black transition hover:scale-105"
          >
            Elegir archivos
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </div>

        {files.length ? (
          <div className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-md bg-black/20 p-2">
            {files.map((file) => (
              <div key={`${file.name}:${file.size}`} className="flex items-center gap-2 rounded px-2 py-1 text-xs">
                <Music2 size={14} className="shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="shrink-0 text-muted">{formatSize(file.size)}</span>
                <button
                  onClick={() => setFiles((prev) => prev.filter((item) => item !== file))}
                  disabled={uploading}
                  aria-label={`Quitar ${file.name}`}
                  className="text-muted transition hover:text-white disabled:opacity-40"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {uploading ? (
          <div className="mt-4">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-[#1ed760] transition-all" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-1 text-right text-[11px] text-muted">{progress}%</p>
          </div>
        ) : null}

        {error ? (
          <div className="mt-3 flex items-start gap-2 rounded-md bg-[#e91429]/15 p-3 text-xs text-[#ff8a95]">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {result ? (
          <div className="mt-3 rounded-md bg-black/20 p-3 text-xs">
            {result.added.length ? (
              <div className="flex items-start gap-2 text-[#1ed760]">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">{result.added.length} canción(es) añadida(s)</p>
                  <p className="mt-0.5 text-muted">
                    {result.added
                      .slice(0, 4)
                      .map((track) => `${track.artist} — ${track.title}`)
                      .join(" · ")}
                    {result.added.length > 4 ? "…" : ""}
                  </p>
                </div>
              </div>
            ) : null}
            {result.skipped.length ? (
              <div className="mt-2 flex items-start gap-2 text-[#ffb020]">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">{result.skipped.length} archivo(s) omitido(s)</p>
                  <p className="mt-0.5 text-muted">
                    {result.skipped
                      .slice(0, 3)
                      .map((item) => `${item.name}: ${item.reason}`)
                      .join(" · ")}
                  </p>
                </div>
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {result.added.length ? (
                <button
                  onClick={() => {
                    playContext(result.added.map((track) => `loc-${track.id}`));
                    onClose();
                  }}
                  className="rounded-full bg-[#1ed760] px-3 py-1.5 text-[11px] font-bold text-black transition hover:scale-105"
                >
                  Reproducir ahora
                </button>
              ) : null}
              <button
                onClick={() => window.location.reload()}
                className="rounded-full border border-white/30 px-3 py-1.5 text-[11px] font-bold text-white transition hover:border-white"
              >
                Recargar biblioteca
              </button>
            </div>
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-[10px] leading-relaxed text-muted">
            Los archivos se guardan en <span className="text-white/80">public/audio/local</span>. La biblioteca se
            actualiza al recargar.
          </p>
          <button
            onClick={upload}
            disabled={!files.length || uploading}
            className="flex shrink-0 items-center gap-2 rounded-full bg-[#1ed760] px-4 py-2 text-xs font-bold text-black transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {uploading ? "Subiendo…" : "Añadir"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
