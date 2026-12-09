"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { registerLocalEntry, trackMap } from "@/lib/data";
import { localTracks } from "@/lib/local";
import type { LocalEntry } from "@/lib/local";
import { WAVEMUSIC_ORIGIN, fixServerUrl, musicServerOnline, prefetchTracks, resolveTrackAudio } from "@/lib/resolve-audio";
import { importedLiked } from "@/lib/imported";
import { syncLibraryToServer } from "@/lib/library-warm";
import { songRadioIds } from "@/lib/radio";
import { markLiked } from "@/lib/liked-dates";
import type { Track } from "@/lib/types";

type RepeatMode = "off" | "all" | "one";

export type EqSettings = {
  enabled: boolean;
  bass: number;
  mid: number;
  treble: number;
  normalize: boolean;
};

export const EQ_PRESETS = [
  { id: "flat", label: "Plano", bass: 0, mid: 0, treble: 0 },
  { id: "bass", label: "Graves", bass: 8, mid: -1, treble: 1 },
  { id: "vocal", label: "Vocal", bass: -2, mid: 5, treble: 1 },
  { id: "treble", label: "Agudos", bass: 0, mid: 1, treble: 7 },
] as const;

const DEFAULT_EQ: EqSettings = { enabled: true, bass: 0, mid: 0, treble: 0, normalize: true };

type AudioQuality = 'auto' | 'high' | 'medium' | 'low';

type PlayerContextValue = {
  queue: string[];
  currentIndex: number;
  currentTrack: Track | null;
  isPlaying: boolean;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  liked: Set<string>;
  recents: string[];
  showNowPlaying: boolean;
  setShowNowPlaying: (v: boolean) => void;
  libraryVersion: number;
  playTrack: (id: string, context?: string[]) => void;
  playContext: (ids: string[], startIndex?: number) => void;
  togglePlay: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleLike: (id: string) => void;
  isLiked: (id: string) => boolean;
  eq: EqSettings;
  setEq: (patch: Partial<EqSettings>) => void;
  resetEq: () => void;
  addToQueue: (id: string | string[]) => void;
  toast: (message: string) => void;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  plays: PlayStats;
  resetPlays: () => void;
  /** True while the stream for the current song is being looked up. */
  resolving: boolean;
  /** Replaces everything after the current song (the current one keeps playing). */
  replaceUpcoming: (ids: string[]) => void;
  /** Sleep timer: a time (ms since epoch) or "track" = stop when this song ends. */
  sleepTimer: number | "track" | null;
  setSleepTimer: (v: number | "track" | null) => void;
  /** Audio output (speakers, headphones, Bluetooth). "" = system default. */
  outputDevice: string;
  setOutputDevice: (deviceId: string) => Promise<boolean>;
  /** Audio quality for YouTube Music streams. */
  audioQuality: AudioQuality;
  setAudioQuality: (q: AudioQuality) => void;
};

type SinkTarget = { setSinkId?: (id: string) => Promise<void> };

export type PlayRecord = {
  count: number;
  seconds: number;
  lastPlayed: number;
  title: string;
  artist: string;
  album: string;
  cover: string;
};

/** Listening history keyed by track id (kept even for tracks that are no longer in the catalog). */
export type PlayStats = Record<string, PlayRecord>;

const UNLIKED_IMPORTED_KEY = "wavemusic:unliked-imported";
// Where the current song was (second, playing or not), so a page reload doesn't restart it.
const POSITION_KEY = "wavemusic:position";
type SavedPosition = { id: string; t: number; playing: boolean; at: number };
const importedIds = new Set(importedLiked.map((t) => t.id));

const PlayerContext = createContext<PlayerContextValue | null>(null);
// The playback position changes ~4 times a second. It has its own context so only the
// components that show it re-render (in the player context it re-rendered every track row).
const ProgressContext = createContext(0);

/** Current playback position in seconds. */
// The equalizer's AudioContext, once the sound goes out through it.
let outputContext: AudioContext | null = null;

/** iPhone / iPad (iPadOS reports itself as a Mac with touch). */
export function isIOS() {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Playback diagnostics from phones, to the app's own log (see app/api/diag). */
export function reportDiag(event: string, data: Record<string, unknown> = {}) {
  if (!isIOS() && !/Android/.test(navigator.userAgent)) return;
  try {
    fetch("/api/diag", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, ua: navigator.userAgent, ...data }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

// 0.05 s of silence: played inside the first tap so iOS lets this <audio> start later from code.
const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

/**
 * Seconds between the audio element's position and what you actually hear: with the equalizer the
 * sound leaves through an AudioContext, which adds its own latency (tens of ms on speakers, up to
 * ~0.3 s on Bluetooth). Synced lyrics subtract it so they match the voice you hear.
 */
export function audioOutputDelay() {
  const ctx = outputContext;
  if (!ctx || ctx.state !== "running") return 0;
  const d = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  return Number.isFinite(d) ? Math.min(0.5, Math.max(0, d)) : 0;
}

export function useProgress() {
  return useContext(ProgressContext);
}

/** The shuffled song picked ahead of time (prefetched), when it is still valid. */
function plannedShuffle(planned: number | null, length: number, current: number) {
  return planned != null && planned !== current && planned < length ? planned : randomIndex(length, current);
}

function randomIndex(length: number, exclude: number) {
  if (length <= 1) return exclude;
  let next = exclude;
  while (next === exclude) next = Math.floor(Math.random() * length);
  return next;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioGraphRef = useRef<{
    ctx: AudioContext;
    source: MediaElementAudioSourceNode;
    preamp: GainNode;
    bass: BiquadFilterNode;
    mid: BiquadFilterNode;
    treble: BiquadFilterNode;
    compressor: DynamicsCompressorNode;
  } | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [recents, setRecents] = useState<string[]>([]);
  const [showNowPlaying, setShowNowPlayingState] = useState(true);
  // The right panel remembers whether you closed it.
  useEffect(() => {
    if (localStorage.getItem("wavemusic:now-playing-open") === "0") setShowNowPlayingState(false);
  }, []);
  const setShowNowPlaying = useCallback((v: boolean) => {
    setShowNowPlayingState(v);
    try {
      localStorage.setItem("wavemusic:now-playing-open", v ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, []);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [eq, setEqState] = useState<EqSettings>(DEFAULT_EQ);
  const eqRef = useRef(eq);
  const [toastState, setToastState] = useState<{ id: number; message: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [audioQuality, setAudioQualityState] = useState<AudioQuality>(() => {
    const q = typeof window !== "undefined" ? localStorage.getItem("wavemusic:audio-quality") : null;
    return q === 'high' || q === 'medium' || q === 'low' ? q : 'auto';
  });
  const setAudioQuality = useCallback((q: AudioQuality) => {
    setAudioQualityState(q);
    try {
      localStorage.setItem("wavemusic:audio-quality", q);
    } catch {
      /* ignore */
    }
  }, []);

  const [plays, setPlays] = useState<PlayStats>({});
  const [hydrated, setHydrated] = useState(false);
  const countedRef = useRef<string | null>(null);
  const lastTimeRef = useRef(0);
  const retryRef = useRef({ src: "", count: 0, resumeAt: 0 }); // automatic stream recovery
  /**
   * Starts the audio. play() also rejects when a load is interrupted by the next song
   * (AbortError) or the stream failed (handled by onError -> recoverPlayback, which plays again):
   * those must not leave the player paused. Only a browser autoplay block really stops it.
   */
  const playAudio = (audio: HTMLAudioElement) =>
    audio.play().catch((e: unknown) => {
      const err = e as { name?: string; message?: string };
      if (err?.name !== "AbortError") reportDiag("play-error", { name: err?.name, message: err?.message, src: audio.currentSrc.slice(0, 120) });
      if (err?.name === "NotAllowedError") setIsPlaying(false);
    });
  const sessionRef = useRef(0); // seconds actually listened to the current track
  const [resolving, setResolving] = useState(false);
  const [buffering, setBuffering] = useState(false); // audio is loading / waiting for data
  const [audioVersion, setAudioVersion] = useState(0);

  const currentTrackId = queue[currentIndex];
  const currentTrack = currentTrackId ? trackMap.get(currentTrackId) ?? null : null;
  const currentIdRef = useRef(currentTrackId);
  const shuffleNextRef = useRef<number | null>(null);
  // Track whose audio was already started straight from the click (see startNow).
  const primedRef = useRef<string | null>(null);
  currentIdRef.current = currentTrackId;
  // Autoplay: the pending "songs like the last one" request, and whether a song ended waiting for it.
  const autoplayRef = useRef<{ forId: string } | null>(null);
  const advanceRef = useRef(false);
  // Second to continue from after a page reload (see POSITION_KEY).
  const restoreRef = useRef<{ id: string; t: number } | null>(null);
  const savedAtRef = useRef(0);
  const savePosition = useCallback((audio: HTMLAudioElement) => {
    const id = currentIdRef.current;
    if (!id || restoreRef.current) return; // not yet back at the saved second
    try {
      const pos: SavedPosition = { id, t: audio.currentTime, playing: !audio.paused, at: Date.now() };
      localStorage.setItem(POSITION_KEY, JSON.stringify(pos));
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    const onHide = () => audioRef.current && savePosition(audioRef.current);
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [savePosition]);

  const applyEq = useCallback(
    (graph: NonNullable<typeof audioGraphRef.current>, settings: EqSettings) => {
      const t = graph.ctx.currentTime;
      graph.bass.gain.setTargetAtTime(settings.enabled ? settings.bass : 0, t, 0.02);
      graph.mid.gain.setTargetAtTime(settings.enabled ? settings.mid : 0, t, 0.02);
      graph.treble.gain.setTargetAtTime(settings.enabled ? settings.treble : 0, t, 0.02);
      graph.compressor.threshold.setTargetAtTime(settings.normalize ? -20 : 0, t, 0.02);
      graph.compressor.knee.setTargetAtTime(settings.normalize ? 24 : 0, t, 0.02);
      graph.compressor.ratio.setTargetAtTime(settings.normalize ? 3 : 1, t, 0.02);
    },
    []
  );

  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return null;
    // iPhone: no Web Audio graph. A context created outside a tap stays suspended (silent song),
    // and iOS suspends it with the screen locked; the plain <audio> keeps playing in the pocket.
    // The equalizer does not apply there.
    if (isIOS()) return null;
    if (!audioGraphRef.current) {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(audio);
      const preamp = ctx.createGain();
      const bass = ctx.createBiquadFilter();
      bass.type = "lowshelf";
      bass.frequency.value = 200;
      const mid = ctx.createBiquadFilter();
      mid.type = "peaking";
      mid.frequency.value = 1000;
      mid.Q.value = 0.9;
      const treble = ctx.createBiquadFilter();
      treble.type = "highshelf";
      treble.frequency.value = 4000;
      const compressor = ctx.createDynamicsCompressor();
      compressor.attack.value = 0.005;
      compressor.release.value = 0.25;
      source.connect(preamp);
      preamp.connect(bass);
      bass.connect(mid);
      mid.connect(treble);
      treble.connect(compressor);
      compressor.connect(ctx.destination);
      audioGraphRef.current = { ctx, source, preamp, bass, mid, treble, compressor };
      outputContext = ctx;
      applyEq(audioGraphRef.current, eqRef.current);
    }
    if (audioGraphRef.current.ctx.state === "suspended") {
      audioGraphRef.current.ctx.resume().catch(() => {});
    }
    return audioGraphRef.current;
  }, [applyEq]);

  // iPhone: a song found after a search starts from code, not from the tap, and iOS refuses that
  // unless this <audio> already played inside a tap. The first touch "unlocks" it: play() + pause()
  // in the same handler (before the tap's own click starts any song), muted and with silence if
  // nothing is loaded, so nothing is heard.
  useEffect(() => {
    if (!isIOS()) return;
    const audio = audioRef.current;
    reportDiag("caps", {
      webmOpus: audio?.canPlayType('audio/webm; codecs="opus"'),
      mp4Opus: audio?.canPlayType('audio/mp4; codecs="opus"'),
      aac: audio?.canPlayType('audio/mp4; codecs="mp4a.40.2"'),
      host: location.host,
    });
    const unlock = () => {
      const a = audioRef.current;
      if (!a || !a.paused) return done();
      const hadSrc = !!a.getAttribute("src");
      const wasMuted = a.muted;
      a.muted = true;
      if (!hadSrc) a.src = SILENT_WAV;
      a.play().catch(() => {});
      a.pause();
      a.muted = wasMuted;
      if (!hadSrc) {
        a.removeAttribute("src");
        a.load();
      }
      done();
    };
    const done = () => {
      document.removeEventListener("touchend", unlock, true);
      document.removeEventListener("click", unlock, true);
    };
    document.addEventListener("touchend", unlock, true);
    document.addEventListener("click", unlock, true);
    return done;
  }, []);

  useEffect(() => {
    try {
      const storedLiked = localStorage.getItem("wavemusic:liked");
      const storedIds = storedLiked ? (JSON.parse(storedLiked) as string[]) : [];
      // Spotify imports are always liked unless you removed them yourself.
      const removed = new Set(JSON.parse(localStorage.getItem(UNLIKED_IMPORTED_KEY) || "[]") as string[]);
      const importedIds = importedLiked.map((t) => t.id).reverse(); // oldest first
      const importedSet = new Set(importedIds);
      const likedIds = [
        ...importedIds.filter((id) => !removed.has(id)),
        ...storedIds.filter((id) => !importedSet.has(id)),
      ];
      setLiked(new Set(likedIds));
      const storedRecents = localStorage.getItem("wavemusic:recents");
      if (storedRecents) setRecents(JSON.parse(storedRecents) as string[]);
      const storedVolume = localStorage.getItem("wavemusic:volume");
      if (storedVolume) setVolumeState(Number(storedVolume));
      // Resume where you left off; otherwise start from your own music (no demo tracks).
      const session = JSON.parse(localStorage.getItem("wavemusic:session") || "null") as
        | { queue: string[]; index: number }
        | null;
      const savedQueue = (session?.queue ?? []).filter((id) => trackMap.has(id));
      if (savedQueue.length) {
        const currentId = session!.queue[session!.index];
        setQueue(savedQueue);
        setCurrentIndex(Math.max(0, savedQueue.indexOf(currentId)));
        // A page reload (e.g. the app was updated) continues the same second, and keeps playing
        // if it was playing a moment ago.
        const pos = JSON.parse(localStorage.getItem(POSITION_KEY) || "null") as SavedPosition | null;
        if (pos && pos.id === currentId && savedQueue.includes(currentId)) {
          restoreRef.current = { id: pos.id, t: pos.t };
          if (pos.playing && Date.now() - pos.at < 30000) setIsPlaying(true);
        }
      } else {
        const fallback = localTracks.length
          ? localTracks.map((t) => t.id)
          : [...likedIds].reverse().filter((id) => trackMap.has(id)).slice(0, 50);
        setQueue(fallback);
        setCurrentIndex(0);
      }
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  // Persist only after the stored values were loaded, so the initial empty
  // state never overwrites what is saved.
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("wavemusic:liked", JSON.stringify(Array.from(liked)));
    } catch {
      /* ignore */
    }
  }, [liked, hydrated]);

  // Keep the whole library ready on the music server (a few seconds after changes settle).
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => syncLibraryToServer(liked), 4000);
    return () => clearTimeout(t);
  }, [liked, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("wavemusic:recents", JSON.stringify(recents));
    } catch {
      /* ignore */
    }
  }, [recents, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("wavemusic:session", JSON.stringify({ queue: queue.slice(0, 500), index: currentIndex }));
    } catch {
      /* ignore */
    }
  }, [queue, currentIndex, hydrated]);

  // Warm up the next songs so skipping/auto-advance starts right away.
  useEffect(() => {
    if (!hydrated || !queue.length) return;
    // With shuffle the next song is picked now (not on skip), so it can be warmed too.
    if (shuffle) shuffleNextRef.current = randomIndex(queue.length, currentIndex);
    const upcoming = shuffle
      ? [queue[shuffleNextRef.current ?? -1]]
      : [1, 2, 3, 4].map((d) => queue[currentIndex + d]);
    prefetchTracks([...upcoming, queue[currentIndex - 1]].map((id) => (id ? trackMap.get(id) : undefined)));
  }, [queue, currentIndex, shuffle, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("wavemusic:volume", String(volume));
    } catch {
      /* ignore */
    }
  }, [volume, hydrated]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("wavemusic:plays");
      if (stored) setPlays(JSON.parse(stored) as PlayStats);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("wavemusic:plays", JSON.stringify(plays));
    } catch {
      /* ignore */
    }
  }, [plays, hydrated]);

  // New track (or restart): it hasn't been counted yet.
  useEffect(() => {
    countedRef.current = null;
    lastTimeRef.current = 0;
    sessionRef.current = 0;
  }, [currentTrackId, audioVersion]);

  const trackListening = useCallback(
    (time: number, total: number) => {
      const track = currentTrack;
      if (!track) return;
      const delta = time - lastTimeRef.current;
      lastTimeRef.current = time;
      const listened = delta > 0 && delta < 2 ? delta : 0; // ignore seeks
      sessionRef.current += listened;
      const threshold = Math.min(30, (Number.isFinite(total) && total > 0 ? total : track.duration || 60) / 2);
      const countNow = countedRef.current !== track.id && sessionRef.current >= threshold;
      if (!listened && !countNow) return;
      if (countNow) countedRef.current = track.id;
      setPlays((prev) => {
        const old = prev[track.id];
        return {
          ...prev,
          [track.id]: {
            count: (old?.count ?? 0) + (countNow ? 1 : 0),
            seconds: (old?.seconds ?? 0) + listened,
            lastPlayed: countNow ? Date.now() : old?.lastPlayed ?? Date.now(),
            title: track.title,
            artist: track.artist,
            album: track.album,
            cover: track.cover,
          },
        };
      });
    },
    [currentTrack]
  );

  const resetPlays = useCallback(() => setPlays({}), []);

  useEffect(() => {
    try {
      const storedEq = localStorage.getItem("wavemusic:eq");
      if (storedEq) setEqState({ ...DEFAULT_EQ, ...(JSON.parse(storedEq) as Partial<EqSettings>) });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    eqRef.current = eq;
    try {
      localStorage.setItem("wavemusic:eq", JSON.stringify(eq));
    } catch {
      /* ignore */
    }
  }, [eq]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/local-tracks")
      .then((response) => (response.ok ? response.json() : []))
      .then((entries: LocalEntry[]) => {
        if (cancelled || !Array.isArray(entries)) return;
        let changed = false;
        for (const entry of entries) {
          if (!trackMap.has(`loc-${entry.id}`)) changed = true;
          registerLocalEntry(entry);
        }
        if (changed) setLibraryVersion((version) => version + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!currentTrackId) return;
    setRecents((prev) => [currentTrackId, ...prev.filter((id) => id !== currentTrackId)].slice(0, 16));
  }, [currentTrackId]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setProgress(0);
    setDuration(currentTrack?.duration ?? 0);
    // Already playing: the click started it before this render (startNow).
    if (currentTrack && primedRef.current === currentTrack.id) {
      primedRef.current = null;
      setResolving(false);
      return;
    }
    primedRef.current = null;
    if (currentTrack && !currentTrack.audio) {
      // No local file (famous / imported tracks): look up a stream on demand.
      const trackId = currentTrack.id;
      audio.removeAttribute("src");
      setResolving(true);
      resolveTrackAudio(currentTrack).then((ok) => {
        if (currentIdRef.current !== trackId) return; // user moved on meanwhile
        setResolving(false);
        if (!ok) {
          setIsPlaying(false);
          toast("No se encontró audio para esta canción");
          return;
        }
        setAudioVersion((v) => v + 1);
      });
      return;
    }
    setResolving(false);
    if (currentTrack?.audio) audio.src = fixServerUrl(currentTrack.audio);
    else audio.removeAttribute("src");
    audio.load();
    if (isPlaying && currentTrack) {
      ensureAudioGraph();
      playAudio(audio);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrackId]);

  // Runs after a missing stream was resolved and React rendered the new src.
  useEffect(() => {
    if (!audioVersion) return;
    const audio = audioRef.current;
    if (!audio || !currentTrack?.audio) return;
    setDuration(currentTrack.duration);
    audio.src = fixServerUrl(currentTrack.audio);
    audio.load();
    if (isPlaying) {
      ensureAudioGraph();
      playAudio(audio);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioVersion]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack || !currentTrack.audio) return;
    if (isPlaying) {
      ensureAudioGraph();
      playAudio(audio);
    } else {
      audio.pause();
    }
  }, [isPlaying, currentTrack, ensureAudioGraph]);

  useEffect(() => {
    if (!currentTrack || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artwork: [{ src: currentTrack.cover, sizes: "640x640", type: "image/jpeg" }],
    });
  }, [currentTrack]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toast = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastState({ id: Date.now(), message });
    toastTimer.current = setTimeout(() => setToastState(null), 2600);
  }, []);

  useEffect(() => {
    if (audioGraphRef.current) applyEq(audioGraphRef.current, eq);
  }, [eq, applyEq]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onPlay = () => ensureAudioGraph();
    audio.addEventListener("play", onPlay);
    return () => audio.removeEventListener("play", onPlay);
  }, [ensureAudioGraph]);

  const setEq = useCallback((patch: Partial<EqSettings>) => {
    setEqState((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetEq = useCallback(() => setEqState(DEFAULT_EQ), []);

  /**
   * Starts a track's audio right away, inside the click, when its stream is already known.
   * Re-rendering a big page (e.g. 700+ liked songs) took up to 1.5 s before the old
   * src-from-React path even began loading; the UI now catches up in a transition.
   */
  const startNow = useCallback(
    (id: string | undefined, play: boolean) => {
      const audio = audioRef.current;
      const track = id ? trackMap.get(id) : null;
      if (!audio || !track?.audio || !play || id === currentIdRef.current) return;
      primedRef.current = id!;
      // Append audio quality parameter to YouTube Music streams
      let src = fixServerUrl(track.audio);
      if (audioQuality !== 'auto' && src.includes('/v1/yt/stream?id=')) {
        const separator = src.includes('?') ? '&' : '?';
        src = `${src}${separator}quality=${audioQuality}`;
      }
      audio.src = src;
      ensureAudioGraph();
      playAudio(audio);
    },
    [ensureAudioGraph, audioQuality]
  );

  /** Moves to another index of the queue: audio first, page update after (low priority). */
  const goTo = useCallback(
    (index: number) => {
      startNow(queue[index], isPlaying);
      startTransition(() => setCurrentIndex(index));
    },
    [queue, isPlaying, startNow]
  );

  const playContext = useCallback((ids: string[], startIndex = 0) => {
    if (!ids.length) return;
    ensureAudioGraph();
    const index = Math.min(Math.max(startIndex, 0), ids.length - 1);
    startNow(ids[index], true);
    startTransition(() => {
      setQueue(ids);
      setCurrentIndex(index);
      setIsPlaying(true);
    });
  }, [ensureAudioGraph, startNow]);

  const playTrack = useCallback(
    (id: string, context?: string[]) => {
      const ids = context && context.length ? context : queue.includes(id) ? queue : [id];
      const index = ids.indexOf(id);
      playContext(ids, index === -1 ? 0 : index);
    },
    [playContext, queue]
  );

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (!currentTrack.audio) {
      if (resolving) {
        setIsPlaying((p) => !p);
        return;
      }
      // Resolution failed earlier: retry it.
      const trackId = currentTrack.id;
      setResolving(true);
      setIsPlaying(true);
      resolveTrackAudio(currentTrack).then((ok) => {
        if (currentIdRef.current !== trackId) return;
        setResolving(false);
        if (!ok) {
          setIsPlaying(false);
          toast("No se encontró audio para esta canción");
          return;
        }
        setAudioVersion((v) => v + 1);
      });
      return;
    }
    ensureAudioGraph();
    setIsPlaying((p) => !p);
  }, [currentTrack, ensureAudioGraph, resolving, toast]);

  const next = useCallback(() => {
    if (!queue.length) return;
    const i = currentIndex;
    if (shuffle) {
      goTo(plannedShuffle(shuffleNextRef.current, queue.length, i));
      return;
    }
    goTo(i + 1 < queue.length ? i + 1 : repeat === "all" ? 0 : i);
  }, [queue.length, currentIndex, repeat, shuffle, goTo]);

  const previous = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setProgress(0);
      return;
    }
    const i = currentIndex;
    goTo(i - 1 >= 0 ? i - 1 : repeat === "all" ? queue.length - 1 : 0);
  }, [queue.length, currentIndex, repeat, goTo]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const value = Math.min(Math.max(seconds, 0), audio.duration || duration);
    audio.currentTime = value;
    setProgress(value);
  }, [duration]);

  const setVolume = useCallback((v: number) => {
    setVolumeState(Math.min(1, Math.max(0, v)));
    setMuted(false);
  }, []);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  const toggleShuffle = useCallback(() => {
    setShuffle((s) => {
      toast(!s ? "Aleatorio activado" : "Aleatorio desactivado");
      return !s;
    });
  }, [toast]);

  const cycleRepeat = useCallback(() => {
    setRepeat((r) => {
      const nextMode: RepeatMode = r === "off" ? "all" : r === "all" ? "one" : "off";
      toast(nextMode === "off" ? "Repetir desactivado" : nextMode === "all" ? "Repetir activado" : "Repetir una canción");
      return nextMode;
    });
  }, [toast]);

  const toggleLike = useCallback(
    (id: string) => {
      setLiked((prev) => {
        const nextSet = new Set(prev);
        const removing = nextSet.has(id);
        if (removing) nextSet.delete(id);
        else nextSet.add(id);
        if (importedIds.has(id)) {
          try {
            const removed = new Set(JSON.parse(localStorage.getItem(UNLIKED_IMPORTED_KEY) || "[]") as string[]);
            if (removing) removed.add(id);
            else removed.delete(id);
            localStorage.setItem(UNLIKED_IMPORTED_KEY, JSON.stringify(Array.from(removed)));
          } catch {
            /* ignore */
          }
        }
        return nextSet;
      });
      markLiked(id, !liked.has(id));
      toast(liked.has(id) ? "Quitada de Liked Songs" : "Añadida a Liked Songs");
    },
    [toast, liked]
  );

  const isLiked = useCallback((id: string) => liked.has(id), [liked]);

  const addToQueue = useCallback(
    (id: string | string[]) => {
      const ids = Array.isArray(id) ? id : [id];
      if (!ids.length) return;
      setQueue((q) => [...q, ...ids]);
      toast(ids.length === 1 ? "Agregada a la fila" : `${ids.length} canciones agregadas a la fila`);
    },
    [toast]
  );

  const replaceUpcoming = useCallback(
    (ids: string[]) => {
      setQueue((q) => [...q.slice(0, currentIndex + 1), ...ids.filter((id) => id !== q[currentIndex])]);
    },
    [currentIndex]
  );

  const [sleepTimer, setSleepTimerState] = useState<number | "track" | null>(null);
  const sleepRef = useRef(sleepTimer);
  sleepRef.current = sleepTimer;
  const setSleepTimer = useCallback((v: number | "track" | null) => setSleepTimerState(v), []);
  useEffect(() => {
    if (typeof sleepTimer !== "number") return;
    const t = setTimeout(() => {
      setIsPlaying(false);
      setSleepTimerState(null);
      toast("Apagado automático: música en pausa");
    }, Math.max(0, sleepTimer - Date.now()));
    return () => clearTimeout(t);
  }, [sleepTimer, toast]);

  const [outputDevice, setOutputDeviceState] = useState("");
  const setOutputDevice = useCallback(
    async (deviceId: string) => {
      // With the equalizer on, the sound leaves through the AudioContext, not the <audio> element:
      // switch both so it works either way. Switching does not stop the music.
      const targets = [audioRef.current, audioGraphRef.current?.ctx] as unknown as SinkTarget[];
      const usable = targets.filter((t) => t && typeof t.setSinkId === "function");
      if (!usable.length) return false;
      try {
        await Promise.all(usable.map((t) => t.setSinkId!(deviceId)));
        setOutputDeviceState(deviceId);
        return true;
      } catch {
        return false;
      }
    },
    []
  );
  // The equalizer graph is created on first play: give it the chosen output too.
  useEffect(() => {
    if (!outputDevice || !isPlaying) return;
    const ctx = audioGraphRef.current?.ctx as unknown as (SinkTarget & { sinkId?: string }) | undefined;
    if (ctx?.setSinkId && ctx.sinkId !== outputDevice) ctx.setSinkId(outputDevice).catch(() => {});
  }, [outputDevice, isPlaying]);

  const handleEnded = useCallback(() => {
    if (sleepRef.current === "track") {
      setSleepTimerState(null);
      setIsPlaying(false);
      toast("Apagado automático: música en pausa");
      return;
    }
    if (repeat === "one") {
      const audio = audioRef.current;
      if (audio) {
        countedRef.current = null;
        lastTimeRef.current = 0;
        sessionRef.current = 0;
        audio.currentTime = 0;
        playAudio(audio);
      }
      return;
    }
    if (shuffle && queue.length > 1) {
      goTo(plannedShuffle(shuffleNextRef.current, queue.length, currentIndex));
      return;
    }
    if (currentIndex < queue.length - 1) {
      goTo(currentIndex + 1);
    } else if (repeat === "all") {
      goTo(0);
    } else if (autoplayRef.current) {
      // Autoplay: similar songs are on their way; move on as soon as they're added.
      advanceRef.current = true;
    } else {
      setIsPlaying(false);
    }
  }, [repeat, shuffle, queue.length, currentIndex, toast, goTo]);

  // Autoplay (like Spotify): when the last song of the queue starts (a one-song album, the end of a
  // playlist), fetch songs like it and add them, so the music never just stops.
  useEffect(() => {
    if (!hydrated || !currentTrack || repeat !== "off" || currentIndex < queue.length - 1) return;
    const seed = currentTrack;
    if (autoplayRef.current?.forId === seed.id) return;
    const job = { forId: seed.id };
    autoplayRef.current = job;
    songRadioIds(seed)
      .catch(() => [] as string[])
      .then((ids) => {
        if (autoplayRef.current !== job) return;
        autoplayRef.current = null;
        setQueue((q) => {
          if (q[q.length - 1] !== seed.id) return q; // the queue changed meanwhile
          const have = new Set(q);
          const add = ids.filter((id) => !have.has(id)).slice(0, 25);
          return add.length ? [...q, ...add] : q;
        });
        if (!ids.length && advanceRef.current) {
          advanceRef.current = false;
          setIsPlaying(false);
        }
      });
  }, [hydrated, currentTrack, currentIndex, queue.length, repeat]);

  // The song ended before the similar songs arrived: start the next one now.
  useEffect(() => {
    if (advanceRef.current && currentIndex < queue.length - 1) {
      advanceRef.current = false;
      goTo(currentIndex + 1);
    }
  }, [queue.length, currentIndex, goTo]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      duration,
      volume,
      muted,
      shuffle,
      repeat,
      liked,
      recents,
      showNowPlaying,
      setShowNowPlaying,
      libraryVersion,
      playTrack,
      playContext,
      togglePlay,
      next,
      previous,
      seek,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      toggleLike,
      isLiked,
      eq,
      setEq,
      resetEq,
      addToQueue,
      toast,
      audioRef,
      plays,
      resetPlays,
      // true while looking up the stream OR while the audio is still loading
      resolving: resolving || buffering,
      replaceUpcoming,
      sleepTimer,
      setSleepTimer,
      outputDevice,
      setOutputDevice,
      audioQuality,
      setAudioQuality,
    }),
    [
      replaceUpcoming,
      sleepTimer,
      setSleepTimer,
      outputDevice,
      setOutputDevice,
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      duration,
      volume,
      muted,
      shuffle,
      repeat,
      liked,
      recents,
      showNowPlaying,
      libraryVersion,
      playTrack,
      playContext,
      togglePlay,
      next,
      previous,
      seek,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      toggleLike,
      isLiked,
      eq,
      setEq,
      resetEq,
      addToQueue,
      toast,
      plays,
      resetPlays,
      resolving,
      buffering,
      audioQuality,
      setAudioQuality,
    ]
  );

  /**
   * A network blip, an expired link or a server restart must not stop the music:
   * wait for the music server, reload the stream and continue from the same second.
   * Only after several failed attempts do we tell the user.
   */
  const recoverPlayback = useCallback(
    async (audio: HTMLAudioElement) => {
      const src = audio.getAttribute("src") || "";
      if (retryRef.current.src !== src) retryRef.current = { src, count: 0, resumeAt: 0 };
      const r = retryRef.current;
      const giveUp = (msg: string) => {
        setIsPlaying(false);
        toast(msg);
      };
      if (!src.startsWith(WAVEMUSIC_ORIGIN)) return giveUp("No se pudo reproducir esta canción");
      if (r.count >= 5) {
        return giveUp(
          (await musicServerOnline())
            ? "No se pudo reproducir esta canción. Prueba con otra."
            : "El servidor de música está apagado. Ábrelo con iniciar-wavemusic.cmd"
        );
      }
      r.count += 1;
      r.resumeAt = Math.max(r.resumeAt, lastTimeRef.current);
      const resumeAt = r.resumeAt;
      if (r.count === 2) toast("Reconectando…");

      // Wait up to ~1 min for the server to come back (the launcher restarts it automatically).
      for (let i = 0; i < 20 && !(await musicServerOnline()); i++) {
        await new Promise((res) => setTimeout(res, 3000));
        if (audio.getAttribute("src") !== src) return; // the user moved on
      }
      await new Promise((res) => setTimeout(res, 400 * r.count));
      if (audio.getAttribute("src") !== src) return;

      audio.addEventListener(
        "loadedmetadata",
        () => {
          if (resumeAt > 1) audio.currentTime = resumeAt;
          audio.play().catch(() => {});
        },
        { once: true }
      );
      audio.load();
    },
    [toast]
  );

  return (
    <PlayerContext.Provider value={value}>
      <ProgressContext.Provider value={progress}>{children}</ProgressContext.Provider>
      <audio
        ref={audioRef}
        // src is set from code (startNow and the track effect), never by React: a re-render
        // that writes the same src would restart the song.
        preload="metadata"
        crossOrigin="anonymous"
        onTimeUpdate={(e) => {
          const r = retryRef.current;
          if (r.count && e.currentTarget.currentTime > r.resumeAt + 10) r.count = 0; // recovered
          setProgress(e.currentTarget.currentTime);
          trackListening(e.currentTarget.currentTime, e.currentTarget.duration);
          if (Date.now() - savedAtRef.current > 2000) {
            savedAtRef.current = Date.now();
            savePosition(e.currentTarget);
          }
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          const r = restoreRef.current;
          if (r) {
            restoreRef.current = null;
            if (r.id === currentIdRef.current && r.t > 1 && (!Number.isFinite(d) || r.t < d - 2)) {
              e.currentTarget.currentTime = r.t;
              setProgress(r.t);
            }
          }
        }}
        onLoadStart={() => setBuffering(true)}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => {
          setBuffering(false);
          // Recovery (or the OS media keys) restarted the audio: the play button must agree.
          setIsPlaying(true);
        }}
        onPause={(e) => {
          setBuffering(false);
          savePosition(e.currentTarget);
        }}
        onEmptied={() => setBuffering(false)}
        onEnded={handleEnded}
        onError={(e) => {
          if (!e.currentTarget.getAttribute("src")) return;
          const me = e.currentTarget.error;
          reportDiag("media-error", { code: me?.code, message: me?.message, src: e.currentTarget.currentSrc.slice(0, 120) });
          void recoverPlayback(e.currentTarget);
        }}
      />
      {toastState ? (
        <div
          key={toastState.id}
          className="fixed bottom-24 left-1/2 z-[100] -translate-x-1/2 rounded-md bg-[#2e77d0] px-5 py-3 text-sm font-semibold text-white shadow-2xl fade-up"
          role="status"
        >
          {toastState.message}
        </div>
      ) : null}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used within PlayerProvider");
  return ctx;
}
