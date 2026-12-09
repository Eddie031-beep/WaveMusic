"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Expand,
  Image as ImageIcon,
  Loader2,
  Mic2,
  Minimize2,
  MoreHorizontal,
  Music2,
  Settings,
  Shrink,
  UserRound,
  Video,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { usePlayer, useProgress } from "@/lib/player-context";
import { useLibrary } from "@/lib/library-context";
import { darkTone, useCoverColor } from "@/lib/cover-color";
import { ytTracks, type ArtistInfo, type YtArtist, type YtSong } from "@/lib/discover";
import { useDz } from "@/components/discover-shelves";
import { API_DIRECT } from "@/lib/resolve-audio";
import { cn, formatTime } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { NowPlayingMenu } from "@/components/now-playing-menu";
import {
  chooseLyrics,
  fetchLyrics,
  LyricsSyncControl,
  lookupVideo,
  parseLrc,
  useAudioClock,
  useLyricsNow,
  type LyricsVersions,
} from "@/components/now-playing-panel";
import { MusicVideo } from "@/components/video-player";
import { setFullView, setRightView, useFullView } from "@/lib/right-panel";
import { artistIdForName, artistMap, primaryArtist, trackMap } from "@/lib/data";
import type { Track } from "@/lib/types";

export type FullMode = "canvas" | "cover" | "artist" | "lyrics";
type VideoInfo = { id: string; duration: number } | null;
type Quality = "auto" | 1080 | 720 | 480 | 360;

const QUALITIES: Array<[Quality, string]> = [
  ["auto", "Automática"],
  [1080, "1080p"],
  [720, "720p"],
  [480, "480p"],
  [360, "360p"],
];
const QUALITY_KEY = "wavemusic:video-quality";
const ZOOM_KEY = "wavemusic:lyrics-zoom";

/** The YouTube video id behind a track, when its audio already comes from YouTube. */
function videoIdOf(track: Track) {
  return /^wm-yt:([\w-]{11})$/.exec(track.id)?.[1] || /[?&]id=([\w-]{11})/.exec(track.audio || "")?.[1] || "";
}

/** "Automática": the smallest quality that fills this screen sharply. */
function autoHeight() {
  const need = typeof window === "undefined" ? 720 : window.innerHeight * (window.devicePixelRatio || 1);
  return need > 800 ? 1080 : need > 560 ? 720 : 480;
}

/**
 * Full screen "now playing": cover, artist photo, lyrics or the music video. Scrolling down shows
 * related videos, the artist, credits and what plays next. The player bar stays visible.
 */
export function FullscreenView() {
  const open = useFullView();
  const { currentTrack } = usePlayer();
  if (!open || !currentTrack) return null;
  return <FullscreenInner track={currentTrack} onClose={() => setFullView(false)} />;
}

function FullscreenInner({ track, onClose }: { track: Track; onClose: () => void }) {
  const { isPlaying, duration, audioRef, seek, playTrack, queue, currentIndex } = usePlayer();
  const progress = useProgress();
  const [videoMode, setVideoMode] = useState(false);
  const onToggleVideo = () => setVideoMode((v) => !v);
  const libArtist = artistMap.get(track.artistId);
  const artistName = libArtist?.name ?? primaryArtist(track.artist);
  const info = useDz<{ artist: ArtistInfo | null }>(`/artist?name=${encodeURIComponent(artistName)}`).data?.artist;
  const ytArtist = useDz<{ artist: YtArtist | null }>(
    `/yt/artist?name=${encodeURIComponent(artistName)}&song=${encodeURIComponent(track.title)}`
  ).data?.artist;
  const artistImage = info?.picture || ytArtist?.picture || libArtist?.image || track.cover;
  const title = track.album && track.album !== "Unknown Album" ? track.album : track.title;
  const credits = track.artist
    .split(/\s+(?:y|&|x|and|feat\.?|ft\.?|con)\s+|,\s*/i)
    .map((n) => n.trim())
    .filter(Boolean);

  const [lyricVersions, setLyrics] = useState<LyricsVersions>(null);
  // The version as long as the audio really playing, so the lines are in time.
  const lyrics = useMemo(() => chooseLyrics(lyricVersions, duration), [lyricVersions, duration]);
  // Again once the song's audio is found: then YouTube Music's timed lyrics of that exact video are used.
  const lyricsVideo = videoIdOf(track);
  useEffect(() => {
    let alive = true;
    fetchLyrics(track, lyricsVideo).then((l) => alive && setLyrics(l)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [track, lyricsVideo]);
  useEffect(() => setLyrics(null), [track.id]);

  const [mode, setMode] = useState<FullMode>(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("wavemusic:full-mode") : null;
    return saved === "canvas" || saved === "artist" || saved === "lyrics" ? saved : "cover";
  });
  const [video, setVideo] = useState<{ trackId: string; info: VideoInfo } | null>(null);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const [isFull, setIsFull] = useState(false);
  const color = useCoverColor(track.cover, track.album || track.title);
  const rootRef = useRef<HTMLDivElement>(null);
  const [scrollY, setScrollY] = useState(0);
  // In every mode the related videos stay hidden until the user starts scrolling.
  const revealed = scrollY > 24;

  const pick = (m: FullMode) => {
    setMode(m);
    localStorage.setItem("wavemusic:full-mode", m);
    if (videoMode) setVideoMode(false);
  };

  useEffect(() => {
    if (!videoMode || video?.trackId === track.id) return;
    let alive = true;
    lookupVideo(track)
      .then((v) => alive && setVideo({ trackId: track.id, info: v }))
      .catch(() => alive && setVideo({ trackId: track.id, info: null }));
    return () => {
      alive = false;
    };
  }, [videoMode, track, video?.trackId]);
  const vInfo = video?.trackId === track.id ? video.info : undefined;
  const synced = vInfo ? !track.duration || Math.abs(vInfo.duration - (duration || track.duration)) <= 6 : false;

  // Video quality (remembered). "auto" depends on the screen.
  const [quality, setQualityState] = useState<Quality>(() => {
    const q = typeof window !== "undefined" ? localStorage.getItem(QUALITY_KEY) : null;
    return q === "1080" || q === "720" || q === "480" || q === "360" ? (Number(q) as Quality) : "auto";
  });
  const setQuality = (q: Quality) => {
    setQualityState(q);
    localStorage.setItem(QUALITY_KEY, String(q));
  };
  const height = quality === "auto" ? autoHeight() : quality;
  const [qualityOpen, setQualityOpen] = useState(false);
  const [realHeight, setRealHeight] = useState<number | null>(null);

  // Audio quality (remembered). YouTube Music highest is 256kbps AAC (Premium).
  type AudioQuality = 'auto' | 'high' | 'medium' | 'low';
  const AUDIO_QUALITY_KEY = 'wavemusic:audio-quality';
  const AUDIO_QUALITIES: Array<[AudioQuality, string]> = [
    ['auto', 'Automática (mejor disponible)'],
    ['high', 'Alta (256kbps AAC / 160kbps Opus)'],
    ['medium', 'Media (160kbps Opus / 128kbps AAC)'],
    ['low', 'Baja (70kbps Opus / 50kbps Opus)'],
  ];
  const [audioQuality, setAudioQualityState] = useState<AudioQuality>(() => {
    const q = typeof window !== "undefined" ? localStorage.getItem(AUDIO_QUALITY_KEY) : null;
    return q === 'high' || q === 'medium' || q === 'low' ? q : 'auto';
  });
  const setAudioQuality = (q: AudioQuality) => {
    setAudioQualityState(q);
    localStorage.setItem(AUDIO_QUALITY_KEY, q);
  };
  const [audioQualityOpen, setAudioQualityOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && !menu && !qualityOpen && onClose();
    const onFs = () => setIsFull(!!document.fullscreenElement);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [onClose, menu, qualityOpen]);

  const toggleBrowserFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  const minimize = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    onClose();
  };

  // Related music videos: the song radio, which YouTube fills with videos.
  const vid = videoIdOf(track);
  const related = useDz<{ tracks: YtSong[] }>(
    `/yt/radio?${vid ? `id=${vid}` : `title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`}`
  ).data?.tracks;
  // Real videos first; songs fill the rest with their YouTube thumbnail.
  const relatedVideos = useMemo(() => {
    const list = related ?? [];
    const vids = list.filter((t) => t.cover?.includes("ytimg")).map((t) => ({ ...t, thumb: t.cover || "" }));
    const rest = list.filter((t) => !t.cover?.includes("ytimg")).map((t) => ({ ...t, thumb: `https://i.ytimg.com/vi/${t.videoId}/mqdefault.jpg` }));
    return [...vids, ...rest].slice(0, 16);
  }, [related]);
  const playRelated = (i: number) => {
    const ids = ytTracks(relatedVideos);
    playTrack(ids[i], ids);
  };

  const modes: Array<[FullMode, string, typeof Disc3]> = [
    ["canvas", "Mostrar Canvas", Disc3],
    ["cover", "Mostrar portada", ImageIcon],
    ["artist", "Mostrar imagen del artista", UserRound],
    ["lyrics", "Mostrar letra", Mic2],
  ];

  const stageH = "h-[calc(100vh-72px)]";
  const bg = videoMode ? "#000" : mode === "lyrics" ? darkTone(color) : color;
  const nextIds = queue.slice(currentIndex + 1, currentIndex + 6);

  return (
    <div
      ref={rootRef}
      onScroll={(e) => setScrollY(e.currentTarget.scrollTop)}
      className="full-in fixed inset-x-0 top-0 bottom-[72px] z-[60] overflow-x-hidden overflow-y-auto bg-[#121212]"
    >
      {/* Stage: stays in place while the sections below scroll over it (the video keeps playing). */}
      <div className={cn("sticky top-0 overflow-hidden", stageH)} style={{ background: bg, transition: "background 0.8s ease" }}>
        <div
          key={`${track.id}-${videoMode ? "video" : mode}`}
          className={cn("cover-in absolute inset-0 flex items-center justify-center", !videoMode && mode !== "lyrics" && "pt-20 pb-24")}
          style={{ opacity: Math.max(0.25, 1 - scrollY / 900) }}
        >
          {videoMode ? (
            vInfo ? (
              <MusicVideo
                key={`${vInfo.id}-${height}`}
                videoId={vInfo.id}
                height={height}
                synced={synced}
                isPlaying={isPlaying}
                audioRef={audioRef}
                cover={track.cover}
                onHeight={setRealHeight}
              />
            ) : (
              <Placeholder loading={vInfo === undefined} text="Esta canción no tiene video" />
            )
          ) : mode === "canvas" ? (
            // No real animated artwork (Canvas) is available: the album cover, never a lyric video.
            <div className="relative aspect-[9/16] h-full max-h-[720px] overflow-hidden rounded-xl shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
              <CoverImage src={track.cover} alt="" rounded="rounded-none" className="absolute inset-0 h-full w-full scale-125 opacity-60 blur-2xl" />
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <CoverImage src={track.cover} alt={track.album} rounded="rounded-lg" className="aspect-square w-full shadow-2xl" />
              </div>
            </div>
          ) : mode === "artist" ? (
            <div className="relative aspect-[4/3] h-full max-w-[88vw] overflow-hidden rounded-xl shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
              <CoverImage src={artistImage} alt={artistName} rounded="rounded-none" className="absolute inset-0 h-full w-full" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
              <p className="absolute bottom-6 left-7 text-5xl font-extrabold tracking-tight drop-shadow-lg">{artistName}</p>
            </div>
          ) : mode === "lyrics" ? (
            <BigLyrics lyrics={lyrics} progress={progress} onSeek={seek} trackId={track.id} />
          ) : (
            <CoverImage src={track.cover} alt={track.album} rounded="rounded-xl" className="aspect-square h-full max-h-[640px] shadow-[0_24px_80px_rgba(0,0,0,0.55)]" />
          )}
        </div>
        {/* soft shade under the header and above the related videos */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 to-transparent" />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/85 via-black/40 to-transparent transition-opacity duration-700"
          style={{ opacity: revealed ? 1 : 0 }}
        />
      </div>

      {/* Header (over the stage) */}
      <div className="fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-8 py-5">
        <p className="truncate text-[16px] font-bold drop-shadow">{title}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          {!videoMode
            ? modes.map(([m, label, Icon]) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    onClick={() => pick(m)}
                    aria-label={label}
                    aria-pressed={active}
                    title={label}
                    className={cn("relative rounded-full p-2.5 transition hover:scale-105", active ? "text-white" : "text-white/70 hover:text-white")}
                  >
                    <Icon size={20} />
                    <span className={cn("absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-white transition-opacity", active ? "opacity-100" : "opacity-0")} />
                  </button>
                );
              })
            : null}
          <button
            onClick={onToggleVideo}
            className="ml-2 flex items-center gap-2 rounded-full bg-black/45 px-4 py-2 text-[14px] font-bold text-white backdrop-blur transition hover:scale-[1.03] hover:bg-black/60"
          >
            {videoMode ? <Music2 size={18} /> : <Video size={18} />}
            {videoMode ? "Cambiar a audio" : "Cambiar a video"}
          </button>
          {videoMode ? (
            <div className="relative">
              <button
                onClick={() => setQualityOpen((o) => !o)}
                aria-label="Calidad del video"
                title="Calidad del video"
                aria-expanded={qualityOpen}
                className="relative ml-1 rounded-full p-2.5 text-white/85 transition hover:scale-105 hover:text-white"
              >
                <Settings size={20} />
                {(realHeight ?? height) >= 720 ? (
                  <span className="absolute top-0.5 right-0 rounded-[3px] bg-white px-[3px] text-[8px] leading-[11px] font-black text-black">HD</span>
                ) : null}
              </button>
              {qualityOpen ? (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setQualityOpen(false)} />
                  <div role="menu" className="menu-in absolute top-full right-0 z-40 mt-2 w-[220px] rounded-md bg-[#282828] p-1 shadow-[0_16px_48px_rgba(0,0,0,0.7)]" style={{ transformOrigin: "top right" }}>
                    <p className="px-3 pt-2 pb-1 text-[11px] font-bold text-muted">Calidad del video</p>
                    {QUALITIES.map(([q, label]) => (
                      <button
                        key={q}
                        role="menuitemradio"
                        aria-checked={quality === q}
                        onClick={() => {
                          setQuality(q);
                          setQualityOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-sm px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-white/10",
                          quality === q ? "text-spotify" : "text-white/90"
                        )}
                      >
                        <span>
                          {label}
                          {q === "auto" && realHeight && quality === "auto" ? <span className="text-muted"> · {realHeight}p</span> : null}
                          {typeof q === "number" && q >= 720 ? <span className="ml-1.5 text-[10px] font-black text-muted">HD</span> : null}
                        </span>
                        {quality === q ? <Check size={16} /> : null}
                      </button>
                    ))}
                    {realHeight ? <p className="px-3 pt-1 pb-2 text-[11px] text-muted">Reproduciendo en {realHeight}p</p> : null}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          <div className="relative ml-1">
            <button
              onClick={() => setAudioQualityOpen((o) => !o)}
              aria-label="Calidad del audio"
              title="Calidad del audio"
              aria-expanded={audioQualityOpen}
              className="relative rounded-full p-2.5 text-white/85 transition hover:scale-105 hover:text-white"
            >
              <Music2 size={20} />
              {audioQuality === 'high' && (
                <span className="absolute top-0.5 right-0 rounded-[3px] bg-spotify px-[3px] text-[8px] leading-[11px] font-black text-black">HI-FI</span>
              )}
            </button>
            {audioQualityOpen ? (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setAudioQualityOpen(false)} />
                <div role="menu" className="menu-in absolute top-full right-0 z-40 mt-2 w-[260px] rounded-md bg-[#282828] p-1 shadow-[0_16px_48px_rgba(0,0,0,0.7)]" style={{ transformOrigin: "top right" }}>
                  <p className="px-3 pt-2 pb-1 text-[11px] font-bold text-muted">Calidad del audio</p>
                  {AUDIO_QUALITIES.map(([q, label]) => (
                    <button
                      key={q}
                      role="menuitemradio"
                      aria-checked={audioQuality === q}
                      onClick={() => {
                        setAudioQuality(q);
                        setAudioQualityOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-sm px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-white/10",
                        audioQuality === q ? "text-spotify" : "text-white/90"
                      )}
                    >
                      <span>{label}</span>
                      {audioQuality === q ? <Check size={16} /> : null}
                    </button>
                  ))}
                  <p className="px-3 pt-1 pb-2 text-[11px] text-muted">
                    Nota: YouTube Music no ofrece FLAC. Máxima calidad = 256kbps AAC (requiere Premium).
                  </p>
                </div>
              </>
            ) : null}
          </div>
          <button
            onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
            aria-label="Más opciones"
            title="Más opciones"
            className="ml-1 rounded-full p-2.5 text-white/85 transition hover:scale-105 hover:text-white"
          >
            <MoreHorizontal size={22} />
          </button>
          <button
            onClick={toggleBrowserFull}
            aria-label={isFull ? "Salir de pantalla completa" : "Pantalla completa"}
            title={isFull ? "Salir de pantalla completa" : "Pantalla completa"}
            className="rounded-full p-2.5 text-white/85 transition hover:scale-105 hover:text-white"
          >
            {isFull ? <Shrink size={20} /> : <Expand size={20} />}
          </button>
          <button
            onClick={minimize}
            aria-label="Minimizar la vista"
            title="Minimizar la vista que estás escuchando"
            className="rounded-full p-2.5 text-white/85 transition hover:scale-105 hover:text-white"
          >
            <Minimize2 size={20} />
          </button>
        </div>
      </div>

      {/* Everything below scrolls over the stage */}
      {/* Any mode: nothing over the picture until the user scrolls; then the row rises in. */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[96px] z-10 flex flex-col items-center gap-1 text-[12px] font-semibold text-white/80 drop-shadow transition-all duration-500"
        style={{ opacity: revealed || (!videoMode && mode === "lyrics") ? 0 : 1, transform: `translateY(${revealed ? 12 : 0}px)` }}
      >
        Desliza para ver más
        <ChevronDown size={20} className="motion-safe:animate-bounce" />
      </div>
      <div className="relative z-10">
        {relatedVideos.length ? (
          <section
            className="mx-auto -mt-[240px] max-w-[1320px] px-8 pt-4 pb-6 transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
            style={{ opacity: revealed ? 1 : 0, transform: `translateY(${revealed ? 0 : 56}px)`, pointerEvents: revealed ? undefined : "none" }}
          >
            <Carousel title="Videos musicales relacionados">
              {relatedVideos.map((v, i) => (
                <button
                  key={v.videoId}
                  onClick={() => playRelated(i)}
                  className="group w-[260px] shrink-0 snap-start text-left transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
                  style={{
                    opacity: revealed ? 1 : 0,
                    transform: `translateY(${revealed ? 0 : 28}px) scale(${revealed ? 1 : 0.96})`,
                    transitionDelay: revealed ? `${120 + Math.min(i, 6) * 70}ms` : "0ms",
                  }}
                >
                  <div className="relative aspect-video overflow-hidden rounded-lg bg-black/40 shadow-lg">
                    <CoverImage src={v.thumb} alt={v.title} rounded="rounded-none" className="h-full w-full transition duration-500 group-hover:scale-105" />
                    {v.duration ? (
                      <span className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-bold tabular-nums">{formatTime(v.duration)}</span>
                    ) : null}
                  </div>
                  <p className="mt-2 truncate text-[15px] font-bold group-hover:underline">{v.title}</p>
                  <p className="truncate text-[13px] text-white/70">{v.artist}</p>
                </button>
              ))}
            </Carousel>
          </section>
        ) : (
          <div />
        )}

        <div className="bg-[#121212]">
          <div className="mx-auto grid max-w-[1320px] gap-4 px-8 pt-2 pb-16 lg:grid-cols-[1fr_1fr]">
            <AboutArtist
              id={track.artistId}
              name={artistName}
              image={artistImage}
              monthly={ytArtist?.monthly ? `${ytArtist.monthly} oyentes mensuales` : ytArtist?.subscribers ? `${ytArtist.subscribers} suscriptores` : null}
              bio={info?.bio?.text || libArtist?.bio || ""}
            />
            <div className="space-y-4">
              <Credits names={credits} mainId={track.artistId} />
              <section className="rounded-xl bg-[#1f1f1f] p-6">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-[22px] font-extrabold tracking-tight">Siguiente en la fila</h3>
                  <button
                    onClick={() => {
                      minimize();
                      setRightView("queue");
                    }}
                    className="text-[13px] font-bold text-muted hover:text-white hover:underline"
                  >
                    Abrir la fila de reproducción
                  </button>
                </div>
                {nextIds.length ? (
                  nextIds.map((id) => {
                    const t = trackMap.get(id);
                    if (!t) return null;
                    return (
                      <button key={id} onClick={() => playTrack(id)} className="flex w-full items-center gap-3 rounded-md p-2 text-left transition hover:bg-white/10">
                        <CoverImage src={t.cover} alt={t.title} className="h-12 w-12" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium">{t.title}</span>
                          <span className="block truncate text-[13px] text-muted">{t.artist}</span>
                        </span>
                        <span className="text-[13px] tabular-nums text-muted">{t.duration ? formatTime(t.duration) : ""}</span>
                      </button>
                    );
                  })
                ) : (
                  <p className="text-sm text-muted">No hay más canciones en la fila.</p>
                )}
              </section>
            </div>
          </div>
        </div>
      </div>

      {menu ? (
        <NowPlayingMenu track={track} anchor={menu} credits={credits} videoMode={videoMode} onToggleVideo={onToggleVideo} onClose={() => setMenu(null)} />
      ) : null}
    </div>
  );
}

/** Horizontal row that you can move left and right (arrows, wheel or drag on a touchpad). */
function Carousel({ title, children }: { title: string; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const update = useCallback(() => {
    const el = row.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  }, []);
  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [update]);
  const move = (dir: number) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="group/car">
      <div className="mb-4 flex items-end justify-between">
        <h2 className="text-[28px] font-extrabold tracking-tight drop-shadow">{title}</h2>
        <div className="flex gap-2">
          <button onClick={() => move(-1)} disabled={edges.start} aria-label="Anteriores" className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 transition hover:scale-105 hover:bg-black/80 disabled:opacity-30">
            <ChevronLeft size={20} />
          </button>
          <button onClick={() => move(1)} disabled={edges.end} aria-label="Siguientes" className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 transition hover:scale-105 hover:bg-black/80 disabled:opacity-30">
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      <div ref={row} onScroll={update} className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </div>
    </div>
  );
}

function FollowBtn({ id, name, image }: { id: string; name: string; image?: string }) {
  const { isFollowing, toggleFollow } = useLibrary();
  const { toast } = usePlayer();
  const following = isFollowing(id);
  return (
    <button
      onClick={() => {
        const now = toggleFollow({ id, name, image: image || "" });
        toast(now ? `Sigues a ${name}` : `Dejaste de seguir a ${name}`);
      }}
      className="shrink-0 rounded-full border border-white/50 px-4 py-1.5 text-[13px] font-bold transition hover:scale-105 hover:border-white"
    >
      {following ? "Siguiendo" : "Seguir"}
    </button>
  );
}

function AboutArtist({ id, name, image, monthly, bio }: { id: string; name: string; image: string; monthly: string | null; bio: string }) {
  return (
    <section className="relative min-h-[440px] overflow-hidden rounded-xl bg-[#1f1f1f]">
      <CoverImage src={image} alt={name} rounded="rounded-none" className="absolute inset-0 h-full w-full" />
      <span className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/85" />
      <h3 className="absolute top-6 left-6 text-[22px] font-extrabold tracking-tight">Acerca del artista</h3>
      <div className="absolute inset-x-6 bottom-6 space-y-2">
        <p className="text-[15px] font-bold">{name}</p>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] font-medium">{monthly ?? ""}</p>
          <FollowBtn id={id} name={name} image={image} />
        </div>
        {bio ? <p className="line-clamp-3 text-[13px] leading-snug text-white/85">{bio}</p> : null}
      </div>
    </section>
  );
}

function Credits({ names, mainId }: { names: string[]; mainId: string }) {
  return (
    <section className="rounded-xl bg-[#1f1f1f] p-6">
      <h3 className="mb-3 text-[22px] font-extrabold tracking-tight">Créditos</h3>
      {names.map((n, i) => {
        const id = i === 0 ? mainId : artistIdForName(n);
        return (
          <div key={n} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <a href={`/artist/${id}`} className="block truncate text-[15px] font-medium hover:underline">
                {n}
              </a>
              <p className="text-[13px] text-muted">{i === 0 ? "Artista principal" : "Artista invitado"}</p>
            </div>
            <FollowBtn id={id} name={n} image={artistMap.get(id)?.image} />
          </div>
        );
      })}
    </section>
  );
}

function Placeholder({ loading, text }: { loading: boolean; text: string }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white/70">
      {loading ? <Loader2 size={28} className="animate-spin" /> : text}
    </div>
  );
}

/**
 * Lyrics filling the screen, like Spotify: the current line lights up and stays in view.
 * Zoom in or out with the buttons (or + and -); click a line to jump there.
 */
function BigLyrics({
  lyrics,
  progress,
  onSeek,
  trackId,
}: {
  lyrics: { syncedLyrics?: string; plainLyrics?: string } | null;
  progress: number;
  onSeek: (s: number) => void;
  trackId: string;
}) {
  const lines = useMemo(() => (lyrics?.syncedLyrics ? parseLrc(lyrics.syncedLyrics) : []), [lyrics?.syncedLyrics]);
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoomState] = useState(() => {
    const z = typeof window !== "undefined" ? Number(localStorage.getItem(ZOOM_KEY)) : 1;
    return z >= 0.6 && z <= 1.6 ? z : 1;
  });
  const setZoom = useCallback((fn: (z: number) => number) => {
    setZoomState((z) => {
      const n = Math.round(Math.min(1.6, Math.max(0.6, fn(z))) * 10) / 10;
      localStorage.setItem(ZOOM_KEY, String(n));
      return n;
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "+" || e.key === "=") setZoom((z) => z + 0.1);
      if (e.key === "-") setZoom((z) => z - 0.1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setZoom]);

  // Read from the audio on every frame (not the player's ~4-a-second progress), with the output
  // latency, the lead and this song's manual adjustment: the same clock as the side panel.
  const now = useLyricsNow(progress, trackId);
  const shift = now - useAudioClock(progress); // to seek to a line so it lights up right away
  let current = -1;
  for (let i = 0; i < lines.length; i++) if (lines[i].time <= now) current = i;
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-line="${current}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [current, zoom]);

  const size = Math.round(48 * zoom);
  const controls = (
    <div className="absolute right-8 bottom-8 z-10 flex items-center gap-1 rounded-full bg-black/45 p-1 backdrop-blur">
      {lines.length ? <LyricsSyncControl trackId={trackId} className="border-r border-white/15 pr-2 pl-1" /> : null}
      <button onClick={() => setZoom((z) => z - 0.1)} disabled={zoom <= 0.6} aria-label="Reducir la letra" title="Reducir la letra (-)" className="rounded-full p-2 transition hover:bg-white/10 disabled:opacity-30">
        <ZoomOut size={18} />
      </button>
      <span className="w-11 text-center text-[12px] font-bold tabular-nums">{Math.round(zoom * 100)}%</span>
      <button onClick={() => setZoom((z) => z + 0.1)} disabled={zoom >= 1.6} aria-label="Ampliar la letra" title="Ampliar la letra (+)" className="rounded-full p-2 transition hover:bg-white/10 disabled:opacity-30">
        <ZoomIn size={18} />
      </button>
    </div>
  );

  if (!lines.length) {
    return (
      <>
        {lyrics?.plainLyrics ? (
          <div className="absolute inset-0 overflow-y-auto px-[12vw] pt-28 pb-[30vh] [scrollbar-width:none]">
            <pre className="font-sans leading-tight font-extrabold tracking-tight whitespace-pre-wrap text-white/90" style={{ fontSize: size }}>
              {lyrics.plainLyrics}
            </pre>
          </div>
        ) : (
          <p className="text-2xl font-bold text-white/70">{lyrics ? "No hay letra disponible para esta canción" : <Loader2 size={28} className="animate-spin" />}</p>
        )}
        {lyrics?.plainLyrics ? controls : null}
      </>
    );
  }
  return (
    <>
      <div ref={box} className="absolute inset-0 overflow-y-auto px-[12vw] py-[38vh] [scrollbar-width:none]">
        {lines.map((l, i) => (
          <button
            key={i}
            data-line={i}
            onClick={() => onSeek(Math.max(0, l.time - shift + 0.05))}
            className={cn(
              "block text-left leading-[1.12] font-extrabold tracking-tight transition-colors duration-300 hover:underline",
              i === current ? "text-white" : i < current ? "text-white/55" : "text-white/30 hover:text-white/80"
            )}
            style={{ fontSize: size, paddingBlock: size * 0.18 }}
          >
            {l.text || "♪"}
          </button>
        ))}
      </div>
      {controls}
    </>
  );
}
