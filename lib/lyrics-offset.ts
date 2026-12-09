"use client";

// Manual lyrics timing per song ("Adelantar / Atrasar letra"): some uploads have extra silence or
// an intro before the song, which can't be detected. The adjustment is remembered for that song.
import { useSyncExternalStore } from "react";

const KEY = "wavemusic:lyrics-offset";
const EMPTY: Record<string, number> = {};
const listeners = new Set<() => void>();
let offsets: Record<string, number> | null = null;

function load(): Record<string, number> {
  if (offsets) return offsets;
  if (typeof window === "undefined") return EMPTY;
  try {
    offsets = JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    offsets = {};
  }
  return offsets!;
}

/** Positive: the lines show earlier; negative: later. In steps of 0.25 s, between -10 and +10 s. */
export function setLyricsOffset(trackId: string, seconds: number) {
  const v = Math.max(-10, Math.min(10, Math.round(seconds * 4) / 4));
  const next = { ...load() };
  if (v === 0) delete next[trackId];
  else next[trackId] = v;
  offsets = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function useLyricsOffset(trackId: string | undefined) {
  const all = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    load,
    () => EMPTY
  );
  return trackId ? all[trackId] ?? 0 : 0;
}
