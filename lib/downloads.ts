"use client";

import { useSyncExternalStore } from "react";
import type { Track } from "@/lib/types";
import { API_DIRECT, resolveTrackAudio, youtubeIdOf } from "@/lib/resolve-audio";

// Downloads live on the music server (the original audio, saved on this computer).
// Here: which video ids are downloaded or downloading, shared by every view.

type State = { done: Set<string>; pending: Set<string> };
let state: State = { done: new Set(), pending: new Set() };
const listeners = new Set<() => void>();
let loaded = false;
let poll: ReturnType<typeof setTimeout> | null = null;

function set(ids: string[], pending: string[], extraPending: string[] = []) {
  state = { done: new Set(ids), pending: new Set([...pending, ...extraPending].filter((id) => !ids.includes(id))) };
  listeners.forEach((l) => l());
}

async function refresh() {
  try {
    const r = await fetch(`${API_DIRECT}/yt/downloads`);
    const d = (await r.json()) as { ids: string[]; pending: string[] };
    set(d.ids, d.pending);
  } catch {
    /* server offline */
  }
  if (poll) clearTimeout(poll);
  poll = state.pending.size ? setTimeout(refresh, 2500) : null;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!loaded) {
    loaded = true;
    void refresh();
  }
  return () => listeners.delete(cb);
}

export function useDownloads() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export type DownloadState = "none" | "pending" | "done";

/** Download state of a single track (by the YouTube video behind it). */
export function trackDownloadState(s: State, track: Track): DownloadState {
  const id = youtubeIdOf(track);
  if (!id) return "none";
  return s.done.has(id) ? "done" : s.pending.has(id) ? "pending" : "none";
}

/** Download state of a group (album, playlist): done only when every song is. */
export function groupDownloadState(s: State, tracks: Track[]): DownloadState {
  if (!tracks.length) return "none";
  const states = tracks.map((t) => trackDownloadState(s, t));
  if (states.every((x) => x === "done")) return "done";
  return states.some((x) => x === "pending") ? "pending" : "none";
}

/** Finds each song (if needed) and asks the server to download it. Returns how many were queued. */
export async function downloadTracks(tracks: Track[]) {
  const ids: string[] = [];
  // Find the videos a few at a time (songs never played need a search first).
  for (let i = 0; i < tracks.length; i += 4) {
    await Promise.all(tracks.slice(i, i + 4).map((t) => resolveTrackAudio(t, false)));
    for (const t of tracks.slice(i, i + 4)) {
      const id = youtubeIdOf(t);
      if (id && !state.done.has(id)) ids.push(id);
    }
    set([...state.done], [...state.pending], ids);
  }
  if (!ids.length) return 0;
  await fetch(`${API_DIRECT}/yt/download`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids }),
  }).catch(() => {});
  await refresh();
  return ids.length;
}

export async function removeDownloads(tracks: Track[]) {
  for (const t of tracks) {
    const id = youtubeIdOf(t);
    if (id && state.done.has(id)) await fetch(`${API_DIRECT}/yt/download?id=${id}`, { method: "DELETE" }).catch(() => {});
  }
  await refresh();
}
