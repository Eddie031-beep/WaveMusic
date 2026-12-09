// What the right panel shows: the song playing, the queue (with recently played) or devices.
import { useSyncExternalStore } from "react";

export type RightView = "playing" | "queue" | "recent" | "devices";

let view: RightView = "playing";
const listeners = new Set<() => void>();

export function setRightView(v: RightView) {
  view = v;
  listeners.forEach((l) => l());
}

export function useRightView() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => view,
    () => "playing" as RightView
  );
}

/** Same width as the now playing panel (it is resizable and remembered). */
export function rightPanelWidth() {
  try {
    const w = JSON.parse(localStorage.getItem("wavemusic:layout-right") || "{}").width;
    if (typeof w === "number") return Math.min(560, Math.max(280, w));
  } catch {
    /* ignore */
  }
  return 340;
}

// Phones: the "now playing" sheet that slides up over everything when the player bar is tapped.
let sheet = false;
const sheetListeners = new Set<() => void>();
export function setPlayingSheet(v: boolean) {
  sheet = v;
  sheetListeners.forEach((l) => l());
}
export function usePlayingSheet() {
  return useSyncExternalStore(
    (cb) => {
      sheetListeners.add(cb);
      return () => sheetListeners.delete(cb);
    },
    () => sheet,
    () => false
  );
}

// Full screen "now playing" view, opened from the panel or the player bar.
let full = false;
const fullListeners = new Set<() => void>();
export function setFullView(v: boolean) {
  full = v;
  fullListeners.forEach((l) => l());
}
export function useFullView() {
  return useSyncExternalStore(
    (cb) => {
      fullListeners.add(cb);
      return () => fullListeners.delete(cb);
    },
    () => full,
    () => false
  );
}
