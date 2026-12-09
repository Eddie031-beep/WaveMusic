// "Búsquedas recientes": what you searched for or picked from the search box (songs, artists, text).
import { useSyncExternalStore } from "react";

export type RecentSearch =
  | { kind: "track"; id: string; title: string; artist: string; cover: string; at: number }
  | { kind: "artist"; id: string; name: string; image: string; at: number }
  | { kind: "playlist"; id: string; title: string; owner: string; cover: string; at: number }
  | { kind: "query"; text: string; at: number };

const KEY = "wavemusic:recent-searches";
const MAX = 12;
const EMPTY: RecentSearch[] = [];
let list: RecentSearch[] | null = null;
const listeners = new Set<() => void>();

const keyOf = (r: RecentSearch) => (r.kind === "query" ? `q:${r.text.toLowerCase()}` : `${r.kind}:${r.id}`);

function load(): RecentSearch[] {
  if (list) return list;
  if (typeof window === "undefined") return EMPTY;
  try {
    list = JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    list = [];
  }
  return list!;
}

function save(next: RecentSearch[]) {
  list = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

type NewRecent =
  | Omit<Extract<RecentSearch, { kind: "track" }>, "at">
  | Omit<Extract<RecentSearch, { kind: "artist" }>, "at">
  | Omit<Extract<RecentSearch, { kind: "playlist" }>, "at">
  | Omit<Extract<RecentSearch, { kind: "query" }>, "at">;

export function addRecentSearch(item: NewRecent) {
  if (item.kind === "query" && !item.text.trim()) return;
  const entry = { ...item, at: Date.now() } as RecentSearch;
  const k = keyOf(entry);
  save([entry, ...load().filter((r) => keyOf(r) !== k)].slice(0, MAX));
}

export function removeRecentSearch(item: RecentSearch) {
  const k = keyOf(item);
  save(load().filter((r) => keyOf(r) !== k));
}

export function clearRecentSearches() {
  save([]);
}

export function useRecentSearches() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    load,
    () => EMPTY
  );
}
