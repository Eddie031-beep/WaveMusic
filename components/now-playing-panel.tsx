"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Heart,
  X,
  Maximize2,
  Music2,
  Plus,
  Minus,
  Check,
  Video,
  Image as ImageIcon,
  Loader2,
  PanelRightClose,
  Music,
  MoreHorizontal,
  ChevronDown,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { NowPlayingMenu } from "@/components/now-playing-menu";
import { setFullView, setPlayingSheet, setRightView } from "@/lib/right-panel";
import { audioOutputDelay, usePlayer, useProgress } from "@/lib/player-context";
import { albumMap, artistIdForName, artistMap, primaryArtist, trackMap } from "@/lib/data";
import { dzAlbumId, dzTracks, formatFans, type ArtistInfo, type YtArtist } from "@/lib/discover";
import { useDz } from "@/components/discover-shelves";
import { useLibrary } from "@/lib/library-context";
import { API_DIRECT } from "@/lib/resolve-audio";
import { cn, formatTime } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import type { Track } from "@/lib/types";
import { darkTone, useCoverColor } from "@/lib/cover-color";
import { MusicVideo } from "@/components/video-player";
import { setLyricsOffset, useLyricsOffset } from "@/lib/lyrics-offset";

// The video players live in components/video-player.tsx; kept importable from here too.
export { MusicVideo, SyncedVideo } from "@/components/video-player";

const LAYOUT_KEY = "wavemusic:layout-right";
const MIN_W = 280;
const MAX_W = 560;

type VideoInfo = { id: string; duration: number } | null;
const videoCache = new Map<string, VideoInfo>();

/**
 * The lyrics of a song: `exact` are YouTube Music's own timed lyrics for the very video that is
 * playing (always in time with it); `synced` are every version lrclib has (album, video, radio
 * edit…), each with its length, used when YouTube has none.
 */
export type LyricsVersions = { exact?: string; synced: { duration: number; lrc: string }[]; plain?: string } | null;
type LyricsData = { syncedLyrics?: string; plainLyrics?: string } | null;
const lyricsCache = new Map<string, LyricsVersions>();

type LrclibHit = { duration?: number; syncedLyrics?: string | null; plainLyrics?: string | null; instrumental?: boolean };

const cleanTitle = (t: string) =>
  t
    .replace(/\s*[([](feat|ft|with|con)\.?[^)\]]*[)\]]/gi, "") // "(feat. X)"
    .replace(/\s*[([](official|video|audio|lyric|letra|visualizer)[^)\]]*[)\]]/gi, "")
    .trim();

async function lrclib(params: Record<string, string>): Promise<LrclibHit[]> {
  const res = await fetch(`https://lrclib.net/api/search?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) return [];
  const data: unknown = await res.json();
  return Array.isArray(data) ? (data as LrclibHit[]) : []; // busy: an error object, not a list
}

/**
 * All the versions of the lyrics. Which one is shown is decided with the length of the audio that
 * is really playing (`chooseLyrics`): the same song has versions of different lengths (the video
 * one with an intro, the radio edit…) and only the one of the same length is in time.
 */
/** The YouTube video whose audio is playing for this song (from its stream address), if any. */
export function videoIdOf(track: Track): string | null {
  return /^(?:wm-)?yt:([\w-]{11})$/.exec(track.id)?.[1] || /\/yt\/stream\?(?:.*&)?id=([\w-]{6,20})/.exec(track.audio || "")?.[1] || null;
}

const toLrc = (lines: { t: number; text: string }[]) =>
  lines
    .map((l) => {
      const m = Math.floor(l.t / 60);
      const s = (l.t - m * 60).toFixed(2).padStart(5, "0");
      return `[${String(m).padStart(2, "0")}:${s}] ${l.text}`;
    })
    .join("\n");

/** YouTube Music's timed lyrics of that exact video (through the app's own /api/lyrics). */
async function youtubeLyrics(videoId: string): Promise<{ exact?: string; plain?: string } | null> {
  try {
    const res = await fetch(`/api/lyrics?id=${encodeURIComponent(videoId)}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { lines?: { t: number; text: string }[]; plain?: string };
    if (data.lines?.length) return { exact: toLrc(data.lines), plain: data.plain };
    return data.plain ? { plain: data.plain } : null;
  } catch {
    return null;
  }
}

export async function fetchLyrics(track: Track, videoId: string | null = videoIdOf(track)): Promise<LyricsVersions> {
  const key = `${track.artist}|${track.title}|${videoId ?? ""}`.toLowerCase();
  if (lyricsCache.has(key)) return lyricsCache.get(key)!;
  if (videoId) {
    const yt = await youtubeLyrics(videoId);
    if (yt?.exact) {
      const result: LyricsVersions = { exact: yt.exact, synced: [], plain: yt.plain };
      lyricsCache.set(key, result);
      return result;
    }
  }
  try {
    const title = cleanTitle(track.title);
    let hits = await lrclib({ track_name: title, artist_name: primaryArtist(track.artist) });
    if (!hits.length) hits = await lrclib({ q: `${primaryArtist(track.artist)} ${title}` });
    const synced = hits
      .filter((h) => h.syncedLyrics && h.duration)
      .map((h) => ({ duration: h.duration!, lrc: h.syncedLyrics! }));
    const plain = hits.find((h) => h.plainLyrics)?.plainLyrics ?? undefined;
    const result: LyricsVersions = synced.length || plain ? { synced, plain } : null;
    if (result) lyricsCache.set(key, result); // nothing found may be lrclib being busy: ask again next time
    return result;
  } catch {
    return null;
  }
}

/** How far (seconds) a version's length may be from the audio's and still be in time. */
const SYNC_TOLERANCE = 3;

/**
 * The version of the same length as the audio playing, with timing. When none matches, the text
 * without timing: a lyric that runs ahead or behind is worse than one that doesn't move.
 */
export function chooseLyrics(versions: LyricsVersions, audioDuration: number): LyricsData {
  if (!versions) return null;
  if (versions.exact) return { syncedLyrics: versions.exact, plainLyrics: versions.plain };
  let best: { duration: number; lrc: string } | null = null;
  for (const v of versions.synced) if (!best || Math.abs(v.duration - audioDuration) < Math.abs(best.duration - audioDuration)) best = v;
  if (best && audioDuration > 0 && Math.abs(best.duration - audioDuration) <= SYNC_TOLERANCE) return { syncedLyrics: best.lrc, plainLyrics: versions.plain };
  const text = versions.plain ?? (best ? best.lrc.replace(/\[[\d:.]+\]\s?/g, "") : undefined);
  return text ? { plainLyrics: text } : null;
}

/** Lines are shown this much before their time, so they light up as they are sung, not after. */
export const LYRICS_LEAD = 0.15;

/**
 * Where the song is for its lyrics: the audio's position minus what the sound takes to reach you,
 * plus the small lead and the song's own manual adjustment.
 */
export function useLyricsNow(progress: number, trackId: string | undefined) {
  const offset = useLyricsOffset(trackId);
  return useAudioClock(progress) - audioOutputDelay() + LYRICS_LEAD + offset;
}

/** "Letra −  +0,5 s  +": move the lyrics earlier or later for this song (remembered). */
export function LyricsSyncControl({ trackId, className }: { trackId: string; className?: string }) {
  const offset = useLyricsOffset(trackId);
  const label = offset ? `${offset > 0 ? "+" : "−"}${Math.abs(offset).toLocaleString("es", { minimumFractionDigits: 2 })} s` : "Sincronía";
  const btn = "flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-white/15 hover:text-white";
  return (
    <div className={cn("flex items-center gap-1 text-[12px] text-white/70", className)}>
      <button onClick={() => setLyricsOffset(trackId, offset - 0.25)} aria-label="Atrasar la letra" title="Atrasar la letra (sale más tarde)" className={btn}>
        <Minus size={13} />
      </button>
      <button
        onClick={() => setLyricsOffset(trackId, 0)}
        disabled={!offset}
        title={offset ? "Volver a la sincronía original" : "Si la letra va adelantada o atrasada, ajústala con − y +"}
        className="min-w-[64px] rounded-full px-1 text-center tabular-nums transition enabled:hover:text-white"
      >
        {label}
      </button>
      <button onClick={() => setLyricsOffset(trackId, offset + 0.25)} aria-label="Adelantar la letra" title="Adelantar la letra (sale antes)" className={btn}>
        <Plus size={13} />
      </button>
    </div>
  );
}

/**
 * The song's position read straight from the audio on every frame while it plays (the player's
 * own progress only updates ~4 times a second, so lines lit up late). Re-renders only when the
 * value moves by a tenth of a second.
 */
export function useAudioClock(fallback: number) {
  const { audioRef, isPlaying } = usePlayer();
  const [t, setT] = useState(fallback);
  useEffect(() => {
    const a = audioRef.current;
    if (!a || !isPlaying) return;
    let raf = 0;
    let last = -1;
    const tick = () => {
      const now = a.currentTime;
      if (Math.abs(now - last) >= 0.1) {
        last = now;
        setT(now);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioRef, isPlaying]);
  // Paused: the player's progress (it follows seeks too).
  return isPlaying ? t : fallback;
}

export function parseLrc(lrc: string): Array<{ time: number; text: string }> {
  const lines = lrc.split("\n");
  const result: Array<{ time: number; text: string }> = [];
  const timeRegex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/g;
  for (const line of lines) {
    const matches = [...line.matchAll(timeRegex)];
    const text = line.replace(timeRegex, "").trim();
    if (!text) continue;
    for (const match of matches) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const centiseconds = match[3] ? parseInt(match[3].padEnd(3, "0").slice(0, 2), 10) : 0;
      const time = minutes * 60 + seconds + centiseconds / 100;
      result.push({ time, text });
    }
  }
  result.sort((a, b) => a.time - b.time);
  return result;
}

const LYRICS_OPEN_KEY = "wavemusic:lyrics-expanded";

/**
 * Lyrics card in the side panel, tinted with a dark tone of the cover. Collapsed it shows a few
 * lines that follow the song (no scrollbar); "Mostrar más" opens the whole text.
 */
/** Phone sheet: seek bar and transport controls, sized for fingers. */
function SheetControls() {
  const progress = useProgress();
  const { isPlaying, duration, togglePlay, next, previous, seek, shuffle, toggleShuffle, repeat, cycleRepeat, resolving } = usePlayer();
  const pct = duration ? Math.min(100, (progress / duration) * 100) : 0;
  return (
    <div>
      <input
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={Math.min(progress, duration || 0)}
        onChange={(e) => seek(Number(e.target.value))}
        aria-label="Posición de la canción"
        className="block h-6 w-full cursor-pointer appearance-none bg-transparent outline-none [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:[background:var(--track)] [&::-webkit-slider-thumb]:-mt-1 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:[background:var(--track)]"
        style={{ "--track": `linear-gradient(to right, #fff ${pct}%, rgba(255,255,255,0.3) ${pct}%)` } as React.CSSProperties}
      />
      <div className="flex justify-between text-[11px] tabular-nums text-white/70">
        <span>{formatTime(progress)}</span>
        <span>{formatTime(duration)}</span>
      </div>
      <div className="mt-1 flex items-center justify-between">
        <button onClick={toggleShuffle} aria-label="Aleatorio" aria-pressed={shuffle} className={cn("relative flex h-12 w-12 items-center justify-center", shuffle ? "text-spotify" : "text-white")}>
          <Shuffle size={24} />
          {shuffle ? <span className="absolute bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-spotify" /> : null}
        </button>
        <button onClick={previous} aria-label="Anterior" className="flex h-12 w-12 items-center justify-center text-white active:scale-95">
          <SkipBack size={32} fill="currentColor" />
        </button>
        <button
          onClick={togglePlay}
          aria-label={isPlaying ? "Pausar" : "Reproducir"}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-black transition active:scale-95"
        >
          {resolving && isPlaying ? (
            <Loader2 size={28} className="animate-spin" />
          ) : isPlaying ? (
            <Pause size={30} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={30} fill="currentColor" strokeWidth={0} className="ml-1" />
          )}
        </button>
        <button onClick={next} aria-label="Siguiente" className="flex h-12 w-12 items-center justify-center text-white active:scale-95">
          <SkipForward size={32} fill="currentColor" />
        </button>
        <button onClick={cycleRepeat} aria-label="Repetir" aria-pressed={repeat !== "off"} className={cn("relative flex h-12 w-12 items-center justify-center", repeat !== "off" ? "text-spotify" : "text-white")}>
          {repeat === "one" ? <Repeat1 size={24} /> : <Repeat size={24} />}
          {repeat !== "off" ? <span className="absolute bottom-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-spotify" /> : null}
        </button>
      </div>
    </div>
  );
}

function LyricsCard({ track, lyrics, loading, progress }:{ track: Track; lyrics: LyricsData; loading: boolean; progress: number }) {
  const color = useCoverColor(track.cover, track.album || track.title);
  const [open, setOpenState] = useState(() => typeof window !== "undefined" && localStorage.getItem(LYRICS_OPEN_KEY) === "1");
  const setOpen = (v: boolean) => {
    setOpenState(v);
    localStorage.setItem(LYRICS_OPEN_KEY, v ? "1" : "0");
  };
  const has = !!(lyrics?.syncedLyrics || lyrics?.plainLyrics);
  return (
    <section id="np-lyrics" className="rounded-lg p-3" style={{ background: darkTone(color), transition: "background 0.8s ease" }}>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-bold">Letra</p>
        {loading ? <Loader2 size={14} className="animate-spin text-muted" /> : lyrics?.syncedLyrics ? <LyricsSyncControl trackId={track.id} /> : null}
      </div>
      {lyrics?.syncedLyrics ? (
        <SyncedLyricsDisplay lyrics={lyrics.syncedLyrics} progress={progress} expanded={open} trackId={track.id} />
      ) : lyrics?.plainLyrics ? (
        <pre className={cn("font-sans text-sm leading-relaxed whitespace-pre-wrap text-white/60", !open && "max-h-40 overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]")}>
          {lyrics.plainLyrics}
        </pre>
      ) : (
        <p className="py-4 text-center text-sm text-muted">No hay letra disponible para esta canción</p>
      )}
      {has ? (
        <button onClick={() => setOpen(!open)} className="mt-2 rounded-full px-2 py-1 text-[13px] font-bold text-white/80 transition hover:text-white hover:underline">
          {open ? "Mostrar menos" : "Mostrar más"}
        </button>
      ) : null}
    </section>
  );
}

function SyncedLyricsDisplay({ lyrics, progress, expanded, trackId }: { lyrics: string; progress: number; expanded: boolean; trackId: string }) {
  const [parsed, setParsed] = useState<Array<{ time: number; text: string }>>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<HTMLDivElement[]>([]);
  const now = useLyricsNow(progress, trackId);

  useEffect(() => {
    setParsed(parseLrc(lyrics));
    setCurrentIndex(-1);
  }, [lyrics]);

  useEffect(() => {
    if (!parsed.length) return;
    let newIndex = -1;
    for (let i = 0; i < parsed.length; i++) {
      if (parsed[i].time <= now) {
        newIndex = i;
      } else {
        break;
      }
    }
    if (newIndex !== currentIndex) {
      setCurrentIndex(newIndex);
      if (containerRef.current && lineRefs.current[newIndex]) {
        const container = containerRef.current;
        const line = lineRefs.current[newIndex];
        const containerRect = container.getBoundingClientRect();
        const lineRect = line.getBoundingClientRect();
        const offset = lineRect.top - containerRect.top - container.clientHeight / 2 + line.clientHeight / 2;
        container.scrollTo({ top: container.scrollTop + offset, behavior: "smooth" });
      }
    }
  }, [now, parsed, currentIndex]);

  return (
    <div
      ref={containerRef}
      className={cn(
        "space-y-1 text-sm leading-relaxed",
        !expanded && "max-h-40 overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_18%,black_82%,transparent)]"
      )}
    >
      {parsed.map((line, i) => (
        <div
          key={i}
          ref={(el) => {
            lineRefs.current[i] = el!;
          }}
          className={cn(
            "px-2 py-0.5 rounded transition-colors",
            i === currentIndex ? "text-white font-medium bg-white/10" : "text-muted"
          )}
        >
          {line.text}
        </div>
      ))}
      {!parsed.length && <p className="text-sm text-muted text-center py-4">No hay letra sincronizada</p>}
    </div>
  );
}

export async function lookupVideo(track: Track): Promise<VideoInfo> {
  if (videoCache.has(track.id)) return videoCache.get(track.id)!;
  const r = await fetch(
    `${API_DIRECT}/yt/video?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`
  );
  const data = r.ok ? ((await r.json()) as { video: VideoInfo }) : { video: null };
  videoCache.set(track.id, data.video);
  return data.video;
}

/**
 * The "now playing" panel. `mobile`: the same content as a full screen sheet for phones, with the
 * playback controls in it (the side panel has no room there).
 */
export function NowPlayingPanel({ className, mobile = false }: { className?: string; mobile?: boolean }) {
  const progress = useProgress();
  const { currentTrack, isPlaying, duration, isLiked, toggleLike, setShowNowPlaying, queue, currentIndex, playTrack, toast, audioRef } =
    usePlayer();
  const { isFollowing, toggleFollow, isSaved, toggleSaveAlbum } = useLibrary();
  const [width, setWidth] = useState(340);
  const [videoMode, setVideoMode] = useState(false);
  const [video, setVideo] = useState<{ trackId: string; info: VideoInfo } | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const [lyricVersions, setLyrics] = useState<LyricsVersions>(null);
  // The version as long as the audio really playing (`duration` is the stream's once it loads).
  const lyrics = useMemo(() => chooseLyrics(lyricVersions, duration), [lyricVersions, duration]);
  const [lyricsLoading, setLyricsLoading] = useState(false);

  // Artist details (photo, followers, genres, bio, top songs, albums, similar artists).
  const lookupName = currentTrack ? (artistMap.get(currentTrack.artistId)?.name ?? primaryArtist(currentTrack.artist)) : null;
  const info = useDz<{ artist: ArtistInfo | null }>(lookupName ? `/artist?name=${encodeURIComponent(lookupName)}` : null).data?.artist;
  // Real monthly listeners (YouTube Music), never a made-up figure.
  const ytArtist = useDz<{ artist: YtArtist | null }>(
    lookupName ? `/yt/artist?name=${encodeURIComponent(lookupName)}&song=${encodeURIComponent(currentTrack?.title ?? "")}` : null
  ).data?.artist;
  // Small artists have no public monthly figure: their real subscriber count instead.
  const monthly = ytArtist?.monthly ? `${ytArtist.monthly} oyentes mensuales` : ytArtist?.subscribers ? `${ytArtist.subscribers} suscriptores` : null;
  useEffect(() => setBioOpen(false), [lookupName]);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "{}");
      if (typeof s.width === "number") setWidth(Math.min(MAX_W, Math.max(MIN_W, s.width)));
      if (s.videoMode) setVideoMode(true);
    } catch {
      /* ignore */
    }
  }, []);
  const persist = useCallback((patch: Record<string, unknown>) => {
    try {
      const s = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "{}");
      localStorage.setItem(LAYOUT_KEY, JSON.stringify({ ...s, ...patch }));
    } catch {
      /* ignore */
    }
  }, []);


  // Find the music video when video mode is on (and again on every song change).
  useEffect(() => {
    if (!videoMode || !currentTrack || video?.trackId === currentTrack.id) return;
    let cancelled = false;
    setVideoLoading(true);
    lookupVideo(currentTrack)
      .then((info) => !cancelled && setVideo({ trackId: currentTrack.id, info }))
      .catch(() => !cancelled && setVideo({ trackId: currentTrack.id, info: null }))
      .finally(() => !cancelled && setVideoLoading(false));
    return () => {
      cancelled = true;
    };
  }, [videoMode, currentTrack, video?.trackId]);

  // Fetch lyrics for the current track, again once its audio is found (then YouTube Music's own
  // timed lyrics for that exact video can be used).
  const lyricsVideo = currentTrack ? videoIdOf(currentTrack) : null;
  useEffect(() => {
    if (!currentTrack) return;
    let cancelled = false;
    setLyricsLoading(true);
    fetchLyrics(currentTrack, lyricsVideo)
      .then((data) => !cancelled && setLyrics(data))
      .catch(() => !cancelled && setLyrics(null))
      .finally(() => !cancelled && setLyricsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, lyricsVideo]);

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    let w = startW;
    const onMove = (ev: PointerEvent) => {
      w = Math.min(MAX_W, Math.max(MIN_W, startW - (ev.clientX - startX)));
      setWidth(w);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      persist({ width: w });
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const close = () => (mobile ? setPlayingSheet(false) : setShowNowPlaying(false));

  // The sheet covers the page: going somewhere (artist, album) from it closes it.
  const pathname = usePathname();
  const openedAt = useRef(pathname);
  useEffect(() => {
    if (mobile && pathname !== openedAt.current) setPlayingSheet(false);
  }, [mobile, pathname]);
  // Browser/phone "back" closes the sheet instead of leaving the page.
  useEffect(() => {
    if (!mobile) return;
    // Deferred: an effect run twice in a row (dev) must not leave an extra entry behind.
    const t = setTimeout(() => history.pushState({ wmSheet: true }, ""), 0);
    const onPop = () => setPlayingSheet(false);
    window.addEventListener("popstate", onPop);
    return () => {
      clearTimeout(t);
      window.removeEventListener("popstate", onPop);
      if (history.state?.wmSheet) history.back();
    };
  }, [mobile]);

  const shell = mobile
    ? "sheet-up fixed inset-0 z-[65] w-full flex-col bg-[#121212] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    : "relative shrink-0 flex-col rounded-lg bg-base";
  const shellStyle = mobile ? undefined : { width };

  if (!currentTrack) {
    return (
      <aside className={cn(shell, className)} style={shellStyle}>
        <div className="flex items-center justify-between px-4 pt-4">
          <p className="text-sm font-bold">Reproduciendo</p>
          <button onClick={close} className="rounded-full p-1.5 text-muted hover:bg-highlight hover:text-white" aria-label="Cerrar panel">
            <X size={16} />
          </button>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          <Music2 size={40} className="text-muted" />
          <p className="text-sm font-bold">Aún no suena nada</p>
          <p className="text-xs text-muted">Elige una canción y su portada aparecerá aquí.</p>
        </div>
      </aside>
    );
  }

  const liked = isLiked(currentTrack.id);
  const nextTracks = queue.slice(currentIndex + 1, currentIndex + 11);
  const album = albumMap.get(currentTrack.albumId);
  const albumSaved = album ? isSaved(album.id) : false;
  const libArtist = artistMap.get(currentTrack.artistId);
  const artistName = libArtist?.name ?? primaryArtist(currentTrack.artist);
  const artistImage = info?.picture || libArtist?.image || currentTrack.cover;
  const genresText = (info?.genres.length ? info.genres : libArtist?.genres ?? []).join(" / ");
  const bio = info?.bio?.text || libArtist?.bio || "";
  const topTracks = info ? dzTracks(info.top).slice(0, 5) : [];
  const credits = currentTrack.artist
    .split(/\s+(?:y|&|x|and|feat\.?|ft\.?|con)\s+|,\s*/i)
    .map((n) => n.trim())
    .filter(Boolean);
  const following = isFollowing(currentTrack.artistId);
  const videoInfo = video?.trackId === currentTrack.id ? video.info : undefined;

  const toggleVideo = () => {
    setVideoMode((v) => {
      persist({ videoMode: !v });
      return !v;
    });
  };

  const follow = () => {
    const now = toggleFollow({ id: currentTrack.artistId, name: artistName, image: artistImage });
    toast(now ? `Sigues a ${artistName}` : `Dejaste de seguir a ${artistName}`);
  };

  const media = (big = false) =>
    videoMode ? (
      <div className={cn("relative w-full overflow-hidden rounded-lg bg-black shadow-2xl", big ? "aspect-video w-[min(90vw,1100px)]" : "aspect-video")}>
        {videoInfo ? (
          <MusicVideo
            key={videoInfo.id}
            videoId={videoInfo.id}
            height={big ? 1080 : 480}
            synced={!currentTrack.duration || Math.abs(videoInfo.duration - (duration || currentTrack.duration)) <= 6}
            isPlaying={isPlaying}
            audioRef={audioRef}
            cover={currentTrack.cover}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-sm text-muted">
            {videoLoading || videoInfo === undefined ? (
              <>
                <Loader2 size={22} className="animate-spin" />
                Buscando el video…
              </>
            ) : (
              "Esta canción no tiene video"
            )}
          </div>
        )}
      </div>
    ) : (
      <CoverImage
        src={currentTrack.cover}
        alt={currentTrack.album}
        rounded="rounded-lg"
        className={cn("aspect-square shadow-2xl", big ? "w-[min(60vh,520px)]" : "w-full")}
      />
    );

  return (
    <>
      <aside className={cn(shell, className)} style={shellStyle} role={mobile ? "dialog" : undefined} aria-label={mobile ? "Reproduciendo" : undefined}>
        {mobile ? (
          <div className="flex items-center gap-2 px-2 pt-2 pb-1">
            <button onClick={close} aria-label="Cerrar reproductor" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white active:bg-white/10">
              <ChevronDown size={28} />
            </button>
            <Link
              href={album ? `/album/${album.id}` : `/artist/${currentTrack.artistId}`}
              className="min-w-0 flex-1 text-center"
            >
              <span className="block text-[11px] font-medium tracking-wide text-white/70 uppercase">Reproduciendo desde</span>
              <span className="block truncate text-[13px] font-bold">
                {currentTrack.album !== "Unknown Album" ? currentTrack.album : currentTrack.artist}
              </span>
            </Link>
            <button
              onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
              aria-label="Más opciones"
              aria-haspopup="menu"
              aria-expanded={!!menu}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white active:bg-white/10"
            >
              <MoreHorizontal size={22} />
            </button>
          </div>
        ) : (
          /* resize handle on the left edge */
          <div
            onPointerDown={startResize}
            title="Arrastra para cambiar el tamaño"
            className="absolute top-0 -left-2 bottom-0 z-20 w-2 cursor-col-resize rounded transition hover:bg-white/20"
          />
        )}
        <div className={cn("flex items-center justify-between gap-2 px-4 pt-4 pb-3", mobile && "hidden")}>
          <Link href={album ? `/album/${album.id}` : `/artist/${currentTrack.artistId}`} className="truncate text-[15px] font-bold hover:underline">
            {currentTrack.album !== "Unknown Album" ? currentTrack.album : currentTrack.title}
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
              className={cn("rounded-full p-1.5 hover:bg-highlight hover:text-white", menu ? "bg-highlight text-white" : "text-muted")}
              aria-label="Más opciones"
              title="Más opciones"
              aria-haspopup="menu"
              aria-expanded={!!menu}
            >
              <MoreHorizontal size={18} />
            </button>
            {album ? (
              <button
                onClick={() => {
                  const now = toggleSaveAlbum({ id: album.id, title: album.title, artist: album.artist, cover: album.cover });
                  toast(now ? "Álbum guardado en tu biblioteca" : "Álbum quitado de tu biblioteca");
                }}
                className={cn("rounded-full p-1.5 hover:bg-highlight", albumSaved ? "text-spotify" : "text-muted hover:text-white")}
                aria-label={albumSaved ? "Quitar álbum de tu biblioteca" : "Guardar álbum en tu biblioteca"}
                title={albumSaved ? "Quitar álbum de tu biblioteca" : "Guardar álbum en tu biblioteca"}
              >
                {albumSaved ? <Check size={16} /> : <Plus size={16} />}
              </button>
            ) : null}
            <button
              onClick={() => setFullView(true)}
              className="rounded-full p-1.5 text-muted hover:bg-highlight hover:text-white"
              aria-label="Pantalla completa"
              title="Pantalla completa"
            >
              <Maximize2 size={14} />
            </button>
            <button
              onClick={close}
              className="rounded-full p-1.5 text-muted hover:bg-highlight hover:text-white"
              aria-label="Ocultar panel"
              title="Ocultar panel (vuelve a abrirlo desde la barra de reproducción)"
            >
              <PanelRightClose size={16} />
            </button>
          </div>
        </div>

        {/* everything below scrolls */}
        <div className={cn("min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-4", mobile && "px-5 pt-3 pb-8")}>
          <div key={`${currentTrack.id}-${videoMode}`} className={cn("cover-in", mobile && !videoMode && "mx-auto max-w-[min(100%,52vh)]")}>
            {media()}
          </div>

          {mobile ? (
            <>
              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="min-w-0">
                  <p className="truncate text-[22px] font-extrabold tracking-tight">{currentTrack.title}</p>
                  <Link href={`/artist/${currentTrack.artistId}`} className="block truncate text-[15px] text-white/70">
                    {currentTrack.artist}
                  </Link>
                </div>
                <button
                  onClick={() => toggleLike(currentTrack.id)}
                  className={cn("flex h-11 w-11 shrink-0 items-center justify-center", liked ? "text-spotify" : "text-white")}
                  aria-label={liked ? "Quitar de Tus me gusta" : "Guardar en Tus me gusta"}
                >
                  <Heart size={26} fill={liked ? "currentColor" : "none"} />
                </button>
              </div>
              <SheetControls />
            </>
          ) : null}

          <button
            onClick={toggleVideo}
            className={cn(
              "flex items-center gap-2 rounded-full bg-elevated px-3 py-1.5 text-xs font-bold transition hover:bg-highlight",
              mobile && "mx-auto px-4 py-2.5 text-[13px]"
            )}
          >
            {videoMode ? <ImageIcon size={14} /> : <Video size={14} />}
            {videoMode ? "Cambiar a portada" : "Cambiar a video"}
          </button>

          {/* Lyrics */}
          <LyricsCard track={currentTrack} lyrics={lyrics} loading={lyricsLoading} progress={progress} />

          <div className={cn("flex items-start justify-between gap-3", mobile && "hidden")}>
            <div className="min-w-0">
              <p className="truncate text-2xl font-extrabold tracking-tight">{currentTrack.title}</p>
              <Link href={`/artist/${currentTrack.artistId}`} className="block truncate text-sm text-muted hover:text-white hover:underline">
                {currentTrack.artist}
              </Link>
            </div>
            <button
              onClick={() => toggleLike(currentTrack.id)}
              className={cn("mt-1 p-1.5 transition hover:scale-105", liked ? "text-spotify" : "text-muted hover:text-white")}
              aria-label={liked ? "Quitar de Tus me gusta" : "Guardar en Tus me gusta"}
            >
              <Heart size={20} fill={liked ? "currentColor" : "none"} />
            </button>
          </div>

          {/* About the artist */}
          <section className="overflow-hidden rounded-lg bg-elevated">
            <Link href={`/artist/${currentTrack.artistId}`} className="group relative block">
              <div key={artistImage} className="cover-in">
                <CoverImage src={artistImage} alt={artistName} rounded="rounded-none" className="aspect-[4/3] w-full transition duration-500 group-hover:scale-[1.03]" />
              </div>
              <span className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent" />
              <span className="absolute top-3 left-4 text-sm font-bold">Acerca del artista</span>
            </Link>
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/artist/${currentTrack.artistId}`} className="block truncate text-[16px] font-bold hover:underline">
                    {artistName}
                  </Link>
                  <p className="truncate text-xs text-muted">
                    {monthly
                      ? monthly
                      : info?.fans
                        ? `${formatFans(info.fans)} seguidores`
                        : genresText}
                  </p>
                </div>
                <button
                  onClick={follow}
                  className={cn(
                    "shrink-0 rounded-full border px-4 py-1 text-xs font-bold transition hover:scale-105",
                    following ? "border-white/60 text-white" : "border-white/40 hover:border-white"
                  )}
                >
                  {following ? "Siguiendo" : "Seguir"}
                </button>
              </div>
              {genresText && (monthly || info?.fans) ? (
                <div className="flex flex-wrap gap-1.5">
                  {genresText.split(" / ").map((g) => (
                    <span key={g} className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium">
                      {g}
                    </span>
                  ))}
                </div>
              ) : null}
              {bio ? (
                <div>
                  <p className={cn("text-sm leading-relaxed text-muted", !bioOpen && "line-clamp-4")}>{bio}</p>
                  <div className="mt-1 flex items-center gap-3">
                    <button onClick={() => setBioOpen((v) => !v)} className="text-xs font-bold hover:underline">
                      {bioOpen ? "Mostrar menos" : "Mostrar más"}
                    </button>
                    {bioOpen && info?.bio?.url ? (
                      <a href={info.bio.url} target="_blank" rel="noreferrer" className="text-xs text-muted hover:text-white hover:underline">
                        Fuente: Wikipedia
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {info?.albumsCount ? <p className="text-xs text-muted">{info.albumsCount} lanzamientos</p> : null}
            </div>
          </section>

          {topTracks.length ? (
            <section className="rounded-lg bg-elevated p-3">
              <p className="mb-2 px-1 text-sm font-bold">Populares de {artistName}</p>
              {topTracks.map((t, i) => (
                <button
                  key={t.id}
                  onClick={() => playTrack(t.id, topTracks.map((x) => x.id))}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md p-1.5 text-left transition hover:bg-highlight",
                    t.id === currentTrack.id && "text-spotify"
                  )}
                >
                  <span className="w-4 text-center text-xs tabular-nums text-muted">{i + 1}</span>
                  <CoverImage src={t.cover} alt={t.title} className="h-10 w-10" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{t.title}</p>
                    <p className="truncate text-[11px] text-muted">{t.album}</p>
                  </div>
                  <span className="text-[11px] tabular-nums text-muted">{t.duration ? formatTime(t.duration) : ""}</span>
                </button>
              ))}
            </section>
          ) : null}

          {info?.albums.length ? (
            <section className="rounded-lg bg-elevated p-3">
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="text-sm font-bold">Discografía</p>
                <Link href={`/artist/${currentTrack.artistId}`} className="text-xs font-bold text-muted hover:text-white hover:underline">
                  Mostrar todo
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {info.albums.slice(0, 4).map((a) => (
                  <Link key={a.id} href={`/album/${dzAlbumId(a)}`} className="group min-w-0 rounded-md p-1.5 transition hover:bg-highlight">
                    <CoverImage src={a.cover} alt={a.title} className="aspect-square w-full shadow-lg" />
                    <p className="mt-1.5 truncate text-[13px] font-medium">{a.title}</p>
                    <p className="truncate text-[11px] text-muted">
                      {a.year ? `${a.year} • ` : ""}
                      {a.type === "single" ? "Sencillo" : a.type === "ep" ? "EP" : "Álbum"}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          {info?.related.length ? (
            <section className="rounded-lg bg-elevated p-3">
              <p className="mb-2 px-1 text-sm font-bold">Artistas similares</p>
              {info.related.slice(0, 5).map((a) => (
                <Link
                  key={a.id}
                  href={`/artist/${artistIdForName(a.name)}`}
                  className="flex items-center gap-3 rounded-md p-1.5 transition hover:bg-highlight"
                >
                  <CoverImage src={a.picture} alt={a.name} rounded="rounded-full" className="h-10 w-10" />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{a.name}</p>
                    <p className="text-[11px] text-muted">{a.fans ? `${formatFans(a.fans)} seguidores` : "Artista"}</p>
                  </div>
                </Link>
              ))}
            </section>
          ) : null}

          <section id="np-credits" className="rounded-lg bg-elevated p-3">
            <p className="mb-2 px-1 text-sm font-bold">Créditos</p>
            {credits.map((name, i) => (
              <Link key={name} href={`/artist/${artistIdForName(name)}`} className="block rounded-md p-1.5 transition hover:bg-highlight">
                <p className="truncate text-[13px] font-medium">{name}</p>
                <p className="text-[11px] text-muted">{i === 0 ? "Artista principal" : "Artista invitado"}</p>
              </Link>
            ))}
          </section>

          {/* Up next */}
          <section className="rounded-lg bg-elevated p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <p className="text-sm font-bold">Siguiente en la cola</p>
              <button onClick={() => setRightView("queue")} className="text-xs font-bold text-muted hover:text-white hover:underline">
                Abrir fila
              </button>
            </div>
            {nextTracks.length ? (
              nextTracks.map((id) => {
                const t = trackMap.get(id);
                if (!t) return null;
                return (
                  <button
                    key={id}
                    onClick={() => playTrack(id)}
                    className="flex w-full items-center gap-2 rounded-md p-1.5 text-left transition hover:bg-highlight"
                  >
                    <CoverImage src={t.cover} alt={t.title} className="h-10 w-10" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{t.title}</p>
                      <p className="truncate text-[11px] text-muted">{t.artist}</p>
                    </div>
                    <span className="text-[11px] tabular-nums text-muted">{t.duration ? formatTime(t.duration) : ""}</span>
                  </button>
                );
              })
            ) : (
              <p className="px-1 py-2 text-xs text-muted">No hay más canciones en la cola.</p>
            )}
          </section>
        </div>
      </aside>
      {menu ? (
        <NowPlayingMenu track={currentTrack} anchor={menu} credits={credits} videoMode={videoMode} onToggleVideo={toggleVideo} onClose={() => setMenu(null)} />
      ) : null}

    </>
  );
}

