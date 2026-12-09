"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { API_DIRECT } from "@/lib/resolve-audio";
import { CoverImage } from "@/components/cover-image";
import { cn } from "@/lib/utils";

/**
 * Muted YouTube embed that follows the audio player: play/pause together and, when the video
 * has the same length as the song, stays on the same second. Sound always comes from the player.
 * When loop=true, the video loops continuously (for Canvas/animated artwork mode).
 * Only a fallback: many official videos don't allow embedding, so `MusicVideo` streams them instead.
 */
export function SyncedVideo({
  videoId,
  synced,
  isPlaying,
  audioRef,
  loop = false,
}: {
  videoId: string;
  synced: boolean;
  isPlaying: boolean;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  loop?: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const videoTime = useRef<number | null>(null);
  const [start] = useState(() => (synced ? Math.floor(audioRef.current?.currentTime ?? 0) : 0));

  const send = useCallback((func: string, args: unknown[] = []) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  }, []);

  // Receive the video's current time from the embed.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!/youtube(-nocookie)?\.com$/.test(new URL(e.origin).hostname)) return;
      try {
        const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (typeof data?.info?.currentTime === "number") videoTime.current = data.info.currentTime;
      } catch {
        /* ignore */
      }
    };
    // The embed may live in a pop-out window (mini player): listen where the iframe is.
    const win = frame.current?.ownerDocument.defaultView ?? window;
    win.addEventListener("message", onMessage);
    return () => win.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    send(isPlaying ? "playVideo" : "pauseVideo");
  }, [isPlaying, send]);

  // Correct drift every couple of seconds.
  useEffect(() => {
    if (!synced) return;
    const timer = setInterval(() => {
      const a = audioRef.current;
      const v = videoTime.current;
      if (!a || v == null) return;
      if (Math.abs(v - a.currentTime) > 1.2) send("seekTo", [a.currentTime, true]);
    }, 2000);
    return () => clearInterval(timer);
  }, [synced, audioRef, send]);

  const loopParams = loop ? `&loop=1&playlist=${videoId}` : "";

  return (
    <iframe
      ref={frame}
      title="Video musical"
      src={`https://www.youtube-nocookie.com/embed/${videoId}?enablejsapi=1&autoplay=1&mute=1&controls=0&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&start=${start}${loopParams}`}
      allow="autoplay; encrypted-media; picture-in-picture"
      className="absolute inset-0 h-full w-full"
      onLoad={() => {
        frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: videoId }), "*");
        send(isPlaying ? "playVideo" : "pauseVideo");
      }}
    />
  );
}

const DARK = 24; // luminance (0-255) under which a row/column counts as a black bar
const W = 160;
const H = 90;

/** Fraction of black bars on each side of one frame, or null for a (mostly) black frame. */
function measureBars(ctx: CanvasRenderingContext2D, v: HTMLVideoElement) {
  ctx.drawImage(v, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const col = new Array<number>(W).fill(0);
  const row = new Array<number>(H).fill(0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      if (l > col[x]) col[x] = l;
      if (l > row[y]) row[y] = l;
    }
  const first = (a: number[]) => a.findIndex((l) => l > DARK);
  const lastFromEnd = (a: number[]) => [...a].reverse().findIndex((l) => l > DARK);
  const l = first(col);
  const t = first(row);
  if (l < 0 || t < 0) return null;
  return { left: l / W, right: lastFromEnd(col) / W, top: t / H, bottom: lastFromEnd(row) / H };
}

/**
 * The music video as a real <video> streamed by the music server (works for every video, even the
 * ones YouTube won't let other sites embed), muted (the sound is the player's) and kept on the same
 * second as the song.
 *
 * It is shown whole ("contain"): never cropped or blown up to fill the screen. Only black bars that
 * are part of the file itself (a cinema 2.39:1 shot inside a 16:9 frame) are trimmed, and only when
 * they are the same on both sides in several frames, so a dark scene is never mistaken for bars.
 * Around a picture that doesn't fill the space (vertical clips), the blurred cover fills the rest.
 */
export function MusicVideo({
  videoId,
  height = 720,
  synced,
  isPlaying,
  audioRef,
  cover,
  onHeight,
}: {
  videoId: string;
  /** Quality asked to the server (it sends the closest one it has). */
  height?: number;
  synced: boolean;
  isPlaying: boolean;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  /** Blurred behind the video where the picture doesn't reach. */
  cover?: string;
  /** Real height of the stream (for the quality badge). */
  onHeight?: (h: number | null) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!onHeight) return;
    onHeight(null);
    fetch(`${API_DIRECT}/yt/vinfo?id=${videoId}&h=${height}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.height && onHeight(d.height))
      .catch(() => {});
  }, [videoId, height, onHeight]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (isPlaying) v.play().catch(() => {});
    else v.pause();
  }, [isPlaying, ready]);

  // Stay on the same second as the song (only when the video is the same length).
  useEffect(() => {
    if (!synced) return;
    const t = setInterval(() => {
      const v = ref.current;
      const a = audioRef.current;
      if (!v || !a || v.readyState < 2) return;
      if (Math.abs(v.currentTime - a.currentTime) > 0.35) v.currentTime = a.currentTime;
    }, 800);
    return () => clearInterval(t);
  }, [synced, audioRef]);

  // Black bars baked into the picture: the smallest bars seen (= the biggest picture), so a dark
  // scene can only make the picture bigger, never trim it.
  const [bars, setBars] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!ready) return;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let bx = 1;
    let by = 1;
    let samples = 0;
    const t = setInterval(() => {
      const v = ref.current;
      if (!v || !ctx || v.readyState < 2 || v.paused) return;
      try {
        const m = measureBars(ctx, v);
        if (!m) return;
        // Real bars are the same on both sides; otherwise it's the scene (count it as no bars).
        const x = Math.abs(m.left - m.right) < 0.03 ? Math.min(m.left, m.right) : 0;
        const y = Math.abs(m.top - m.bottom) < 0.03 ? Math.min(m.top, m.bottom) : 0;
        bx = Math.min(bx, x);
        by = Math.min(by, y);
        samples++;
        if (samples >= 4) setBars({ x: bx < 0.02 ? 0 : bx, y: by < 0.02 ? 0 : by });
      } catch {
        clearInterval(t); // the stream isn't readable (no CORS): keep the picture as it is
      }
    }, 1200);
    return () => clearInterval(t);
  }, [ready]);

  // Zoom that trims those bars, but only as far as the real picture still fits whole in the space.
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const v = ref.current;
    const el = box.current;
    if (!v || !el || !bars || !v.videoWidth) return;
    const update = () => {
      const ew = el.clientWidth;
      const eh = el.clientHeight;
      const s = Math.min(ew / v.videoWidth, eh / v.videoHeight); // "contain"
      const pw = v.videoWidth * s * (1 - 2 * bars.x);
      const ph = v.videoHeight * s * (1 - 2 * bars.y);
      if (!pw || !ph) return;
      setZoom(Math.max(1, Math.min(1.6, ew / pw, eh / ph)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bars, ready]);

  return (
    <div ref={box} className="absolute inset-0 overflow-hidden bg-black">
      {cover ? (
        <CoverImage src={cover} alt="" rounded="rounded-none" className="absolute inset-0 h-full w-full scale-110 opacity-40 blur-2xl" />
      ) : null}
      {failed ? (
        // The stream couldn't be opened: YouTube's own player, whole and centred.
        <div className="absolute top-1/2 left-1/2 aspect-video max-h-full w-full -translate-x-1/2 -translate-y-1/2">
          <SyncedVideo videoId={videoId} synced={synced} isPlaying={isPlaying} audioRef={audioRef} />
        </div>
      ) : (
        <video
          ref={ref}
          src={`${API_DIRECT}/yt/vstream?id=${videoId}&h=${height}`}
          muted
          playsInline
          preload="auto"
          crossOrigin="anonymous"
          loop={!synced}
          style={{ transform: `scale(${zoom})`, transition: "transform 0.8s ease, opacity 0.5s" }}
          onLoadedMetadata={(e) => {
            if (synced && audioRef.current) e.currentTarget.currentTime = audioRef.current.currentTime;
            setReady(true);
          }}
          onError={() => setFailed(true)}
          className={cn("absolute inset-0 h-full w-full object-contain", ready ? "opacity-100" : "opacity-0")}
        />
      )}
      {!ready && !failed ? (
        <div className="absolute inset-0 flex items-center justify-center text-white/70">
          <Loader2 size={26} className="animate-spin" />
        </div>
      ) : null}
    </div>
  );
}
