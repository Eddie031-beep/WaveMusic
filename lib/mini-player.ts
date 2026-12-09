// Open/closed state of the floating mini player, shared by the player bar and the app shell.
import { useSyncExternalStore } from "react";

const KEY = "wavemusic:mini-open";
let open = false;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  open = localStorage.getItem(KEY) === "1";
}

export function setMiniOpen(v: boolean) {
  open = v;
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function useMiniOpen() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      load();
      return open;
    },
    () => false
  );
}
