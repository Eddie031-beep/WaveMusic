"use client";

import Link from "next/link";
import {
  ListMusic,
  Volume2,
  Volume1,
  VolumeX,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Mic2,
  MonitorSpeaker,
  Heart,
  PictureInPicture2,
  SlidersHorizontal,
  RotateCcw,
  X,
  Maximize2,
  Minimize2,
  Loader2,
} from "lucide-react";
import { useState } from "react";
import { EQ_PRESETS, usePlayer, useProgress } from "@/lib/player-context";
import { cn, formatTime } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { setMiniOpen, useMiniOpen } from "@/lib/mini-player";
import { setFullView, setPlayingSheet, setRightView, useFullView, useRightView } from "@/lib/right-panel";

export function PlayerBar() {
  const miniOpen = useMiniOpen();
  const progress = useProgress();
  const {
    currentTrack,
    isPlaying,
    duration,
    togglePlay,
    next,
    previous,
    seek,
    volume,
    muted,
    setVolume,
    toggleMute,
    shuffle,
    toggleShuffle,
    repeat,
    cycleRepeat,
    isLiked,
    toggleLike,
    setShowNowPlaying,
    resolving,
  } = usePlayer();

  const view = useRightView();
  const fullOpen = useFullView();
  const queueOpen = view === "queue" || view === "recent";
  const devicesOpen = view === "devices";
  const [eqOpen, setEqOpen] = useState(false);
  const liked = currentTrack ? isLiked(currentTrack.id) : false;
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  const pct = duration ? Math.min(100, (progress / duration) * 100) : 0;

  return (
    <>
    {/* Phones: compact card above the bottom navigation; tap it to open the full player. */}
    {currentTrack ? (
      <div className="relative z-40 shrink-0 px-2 pb-1 md:hidden">
        <div className="relative flex items-center gap-1 overflow-hidden rounded-md bg-highlight py-2 pr-1 pl-2">
          <button
            onClick={() => setPlayingSheet(true)}
            aria-label={`Abrir reproductor: ${currentTrack.title}`}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <CoverImage src={currentTrack.cover} alt="" rounded="rounded" className="h-10 w-10 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-white">{currentTrack.title}</span>
              <span className="block truncate text-[12px] text-muted">{currentTrack.artist}</span>
            </span>
          </button>
          <button
            onClick={() => toggleLike(currentTrack.id)}
            aria-label={liked ? "Quitar de Tus me gusta" : "Guardar en Tus me gusta"}
            className={cn("flex h-11 w-11 shrink-0 items-center justify-center", liked ? "text-spotify" : "text-white")}
          >
            <Heart size={22} fill={liked ? "currentColor" : "none"} />
          </button>
          <button
            onClick={togglePlay}
            aria-label={isPlaying ? "Pausar" : "Reproducir"}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-white"
          >
            {resolving && isPlaying ? (
              <Loader2 size={24} className="animate-spin" />
            ) : isPlaying ? (
              <Pause size={26} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={26} fill="currentColor" strokeWidth={0} />
            )}
          </button>
          <div className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-white/25">
            <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
    ) : null}
    <footer className="relative z-40 hidden h-[72px] shrink-0 items-center justify-between gap-2 bg-black px-4 pb-2 md:flex">
      <div className="flex min-w-0 flex-1 items-center gap-3 md:w-[30%] md:flex-none">
        {currentTrack ? (
          <>
            <Link href={`/album/${currentTrack.albumId}`} className="shrink-0">
              <CoverImage src={currentTrack.cover} alt={currentTrack.album} className="h-14 w-14" />
            </Link>
            <div className="min-w-0">
              <Link
                href={`/album/${currentTrack.albumId}`}
                className="block truncate text-sm font-medium text-white hover:underline"
              >
                {currentTrack.title}
              </Link>
              <Link
                href={`/artist/${currentTrack.artistId}`}
                className="block truncate text-xs text-muted hover:text-white hover:underline"
              >
                {currentTrack.artist}
              </Link>
            </div>
            <button
              onClick={() => toggleLike(currentTrack.id)}
              aria-label={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
              className={cn(
                "ml-1 shrink-0 p-1 transition hover:scale-105",
                liked ? "text-spotify" : "text-muted hover:text-white"
              )}
            >
              <Heart size={16} fill={liked ? "currentColor" : "none"} />
            </button>
            <button
              onClick={() => setMiniOpen(!miniOpen)}
              className={cn("hidden shrink-0 p-1 transition hover:text-white xl:block", miniOpen ? "text-spotify" : "text-muted")}
              aria-label={miniOpen ? "Cerrar reproductor en miniatura" : "Abrir el reproductor en miniatura"}
              title={miniOpen ? "Cerrar reproductor en miniatura" : "Abrir el reproductor en miniatura"}
            >
              <PictureInPicture2 size={16} />
            </button>
          </>
        ) : (
          <div className="h-14 w-14 rounded bg-elevated" />
        )}
      </div>

      <div className="flex max-w-[722px] flex-1 flex-col items-center gap-1.5">
        <div className="flex items-center gap-4">
          <button
            onClick={toggleShuffle}
            aria-label="Enable shuffle"
            className={cn(
              "relative p-1 transition hover:text-white",
              shuffle ? "text-spotify" : "text-muted"
            )}
          >
            <Shuffle size={16} />
            {shuffle ? <span className="absolute -bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-spotify" /> : null}
          </button>
          <button onClick={previous} aria-label="Previous" className="p-1 text-muted transition hover:text-white">
            <SkipBack size={16} fill="currentColor" />
          </button>
          <button
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black transition hover:scale-105"
          >
            {resolving && isPlaying ? (
              <Loader2 size={16} className="animate-spin" />
            ) : isPlaying ? (
              <Pause size={16} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={16} fill="currentColor" strokeWidth={0} className="ml-0.5" />
            )}
          </button>
          <button onClick={next} aria-label="Next" className="p-1 text-muted transition hover:text-white">
            <SkipForward size={16} fill="currentColor" />
          </button>
          <button
            onClick={cycleRepeat}
            aria-label="Enable repeat"
            className={cn(
              "relative p-1 transition hover:text-white",
              repeat !== "off" ? "text-spotify" : "text-muted"
            )}
          >
            {repeat === "one" ? <Repeat1 size={16} /> : <Repeat size={16} />}
            {repeat !== "off" ? <span className="absolute -bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-spotify" /> : null}
          </button>
        </div>

        <div className="flex w-full items-center gap-2">
          <span className="w-9 text-right text-[11px] tabular-nums text-muted">{formatTime(progress)}</span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(progress, duration || 0)}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Seek"
            className="group h-1 w-full cursor-pointer appearance-none rounded-full bg-[#4d4d4d] outline-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:opacity-0 [&::-webkit-slider-thumb]:transition [&:hover::-webkit-slider-thumb]:opacity-100 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
            style={{
              background: `linear-gradient(to right, #fff ${duration ? (progress / duration) * 100 : 0}%, #4d4d4d ${duration ? (progress / duration) * 100 : 0}%)`,
            }}
          />
          <span className="w-9 text-[11px] tabular-nums text-muted">{formatTime(duration)}</span>
        </div>
      </div>

      <div className="flex w-[30%] items-center justify-end gap-1">
        <BarToggle
          active={queueOpen}
          label="Fila de reproducción"
          onClick={() => setRightView(queueOpen ? "playing" : "queue")}
          className="hidden sm:block"
        >
          <ListMusic size={16} />
        </BarToggle>
        <BarToggle
          active={false}
          label="Letra"
          onClick={() => {
            setRightView("playing");
            setShowNowPlaying(true);
            setTimeout(() => document.getElementById("np-lyrics")?.scrollIntoView({ behavior: "smooth", block: "center" }), 350);
          }}
          className="hidden md:block"
        >
          <Mic2 size={16} />
        </BarToggle>
        <BarToggle
          active={devicesOpen}
          label="Conectar a un dispositivo"
          onClick={() => setRightView(devicesOpen ? "playing" : "devices")}
          className="hidden md:block"
        >
          <MonitorSpeaker size={16} />
        </BarToggle>
        <div className="relative">
          <button
            onClick={() => setEqOpen((v) => !v)}
            aria-label="Audio settings"
            className={cn(
              "p-2 transition hover:text-white",
              eqOpen ? "text-spotify" : "text-muted"
            )}
          >
            <SlidersHorizontal size={16} />
          </button>
          {eqOpen ? <EqPopover onClose={() => setEqOpen(false)} /> : null}
        </div>
        <button
          onClick={toggleMute}
          aria-label={muted ? "Unmute" : "Mute"}
          className="p-2 text-muted transition hover:text-white"
        >
          <VolumeIcon size={16} />
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          aria-label="Volume"
          className="hidden h-1 w-[93px] cursor-pointer appearance-none rounded-full bg-[#4d4d4d] outline-none md:block [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:opacity-0 [&::-webkit-slider-thumb]:transition [&:hover::-webkit-slider-thumb]:opacity-100 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
          style={{
            background: `linear-gradient(to right, #fff ${(muted ? 0 : volume) * 100}%, #4d4d4d ${(muted ? 0 : volume) * 100}%)`,
          }}
        />
        <button
          onClick={() => setMiniOpen(!miniOpen)}
          aria-label={miniOpen ? "Cerrar reproductor en miniatura" : "Abrir el reproductor en miniatura"}
          title={miniOpen ? "Cerrar reproductor en miniatura" : "Abrir el reproductor en miniatura"}
          className={cn("hidden p-2 transition hover:text-white lg:block", miniOpen ? "text-spotify" : "text-muted")}
        >
          <PictureInPicture2 size={16} />
        </button>
        <BarToggle
          active={fullOpen}
          label={fullOpen ? "Salir de la vista de pantalla completa" : "Pantalla completa"}
          onClick={() => currentTrack && setFullView(!fullOpen)}
          className="hidden lg:block"
        >
          {fullOpen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </BarToggle>
      </div>
    </footer>
    </>
  );
}

function BarToggle({ active, label, onClick, className, children }: { active: boolean; label: string; onClick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn("relative p-2 transition hover:text-white", active ? "text-spotify" : "text-muted", className)}
    >
      {children}
      {active ? <span className="absolute bottom-0 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-spotify" /> : null}
    </button>
  );
}

function EqPopover({ onClose }: { onClose: () => void }) {
  const { eq, setEq, resetEq } = usePlayer();

  return (
    <div className="absolute bottom-12 right-0 z-50 w-[320px] rounded-lg bg-elevated p-4 shadow-2xl ring-1 ring-white/10 slide-in">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="text-sm font-bold">Calidad de audio</p>
          <p className="text-[11px] text-muted">Procesado en tu navegador</p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close audio settings"
          className="rounded-full p-1 text-muted hover:bg-highlight hover:text-white"
        >
          <X size={14} />
        </button>
      </div>

      <div className="mb-3 flex items-center justify-between rounded-md bg-white/5 px-3 py-2">
        <div>
          <p className="text-xs font-semibold">Ecualizador</p>
          <p className="text-[11px] text-muted">Ajusta graves, medios y agudos</p>
        </div>
        <Toggle checked={eq.enabled} onChange={(v) => setEq({ enabled: v })} label="Ecualizador" />
      </div>

      <div className={cn("space-y-3", !eq.enabled && "pointer-events-none opacity-40")}>
        <BandSlider label="Graves" hint="200 Hz" value={eq.bass} onChange={(v) => setEq({ bass: v })} />
        <BandSlider label="Medios" hint="1 kHz" value={eq.mid} onChange={(v) => setEq({ mid: v })} />
        <BandSlider label="Agudos" hint="4 kHz" value={eq.treble} onChange={(v) => setEq({ treble: v })} />
      </div>

      <div className={cn("mt-3 flex flex-wrap gap-1.5", !eq.enabled && "pointer-events-none opacity-40")}>
        {EQ_PRESETS.map((preset) => (
          <button
            key={preset.id}
            onClick={() => setEq({ bass: preset.bass, mid: preset.mid, treble: preset.treble })}
            className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/80 transition hover:bg-white/20 hover:text-white"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between rounded-md bg-white/5 px-3 py-2">
        <div>
          <p className="text-xs font-semibold">Nivelar volumen</p>
          <p className="text-[11px] text-muted">Reduce picos y sube pasajes suaves</p>
        </div>
        <Toggle checked={eq.normalize} onChange={(v) => setEq({ normalize: v })} label="Nivelar volumen" />
      </div>

      <button
        onClick={resetEq}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-white/30 py-1.5 text-xs font-bold transition hover:border-white"
      >
        <RotateCcw size={12} />
        Restablecer
      </button>

      <p className="mt-3 text-[10px] leading-relaxed text-muted">
        La fidelidad máxima depende del archivo original. El ecualizador no recupera calidad perdida.
      </p>
    </div>
  );
}

function BandSlider({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="font-medium text-white/90">
          {label} <span className="text-muted">· {hint}</span>
        </span>
        <span className="tabular-nums text-muted">
          {value > 0 ? `+${value}` : value} dB
        </span>
      </div>
      <input
        type="range"
        min={-12}
        max={12}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={`${label} gain`}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-[#4d4d4d] outline-none [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
        style={{
          background: `linear-gradient(to right, #1ed760 ${((value + 12) / 24) * 100}%, #4d4d4d ${((value + 12) / 24) * 100}%)`,
        }}
      />
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full transition",
        checked ? "bg-spotify" : "bg-white/20"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all",
          checked ? "left-[18px]" : "left-0.5"
        )}
      />
    </button>
  );
}
