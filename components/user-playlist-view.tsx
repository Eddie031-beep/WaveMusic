"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Blend, Check, FolderInput, ListMusic, Pause, Pencil, Play, Plus, Search, Shuffle, Trash2 } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { usePlaylists } from "@/lib/playlists-context";
import { getTracks, trackMap, tracks as allTracks } from "@/lib/data";
import { searchOnline } from "@/lib/wave-api";
import { cn, formatTotal } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { PlaylistCover } from "@/components/playlist-cover";
import { TrackListHeader, TrackRow } from "@/components/track-row";
import type { Track } from "@/lib/types";

export function UserPlaylistView({ id }: { id: string }) {
  const router = useRouter();
  const { getPlaylist, updatePlaylist, deletePlaylist, folders, moveToFolder } = usePlaylists();
  const { currentTrack, isPlaying, playContext, togglePlay, shuffle, toggleShuffle, libraryVersion } = usePlayer();
  const playlist = getPlaylist(id);
  const [editing, setEditing] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const listTracks = useMemo(() => getTracks(playlist?.trackIds ?? []), [playlist?.trackIds, libraryVersion]);

  if (!mounted) return null;
  if (!playlist) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <p className="text-2xl font-extrabold">Esta playlist ya no existe</p>
        <button onClick={() => router.push("/")} className="mt-4 rounded-full bg-white px-5 py-2 text-sm font-bold text-black">
          Ir al inicio
        </button>
      </div>
    );
  }

  const ids = listTracks.map((t) => t.id);
  const totalDuration = listTracks.reduce((s, t) => s + t.duration, 0);
  const isThisPlaying = Boolean(currentTrack && ids.includes(currentTrack.id) && isPlaying);

  return (
    <div className="relative min-h-full pb-10">
      <div className="absolute inset-x-0 top-0 h-[340px] bg-gradient-to-b from-[#3a3a5c] via-[#1d1d2b]/90 to-[#121212]" />

      <div className="relative px-6 pt-16">
        <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-end">
          {ids.length ? (
            <PlaylistCover trackIds={ids} accent="#3a3a5c" alt={playlist.title} className="w-36 shrink-0 shadow-2xl @lg:w-48 @2xl:w-[232px]" rounded="rounded" />
          ) : (
            <div className="flex aspect-square w-36 shrink-0 @lg:w-48 @2xl:w-[232px] items-center justify-center rounded bg-[#282828] shadow-2xl">
              <ListMusic size={72} className="text-muted" />
            </div>
          )}
          <div className="min-w-0 flex-1 pb-2">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
              {playlist.blend ? <Blend size={14} /> : null}
              {playlist.blend ? "Fusión" : "Playlist"}
            </p>
            {editing ? (
              <TitleEditor
                title={playlist.title}
                description={playlist.description}
                onSave={(title, description) => {
                  updatePlaylist(id, { title: title.trim() || playlist.title, description: description.trim() });
                  setEditing(false);
                }}
                onCancel={() => setEditing(false)}
              />
            ) : (
              <button onClick={() => setEditing(true)} className="group block text-left" title="Editar nombre y descripción">
                <h1 className="mt-2 break-words text-4xl font-extrabold leading-tight tracking-tighter @2xl:text-6xl">
                  {playlist.title}
                  <Pencil size={22} className="ml-3 inline-block align-middle text-muted opacity-0 transition group-hover:opacity-100" />
                </h1>
                {playlist.description ? <p className="mt-3 text-sm text-white/70">{playlist.description}</p> : null}
              </button>
            )}
            <p className="mt-3 text-sm text-muted">
              {playlist.blend ? (
                <span className="font-bold text-white">
                  Tú y {playlist.blend.with} • {playlist.blend.match}% de coincidencia •{" "}
                </span>
              ) : null}
              {ids.length} {ids.length === 1 ? "canción" : "canciones"}
              {totalDuration > 0 ? `, ${formatTotal(totalDuration)}` : ""}
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-5 pb-6">
          <button
            disabled={!ids.length}
            onClick={() => (isThisPlaying ? togglePlay() : playContext(ids))}
            aria-label={isThisPlaying ? "Pausar" : "Reproducir"}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-spotify text-black shadow-xl transition hover:scale-105 hover:bg-spotify-hover disabled:opacity-40 disabled:hover:scale-100"
          >
            {isThisPlaying ? (
              <Pause size={24} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={24} fill="currentColor" strokeWidth={0} className="ml-1" />
            )}
          </button>
          <button
            onClick={toggleShuffle}
            aria-label="Aleatorio"
            className={cn("transition hover:scale-105", shuffle ? "text-spotify" : "text-muted hover:text-white")}
          >
            <Shuffle size={28} />
          </button>
          <button
            onClick={() => setEditing(true)}
            aria-label="Editar"
            className="text-muted transition hover:scale-105 hover:text-white"
          >
            <Pencil size={24} />
          </button>
          <button
            onClick={() => {
              if (window.confirm(`¿Eliminar "${playlist.title}"? Esta acción no se puede deshacer.`)) {
                deletePlaylist(id);
                router.push("/");
              }
            }}
            aria-label="Eliminar playlist"
            className="text-muted transition hover:scale-105 hover:text-white"
          >
            <Trash2 size={24} />
          </button>
          {folders.length ? (
            <label className="flex items-center gap-2 text-sm text-muted" title="Mover a carpeta">
              <FolderInput size={22} />
              <select
                value={playlist.folderId ?? ""}
                onChange={(e) => moveToFolder(id, e.target.value || null)}
                className="rounded-md bg-elevated px-2 py-1.5 text-sm text-white outline-none hover:bg-highlight"
                aria-label="Mover a carpeta"
              >
                <option value="">Sin carpeta</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        {ids.length ? (
          <>
            <TrackListHeader />
            {listTracks.map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} contextIds={ids} playlistId={id} />
            ))}
          </>
        ) : null}

        <AddSongs playlistId={id} existing={new Set(playlist.trackIds)} empty={!ids.length} />
      </div>
    </div>
  );
}

function TitleEditor({
  title,
  description,
  onSave,
  onCancel,
}: {
  title: string;
  description: string;
  onSave: (title: string, description: string) => void;
  onCancel: () => void;
}) {
  const [t, setT] = useState(title);
  const [d, setD] = useState(description);
  return (
    <form
      className="mt-2 flex max-w-xl flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(t, d);
      }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <input
        autoFocus
        value={t}
        maxLength={100}
        onChange={(e) => setT(e.target.value)}
        className="rounded bg-white/10 px-3 py-2 text-3xl font-extrabold tracking-tight outline-none ring-white/30 focus:ring-2"
        aria-label="Nombre"
      />
      <input
        value={d}
        maxLength={300}
        onChange={(e) => setD(e.target.value)}
        placeholder="Añade una descripción (opcional)"
        className="rounded bg-white/10 px-3 py-2 text-sm outline-none ring-white/30 focus:ring-2"
        aria-label="Descripción"
      />
      <div className="flex gap-2">
        <button type="submit" className="rounded-full bg-white px-5 py-1.5 text-sm font-bold text-black hover:scale-105">
          Guardar
        </button>
        <button type="button" onClick={onCancel} className="rounded-full px-4 py-1.5 text-sm font-bold text-muted hover:text-white">
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** "Let's find something for your playlist": library + online search with one-click add. */
function AddSongs({ playlistId, existing, empty }: { playlistId: string; existing: Set<string>; empty: boolean }) {
  const { addTracks } = usePlaylists();
  const { toast } = usePlayer();
  const [query, setQuery] = useState("");
  const [online, setOnline] = useState<{ q: string; ids: string[] }>({ q: "", ids: [] });
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (empty) inputRef.current?.focus();
  }, [empty]);

  useEffect(() => {
    if (q.length < 2) return;
    const ctrl = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      searchOnline(query.trim(), ctrl.signal)
        .then((ids) => setOnline({ q, ids }))
        .catch(() => !ctrl.signal.aborted && setOnline({ q, ids: [] }))
        .finally(() => !ctrl.signal.aborted && setLoading(false));
    }, 400);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, query]);

  const local = useMemo(() => {
    if (q.length < 2) return [];
    const seen = new Set<string>();
    return allTracks
      .filter((t) => !t.id.startsWith("wm-") && (t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)))
      .filter((t) => {
        const key = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
        return !seen.has(key) && seen.add(key);
      })
      .slice(0, 6);
  }, [q]);

  const onlineTracks = online.q === q ? online.ids.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t)) : [];

  return (
    <section className={cn("mt-10", !empty && "border-t border-white/10 pt-8")}>
      <h2 className="text-2xl font-bold tracking-tight">
        {empty ? "Busquemos algo para tu playlist" : "Añadir canciones"}
      </h2>
      <div className="mt-4 flex max-w-md items-center gap-2 rounded-md bg-white/10 px-3 py-2.5">
        <Search size={18} className="text-muted" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Busca canciones o artistas"
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted"
        />
      </div>

      {q.length >= 2 ? (
        <div className="mt-4">
          {local.length ? (
            <>
              <p className="mb-1 px-2 text-xs font-bold uppercase tracking-wider text-muted">En tu biblioteca</p>
              {local.map((t) => (
                <AddRow key={t.id} track={t} added={existing.has(t.id)} onAdd={() => addTracks(playlistId, [t.id]) && toast("Añadida")} />
              ))}
            </>
          ) : null}
          <p className="mt-4 mb-1 px-2 text-xs font-bold uppercase tracking-wider text-muted">En línea</p>
          {loading && online.q !== q ? (
            <p className="px-2 py-3 text-sm text-muted">Buscando…</p>
          ) : onlineTracks.length ? (
            onlineTracks.map((t) => (
              <AddRow key={t.id} track={t} added={existing.has(t.id)} onAdd={() => addTracks(playlistId, [t.id]) && toast("Añadida")} />
            ))
          ) : (
            <p className="px-2 py-3 text-sm text-muted">Sin resultados en línea.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}

function AddRow({ track, added, onAdd }: { track: Track; added: boolean; onAdd: () => void }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const active = currentTrack?.id === track.id;
  return (
    <div className="group flex items-center gap-3 rounded-md px-2 py-2 hover:bg-white/10">
      <button
        onClick={() => (active ? togglePlay() : playTrack(track.id, [track.id]))}
        className="relative shrink-0"
        aria-label={`Escuchar ${track.title}`}
      >
        <CoverImage src={track.cover} alt={track.album} className="h-10 w-10" />
        <span className="absolute inset-0 hidden items-center justify-center rounded bg-black/50 group-hover:flex">
          {active && isPlaying ? <Pause size={14} fill="currentColor" strokeWidth={0} /> : <Play size={14} fill="currentColor" strokeWidth={0} />}
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-medium", active ? "text-spotify" : "text-white")}>{track.title}</p>
        <p className="truncate text-[13px] text-muted">{track.artist}</p>
      </div>
      {added ? (
        <span className="flex items-center gap-1 px-3 text-sm text-spotify">
          <Check size={16} /> Añadida
        </span>
      ) : (
        <button
          onClick={onAdd}
          className="flex items-center gap-1 rounded-full border border-white/40 px-4 py-1 text-sm font-bold text-white transition hover:scale-105 hover:border-white"
        >
          <Plus size={14} /> Añadir
        </button>
      )}
    </div>
  );
}
