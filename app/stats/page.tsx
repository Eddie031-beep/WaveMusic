"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, Play } from "lucide-react";
import { usePlayer, type PlayRecord } from "@/lib/player-context";
import { CoverImage } from "@/components/cover-image";
import { trackMap } from "@/lib/data";
import { cn } from "@/lib/utils";

type Tab = "songs" | "artists";

function formatListened(seconds: number) {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h} h ${mins % 60} min`;
}

function timeAgo(ts: number) {
  const diff = Math.max(0, Date.now() - ts) / 1000;
  if (diff < 60) return "ahora mismo";
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  return days === 1 ? "ayer" : `hace ${days} días`;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es")} ${n === 1 ? one : many}`;

export default function StatsPage() {
  const { plays, playTrack, resetPlays } = usePlayer();
  const [tab, setTab] = useState<Tab>("songs");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const songs = useMemo(
    () =>
      Object.entries(plays)
        .filter(([, r]) => r.count > 0)
        .sort(([, a], [, b]) => b.count - a.count || b.seconds - a.seconds),
    [plays]
  );

  const artists = useMemo(() => {
    const map = new Map<string, { name: string; count: number; seconds: number; cover: string; songs: number }>();
    for (const [, r] of songs) {
      const cur = map.get(r.artist) ?? { name: r.artist, count: 0, seconds: 0, cover: r.cover, songs: 0 };
      cur.count += r.count;
      cur.seconds += r.seconds;
      cur.songs += 1;
      map.set(r.artist, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [songs]);

  const totalPlays = songs.reduce((s, [, r]) => s + r.count, 0);
  const totalSeconds = Object.values(plays).reduce((s, r) => s + r.seconds, 0);
  const playableIds = songs.map(([id]) => id).filter((id) => trackMap.has(id));

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-[#1e5a3a]/80 to-transparent" />
      <div className="relative px-6 pt-10 pb-12">
        <div className="mb-8 flex items-end gap-6">
          <div className="flex h-36 w-36 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#1ed760] to-[#0e5a2c] shadow-2xl">
            <BarChart3 size={64} className="text-black/80" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold">Estadísticas</p>
            <h1 className="mt-1 text-5xl font-extrabold tracking-tight">Tus reproducciones</h1>
            <p className="mt-3 text-sm text-muted">
              Una canción cuenta como reproducida al escuchar 30 segundos (o la mitad si es más corta).
            </p>
          </div>
        </div>

        <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile label="Reproducciones" value={mounted ? totalPlays.toLocaleString("es") : "—"} />
          <StatTile label="Tiempo escuchado" value={mounted ? formatListened(totalSeconds) : "—"} />
          <StatTile label="Canciones distintas" value={mounted ? songs.length.toLocaleString("es") : "—"} />
        </div>

        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="flex gap-2">
            {(
              [
                ["songs", "Canciones"],
                ["artists", "Artistas"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={cn(
                  "rounded-full px-4 py-1.5 text-sm font-medium transition",
                  tab === id ? "bg-white text-black" : "bg-highlight text-white hover:bg-[#333]"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {songs.length ? (
            <button
              onClick={() => {
                if (window.confirm("¿Borrar todo tu historial de reproducciones?")) resetPlays();
              }}
              className="text-sm text-muted transition hover:text-white hover:underline"
            >
              Borrar historial
            </button>
          ) : null}
        </div>

        {!mounted ? null : !songs.length ? (
          <div className="rounded-lg bg-elevated px-6 py-12 text-center">
            <p className="text-lg font-bold">Aún no hay reproducciones</p>
            <p className="mt-1 text-sm text-muted">Escucha algunas canciones y aquí verás cuántas veces sonó cada una.</p>
          </div>
        ) : tab === "songs" ? (
          <ol>
            {songs.map(([id, r], i) => (
              <SongRow
                key={id}
                rank={i + 1}
                record={r}
                top={songs[0][1].count}
                playable={trackMap.has(id)}
                onPlay={() => playTrack(id, playableIds)}
              />
            ))}
          </ol>
        ) : (
          <ol>
            {artists.map((a, i) => (
              <li key={a.name} className="grid grid-cols-[28px_1fr_auto] items-center gap-4 rounded-md px-3 py-2 hover:bg-white/10">
                <span className="text-right text-sm tabular-nums text-muted">{i + 1}</span>
                <div className="flex min-w-0 items-center gap-3">
                  <CoverImage src={a.cover} alt={a.name} rounded="rounded-full" className="h-12 w-12 shrink-0" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">{a.name}</p>
                    <p className="truncate text-[13px] text-muted">
                      {plural(a.songs, "canción", "canciones")} · {formatListened(a.seconds)}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold tabular-nums text-white">
                  {plural(a.count, "reproducción", "reproducciones")}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/[0.07] px-5 py-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-extrabold tabular-nums tracking-tight">{value}</p>
    </div>
  );
}

function SongRow({
  rank,
  record,
  top,
  playable,
  onPlay,
}: {
  rank: number;
  record: PlayRecord;
  top: number;
  playable: boolean;
  onPlay: () => void;
}) {
  return (
    <li
      onClick={(e) => {
        if (!playable || (e.target as HTMLElement).closest("button, a")) return;
        onPlay();
      }}
      className="group grid cursor-pointer grid-cols-[28px_1fr_auto] items-center gap-4 rounded-md px-3 py-2 hover:bg-white/10 md:grid-cols-[28px_1fr_180px_110px]"
    >
      <div className="flex justify-end">
        <span className={cn("text-sm tabular-nums text-muted", playable && "group-hover:hidden")}>{rank}</span>
        {playable ? (
          <button onClick={onPlay} aria-label={`Reproducir ${record.title}`} className="hidden text-white group-hover:block">
            <Play size={14} fill="currentColor" strokeWidth={0} />
          </button>
        ) : null}
      </div>
      <div className="flex min-w-0 items-center gap-3">
        <CoverImage src={record.cover} alt={record.album} className="h-10 w-10 shrink-0" />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium text-white">{record.title}</p>
          <p className="truncate text-[13px] text-muted">{record.artist}</p>
        </div>
      </div>
      <div className="hidden items-center gap-3 md:flex">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-spotify" style={{ width: `${(record.count / top) * 100}%` }} />
        </div>
      </div>
      <div className="text-right">
        <p className="text-sm font-semibold tabular-nums text-white">{plural(record.count, "vez", "veces")}</p>
        <p className="text-xs text-muted">{timeAgo(record.lastPlayed)}</p>
      </div>
    </li>
  );
}
