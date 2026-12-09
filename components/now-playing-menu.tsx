"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Disc3,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  Link2,
  ListMusic,
  ListPlus,
  Loader2,
  MicVocal,
  Plus,
  Radio,
  Share,
  Timer,
  UserRound,
  Video,
} from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { usePlaylists } from "@/lib/playlists-context";
import { albumMap, artistIdForName } from "@/lib/data";
import { dzGet, ytTracks, type YtSong } from "@/lib/discover";
import { cn } from "@/lib/utils";
import type { Track } from "@/lib/types";

type Sub = "playlist" | "sleep" | "artist" | "share" | null;

const SLEEP_OPTIONS: Array<[string, number | "track"]> = [
  ["5 minutos", 5],
  ["10 minutos", 10],
  ["15 minutos", 15],
  ["30 minutos", 30],
  ["45 minutos", 45],
  ["1 hora", 60],
  ["Fin de la canción", "track"],
];

/** The YouTube video id behind a track, when its audio already comes from YouTube. */
function videoIdOf(track: Track) {
  return /^wm-yt:([\w-]{11})$/.exec(track.id)?.[1] || /[?&]id=([\w-]{11})/.exec(track.audio || "")?.[1] || "";
}

/** Song menu of the now playing panel ("…" next to the title), with keyboard shortcuts. */
export function NowPlayingMenu({
  track,
  anchor,
  credits,
  videoMode,
  onToggleVideo,
  onClose,
}: {
  track: Track;
  anchor: DOMRect;
  credits: string[];
  videoMode: boolean;
  onToggleVideo: () => void;
  onClose: () => void;
}) {
  const { isLiked, toggleLike, addToQueue, toast, sleepTimer, setSleepTimer, replaceUpcoming } = usePlayer();
  const { playlists, addTracks, createPlaylist } = usePlaylists();
  const router = useRouter();
  const [sub, setSub] = useState<Sub>(null);
  const [radioLoading, setRadioLoading] = useState(false);
  const liked = isLiked(track.id);
  const hasAlbum = albumMap.has(track.albumId) || /^(yt|dz)-/.test(track.albumId);
  const width = 330;
  const left = Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8));
  const top = Math.min(anchor.bottom + 6, window.innerHeight - 440);
  // Submenus open towards the side with room (the panel sits on the right edge).
  const subLeft = left > 240;

  const actions = useRef<Record<string, () => void>>({});
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const startRadio = async () => {
    setRadioLoading(true);
    try {
      const vid = videoIdOf(track);
      const q = vid ? `id=${vid}` : `title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`;
      const r = await dzGet<{ tracks: YtSong[] }>(`/yt/radio?${q}`);
      if (!r.tracks.length) throw new Error("empty");
      replaceUpcoming(ytTracks(r.tracks));
      toast(`Radio de “${track.title}”: ${r.tracks.length} canciones a continuación`);
      onClose();
    } catch {
      toast("No se pudo crear la radio de esta canción");
      setRadioLoading(false);
    }
  };

  const copyLink = () => {
    const url = track.spotifyUrl || `${window.location.origin}/album/${track.albumId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    toast("Enlace copiado");
  };

  actions.current = {
    p: () => setSub("playlist"),
    l: run(() => toggleLike(track.id)),
    q: run(() => addToQueue(track.id)),
    r: () => void startRadio(),
    a: () => hasAlbum && run(() => router.push(`/album/${track.albumId}`))(),
    s: () => setSub("share"),
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (sub) setSub(null);
        else onClose();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const fn = actions.current[e.key.toLowerCase()];
      if (fn) {
        e.preventDefault();
        e.stopPropagation();
        fn();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [sub, onClose]);

  const remaining = typeof sleepTimer === "number" ? Math.max(1, Math.round((sleepTimer - Date.now()) / 60000)) : null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[90]"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        role="menu"
        aria-label={`Opciones de ${track.title}`}
        className="menu-in fixed z-[100] rounded-md bg-[#282828] p-1 text-[14px] shadow-[0_16px_48px_rgba(0,0,0,0.7)]"
        style={{ left, top, width, transformOrigin: "top right" }}
      >
        <Item icon={<Plus size={18} />} label="Agregar a playlist" kbd="P" arrow open={sub === "playlist"} onEnter={() => setSub("playlist")} onClick={() => setSub("playlist")}>
          {sub === "playlist" ? (
            <SubMenu side={subLeft}>
              <SubItem
                icon={<Plus size={16} />}
                label="Nueva playlist"
                onClick={run(() => {
                  const id = createPlaylist(undefined, [track.id]);
                  toast("Playlist creada");
                  router.push(`/playlist/${id}`);
                })}
              />
              {playlists.length ? <hr className="my-1 border-white/10" /> : null}
              <div className="max-h-64 overflow-y-auto">
                {playlists.map((p) => (
                  <SubItem
                    key={p.id}
                    icon={<ListMusic size={16} />}
                    label={p.title}
                    onClick={run(() => toast(addTracks(p.id, [track.id]) ? `Añadida a ${p.title}` : `Ya está en ${p.title}`))}
                  />
                ))}
              </div>
            </SubMenu>
          ) : null}
        </Item>
        <Item
          icon={
            <span className="flex h-[18px] w-[18px] items-center justify-center rounded-[3px] bg-gradient-to-br from-[#450af5] to-[#8e8ee5]">
              <Heart size={10} fill="white" strokeWidth={0} />
            </span>
          }
          label={liked ? "Quitar de Tus me gusta" : "Agregar a Tus me gusta"}
          kbd="L"
          onEnter={() => setSub(null)}
          onClick={actions.current.l}
        />
        <Item icon={<ListPlus size={18} />} label="Agregar a la fila de reproducción" kbd="Q" onEnter={() => setSub(null)} onClick={actions.current.q} />
        <Item
          icon={<Timer size={18} />}
          label={remaining ? `Apagado automático · ${remaining} min` : sleepTimer === "track" ? "Apagado automático · fin de la canción" : "Apagado automático"}
          arrow
          active={!!sleepTimer}
          open={sub === "sleep"}
          onEnter={() => setSub("sleep")}
          onClick={() => setSub("sleep")}
        >
          {sub === "sleep" ? (
            <SubMenu side={subLeft}>
              {SLEEP_OPTIONS.map(([label, v]) => (
                <SubItem
                  key={label}
                  label={label}
                  onClick={run(() => {
                    setSleepTimer(v === "track" ? "track" : Date.now() + v * 60000);
                    toast(v === "track" ? "La música se pausará al terminar esta canción" : `La música se pausará en ${label}`);
                  })}
                />
              ))}
              {sleepTimer ? (
                <>
                  <hr className="my-1 border-white/10" />
                  <SubItem label="Desactivar apagado automático" onClick={run(() => (setSleepTimer(null), toast("Apagado automático desactivado")))} />
                </>
              ) : null}
            </SubMenu>
          ) : null}
        </Item>

        <hr className="mx-2 my-1 border-white/10" />

        <Item
          icon={radioLoading ? <Loader2 size={18} className="animate-spin" /> : <Radio size={18} />}
          label="Ir a radio de la canción"
          kbd="R"
          onEnter={() => setSub(null)}
          onClick={actions.current.r}
        />
        <Item icon={<MicVocal size={18} />} label="Ir al artista" arrow open={sub === "artist"} onEnter={() => setSub("artist")} onClick={() => setSub("artist")}>
          {sub === "artist" ? (
            <SubMenu side={subLeft}>
              {credits.map((name, i) => (
                <SubItem
                  key={name}
                  icon={<UserRound size={16} />}
                  label={name}
                  onClick={run(() => router.push(`/artist/${i === 0 ? track.artistId : artistIdForName(name)}`))}
                />
              ))}
            </SubMenu>
          ) : null}
        </Item>
        {hasAlbum ? <Item icon={<Disc3 size={18} />} label="Ir al álbum" kbd="A" onEnter={() => setSub(null)} onClick={actions.current.a} /> : null}
        <Item
          icon={<UserRound size={18} />}
          label="Ver créditos"
          onEnter={() => setSub(null)}
          onClick={run(() => document.getElementById("np-credits")?.scrollIntoView({ behavior: "smooth", block: "center" }))}
        />
        <Item
          icon={videoMode ? <ImageIcon size={18} /> : <Video size={18} />}
          label={videoMode ? "Ocultar video" : "Mostrar video"}
          onEnter={() => setSub(null)}
          onClick={run(onToggleVideo)}
        />

        <hr className="mx-2 my-1 border-white/10" />

        <Item icon={<Share size={18} />} label="Compartir" kbd="S" arrow open={sub === "share"} onEnter={() => setSub("share")} onClick={() => setSub("share")}>
          {sub === "share" ? (
            <SubMenu side={subLeft}>
              <SubItem icon={<Link2 size={16} />} label="Copiar enlace de la canción" onClick={run(copyLink)} />
              {track.spotifyUrl ? (
                <SubItem icon={<ExternalLink size={16} />} label="Abrir en Spotify" onClick={run(() => window.open(track.spotifyUrl, "_blank", "noreferrer"))} />
              ) : null}
            </SubMenu>
          ) : null}
        </Item>
      </div>
    </>,
    document.body
  );
}

function Item({
  icon,
  label,
  kbd,
  arrow,
  open,
  active,
  onClick,
  onEnter,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  kbd?: string;
  arrow?: boolean;
  open?: boolean;
  active?: boolean;
  onClick: () => void;
  onEnter: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="relative" onMouseEnter={onEnter}>
      <button
        role="menuitem"
        aria-haspopup={arrow || undefined}
        aria-expanded={arrow ? !!open : undefined}
        onClick={onClick}
        className={cn(
          "flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-left transition-colors hover:bg-white/10",
          open && "bg-white/10",
          active ? "text-spotify" : "text-white/90"
        )}
      >
        <span className="flex w-5 shrink-0 justify-center">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {kbd ? <span className="text-[12px] text-muted">{kbd}</span> : null}
        {arrow ? <ChevronRight size={16} className="text-white/80" fill="currentColor" /> : null}
      </button>
      {children}
    </div>
  );
}

function SubMenu({ side, children }: { side: boolean; children: React.ReactNode }) {
  return (
    <div
      role="menu"
      className={cn(
        "menu-in absolute top-0 z-10 w-[240px] rounded-md bg-[#282828] p-1 shadow-[0_16px_48px_rgba(0,0,0,0.7)]",
        side ? "right-full mr-1" : "left-full ml-1"
      )}
      style={{ transformOrigin: side ? "top right" : "top left" }}
    >
      {children}
    </div>
  );
}

function SubItem({ icon, label, onClick }: { icon?: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button role="menuitem" onClick={onClick} className="flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-left text-[14px] text-white/90 transition-colors hover:bg-white/10">
      {icon ? <span className="flex w-4 shrink-0 justify-center text-muted">{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}
