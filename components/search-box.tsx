"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, X, ArrowUpRight, Play, Clock, CirclePlus, CircleCheck } from "lucide-react";
import { artistIdForName, artistMap, artists, primaryArtist, trackMap, tracks as allTracks } from "@/lib/data";
import { searchCatalog } from "@/lib/search";
import { normKey } from "@/lib/art";
import { cachedSearch, searchOnline, suggestOnline, type Suggestions } from "@/lib/wave-api";
import {
  addRecentSearch,
  clearRecentSearches,
  removeRecentSearch,
  useRecentSearches,
  type RecentSearch,
} from "@/lib/recent-searches";
import { prefetchTracks } from "@/lib/resolve-audio";
import { usePlayer } from "@/lib/player-context";
import { usePlaylists } from "@/lib/playlists-context";
import { useDz } from "@/components/discover-shelves";
import { dzTracks, type Taste } from "@/lib/discover";
import { mixHref, publicPlaylistMixId, publicPlaylists } from "@/lib/mixes";
import { loadMixIds } from "@/lib/mix-loader";
import { CoverImage } from "@/components/cover-image";
import { cn } from "@/lib/utils";
import type { Track } from "@/lib/types";

/** A playlist made and shared by someone else (YouTube Music community playlists). */
type SharedPlaylist = { id: string; title: string; owner: string; info?: string; cover: string | null };
type Collections = { albums: unknown[]; playlists: SharedPlaylist[] };

type Item =
  | { kind: "heading"; text: string }
  | { kind: "query"; text: string }
  | { kind: "artist"; id: string; name: string; image: string; sub: string }
  | { kind: "track"; track: Track; sub: string }
  | { kind: "playlist"; playlist: SharedPlaylist }
  | { kind: "all"; text: string }
  | { kind: "recent"; recent: RecentSearch }
  | { kind: "clear" };

const MAX_ARTISTS = 5;
const MAX_SONGS = 8;
const MAX_PLAYLISTS = 4;
const MAX_RECENTS = 6;

const selectable = (i: Item | undefined) => Boolean(i) && i!.kind !== "heading";

/**
 * The one search box, always in the same place on every page.
 * Typing only changes the suggestions list; the page behind changes when you pick something or press Enter.
 * With the box empty: your last searches, then recommendations (artists, playlists by other people, songs).
 */
export function SearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const onSearchPage = pathname === "/search";
  const { playTrack, plays, toast } = usePlayer();
  const { playlists: myPlaylists, createPlaylist } = usePlaylists();

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [active, setActive] = useState(-1);
  const [online, setOnline] = useState<{ q: string; data: Suggestions } | null>(null);
  const [fetching, setFetching] = useState(false);
  // The full song search (24 results) runs next to the quick suggestions, for a longer list.
  const [songs, setSongs] = useState<{ q: string; ids: string[] } | null>(null);
  const recents = useRecentSearches();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const pushedRef = useRef<string | null>(null);

  const q = query.trim();

  useEffect(() => {
    if (open) setEverOpened(true);
  }, [open]);

  // --- /search page: keep the input and the URL in sync ------------------------------------
  useEffect(() => {
    if (!onSearchPage) return;
    if (pushedRef.current !== urlQuery.trim()) setQuery(urlQuery);
    pushedRef.current = urlQuery.trim();
  }, [onSearchPage, urlQuery]);

  useEffect(() => {
    setOpen(false);
    // Opening "Buscar" puts the cursor in the box; arriving with results doesn't cover them with the list.
    if (onSearchPage && !new URLSearchParams(window.location.search).get("q")) inputRef.current?.focus();
    else setQuery(""); // leaving the results page (or picking an artist) starts a fresh search
  }, [pathname, onSearchPage]);

  // --- type-ahead ---------------------------------------------------------------------------
  useEffect(() => {
    if (!q) return;
    const ctrl = new AbortController();
    setFetching(true);
    const timer = setTimeout(() => {
      suggestOnline(q, ctrl.signal)
        .then((data) => {
          setOnline({ q, data });
          // Start preparing the top songs now, so a click plays (almost) instantly.
          prefetchTracks(data.trackIds.slice(0, 2).map((id) => trackMap.get(id)));
        })
        .catch(() => {})
        .finally(() => !ctrl.signal.aborted && setFetching(false));
    }, 120);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    if (q.length < 2) return;
    const hit = cachedSearch(q);
    if (hit) return setSongs({ q, ids: hit });
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      searchOnline(q, ctrl.signal)
        .then((ids) => setSongs({ q, ids }))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  // Playlists made by other people for what you type (asked a moment after you stop typing).
  const [plQ, setPlQ] = useState("");
  useEffect(() => {
    if (q.length < 2) return;
    const timer = setTimeout(() => setPlQ(q), 300);
    return () => clearTimeout(timer);
  }, [q]);
  const plData = useDz<Collections>(plQ ? `/yt/collections?q=${encodeURIComponent(plQ)}` : null).data;
  const [shared, setShared] = useState<{ q: string; list: SharedPlaylist[] } | null>(null);
  useEffect(() => {
    if (plData) setShared({ q: plQ, list: plData.playlists ?? [] });
  }, [plData, plQ]);

  // --- recommendations (box empty): from the artists you play most ----------------------------
  const seeds = useMemo(() => {
    const score = new Map<string, number>();
    for (const r of Object.values(plays)) {
      const name = primaryArtist(r.artist);
      if (name) score.set(name, (score.get(name) ?? 0) + r.count);
    }
    const top = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    if (!top.length) for (const r of recents) if (r.kind === "artist") top.push(r.name);
    return top.slice(0, 4);
  }, [plays, recents]);
  const want = everOpened && seeds.length > 0;
  const taste = useDz<Taste>(want ? `/taste?artists=${encodeURIComponent(seeds.join("|"))}` : null).data;
  const seedPlaylists = useDz<Collections>(want ? `/yt/collections?q=${encodeURIComponent(seeds[0])}` : null).data;

  // Your library answers instantly while the online part loads.
  const local = useMemo(() => {
    if (!q) return null;
    return searchCatalog(q, {
      tracks: allTracks.filter((t) => !t.id.startsWith("wm-")),
      albums: [],
      artists,
      playlists: [],
    });
  }, [q]);

  const items = useMemo<Item[]>(() => {
    if (!q) {
      const out: Item[] = [];
      if (recents.length) {
        out.push({ kind: "heading", text: "Búsquedas recientes" });
        for (const r of recents.slice(0, MAX_RECENTS)) out.push({ kind: "recent", recent: r });
        out.push({ kind: "clear" });
      }
      const recArtists = (taste?.related ?? []).slice(0, 4);
      const recPlaylists = (seedPlaylists?.playlists ?? []).slice(0, MAX_PLAYLISTS);
      const recSongs = taste ? dzTracks(taste.tracks).slice(0, 6) : [];
      if (recArtists.length || recPlaylists.length || recSongs.length) {
        out.push({ kind: "heading", text: "Recomendado para ti" });
        for (const a of recArtists)
          out.push({ kind: "artist", id: artistIdForName(a.name), name: a.name, image: a.picture ?? "", sub: a.because ? `Artista • Porque escuchas a ${a.because}` : "Artista" });
        for (const p of recPlaylists) out.push({ kind: "playlist", playlist: p });
        for (const t of recSongs) out.push({ kind: "track", track: t, sub: `Canción • ${t.artist}` });
      }
      return out;
    }
    if (!local) return [];
    // Keep showing the previous answer while you keep typing the same word, so the list doesn't flicker.
    const sameWord = (prev: string) => prev === q || q.toLowerCase().startsWith(prev.toLowerCase());
    const data = online && sameWord(online.q) ? online.data : null;
    const out: Item[] = [];

    const full = songs && sameWord(songs.q) ? songs.ids : [];
    for (const s of (data?.suggestions ?? []).filter((s) => normKey(s) !== normKey(q)).slice(0, 3)) {
      out.push({ kind: "query", text: s });
    }

    const seenArtist = new Set<string>();
    const nq = normKey(q);
    for (const a of local.artists.filter((a) => normKey(a.name).startsWith(nq)).slice(0, 2)) {
      seenArtist.add(normKey(a.name));
      out.push({ kind: "artist", id: a.id, name: a.name, image: a.image, sub: "Artista • En tu biblioteca" });
    }
    for (const a of data?.artists ?? []) {
      if (seenArtist.size >= MAX_ARTISTS || seenArtist.has(normKey(a.name))) continue;
      seenArtist.add(normKey(a.name));
      out.push({
        kind: "artist",
        id: artistIdForName(a.name),
        name: a.name,
        image: a.image ?? "",
        sub: a.listeners ? `Artista • ${a.listeners}` : "Artista",
      });
    }
    // More singers from the song results whose name matches what you typed ("bad" -> Bad Bunny).
    for (const id of [...(data?.trackIds ?? []), ...full]) {
      if (seenArtist.size >= MAX_ARTISTS) break;
      const t = trackMap.get(id);
      if (!t) continue;
      const name = primaryArtist(t.artist);
      const key = normKey(name);
      if (seenArtist.has(key) || !nq || !key.split(" ").some((w) => w.startsWith(nq.split(" ")[0]))) continue;
      seenArtist.add(key);
      const aid = artistIdForName(name);
      out.push({ kind: "artist", id: aid, name, image: artistMap.get(aid)?.image || t.cover, sub: "Artista" });
    }

    if (shared && sameWord(shared.q)) {
      for (const p of shared.list.slice(0, MAX_PLAYLISTS)) out.push({ kind: "playlist", playlist: p });
    }

    const seenSong = new Set<string>();
    const songKey = (t: Track) => `${normKey(t.title)}|${normKey(t.artist).split(" ")[0]}`;
    const add = (t: Track, sub: string) => {
      const key = songKey(t);
      if (seenSong.has(key)) return;
      seenSong.add(key);
      out.push({ kind: "track", track: t, sub });
    };
    for (const t of local.tracks.slice(0, 3)) add(t, `Canción • ${t.artist} • En tu biblioteca`);
    for (const id of [...(data?.trackIds ?? []), ...full]) {
      const t = trackMap.get(id);
      if (t && seenSong.size < MAX_SONGS) add(t, `Canción • ${t.artist}`);
    }

    out.push({ kind: "all", text: q });
    return out;
  }, [q, local, online, songs, shared, recents, taste, seedPlaylists]);

  // While you point at the list (or move through it with the arrows) it stays as it is: results that
  // arrive late must not slide another song or an artist under your click (that played another song
  // or opened an artist page). Typing shows the fresh list again.
  const [frozen, setFrozen] = useState<{ q: string; items: Item[] } | null>(null);
  const shown = useMemo(() => {
    if (!frozen || frozen.q !== q) return items;
    // New results go at the end ("Ver todos" stays last); nothing already on screen moves.
    const have = new Set(frozen.items.map(itemKey));
    const fresh = items.filter((i) => i.kind !== "all" && i.kind !== "heading" && !have.has(itemKey(i)));
    if (!fresh.length) return frozen.items;
    const all = frozen.items.filter((i) => i.kind === "all");
    return [...frozen.items.filter((i) => i.kind !== "all"), ...fresh, ...all];
  }, [frozen, items, q]);
  const freeze = () => setFrozen((f) => (f && f.q === q ? f : { q, items }));

  useEffect(() => setActive(-1), [q]);

  // The song under the mouse / keyboard cursor is the likely next click: prepare it.
  useEffect(() => {
    const item = shown[active];
    if (item?.kind !== "track") return;
    const timer = setTimeout(() => prefetchTracks([item.track], true), 150);
    return () => clearTimeout(timer);
  }, [active, shown]);

  // Close when clicking elsewhere.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, []);

  // Ctrl/Cmd+K focuses the box from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const goSearch = (text: string) => {
    setOpen(false);
    setQuery(text);
    pushedRef.current = text.trim();
    router.push(`/search?q=${encodeURIComponent(text.trim())}`);
  };

  const openPlaylist = (p: { id: string; title: string; owner: string; cover: string | null; info?: string }) => {
    publicPlaylists.set(p.id, { id: p.id, title: p.title, owner: p.owner, info: p.info, cover: p.cover });
    addRecentSearch({ kind: "playlist", id: p.id, title: p.title, owner: p.owner, cover: p.cover ?? "" });
    setOpen(false);
    router.push(mixHref(publicPlaylistMixId(p.id)));
  };

  // "+" on someone else's playlist: a copy of its songs goes to your library.
  const savedDescription = (p: SharedPlaylist) => `Playlist de ${p.owner}`;
  const isSavedPlaylist = (p: SharedPlaylist) => myPlaylists.some((m) => m.title === p.title && m.description === savedDescription(p));
  const [saving, setSaving] = useState<string | null>(null);
  const savePlaylist = (p: SharedPlaylist) => {
    if (saving) return;
    if (isSavedPlaylist(p)) return toast("Ya está en Tu biblioteca");
    setSaving(p.id);
    loadMixIds(publicPlaylistMixId(p.id), { likedTracks: [], topArtists: [] })
      .then((ids) => {
        if (!ids.length) return toast("Esta playlist está vacía");
        createPlaylist(p.title, ids, { description: savedDescription(p) });
        toast(`"${p.title}" se añadió a Tu biblioteca`);
      })
      .catch(() => toast("No se pudo guardar esta playlist"))
      .finally(() => setSaving(null));
  };

  const pick = (item: Item) => {
    if (item.kind === "heading") return;
    if (item.kind === "clear") {
      clearRecentSearches();
      return;
    }
    if (item.kind === "recent") {
      const r = item.recent;
      if (r.kind === "query") return goSearch(r.text);
      if (r.kind === "playlist") return openPlaylist({ id: r.id, title: r.title, owner: r.owner, cover: r.cover || null });
      if (r.kind === "artist") {
        addRecentSearch({ kind: "artist", id: r.id, name: r.name, image: r.image });
        setOpen(false);
        return router.push(`/artist/${r.id}`);
      }
      const t = trackMap.get(r.id);
      if (t) {
        addRecentSearch({ kind: "track", id: t.id, title: t.title, artist: t.artist, cover: t.cover });
        setOpen(false);
        playTrack(t.id, [t.id]);
      } else goSearch(`${r.artist} ${r.title}`);
      return;
    }
    if (item.kind === "query" || item.kind === "all") {
      addRecentSearch({ kind: "query", text: item.text });
      return goSearch(item.text);
    }
    if (item.kind === "playlist") return openPlaylist(item.playlist);
    setOpen(false);
    if (item.kind === "artist") {
      addRecentSearch({ kind: "artist", id: item.id, name: item.name, image: item.image });
      return router.push(`/artist/${item.id}`);
    }
    addRecentSearch({ kind: "track", id: item.track.id, title: item.track.title, artist: item.track.artist, cover: item.track.cover });
    const ids = shown.filter((i): i is Extract<Item, { kind: "track" }> => i.kind === "track").map((i) => i.track.id);
    playTrack(item.track.id, ids);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      freeze();
      const n = shown.length;
      if (!shown.some(selectable)) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => {
        let next = i < 0 && step < 0 ? n - 1 : (i + step + n) % n;
        while (!selectable(shown[next])) next = (next + step + n) % n;
        return next;
      });
    } else if (e.key === "Enter") {
      if (open && active >= 0 && selectable(shown[active])) pick(shown[active]);
      else if (q) {
        addRecentSearch({ kind: "query", text: q });
        goSearch(q);
      }
    }
  };

  const showDropdown = open && (Boolean(q) || shown.length > 0);
  const busy = fetching;

  return (
    <div ref={boxRef} className="relative ml-2 w-[240px] sm:w-[340px] lg:w-[440px]">
      <div
        className={cn(
          "flex h-11 items-center gap-2 rounded-full bg-elevated px-4 transition hover:bg-highlight",
          (open || onSearchPage) && "bg-highlight ring-2 ring-white/90"
        )}
      >
        <Search size={18} className="shrink-0 text-muted" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="¿Qué quieres escuchar?"
          aria-label="Buscar canciones, artistas o lo que te apetezca"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls="search-suggestions"
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-muted"
        />
        {busy && q ? <Loader2 size={16} className="shrink-0 animate-spin text-muted" aria-label="Buscando" /> : null}
        {query ? (
          <button
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Borrar búsqueda"
            className="shrink-0 text-muted hover:text-white"
          >
            <X size={18} />
          </button>
        ) : null}
      </div>

      {showDropdown ? (
        <div
          id="search-suggestions"
          role="listbox"
          onMouseEnter={freeze}
          onMouseLeave={() => setFrozen(null)}
          className="absolute top-[50px] left-0 z-50 max-h-[min(62vh,540px)] w-full min-w-[320px] overflow-y-auto overscroll-contain rounded-lg bg-elevated py-1.5 shadow-2xl slide-in"
        >
          {shown.map((item, i) =>
            item.kind === "heading" ? (
              <p key={itemKey(item)} className="px-3 pt-2.5 pb-1 text-sm font-bold text-white first:pt-1.5">
                {item.text}
              </p>
            ) : (
              <button
                key={itemKey(item)}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(item)}
                className={cn(
                  "group flex w-full items-center gap-3 px-3 py-1.5 text-left transition",
                  i === active ? "bg-highlight" : "hover:bg-highlight"
                )}
              >
                {item.kind === "recent" ? (
                  <RecentRow recent={item.recent} />
                ) : item.kind === "clear" ? (
                  <span className="w-full px-1 py-0.5 text-xs font-bold text-muted hover:text-white">Borrar búsquedas recientes</span>
                ) : item.kind === "query" ? (
                  <>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center">
                      <Search size={16} className="text-muted" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-white">{item.text}</span>
                    <ArrowUpRight size={16} className="shrink-0 text-muted" />
                  </>
                ) : item.kind === "artist" ? (
                  <>
                    <CoverImage src={item.image} alt={item.name} rounded="rounded-full" className="h-10 w-10 shrink-0" />
                    <RowText title={item.name} sub={item.sub} />
                  </>
                ) : item.kind === "playlist" ? (
                  <>
                    <CoverImage src={item.playlist.cover ?? ""} alt={item.playlist.title} className="h-10 w-10 shrink-0" />
                    <RowText title={item.playlist.title} sub={`Playlist • ${item.playlist.owner}`} />
                    <span
                      role="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        savePlaylist(item.playlist);
                      }}
                      aria-label={isSavedPlaylist(item.playlist) ? "Ya está en Tu biblioteca" : "Guardar en Tu biblioteca"}
                      title={isSavedPlaylist(item.playlist) ? "Ya está en Tu biblioteca" : "Guardar en Tu biblioteca"}
                      className="shrink-0 rounded-full p-1 text-muted transition hover:scale-105 hover:text-white"
                    >
                      {saving === item.playlist.id ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : isSavedPlaylist(item.playlist) ? (
                        <CircleCheck size={18} className="text-spotify" />
                      ) : (
                        <CirclePlus size={18} />
                      )}
                    </span>
                  </>
                ) : item.kind === "track" ? (
                  <>
                    <span className="relative shrink-0">
                      <CoverImage src={item.track.cover} alt={item.track.title} className="h-10 w-10" />
                      <span
                        className={cn(
                          "absolute inset-0 items-center justify-center rounded bg-black/50",
                          i === active ? "flex" : "hidden group-hover:flex"
                        )}
                      >
                        <Play size={14} fill="currentColor" strokeWidth={0} className="ml-0.5" />
                      </span>
                    </span>
                    <RowText title={item.track.title} sub={item.sub} />
                  </>
                ) : (
                  <span className="flex w-full items-center justify-between px-1 py-0.5 text-sm font-bold text-white">
                    <span className="truncate">Ver todos los resultados de &ldquo;{item.text}&rdquo;</span>
                    <ArrowUpRight size={16} className="shrink-0 text-muted" />
                  </span>
                )}
              </button>
            )
          )}
          {fetching && !(online?.q === q) ? (
            <div className="flex items-center gap-2 px-4 py-2 text-xs text-muted">
              <Loader2 size={14} className="animate-spin" />
              Buscando en línea…
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function RowText({ title, sub }: { title: string; sub: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium text-white">{title}</span>
      <span className="block truncate text-xs text-muted">{sub}</span>
    </span>
  );
}

function itemKey(item: Item) {
  switch (item.kind) {
    case "track":
      return item.track.id;
    case "artist":
      return `artist-${item.id}`;
    case "playlist":
      return `playlist-${item.playlist.id}`;
    case "recent":
      return `recent-${item.recent.kind}-${item.recent.kind === "query" ? item.recent.text : item.recent.id}`;
    case "clear":
      return "clear";
    default:
      return `${item.kind}-${item.text}`;
  }
}

function RecentRow({ recent }: { recent: RecentSearch }) {
  const remove = (e: React.MouseEvent) => {
    e.stopPropagation();
    removeRecentSearch(recent);
  };
  const title = recent.kind === "query" ? recent.text : recent.kind === "artist" ? recent.name : recent.title;
  const sub =
    recent.kind === "query"
      ? "Búsqueda"
      : recent.kind === "track"
        ? `Canción • ${recent.artist}`
        : recent.kind === "playlist"
          ? `Playlist • ${recent.owner}`
          : "Artista";
  return (
    <>
      {recent.kind === "query" ? (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-highlight">
          <Clock size={16} className="text-muted" />
        </span>
      ) : (
        <CoverImage
          src={recent.kind === "artist" ? recent.image : recent.cover}
          alt=""
          rounded={recent.kind === "artist" ? "rounded-full" : "rounded"}
          className="h-10 w-10 shrink-0"
        />
      )}
      <RowText title={title} sub={sub} />
      <span
        role="button"
        tabIndex={-1}
        onClick={remove}
        aria-label="Quitar de búsquedas recientes"
        title="Quitar de búsquedas recientes"
        className="shrink-0 rounded-full p-1 text-muted opacity-0 transition group-hover:opacity-100 hover:bg-white/10 hover:text-white"
      >
        <X size={16} />
      </span>
    </>
  );
}
