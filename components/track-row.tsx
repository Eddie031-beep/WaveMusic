"use client";

import Link from "next/link";
import { Heart, MoreHorizontal, Clock3, Play, Plus, ListPlus, Disc3, MicVocal, Link2, ExternalLink, ChevronRight, ListMusic, Trash2, CircleCheck, Radio, ArrowDownToLine } from "lucide-react";
import { memo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { usePlaylists } from "@/lib/playlists-context";
import { usePlayer } from "@/lib/player-context";
import { useTrackView } from "@/lib/track-view";
import { downloadTracks, removeDownloads, trackDownloadState, useDownloads } from "@/lib/downloads";
import { startSongRadio } from "@/lib/radio";
import { cn, formatTime } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import type { Track } from "@/lib/types";
import { albumMap, artistMap } from "@/lib/data";

type Props = {
  track: Track;
  index: number;
  contextIds: string[];
  showAlbum?: boolean;
  /** Third column shows the real play count instead of the album (artist and album pages). */
  showPlays?: boolean;
  showCover?: boolean;
  showAdded?: boolean;
  /** When the row is shown inside one of your playlists. */
  playlistId?: string;
  /** Adds a "Fecha en que se agregó" column with this text ("" when the date is unknown). */
  addedText?: string;
};

// Column layouts (from the @3xl width up), with and without the "added" date column.
const COLS = {
  list: "@3xl:grid-cols-[16px_4fr_2fr_minmax(100px,1fr)_40px]",
  listDate: "@3xl:grid-cols-[16px_4fr_2fr_minmax(110px,1.2fr)_minmax(100px,1fr)_40px]",
  compact: "@3xl:grid-cols-[16px_4fr_2fr_minmax(100px,1.4fr)_minmax(120px,auto)]",
  compactDate: "@3xl:grid-cols-[16px_4fr_2fr_minmax(100px,1.4fr)_minmax(110px,1fr)_minmax(120px,auto)]",
};

type Player = ReturnType<typeof usePlayer>;

/**
 * Thin shell: reads the player and hands the row only what concerns it (is it the current song,
 * is it playing, is it liked). The row itself is memoized, so a list of hundreds of songs doesn't
 * re-render every row on each player change (play, buffering, next song...).
 */
export function TrackRow(props: Props) {
  const player = usePlayer();
  const actions = useRef(player);
  actions.current = player;
  const active = player.currentTrack?.id === props.track.id;
  return (
    <TrackRowView
      {...props}
      active={active}
      isPlaying={active && player.isPlaying}
      liked={player.isLiked(props.track.id)}
      actions={actions}
    />
  );
}

const TrackRowView = memo(function TrackRowView({
  track,
  index,
  contextIds,
  showAlbum = true,
  showPlays = false,
  showCover = true,
  showAdded = true,
  playlistId,
  addedText,
  active,
  isPlaying,
  liked,
  actions,
}: Props & { active: boolean; isPlaying: boolean; liked: boolean; actions: RefObject<Player> }) {
  // Through the ref, so a click always uses the player's current functions.
  const playTrack = (id: string, ids?: string[]) => actions.current.playTrack(id, ids);
  const togglePlay = () => actions.current.togglePlay();
  const toggleLike = (id: string) => actions.current.toggleLike(id);
  const addToQueue = (id: string) => actions.current.addToQueue(id);
  const dur = track.duration ? formatTime(track.duration) : "—";
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const compact = useTrackView() === "compact";
  const downloaded = trackDownloadState(useDownloads(), track) === "done";
  const explicit = track.explicit ? (
    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] bg-muted/40 text-[9px] font-bold text-white/80">
      E
    </span>
  ) : null;
  const artistLink =
    artistMap.has(track.artistId) || track.artistId.startsWith("wm-artist-") ? (
      // Touch screens: tapping anywhere on the row plays it (the artist is one tap away in "⋯").
      <Link href={`/artist/${track.artistId}`} onClick={(e) => e.stopPropagation()} className="truncate hover:text-white hover:underline [@media(hover:none)]:pointer-events-none">
        {track.artist}
      </Link>
    ) : (
      <span className="truncate">{track.artist}</span>
    );

  const openMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setMenu({
      x: Math.min(e.clientX, window.innerWidth - 240),
      y: Math.min(e.clientY, window.innerHeight - 230),
    });
  };

  return (
    <div
      onClick={(e) => {
        // One tap plays (like the mobile apps); taps on the row's own buttons and links keep their action.
        if ((e.target as HTMLElement).closest("button, a, input, [role=menu], [role=dialog]")) return;
        if (!active) playTrack(track.id, contextIds);
      }}
      className={cn(
        "group grid cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-4 rounded-md px-4 text-sm text-muted transition hover:bg-white/10",
        compact ? cn("py-1.5", addedText !== undefined ? COLS.compactDate : COLS.compact) : cn("py-2", addedText !== undefined ? COLS.listDate : COLS.list),
        active && "text-white"
      )}
    >
      <div className="flex h-4 w-4 items-center justify-center">
        {active && isPlaying ? (
          <button
            onClick={() => togglePlay()}
            aria-label="Pause"
            className="flex items-end gap-[2px] text-spotify"
          >
            <span className="eq-bar h-3 w-[2px] bg-spotify" />
            <span className="eq-bar h-4 w-[2px] bg-spotify" />
            <span className="eq-bar h-2 w-[2px] bg-spotify" />
          </button>
        ) : (
          <>
            <span className={cn("text-sm tabular-nums group-hover:hidden", active ? "text-spotify" : "text-muted")}>
              {index + 1}
            </span>
            <button
              onClick={() => playTrack(track.id, contextIds)}
              aria-label={`Play ${track.title}`}
              className="hidden text-white group-hover:block"
            >
              <Play size={14} fill="currentColor" strokeWidth={0} />
            </button>
          </>
        )}
      </div>

      <div className="flex min-w-0 items-center gap-3">
        {compact ? null : showCover && showPlays && /^(yt|dz)-/.test(track.albumId) ? (
          <Link href={`/album/${track.albumId}`} onClick={(e) => e.stopPropagation()} title={`Ir al álbum ${track.album}`} className="shrink-0 [@media(hover:none)]:pointer-events-none">
            <CoverImage src={track.cover} alt={track.album} className="h-10 w-10 transition hover:opacity-80" />
          </Link>
        ) : showCover ? (
          <CoverImage
            src={track.cover}
            alt={track.album}
            className={cn("h-10 w-10 shrink-0", !track.audio && "opacity-70")}
          />
        ) : null}
        {compact ? (
          <div className="flex min-w-0 items-center gap-2">
            <p className={cn("truncate text-[15px] font-medium", active ? "text-spotify" : "text-white")}>{track.title}</p>
            {explicit}
          </div>
        ) : (
          <div className="min-w-0">
            <p className={cn("truncate text-[15px] font-medium", active ? "text-spotify" : "text-white")}>
              {track.title}
            </p>
            <div className="flex items-center gap-1.5 truncate text-[13px]">
              {explicit}
              {artistLink}
            </div>
          </div>
        )}
      </div>

      {compact ? <div className="hidden min-w-0 truncate text-[13px] @3xl:block">{artistLink}</div> : null}

      <div className={cn("hidden min-w-0 @3xl:block", compact && showPlays && "text-right")}>
        {showPlays ? (
          <span className="block truncate text-[13px] tabular-nums">{track.plays ?? ""}</span>
        ) : showAlbum && !albumMap.has(track.albumId) && !/^(yt|dz)-/.test(track.albumId) ? (
          <span className="block truncate text-[13px]">{track.album}</span>
        ) : showAlbum ? (
          <Link
            href={`/album/${track.albumId}`}
            onClick={(e) => e.stopPropagation()}
            className="block truncate text-[13px] hover:text-white hover:underline"
            title={track.album}
          >
            {track.album}
          </Link>
        ) : null}
      </div>

      {addedText !== undefined ? <div className="hidden truncate text-[13px] @3xl:block">{addedText}</div> : null}

      <div className="hidden items-center gap-4 justify-end pr-2 text-[13px] tabular-nums @3xl:flex">
        {showAdded ? (
          <button
            onClick={() => addToQueue(track.id)}
            aria-label="Agregar a la fila"
            className="opacity-0 transition group-hover:opacity-100 hover:text-white"
          >
            <Plus size={16} />
          </button>
        ) : null}
        <button
          onClick={() => toggleLike(track.id)}
          aria-label={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
          className={cn(
            "transition hover:text-white",
            liked ? "text-spotify opacity-100" : "opacity-0 group-hover:opacity-100"
          )}
        >
          <Heart size={16} fill={liked ? "currentColor" : "none"} />
        </button>
        {downloaded ? (
          <span title="Descargada" className="text-spotify">
            <CircleCheck size={16} fill="currentColor" stroke="#121212" />
          </span>
        ) : null}
        <span>{dur}</span>
        <button
          onClick={openMenu}
          onContextMenu={openMenu}
          aria-label="More options"
          className="opacity-0 transition group-hover:opacity-100 hover:text-white"
        >
          <MoreHorizontal size={16} />
        </button>
      </div>

      <div className="flex items-center justify-end text-[13px] tabular-nums @3xl:hidden">
        <button
          onClick={openMenu}
          onContextMenu={openMenu}
          aria-label="More options"
          // Touch screens have no hover: always visible there, with a finger-sized target.
          className="mr-3 opacity-0 transition group-hover:opacity-100 [@media(hover:none)]:order-last [@media(hover:none)]:mr-0 [@media(hover:none)]:-my-2 [@media(hover:none)]:p-3 [@media(hover:none)]:text-white [@media(hover:none)]:opacity-100"
        >
          <MoreHorizontal size={18} />
        </button>
        <button
          onClick={() => toggleLike(track.id)}
          aria-label={liked ? "Quitar de Tus me gusta" : "Guardar en Tus me gusta"}
          // Touch: an invisible heart would get tapped by accident, so only the liked one shows.
          className={cn("mr-3", liked ? "text-spotify" : "opacity-0 group-hover:opacity-100 [@media(hover:none)]:hidden")}
        >
          <Heart size={16} fill={liked ? "currentColor" : "none"} />
        </button>
        {dur}
      </div>

      {menu ? (
        <TrackMenu track={track} x={menu.x} y={menu.y} playlistId={playlistId} onClose={() => setMenu(null)} />
      ) : null}
    </div>
  );
});

export function TrackMenu({
  track,
  x,
  y,
  playlistId,
  onClose,
}: {
  track: Track;
  x: number;
  y: number;
  playlistId?: string;
  onClose: () => void;
}) {
  const { addToQueue, toast, replaceUpcoming } = usePlayer();
  const downloadState = trackDownloadState(useDownloads(), track);
  const { playlists, addTracks, createPlaylist, removeTrack, getPlaylist } = usePlaylists();
  const router = useRouter();
  const [pickOpen, setPickOpen] = useState(false);
  const top = Math.max(8, Math.min(y, window.innerHeight - (pickOpen ? 420 : 300)));
  const item =
    "flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-[13px] text-muted transition hover:bg-highlight hover:text-white";

  return (
    <>
      <div
        className="fixed inset-0 z-[90]"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div className="fixed z-[100] w-[224px] rounded-md bg-elevated p-1 shadow-2xl ring-1 ring-white/10 slide-in" style={{ left: x, top }}>
        <button className={cn(item, pickOpen && "bg-highlight text-white")} onClick={() => setPickOpen((o) => !o)}>
          <Plus size={16} />
          <span className="flex-1">Añadir a playlist</span>
          <ChevronRight size={14} className={cn("transition", pickOpen && "rotate-90")} />
        </button>
        {pickOpen ? (
          <div className="mb-1 ml-3 max-h-56 overflow-y-auto border-l border-white/10 pl-1">
            <button
              className={item}
              onClick={() => {
                const id = createPlaylist(undefined, [track.id]);
                toast("Playlist creada");
                onClose();
                router.push(`/playlist/${id}`);
              }}
            >
              <Plus size={14} />
              Nueva playlist
            </button>
            {playlists.map((p) => (
              <button
                key={p.id}
                className={item}
                onClick={() => {
                  const added = addTracks(p.id, [track.id]);
                  toast(added ? `Añadida a ${p.title}` : `Ya está en ${p.title}`);
                  onClose();
                }}
              >
                <ListMusic size={14} />
                <span className="truncate">{p.title}</span>
              </button>
            ))}
          </div>
        ) : null}
        {playlistId ? (
          <button
            className={item}
            onClick={() => {
              removeTrack(playlistId, track.id);
              toast(`Quitada de ${getPlaylist(playlistId)?.title ?? "la playlist"}`);
              onClose();
            }}
          >
            <Trash2 size={16} />
            Quitar de esta playlist
          </button>
        ) : null}
        <button
          className={item}
          onClick={() => {
            addToQueue(track.id);
            onClose();
          }}
        >
          <ListPlus size={16} />
          Agregar a la fila
        </button>
        <button
          className={item}
          onClick={() => {
            onClose();
            void startSongRadio(track, replaceUpcoming, toast);
          }}
        >
          <Radio size={16} />
          Ir a radio de la canción
        </button>
        <button
          className={item}
          onClick={() => {
            onClose();
            if (downloadState === "done") {
              void removeDownloads([track]);
              toast("Descarga eliminada");
            } else {
              toast("Descargando…");
              void downloadTracks([track]);
            }
          }}
        >
          <ArrowDownToLine size={16} />
          {downloadState === "done" ? "Eliminar descarga" : downloadState === "pending" ? "Descargando…" : "Descargar"}
        </button>
        {albumMap.has(track.albumId) || /^(yt|dz)-/.test(track.albumId) ? (
          <Link href={`/album/${track.albumId}`} onClick={onClose} className={item}>
            <Disc3 size={16} />
            Ir al álbum
          </Link>
        ) : null}
        {artistMap.has(track.artistId) ? (
          <Link href={`/artist/${track.artistId}`} onClick={onClose} className={item}>
            <MicVocal size={16} />
            Ir al artista
          </Link>
        ) : null}
        {track.spotifyUrl ? (
          <a
            href={track.spotifyUrl}
            target="_blank"
            rel="noreferrer"
            onClick={onClose}
            className={item}
          >
            <ExternalLink size={16} />
            Abrir en Spotify
          </a>
        ) : null}
        <button
          className={item}
          onClick={() => {
            try {
              navigator.clipboard.writeText(`${window.location.origin}/album/${track.albumId}`);
            } catch {
              // clipboard unavailable in this context
            }
            toast("Enlace copiado");
            onClose();
          }}
        >
          <Link2 size={16} />
          Copiar enlace
        </button>
      </div>
    </>
  );
}

export type ListSortKey = "added" | "title" | "artist" | "album";

export function TrackListHeader({
  showAlbum = true,
  showPlays = false,
  showDate = false,
  sort,
  onSort,
}: {
  showAlbum?: boolean;
  showAdded?: boolean;
  showPlays?: boolean;
  /** The "Fecha en que se agregó" column (rows get it with `addedText`). */
  showDate?: boolean;
  /** The column the list is sorted by gets a small green arrow; clicking a column sorts by it. */
  sort?: { key: ListSortKey; desc: boolean };
  onSort?: (key: ListSortKey) => void;
}) {
  const compact = useTrackView() === "compact";
  const col = (key: ListSortKey, label: string, className?: string) => {
    const on = sort?.key === key;
    const arrow = on ? (
      <span className={cn("text-[9px] text-spotify", !sort!.desc && "rotate-180")} aria-hidden>
        ▼
      </span>
    ) : null;
    return onSort ? (
      <button
        onClick={() => onSort(key)}
        className={cn("flex min-w-0 items-center gap-1.5 text-left transition hover:text-white", on && "text-white", className)}
      >
        <span className="truncate">{label}</span>
        {arrow}
      </button>
    ) : (
      <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
        <span className="truncate">{label}</span>
        {arrow}
      </span>
    );
  };
  const date = showDate ? col("added", "Fecha en que se agregó", "hidden @3xl:flex") : null;
  if (compact) {
    return (
      <div className={cn("mb-2 grid grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-4 border-b border-white/10 px-4 pb-2 text-[13px] text-muted", showDate ? COLS.compactDate : COLS.compact)}>
        <span className="text-center">#</span>
        {col("title", "Título")}
        {col("artist", "Artista", "hidden @3xl:flex")}
        {showPlays ? (
          <span className="hidden text-right @3xl:block">Reproducciones</span>
        ) : showAlbum ? (
          col("album", "Álbum", "hidden @3xl:flex")
        ) : (
          <span className="hidden @3xl:block" />
        )}
        {date}
        <span className="flex justify-end pr-2">
          <Clock3 size={14} />
        </span>
      </div>
    );
  }
  return (
    <div className={cn("mb-2 grid grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-4 border-b border-white/10 px-4 pb-2 text-[13px] text-muted", showDate ? COLS.listDate : COLS.list)}>
      <span className="text-center">#</span>
      {col("title", "Título")}
      {showPlays ? (
        <span className="hidden @3xl:block">Reproducciones</span>
      ) : showAlbum ? (
        col("album", "Álbum", "hidden @3xl:flex")
      ) : (
        <span className="hidden @3xl:block" />
      )}
      {date}
      <span className="flex justify-end pr-2">
        <Clock3 size={14} />
      </span>
      <span className="hidden @3xl:block" />
    </div>
  );
}
