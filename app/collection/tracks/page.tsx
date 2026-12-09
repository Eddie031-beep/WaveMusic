"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, Search, X } from "lucide-react";
import { usePlayer } from "@/lib/player-context";
import { getTracks, primaryArtist, trackMap } from "@/lib/data";
import { stylesOf, topStyles, useArtistGenres } from "@/lib/liked-styles";
import { cn, formatTotal } from "@/lib/utils";
import { TrackListHeader, TrackRow } from "@/components/track-row";
import { CollectionActions, SortViewMenu, type ListSort, type SortKey } from "@/components/collection-actions";
import { useProgressiveCount } from "@/lib/use-progressive";
import { formatAdded, useLikedDates } from "@/lib/liked-dates";
import type { Track } from "@/lib/types";

const SORT_KEY = "wavemusic:liked-sort";
const DEFAULT_SORT: ListSort = { key: "added", desc: true };

const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });
const sortValue: Record<Exclude<SortKey, "added">, (t: Track) => string> = {
  title: (t) => t.title,
  artist: (t) => t.artist,
  album: (t) => t.album,
};

export default function LikedSongsPage() {
  const { liked } = usePlayer();
  const dates = useLikedDates();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // The order you picked last time is kept.
  const [sort, setSort] = useState<ListSort>(DEFAULT_SORT);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SORT_KEY) || "null") as ListSort | null;
      if (saved && ["added", "title", "artist", "album"].includes(saved.key)) setSort(saved);
    } catch {
      /* ignore */
    }
  }, []);
  const changeSort = (key: SortKey) => {
    // The same one again flips the order; a new one starts A→Z (or newest first for "added").
    const next = sort.key === key ? { key, desc: !sort.desc } : { key, desc: key === "added" };
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  // The set keeps the order you liked them in: oldest first.
  const likedIds = useMemo(() => Array.from(liked).filter((id) => trackMap.has(id)), [liked]);
  const likedTracks = useMemo(() => getTracks(likedIds), [likedIds]);

  // Style chips (Pop, Anime, Latino…), from the artists' genres and words in the titles.
  const likedArtists = useMemo(() => [...new Set(likedTracks.map((t) => primaryArtist(t.artist)).filter(Boolean))], [likedTracks]);
  const { genresOf, loading: stylesLoading } = useArtistGenres(likedArtists);
  const styles = useMemo(() => new Map(likedTracks.map((t) => [t.id, stylesOf(t, genresOf)])), [likedTracks, genresOf]);
  const chips = useMemo(() => topStyles(styles), [styles]);
  const [style, setStyle] = useState<string | null>(null);

  const list = useMemo(() => {
    const nq = query.trim().toLowerCase();
    const all = likedTracks.filter(
      (t) =>
        (!style || styles.get(t.id)?.has(style)) &&
        (!nq || t.title.toLowerCase().includes(nq) || t.artist.toLowerCase().includes(nq) || t.album.toLowerCase().includes(nq))
    );
    if (sort.key === "added") return sort.desc ? all.reverse() : all;
    const value = sortValue[sort.key];
    const sorted = all.sort((a, b) => collator.compare(value(a), value(b)) || collator.compare(a.title, b.title));
    return sort.desc ? sorted.reverse() : sorted;
  }, [likedTracks, styles, style, query, sort]);

  const listIds = useMemo(() => list.map((t) => t.id), [list]);
  const shown = useProgressiveCount(list.length);
  const totalDuration = useMemo(() => likedTracks.reduce((s, t) => s + t.duration, 0), [likedTracks]);
  const now = Date.now();

  const openSearch = () => {
    setSearching(true);
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  return (
    <div className="relative min-h-full pb-12">
      <div className="bg-gradient-to-b from-[#5038a0] via-[#2a1e56] to-[#121212] px-6 pt-6 pb-4 @2xl:min-h-[340px]">
        <div className="flex flex-col gap-6 @2xl:flex-row @2xl:items-end @2xl:pt-16">
          <div className="flex aspect-square w-36 shrink-0 items-center justify-center rounded bg-gradient-to-br from-[#450af5] to-[#8e8ee5] shadow-2xl @lg:w-48 @2xl:w-[232px]">
            <Heart className="h-1/3 w-1/3 text-white" fill="white" />
          </div>
          <div className="min-w-0 pb-2">
            <p className="text-sm font-medium">Playlist</p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tighter @2xl:text-6xl @5xl:text-7xl">Tus me gusta</h1>
            <p className="mt-4 text-sm text-white/70">
              {likedIds.length} {likedIds.length === 1 ? "canción" : "canciones"}
              {totalDuration ? `, ${formatTotal(totalDuration).replace(" hr ", " h ")}` : ""}
            </p>
          </div>
        </div>
      </div>

      <div className="px-6">
        <CollectionActions
          ids={listIds}
          title="Tus me gusta"
          cover=""
          hideExplore
          right={
            <div className="flex items-center gap-4">
              <div
                className={cn(
                  "flex items-center gap-2 rounded transition-all",
                  searching || query ? "w-[230px] bg-highlight px-2 py-1.5" : "w-8"
                )}
              >
                <button
                  onClick={openSearch}
                  aria-label="Buscar en Tus me gusta"
                  title="Buscar en Tus me gusta"
                  className="shrink-0 p-1 text-muted transition hover:text-white"
                >
                  <Search size={18} />
                </button>
                {searching || query ? (
                  <>
                    <input
                      ref={searchRef}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onBlur={() => !query && setSearching(false)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setQuery("");
                          setSearching(false);
                        }
                      }}
                      placeholder="Buscar en playlist"
                      className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-muted"
                    />
                    {query ? (
                      <button onClick={() => setQuery("")} aria-label="Borrar" className="shrink-0 text-muted hover:text-white">
                        <X size={16} />
                      </button>
                    ) : null}
                  </>
                ) : null}
              </div>
              <SortViewMenu sort={sort} onSort={changeSort} />
            </div>
          }
        />

        <StyleChips chips={chips} active={style} onPick={(s) => setStyle((cur) => (cur === s ? null : s))} loading={stylesLoading} />

        {list.length ? (
          <>
            <TrackListHeader showDate sort={sort} onSort={changeSort} />
            {list.slice(0, shown).map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} contextIds={listIds} addedText={formatAdded(dates[t.id], now)} />
            ))}
          </>
        ) : query || style ? (
          <div className="py-16 text-center">
            <p className="text-lg font-bold">{query ? <>No se encontró &ldquo;{query}&rdquo;</> : `No hay canciones de ${style}`}</p>
            <p className="mt-2 text-sm text-muted">Prueba con otra palabra.</p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Heart size={48} className="mb-4 text-muted" />
            <p className="text-2xl font-extrabold">Las canciones que te gusten aparecerán aquí</p>
            <p className="mt-2 text-sm text-muted">Guárdalas tocando el corazón.</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** A row of style chips that scrolls sideways, with arrows when there are more than fit. */
function StyleChips({
  chips,
  active,
  onPick,
  loading,
}: {
  chips: string[];
  active: string | null;
  onPick: (style: string) => void;
  loading: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = () => {
    const el = ref.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [chips]);
  const scrollBy = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.7, behavior: "smooth" });

  if (!chips.length) {
    return loading ? (
      <div className="mb-4 flex gap-2" aria-label="Cargando estilos">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="h-8 w-20 animate-pulse rounded-full bg-elevated" />
        ))}
      </div>
    ) : null;
  }
  return (
    <div className="relative mb-4">
      <div ref={ref} onScroll={measure} className="scrollbar-none flex gap-2 overflow-x-auto scroll-smooth" role="toolbar" aria-label="Estilos">
        {chips.map((c) => (
          <button
            key={c}
            onClick={() => onPick(c)}
            aria-pressed={active === c}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
              active === c ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/20"
            )}
          >
            {c}
          </button>
        ))}
      </div>
      {edges.left ? (
        <button
          onClick={() => scrollBy(-1)}
          aria-label="Ver estilos anteriores"
          className="absolute top-1/2 left-0 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:scale-105"
        >
          <ChevronLeft size={18} />
        </button>
      ) : null}
      {edges.right ? (
        <button
          onClick={() => scrollBy(1)}
          aria-label="Ver más estilos"
          className="absolute top-1/2 right-0 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:scale-105"
        >
          <ChevronRight size={18} />
        </button>
      ) : null}
    </div>
  );
}
