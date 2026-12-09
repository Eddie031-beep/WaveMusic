"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ExternalLink, GripHorizontal, Image as ImageIcon, Pause, Play, Plus, Repeat, Repeat1, Share, Shuffle, SkipBack, SkipForward, Video, Volume1, Volume2, VolumeX, X, Loader2 } from "lucide-react";
import { usePlayer, useProgress } from "@/lib/player-context";
import { setMiniOpen, useMiniOpen } from "@/lib/mini-player";
import { cn, formatTime } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { lookupVideo } from "@/components/now-playing-panel";
import { MusicVideo } from "@/components/video-player";

const POS_KEY = "wavemusic:mini-pos";
const MIN_W = 240;
const MAX_W = 720;
type Pos = { x: number; y: number; w: number; video: boolean };

type PipWindow = Window & typeof globalThis;
declare global {
  interface Window {
    documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<PipWindow> };
  }
}

/**
 * Floating mini player: the video (or the cover) with basic controls. Drag it anywhere in the
 * app, resize it from the corner, or pop it out to its own always-on-top window.
 */
export function MiniPlayer() {
  const open = useMiniOpen();
  const [pos, setPos] = useState<Pos | null>(null);
  const [pip, setPip] = useState<PipWindow | null>(null);

  useEffect(() => {
    if (!open || pos) return;
    let saved: Partial<Pos> = {};
    try {
      saved = JSON.parse(localStorage.getItem(POS_KEY) || "{}");
    } catch {
      /* ignore */
    }
    const w = Math.min(MAX_W, Math.max(MIN_W, saved.w ?? 360));
    setPos(
      clamp({
        w,
        x: saved.x ?? window.innerWidth - w - 24,
        y: saved.y ?? window.innerHeight - 110 - w * 1.1,
        video: saved.video ?? true,
      })
    );
  }, [open, pos]);

  const save = useCallback((p: Pos) => {
    try {
      localStorage.setItem(POS_KEY, JSON.stringify(p));
    } catch {
      /* ignore */
    }
  }, []);

  // Keep it on screen when the window shrinks.
  useEffect(() => {
    const onResize = () => setPos((p) => (p ? clamp(p) : p));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!open && pip) pip.close();
  }, [open, pip]);

  const popOut = async () => {
    const api = window.documentPictureInPicture;
    if (!api || !pos) return;
    const win = await api.requestWindow({ width: Math.round(pos.w), height: Math.round(mediaH(pos.w, pos.video) + 118) });
    // Copy the app's styles so the pop-out looks the same.
    for (const node of document.querySelectorAll('style, link[rel="stylesheet"]')) win.document.head.appendChild(node.cloneNode(true));
    win.document.body.className = "bg-black text-white m-0";
    win.addEventListener("pagehide", () => setPip(null));
    setPip(win);
  };

  if (!open || !pos) return null;

  if (pip) {
    return createPortal(
      <Card pos={pos} setPos={setPos} save={save} inWindow onPopOut={null} onClose={() => setMiniOpen(false)} onBack={() => pip.close()} />,
      pip.document.body
    );
  }
  return (
    <Card
      pos={pos}
      setPos={setPos}
      save={save}
      onPopOut={typeof window !== "undefined" && window.documentPictureInPicture ? popOut : null}
      onClose={() => setMiniOpen(false)}
    />
  );
}

/** Video is 16:9; the cover view is a bit taller, like a card. */
function mediaH(w: number, video: boolean) {
  return (w - 16) * (video ? 0.5625 : 0.82);
}

function clamp(p: Pos): Pos {
  const w = Math.min(MAX_W, Math.max(MIN_W, Math.min(p.w, window.innerWidth - 16)));
  const h = mediaH(w, p.video) + 118;
  return { ...p, w, x: Math.min(Math.max(8, p.x), window.innerWidth - w - 8), y: Math.min(Math.max(8, p.y), window.innerHeight - h - 8) };
}

function Card({
  pos,
  setPos,
  save,
  inWindow,
  onPopOut,
  onClose,
  onBack,
}: {
  pos: Pos;
  setPos: (p: Pos) => void;
  save: (p: Pos) => void;
  inWindow?: boolean;
  onPopOut: (() => void) | null;
  onClose: () => void;
  onBack?: () => void;
}) {
  const { currentTrack, isPlaying, togglePlay, next, previous, duration, isLiked, toggleLike, audioRef, seek, muted, volume, toggleMute, shuffle, toggleShuffle, repeat, cycleRepeat, toast } = usePlayer();
  const progress = useProgress();
  const [video, setVideo] = useState<{ trackId: string; id: string | null; duration: number } | null>(null);
  const dragRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pos.video || !currentTrack || video?.trackId === currentTrack.id) return;
    let cancelled = false;
    lookupVideo(currentTrack)
      .then((v) => !cancelled && setVideo({ trackId: currentTrack.id, id: v?.id ?? null, duration: v?.duration ?? 0 }))
      .catch(() => !cancelled && setVideo({ trackId: currentTrack.id, id: null, duration: 0 }));
    return () => {
      cancelled = true;
    };
  }, [pos.video, currentTrack, video?.trackId]);

  const startDrag = (e: React.PointerEvent) => {
    if (inWindow || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const sx = e.clientX - pos.x;
    const sy = e.clientY - pos.y;
    let last = pos;
    const move = (ev: PointerEvent) => {
      last = clamp({ ...pos, x: ev.clientX - sx, y: ev.clientY - sy });
      setPos(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      save(last);
    };
    document.body.style.cursor = "grabbing";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX;
    const sw = pos.w;
    let last = pos;
    const move = (ev: PointerEvent) => {
      last = clamp({ ...pos, w: sw + (ev.clientX - sx) });
      setPos(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      save(last);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const toggleVideo = () => {
    const p = { ...pos, video: !pos.video };
    setPos(p);
    save(p);
  };

  const v = currentTrack && video?.trackId === currentTrack.id ? video : null;
  const liked = currentTrack ? isLiked(currentTrack.id) : false;
  const pct = duration ? (progress / duration) * 100 : 0;
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  const share = () => {
    if (!currentTrack) return;
    navigator.clipboard?.writeText(currentTrack.spotifyUrl || `${window.location.origin}/album/${currentTrack.albumId}`).catch(() => {});
    toast("Enlace copiado");
  };

  return (
    <div
      ref={dragRef}
      role="dialog"
      aria-label="Reproductor en miniatura"
      className={cn(
        "group/mini flex flex-col bg-[#121212] p-2 pt-0 text-white shadow-[0_16px_48px_rgba(0,0,0,0.7)] select-none",
        inWindow ? "fixed inset-0" : "panel-in fixed z-[70] rounded-xl ring-1 ring-white/10 max-md:hidden"
      )}
      style={inWindow ? undefined : { left: pos.x, top: pos.y, width: pos.w }}
    >
      {/* Top strip: drag handle in the middle, close on the right */}
      <div onPointerDown={startDrag} className={cn("relative flex h-8 items-center justify-center", !inWindow && "cursor-grab active:cursor-grabbing")}>
        <div className="absolute left-0 flex gap-0.5 opacity-0 transition group-hover/mini:opacity-100">
          <SmallBtn label={pos.video ? "Ver portada" : "Ver video"} onClick={toggleVideo}>
            {pos.video ? <ImageIcon size={14} /> : <Video size={14} />}
          </SmallBtn>
          {onPopOut ? (
            <SmallBtn label="Sacar a una ventana aparte" onClick={onPopOut}>
              <ExternalLink size={14} />
            </SmallBtn>
          ) : null}
          {onBack ? (
            <SmallBtn label="Volver a la app" onClick={onBack}>
              <ExternalLink size={14} className="rotate-180" />
            </SmallBtn>
          ) : null}
        </div>
        {!inWindow ? <GripHorizontal size={18} className="text-white/50" /> : null}
        <div className="absolute right-0">
          <SmallBtn label="Cerrar reproductor en miniatura" onClick={onClose}>
            <X size={18} />
          </SmallBtn>
        </div>
      </div>

      {/* Media with the controls on top (on hover) */}
      <div
        className={cn("relative w-full overflow-hidden rounded-lg bg-black", inWindow && "min-h-0 flex-1")}
        style={inWindow ? undefined : { height: mediaH(pos.w, pos.video) }}
      >
        {currentTrack ? (
          pos.video && v?.id ? (
            <MusicVideo
              key={v.id}
              videoId={v.id}
              height={480}
              synced={!currentTrack.duration || Math.abs(v.duration - (duration || currentTrack.duration)) <= 6}
              isPlaying={isPlaying}
              audioRef={audioRef}
              cover={currentTrack.cover}
            />
          ) : (
            <div key={currentTrack.id} className="cover-in absolute inset-0 flex items-center justify-center overflow-hidden">
              <CoverImage src={currentTrack.cover} alt="" rounded="rounded-none" className="absolute inset-0 h-full w-full scale-110 opacity-50 blur-2xl" />
              <CoverImage src={currentTrack.cover} alt={currentTrack.album} rounded="rounded-md" className="relative aspect-square h-[80%] shadow-2xl" />
              {pos.video && !v ? <Loader2 size={18} className="absolute right-3 bottom-3 animate-spin text-white/70" /> : null}
            </div>
          )
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">Aún no suena nada</div>
        )}

        <div className="absolute inset-0 flex flex-col justify-end bg-black/45 opacity-0 transition duration-200 group-hover/mini:opacity-100">
          <div className="flex flex-1 items-center justify-center gap-[clamp(6px,2.5vw,18px)] px-2">
            <RoundBtn label={muted ? "Activar sonido" : "Silenciar"} onClick={toggleMute}>
              <VolumeIcon size={20} />
            </RoundBtn>
            <RoundBtn label="Aleatorio" onClick={toggleShuffle} active={shuffle}>
              <Shuffle size={20} />
            </RoundBtn>
            <RoundBtn label="Anterior" onClick={previous}>
              <SkipBack size={22} fill="currentColor" />
            </RoundBtn>
            <button
              onClick={togglePlay}
              aria-label={isPlaying ? "Pausar" : "Reproducir"}
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:scale-105 active:scale-95"
            >
              {isPlaying ? <Pause size={26} fill="currentColor" strokeWidth={0} /> : <Play size={26} fill="currentColor" strokeWidth={0} className="ml-1" />}
            </button>
            <RoundBtn label="Siguiente" onClick={next}>
              <SkipForward size={22} fill="currentColor" />
            </RoundBtn>
            <RoundBtn label="Repetir" onClick={cycleRepeat} active={repeat !== "off"}>
              {repeat === "one" ? <Repeat1 size={20} /> : <Repeat size={20} />}
            </RoundBtn>
            <RoundBtn label="Compartir" onClick={share}>
              <Share size={20} />
            </RoundBtn>
          </div>
          <div className="px-3 pb-2.5">
            <div className="mb-1 flex justify-between text-[12px] font-medium tabular-nums text-white/90">
              <span>{formatTime(progress)}</span>
              <span>{formatTime(duration)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(progress, duration || 0)}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Posición de la canción"
              className="block h-1 w-full cursor-pointer appearance-none rounded-full outline-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
              style={{ background: `linear-gradient(to right, #fff ${pct}%, rgba(255,255,255,0.3) ${pct}%)` }}
            />
          </div>
        </div>
        {/* thin progress line while the controls are hidden */}
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/20 transition group-hover/mini:opacity-0">
          <div className="h-full bg-white" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {currentTrack ? (
        <div className="flex items-center gap-3 px-1 pt-2.5 pb-1">
          <div className="min-w-0 flex-1">
            <Marquee text={currentTrack.title} className="text-[19px] font-extrabold tracking-tight" />
            <p className="truncate text-[13px] text-muted">{currentTrack.artist}</p>
          </div>
          <button
            onClick={() => toggleLike(currentTrack.id)}
            aria-label={liked ? "Quitar de Tus me gusta" : "Guardar en Tus me gusta"}
            title={liked ? "Quitar de Tus me gusta" : "Guardar en Tus me gusta"}
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition hover:scale-105",
              liked ? "bg-spotify text-black" : "border-2 border-white/80 text-white hover:border-white"
            )}
          >
            {liked ? <Check size={18} strokeWidth={3} /> : <Plus size={18} strokeWidth={2.5} />}
          </button>
        </div>
      ) : null}

      {!inWindow ? (
        <div
          onPointerDown={startResize}
          title="Arrastra para cambiar el tamaño"
          className="absolute right-0.5 bottom-0.5 h-4 w-4 cursor-nwse-resize opacity-40 transition group-hover/mini:opacity-100"
          style={{ background: "linear-gradient(135deg, transparent 55%, rgba(255,255,255,0.7) 55%, rgba(255,255,255,0.7) 62%, transparent 62%, transparent 75%, rgba(255,255,255,0.7) 75%, rgba(255,255,255,0.7) 82%, transparent 82%)" }}
        />
      ) : null}
    </div>
  );
}

/** Long titles scroll back and forth instead of being cut. */
function Marquee({ text, className }: { text: string; className?: string }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  useEffect(() => {
    const measure = () => {
      if (!outer.current || !inner.current) return;
      setShift(Math.max(0, inner.current.scrollWidth - outer.current.clientWidth));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (outer.current) ro.observe(outer.current);
    return () => ro.disconnect();
  }, [text]);
  return (
    <div ref={outer} className={cn("overflow-hidden whitespace-nowrap", className)}>
      <span
        key={text}
        ref={inner}
        className={cn("inline-block", shift > 0 && "marquee")}
        style={shift > 0 ? ({ "--shift": `-${shift}px`, animationDuration: `${4 + shift / 30}s` } as React.CSSProperties) : undefined}
      >
        {text}
      </span>
    </div>
  );
}

function SmallBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white">
      {children}
    </button>
  );
}

function RoundBtn({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn("relative shrink-0 p-1 transition hover:scale-110", active ? "text-spotify" : "text-white")}
    >
      {children}
      {active ? <span className="absolute -bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-spotify" /> : null}
    </button>
  );
}


