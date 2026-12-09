"use client";

import { useSyncExternalStore } from "react";

/** How song lists look everywhere: "list" (cover + artist under the title) or "compact" (one line). */
export type TrackView = "list" | "compact";

const KEY = "wavemusic:track-view";
const listeners = new Set<() => void>();
let view: TrackView | null = null;

function get(): TrackView {
  if (view) return view;
  try {
    view = localStorage.getItem(KEY) === "compact" ? "compact" : "list";
  } catch {
    view = "list";
  }
  return view;
}

export function setTrackView(v: TrackView) {
  view = v;
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function useTrackView() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    get,
    () => "list" as TrackView
  );
}
