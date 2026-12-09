"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowDownCircle,
  Check,
  ChevronRight,
  CircleCheck,
  CirclePlus,
  Link2,
  List,
  ListMusic,
  ListPlus,
  Loader2,
  Menu,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Radio,
  Share,
  Shuffle,
} from "lucide-react";
import { trackMap } from "@/lib/data";
import { usePlayer } from "@/lib/player-context";
import { usePlaylists } from "@/lib/playlists-context";
import { setTrackView, useTrackView } from "@/lib/track-view";
import { downloadTracks, groupDownloadState, removeDownloads, useDownloads } from "@/lib/downloads";
import { artistRadioIds } from "@/lib/radio";
import type { Track } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ExploreView } from "@/components/explore-view";
import { CoverImage } from "@/components/cover-image";

type Props = {
  ids: string[];
  title: string;
  cover: string;
  /** Artist for "Ir a radio del artista" (albums). */
  artist?: string;
  /** Saved in your library (albums); omit to hide the button. */
  saved?: boolean;
  onToggleSave?: () => void;
  /** Hide the small cover button ("Explorar"), e.g. on "Tus me gusta". */
  hideExplore?: boolean;
  /** What goes on the right; "Ver como" by default. */
  right?: React.ReactNode;
};

/** Play, Explorar, shuffle, save, download and "…" of an album or playlist, plus "Ver como". */
export function CollectionActions({ ids, title, cover, artist, saved, onToggleSave, hideExplore, right }: Props) {
  const { currentTrack, isPlaying, playContext, togglePlay, shuffle, toggleShuffle, addToQueue, toast } = usePlayer();
  const downloads = useDownloads();
  const tracks = ids.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t));
  const dl = groupDownloadState(downloads, tracks);
  const isThisPlaying = Boolean(currentTrack && ids.includes(currentTrack.id) && isPlaying);
  const [exploring, setExploring] = useState(false);
  const [menu, setMenu] = useState<DOMRect | null>(null);

  const play = () => {
    if (isThisPlaying) return togglePlay();
    if (currentTrack && ids.includes(currentTrack.id)) return togglePlay();
    playContext(ids, shuffle ? Math.floor(Math.random() * ids.length) : 0);
  };
  const download = () => {
    if (dl === "done") {
      void removeDownloads(tracks);
      toast(`Se eliminó la descarga de ${title}`);
    } else if (dl !== "pending") {
      toast(`Descargando ${tracks.length === 1 ? "1 canción" : `${tracks.length} canciones`}…`);
      void downloadTracks(tracks).then((n) => n === 0 && toast("No se encontró el audio para descargar"));
    }
  };

  return (
    <div className="mt-6 flex items-center gap-6 pb-6">
      <button
        onClick={play}
        aria-label={isThisPlaying ? "Pausar" : "Reproducir"}
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-spotify text-black shadow-xl transition hover:scale-105 hover:bg-spotify-hover"
      >
        {isThisPlaying ? <Pause size={24} fill="currentColor" strokeWidth={0} /> : <Play size={24} fill="currentColor" strokeWidth={0} className="ml-1" />}
      </button>

      {hideExplore ? null : (
        <button
          onClick={() => setExploring(true)}
          title={`Explorar ${title}`}
          aria-label={`Explorar ${title}`}
          className="group relative h-12 w-9 shrink-0 overflow-hidden rounded-md ring-1 ring-white/40 transition hover:scale-105 hover:ring-white"
        >
          <CoverImage src={cover} alt="" rounded="rounded-none" className="h-full w-full" />
        </button>
      )}

      <button
        onClick={() => {
          toggleShuffle();
          if (!shuffle && !(currentTrack && ids.includes(currentTrack.id))) playContext(ids, Math.floor(Math.random() * ids.length));
        }}
        aria-label={shuffle ? "Desactivar aleatorio" : "Activar aleatorio"}
        title={shuffle ? "Desactivar aleatorio" : `Activar aleatorio para ${title}`}
        className={cn("relative transition hover:scale-105", shuffle ? "text-spotify" : "text-muted hover:text-white")}
      >
        <Shuffle size={30} />
        {shuffle ? <span className="absolute -bottom-2 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-spotify" /> : null}
      </button>

      {onToggleSave ? (
        <button
          onClick={onToggleSave}
          aria-label={saved ? "Quitar de Tu biblioteca" : "Guardar en Tu biblioteca"}
          title={saved ? "Quitar de Tu biblioteca" : "Guardar en Tu biblioteca"}
          className={cn("transition hover:scale-105", saved ? "text-spotify" : "text-muted hover:text-white")}
        >
          {saved ? <CircleCheck size={32} /> : <CirclePlus size={32} />}
        </button>
      ) : null}

      <button
        onClick={download}
        aria-label={dl === "done" ? "Eliminar descarga" : "Descargar"}
        title={dl === "done" ? "Eliminar descarga" : dl === "pending" ? "Descargando…" : "Descargar"}
        className={cn("transition hover:scale-105", dl === "done" ? "text-spotify" : "text-muted hover:text-white")}
      >
        {dl === "pending" ? (
          <Loader2 size={32} className="animate-spin text-spotify" />
        ) : dl === "done" ? (
          <ArrowDownCircle size={32} fill="#1ed760" stroke="#121212" />
        ) : (
          <ArrowDownCircle size={32} />
        )}
      </button>

      <button
        onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
        aria-label={`Más opciones para ${title}`}
        className="text-muted transition hover:scale-105 hover:text-white"
      >
        <MoreHorizontal size={30} />
      </button>

      <div className="ml-auto">{right ?? <ViewAsMenu />}</div>

      {menu ? (
        <MoreMenu
          anchor={menu}
          ids={ids}
          title={title}
          artist={artist}
          saved={saved}
          onToggleSave={onToggleSave}
          download={download}
          downloadState={dl}
          addToQueue={addToQueue}
          toast={toast}
          playContext={playContext}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {exploring ? <ExploreView ids={ids} title={title} onClose={() => setExploring(false)} /> : null}
    </div>
  );
}

/** "Compacta ≡" / "Lista ☰" with its "Ver como" dropdown; applies to every song list. */
export function ViewAsMenu() {
  const view = useTrackView();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  const Icon = view === "compact" ? Menu : List;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 text-sm text-muted transition hover:text-white">
        {view === "compact" ? "Compacta" : "Lista"}
        <Icon size={18} />
      </button>
      {open ? (
        <div className="absolute top-8 right-0 z-50 w-40 rounded-md bg-elevated p-1 shadow-2xl ring-1 ring-white/10 fade-up">
          <p className="px-3 pt-2 pb-1 text-[11px] font-bold text-muted">Ver como</p>
          {(
            [
              ["compact", "Compacta", Menu],
              ["list", "Lista", List],
            ] as const
          ).map(([v, label, I]) => (
            <button
              key={v}
              onClick={() => {
                setTrackView(v);
                setOpen(false);
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded px-3 py-2 text-left text-sm transition hover:bg-highlight",
                view === v ? "text-spotify" : "text-white/90"
              )}
            >
              <I size={16} />
              <span className="flex-1">{label}</span>
              {view === v ? <Check size={16} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export type SortKey = "added" | "title" | "artist" | "album";
export type ListSort = { key: SortKey; desc: boolean };

const SORT_LABELS: Record<SortKey, string> = {
  title: "Título",
  added: "Agregado recientemente",
  artist: "Artista",
  album: "Álbum",
};

/**
 * "Agregado recientemente ☰" with its menu: "Clasificar por" (picking the same one again flips the
 * order) and "Ver como" (Compacta / Lista).
 */
export function SortViewMenu({ sort, onSort }: { sort: ListSort; onSort: (key: SortKey) => void }) {
  const view = useTrackView();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  const Icon = view === "compact" ? Menu : List;
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Clasificar: ${SORT_LABELS[sort.key]}`}
        className="flex items-center gap-2 text-sm text-muted transition hover:text-white max-sm:p-2"
      >
        {/* Phones: icon only, the row has no room for the label. */}
        <span className="max-sm:hidden">{SORT_LABELS[sort.key]}</span>
        <Icon size={18} />
      </button>
      {open ? (
        <div role="menu" className="absolute top-8 right-0 z-50 w-60 rounded-md bg-elevated p-1 shadow-2xl ring-1 ring-white/10 fade-up">
          <p className="px-3 pt-2 pb-1 text-[11px] font-bold text-muted">Clasificar por</p>
          {(["title", "added", "artist", "album"] as const).map((k) => (
            <button
              key={k}
              role="menuitemradio"
              aria-checked={sort.key === k}
              onClick={() => onSort(k)}
              className={cn(
                "flex w-full items-center gap-3 rounded px-3 py-2 text-left text-sm transition hover:bg-highlight",
                sort.key === k ? "text-spotify" : "text-white/90"
              )}
            >
              <span className="flex-1">{SORT_LABELS[k]}</span>
              {sort.key === k ? <ArrowDown size={16} className={cn("transition", !sort.desc && "rotate-180")} /> : null}
            </button>
          ))}
          <p className="px-3 pt-3 pb-1 text-[11px] font-bold text-muted">Ver como</p>
          {(
            [
              ["compact", "Compacta", Menu],
              ["list", "Lista", List],
            ] as const
          ).map(([v, label, I]) => (
            <button
              key={v}
              role="menuitemradio"
              aria-checked={view === v}
              onClick={() => {
                setTrackView(v);
                setOpen(false);
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded px-3 py-2 text-left text-sm transition hover:bg-highlight",
                view === v ? "text-spotify" : "text-white/90"
              )}
            >
              <I size={16} />
              <span className="flex-1">{label}</span>
              {view === v ? <Check size={16} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function MoreMenu({
  anchor,
  ids,
  title,
  artist,
  saved,
  onToggleSave,
  download,
  downloadState,
  addToQueue,
  toast,
  playContext,
  onClose,
}: {
  anchor: DOMRect;
  ids: string[];
  title: string;
  artist?: string;
  saved?: boolean;
  onToggleSave?: () => void;
  download: () => void;
  downloadState: string;
  addToQueue: (ids: string[]) => void;
  toast: (m: string) => void;
  playContext: (ids: string[], start?: number) => void;
  onClose: () => void;
}) {
  const { playlists, addTracks, createPlaylist } = usePlaylists();
  const router = useRouter();
  const [sub, setSub] = useState<"playlist" | "share" | null>(null);
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const artistRadio = async () => {
    if (!artist) return;
    onClose();
    toast(`Creando la radio de ${artist}…`);
    try {
      const radio = await artistRadioIds(artist);
      if (!radio.length) throw new Error("empty");
      playContext(radio);
    } catch {
      toast(`No se pudo crear la radio de ${artist}`);
    }
  };
  const copy = () => {
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    toast("Enlace copiado");
  };

  const actions = useRef<Record<string, () => void>>({});
  actions.current = {
    l: () => onToggleSave && run(onToggleSave)(),
    q: run(() => addToQueue(ids)),
    r: () => void artistRadio(),
    p: () => setSub("playlist"),
    s: () => setSub("share"),
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return sub ? setSub(null) : onClose();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const fn = actions.current[e.key.toLowerCase()];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [sub, onClose]);

  const item = "flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-left text-sm text-white/90 transition hover:bg-highlight";
  const key = (k: string) => <span className="ml-auto pl-6 text-[11px] text-muted">{k}</span>;
  const left = Math.min(anchor.left, window.innerWidth - 310);
  const top = Math.min(anchor.bottom + 8, window.innerHeight - 330);

  return (
    <>
      <div className="fixed inset-0 z-[90]" onClick={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())} />
      <div className="fixed z-[100] w-[300px] rounded-md bg-elevated p-1 shadow-2xl ring-1 ring-white/10 fade-up" style={{ left, top }}>
        {onToggleSave ? (
          <button className={item} onClick={run(onToggleSave)}>
            {saved ? <CircleCheck size={16} className="text-spotify" /> : <CirclePlus size={16} />}
            {saved ? "Quitar de Tu biblioteca" : "Agregar a Tu biblioteca"}
            {key("L")}
          </button>
        ) : null}
        <button className={item} onClick={run(() => addToQueue(ids))}>
          <ListPlus size={16} />
          Agregar a la fila de reproducción
          {key("Q")}
        </button>
        {artist ? (
          <button className={item} onClick={() => void artistRadio()}>
            <Radio size={16} />
            Ir a radio del artista
            {key("R")}
          </button>
        ) : null}
        <div className="my-1 border-t border-white/10" />
        <div className="relative">
          <button className={cn(item, sub === "playlist" && "bg-highlight")} onClick={() => setSub(sub === "playlist" ? null : "playlist")}>
            <Plus size={16} />
            Agregar a playlist
            {key("P")}
            <ChevronRight size={14} />
          </button>
          {sub === "playlist" ? (
            <div className="absolute top-0 left-full ml-1 max-h-72 w-56 overflow-y-auto rounded-md bg-elevated p-1 shadow-2xl ring-1 ring-white/10">
              <button
                className={item}
                onClick={run(() => {
                  const id = createPlaylist(title, ids);
                  toast("Playlist creada");
                  router.push(`/playlist/${id}`);
                })}
              >
                <Plus size={14} />
                Nueva playlist
              </button>
              {playlists.map((p) => (
                <button
                  key={p.id}
                  className={item}
                  onClick={run(() => {
                    const n = addTracks(p.id, ids);
                    toast(n ? `${n} ${n === 1 ? "canción agregada" : "canciones agregadas"} a ${p.title}` : `Ya están en ${p.title}`);
                  })}
                >
                  <ListMusic size={14} />
                  <span className="truncate">{p.title}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button className={item} onClick={run(download)}>
          <ArrowDownCircle size={16} />
          {downloadState === "done" ? "Eliminar descarga" : downloadState === "pending" ? "Descargando…" : "Descargar"}
        </button>
        <div className="my-1 border-t border-white/10" />
        <div className="relative">
          <button className={cn(item, sub === "share" && "bg-highlight")} onClick={() => setSub(sub === "share" ? null : "share")}>
            <Share size={16} />
            Compartir
            {key("S")}
            <ChevronRight size={14} />
          </button>
          {sub === "share" ? (
            <div className="absolute top-0 left-full ml-1 w-48 rounded-md bg-elevated p-1 shadow-2xl ring-1 ring-white/10">
              <button className={item} onClick={run(copy)}>
                <Link2 size={14} />
                Copiar enlace
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
