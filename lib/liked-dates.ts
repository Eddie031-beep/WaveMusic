"use client";

// When each song was added to "Tus me gusta" (for the "Fecha en que se agregó" column and the
// "Agregado recientemente" sort). Songs liked before this existed (and Spotify imports) have no date.
import { useSyncExternalStore } from "react";

const KEY = "wavemusic:liked-at";
const EMPTY: Record<string, number> = {};
const listeners = new Set<() => void>();
let dates: Record<string, number> | null = null;

function load(): Record<string, number> {
  if (dates) return dates;
  if (typeof window === "undefined") return EMPTY;
  try {
    dates = JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    dates = {};
  }
  return dates!;
}

function save(next: Record<string, number>) {
  dates = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function markLiked(id: string, liked: boolean) {
  const cur = load();
  if (liked) save({ ...cur, [id]: Date.now() });
  else if (id in cur) {
    const { [id]: _, ...rest } = cur;
    save(rest);
  }
}

export function useLikedDates() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    load,
    () => EMPTY
  );
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

/** "hace 3 minutos", "hace 2 días", "hace 1 semana"; older than a month: "18 oct 2026". */
export function formatAdded(at: number | null | undefined, now = Date.now()) {
  if (!at) return "";
  const s = Math.max(0, Math.round((now - at) / 1000));
  const plural = (n: number, one: string, many: string) => `hace ${n} ${n === 1 ? one : many}`;
  if (s < 60) return "hace un momento";
  if (s < 3600) return plural(Math.floor(s / 60), "minuto", "minutos");
  if (s < 86400) return plural(Math.floor(s / 3600), "hora", "horas");
  if (s < 7 * 86400) return plural(Math.floor(s / 86400), "día", "días");
  if (s < 30 * 86400) return plural(Math.floor(s / (7 * 86400)), "semana", "semanas");
  const d = new Date(at);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
