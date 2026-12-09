"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Home,
  Search,
  Music2,
  BarChart3,
  Plus,
  ListMusic,
  PanelLeftClose,
  PanelLeftOpen,
  Folder,
  FolderOpen,
  Blend,
  X,
  ChevronRight,
  Trash2,
  Pencil,
  Check,
  List,
  LayoutList,
  Grid3x3,
  LayoutGrid,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { usePlayer } from "@/lib/player-context";
import { AddMusicButton } from "@/components/add-music-dialog";
import { PlaylistCover } from "@/components/playlist-cover";
import { CoverImage } from "@/components/cover-image";
import { usePlaylists, type UserPlaylist } from "@/lib/playlists-context";
import { useLibrary } from "@/lib/library-context";
import { normKey } from "@/lib/art";

type Filter = "playlists" | "artists" | "albums" | null;
type Sort = "recent" | "added" | "alpha" | "creator";
type View = "compact" | "list" | "grid-compact" | "grid";
const ViewCtx = createContext<View>("list");
const SORTS: Array<[Sort, string]> = [
  ["recent", "Recientes"],
  ["added", "Agregado recientemente"],
  ["alpha", "Alfabéticamente"],
  ["creator", "Creador"],
];
const VIEWS: Array<[View, string, typeof List]> = [
  ["compact", "Lista compacta", List],
  ["list", "Lista", LayoutList],
  ["grid-compact", "Cuadrícula compacta", Grid3x3],
  ["grid", "Cuadrícula", LayoutGrid],
];

const LAYOUT_KEY = "wavemusic:layout-left";
const MIN_W = 260;
const MAX_W = 480;

type Row =
  | { kind: "playlist"; id: string; title: string; sub: string; at: number; added?: number; by?: string; playlist: UserPlaylist }
  | { kind: "folder"; id: string; title: string; sub: string; at: number; added?: number; by?: string; children: UserPlaylist[] }
  | { kind: "artist"; id: string; title: string; sub: string; at: number; added?: number; by?: string; image: string }
  | { kind: "album"; id: string; title: string; sub: string; at: number; added?: number; by?: string; image: string };

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { liked } = usePlayer();
  const { playlists, folders, createPlaylist, createFolder, deleteFolder, renameFolder } = usePlaylists();
  const { following, savedAlbums } = useLibrary();

  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState(300);
  const [hydrated, setHydrated] = useState(false);
  const [filter, setFilter] = useState<Filter>(null);
  const [sort, setSort] = useState<Sort>("recent");
  const [searchOpen, setSearchOpen] = useState(false);
  const [view, setView] = useState<View>("list");
  const [sortOpen, setSortOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const findRef = useRef<HTMLInputElement>(null);
  const [find, setFind] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());
  const [likedCount, setLikedCount] = useState(0);
  const createRef = useRef<HTMLDivElement>(null);

  useEffect(() => setLikedCount(liked.size), [liked]);

  // Remember collapsed/width between visits.
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "{}");
      if (typeof s.collapsed === "boolean") setCollapsed(s.collapsed);
      if (typeof s.width === "number") setWidth(Math.min(MAX_W, Math.max(MIN_W, s.width)));
      if (VIEWS.some(([v]) => v === s.view)) setView(s.view);
      if (SORTS.some(([v]) => v === s.sort)) setSort(s.sort);
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (hydrated) localStorage.setItem(LAYOUT_KEY, JSON.stringify({ collapsed, width, view, sort }));
  }, [collapsed, width, view, sort, hydrated]);

  useEffect(() => {
    if (!createOpen) return;
    const onDown = (e: MouseEvent) => {
      if (createRef.current && !createRef.current.contains(e.target as Node)) setCreateOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [createOpen]);

  // Drag the right edge to resize; dragging far left collapses it.
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = collapsed ? 72 : width;
    const onMove = (ev: PointerEvent) => {
      const w = startW + ev.clientX - startX;
      if (w < 180) setCollapsed(true);
      else {
        setCollapsed(false);
        setWidth(Math.min(MAX_W, Math.max(MIN_W, w)));
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const rows = useMemo<Row[]>(() => {
    const plRow = (p: UserPlaylist): Row => ({
      kind: "playlist",
      id: p.id,
      title: p.title,
      sub: p.blend
        ? `Fusión • Tú y ${p.blend.with}`
        : `Playlist • ${p.trackIds.length} ${p.trackIds.length === 1 ? "canción" : "canciones"}`,
      at: p.updatedAt,
      added: p.createdAt,
      by: "Tú",
      playlist: p,
    });
    const out: Row[] = [];
    if (!filter || filter === "playlists") {
      for (const f of folders) {
        const children = playlists.filter((p) => p.folderId === f.id);
        out.push({
          kind: "folder",
          id: f.id,
          title: f.title,
          sub: `Carpeta • ${children.length} ${children.length === 1 ? "playlist" : "playlists"}`,
          at: Math.max(f.createdAt, ...children.map((c) => c.updatedAt)),
          added: f.createdAt,
          by: "Tú",
          children,
        });
      }
      const folderIds = new Set(folders.map((f) => f.id));
      for (const p of playlists) if (!p.folderId || !folderIds.has(p.folderId)) out.push(plRow(p));
    }
    if (!filter || filter === "artists") {
      for (const a of following) out.push({ kind: "artist", id: a.id, title: a.name, sub: "Artista", at: a.at, image: a.image });
    }
    if (!filter || filter === "albums") {
      for (const a of savedAlbums)
        out.push({ kind: "album", id: a.id, title: a.title, sub: `Álbum • ${a.artist}`, at: a.at, image: a.cover, by: a.artist });
    }
    const q = normKey(find);
    const visible = q ? out.filter((r) => normKey(`${r.title} ${r.sub}`).includes(q)) : out;
    return visible.sort((a, b) =>
      sort === "alpha"
        ? a.title.localeCompare(b.title, "es")
        : sort === "creator"
          ? (a.by ?? a.title).localeCompare(b.by ?? b.title, "es") || a.title.localeCompare(b.title, "es")
          : sort === "added"
            ? (b.added ?? b.at) - (a.added ?? a.at)
            : b.at - a.at
    );
  }, [filter, folders, playlists, following, savedAlbums, find, sort]);

  const showLiked = (!filter || filter === "playlists") && (!find || normKey("tus me gusta liked songs").includes(normKey(find)));

  const newPlaylist = () => {
    setCreateOpen(false);
    router.push(`/playlist/${createPlaylist()}`);
  };
  const newFolder = () => {
    setCreateOpen(false);
    const id = createFolder();
    setOpenFolders((s) => new Set(s).add(id));
    if (collapsed) setCollapsed(false);
  };
  const newBlend = () => {
    setCreateOpen(false);
    router.push("/blend");
  };

  const toggleFolder = (id: string) =>
    setOpenFolders((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const navItems = [
    { href: "/", label: "Inicio", icon: Home },
    { href: "/search", label: "Buscar", icon: Search },
    { href: "/stats", label: "Estadísticas", icon: BarChart3 },
  ];

  return (
    <aside
      className="relative hidden shrink-0 flex-col gap-2 md:flex"
      style={{ width: collapsed ? 72 : wide ? MAX_W + 200 : width, transition: "width 0.3s cubic-bezier(0.22,1,0.36,1)" }}
    >
      <nav className={cn("rounded-lg bg-base py-3", collapsed ? "px-2" : "px-3")}>
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={cn(
                "flex items-center gap-4 rounded-md py-2 text-[15px] font-bold transition",
                collapsed ? "justify-center px-0" : "px-3",
                active ? "text-white" : "text-muted hover:text-white"
              )}
            >
              <Icon size={24} strokeWidth={active ? 2.6 : 2} />
              {collapsed ? null : label}
            </Link>
          );
        })}
      </nav>

      <div className="flex min-h-0 flex-1 flex-col rounded-lg bg-base">
        {/* Header */}
        <div className={cn("flex items-center pt-3 pb-2", collapsed ? "flex-col gap-2 px-2" : "justify-between pr-14 pl-4")}>
          <button
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? "Abrir tu biblioteca" : "Contraer tu biblioteca"}
            aria-label={collapsed ? "Abrir tu biblioteca" : "Contraer tu biblioteca"}
            className="flex items-center gap-3 rounded-md p-1 text-[15px] font-bold text-muted transition hover:text-white"
          >
            {collapsed ? <PanelLeftOpen size={22} /> : <PanelLeftClose size={22} />}
            {collapsed ? null : <span className="text-white">Tu biblioteca</span>}
          </button>

          <div ref={createRef} className="relative">
            <button
              onClick={(e) => {
                // Open next to the button, always inside the window.
                const r = e.currentTarget.getBoundingClientRect();
                const menuW = 340;
                setMenuPos(
                  collapsed
                    ? { top: r.top, left: r.right + 8 }
                    : { top: r.bottom + 8, left: Math.max(8, Math.min(r.left, window.innerWidth - menuW - 8)) }
                );
                setCreateOpen((v) => !v);
              }}
              title="Crear una playlist, fusión o carpeta"
              aria-label="Crear"
              aria-expanded={createOpen}
              className={cn(
                "flex items-center gap-1.5 rounded-full bg-highlight font-bold transition hover:bg-[#333]",
                collapsed ? "h-10 w-10 justify-center" : "px-3 py-1.5 text-sm"
              )}
            >
              {createOpen ? <X size={18} /> : <Plus size={18} />}
              {collapsed ? null : "Crear"}
            </button>
            {collapsed ? null : (
              <button
                onClick={() => {
                  setWide((w) => !w);
                  if (!wide && view === "list") setView("grid");
                  if (wide && view === "grid") setView("list");
                }}
                title={wide ? "Reducir tu biblioteca" : "Ampliar tu biblioteca"}
                aria-label={wide ? "Reducir tu biblioteca" : "Ampliar tu biblioteca"}
                className="absolute top-1/2 -right-10 -translate-y-1/2 rounded-full p-2 text-muted transition hover:bg-highlight hover:text-white"
              >
                {wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
            )}
            {createOpen ? (
              <div
                className="fixed z-50 w-[340px] rounded-lg bg-elevated p-2 shadow-2xl slide-in"
                style={{ top: menuPos.top, left: menuPos.left }}
                role="menu"
              >
                <CreateOption
                  icon={<ListMusic size={22} />}
                  title="Playlist"
                  text="Crea una playlist con tus canciones"
                  onClick={newPlaylist}
                />
                <CreateOption
                  icon={<Blend size={22} />}
                  title="Fusión"
                  text="Combina tus gustos con los de otra persona en una playlist"
                  onClick={newBlend}
                />
                <div className="mx-3 my-1 h-px bg-white/10" />
                <CreateOption
                  icon={<Folder size={22} />}
                  title="Carpeta"
                  text="Organiza tus playlists"
                  onClick={newFolder}
                />
              </div>
            ) : null}
          </div>
        </div>

        {collapsed ? null : (
          <>
            <div className="flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {filter ? (
                <button
                  onClick={() => setFilter(null)}
                  aria-label="Quitar filtro"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-highlight hover:bg-[#333]"
                >
                  <X size={14} />
                </button>
              ) : null}
              {(
                [
                  ["playlists", "Playlists"],
                  ["artists", "Artistas"],
                  ["albums", "Álbumes"],
                ] as const
              )
                .filter(([key]) => !filter || filter === key)
                .map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setFilter(filter === key ? null : key)}
                    className={cn(
                      "shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition",
                      filter === key ? "bg-white text-black" : "bg-highlight text-white hover:bg-[#333]"
                    )}
                  >
                    {label}
                  </button>
                ))}
            </div>

            <div className="relative flex items-center justify-between gap-2 px-4 pb-1">
              {/* The search opens from left to right */}
              <div
                className={cn(
                  "flex h-8 items-center overflow-hidden rounded transition-[width,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                  searchOpen ? "w-full bg-highlight" : "w-8 bg-transparent"
                )}
              >
                <button
                  onClick={() => {
                    setSearchOpen(true);
                    setTimeout(() => findRef.current?.focus(), 30);
                  }}
                  aria-label="Buscar en tu biblioteca"
                  title="Buscar en tu biblioteca"
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:text-white",
                    !searchOpen && "hover:bg-highlight"
                  )}
                >
                  <Search size={16} />
                </button>
                <input
                  ref={findRef}
                  tabIndex={searchOpen ? 0 : -1}
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  onBlur={() => !find && setSearchOpen(false)}
                  onKeyDown={(e) => e.key === "Escape" && (setFind(""), setSearchOpen(false))}
                  placeholder="Buscar en Tu biblioteca"
                  className={cn(
                    "min-w-0 flex-1 bg-transparent pr-2 text-[13px] outline-none transition-opacity duration-200 placeholder:text-muted",
                    searchOpen ? "opacity-100 delay-100" : "pointer-events-none opacity-0"
                  )}
                />
                {searchOpen && find ? (
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => setFind("")} aria-label="Borrar búsqueda" className="mr-1 shrink-0 p-1 text-muted hover:text-white">
                    <X size={14} />
                  </button>
                ) : null}
              </div>
              <button
                onClick={() => setSortOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={sortOpen}
                title="Clasificar y ver como"
                className={cn(
                  "flex shrink-0 items-center gap-2 text-[13px] transition hover:scale-[1.03] hover:text-white",
                  sortOpen ? "text-white" : "text-muted"
                )}
              >
                {searchOpen ? null : SORTS.find(([v]) => v === sort)?.[1]}
                {(() => {
                  const Icon = VIEWS.find(([v]) => v === view)?.[2] ?? LayoutList;
                  return <Icon size={16} />;
                })()}
              </button>
              {sortOpen ? (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setSortOpen(false)} />
                  <div role="menu" className="menu-in absolute top-full right-4 z-50 mt-1 w-[230px] rounded-md bg-[#282828] p-1 shadow-[0_16px_48px_rgba(0,0,0,0.7)]" style={{ transformOrigin: "top right" }}>
                    <p className="px-3 pt-2 pb-1 text-[11px] font-bold text-muted">Clasificar por</p>
                    {SORTS.map(([v, label]) => (
                      <button
                        key={v}
                        role="menuitemradio"
                        aria-checked={sort === v}
                        onClick={() => {
                          setSort(v);
                          setSortOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-sm px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-white/10",
                          sort === v ? "text-spotify" : "text-white/90"
                        )}
                      >
                        {label}
                        {sort === v ? <Check size={16} /> : null}
                      </button>
                    ))}
                    <div className="mx-2 my-1 h-px bg-white/10" />
                    <p className="px-3 pt-1 pb-1 text-[11px] font-bold text-muted">Ver como</p>
                    <div className="grid grid-cols-4 gap-1 rounded-md bg-black/20 p-1">
                      {VIEWS.map(([v, label, Icon]) => (
                        <button
                          key={v}
                          onClick={() => setView(v)}
                          aria-label={label}
                          aria-pressed={view === v}
                          title={label}
                          className={cn(
                            "flex h-8 items-center justify-center rounded transition-colors",
                            view === v ? "bg-white/15 text-spotify" : "text-muted hover:bg-white/10 hover:text-white"
                          )}
                        >
                          <Icon size={16} />
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </>
        )}

        <ViewCtx.Provider value={collapsed ? "list" : view}>
        <div
          key={collapsed ? "c" : view}
          className={cn(
            "flex-1 content-start overflow-y-auto px-2 pb-2 fade-up",
            !collapsed && view === "grid" && "grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-1",
            !collapsed && view === "grid-compact" && "grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1"
          )}
        >
          {showLiked ? (
            <SidebarItem
              collapsed={collapsed}
              href="/collection/tracks"
              active={pathname === "/collection/tracks"}
              image={
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#450af5] to-[#8e8ee5]">
                  <Music2 size={22} className="text-white" />
                </div>
              }
              title="Tus me gusta"
              subtitle={`📌 Playlist • ${likedCount} canciones`}
            />
          ) : null}

          {rows.map((row) =>
            row.kind === "folder" ? (
              <div key={row.id} className="col-span-full">
                <div className="group relative">
                  <button
                    onClick={() => (collapsed ? (setCollapsed(false), toggleFolder(row.id)) : toggleFolder(row.id))}
                    title={collapsed ? row.title : undefined}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-md p-2 text-left transition hover:bg-highlight",
                      collapsed && "justify-center"
                    )}
                  >
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-[#282828]">
                      {openFolders.has(row.id) ? <FolderOpen size={22} className="text-muted" /> : <Folder size={22} className="text-muted" />}
                    </span>
                    {collapsed ? null : (
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium">{row.title}</span>
                        <span className="block truncate text-[13px] text-muted">{row.sub}</span>
                      </span>
                    )}
                    {collapsed ? null : (
                      <ChevronRight
                        size={16}
                        className={cn("shrink-0 text-muted transition", openFolders.has(row.id) && "rotate-90")}
                      />
                    )}
                  </button>
                  {collapsed ? null : (
                    <div className="absolute top-1/2 right-9 hidden -translate-y-1/2 items-center gap-0.5 group-hover:flex">
                      <button
                        onClick={() => {
                          const name = prompt("Nombre de la carpeta", row.title);
                          if (name) renameFolder(row.id, name);
                        }}
                        aria-label={`Renombrar carpeta ${row.title}`}
                        className="rounded-full p-1.5 text-muted hover:bg-black/40 hover:text-white"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`¿Eliminar la carpeta "${row.title}"? Sus playlists no se borran.`)) deleteFolder(row.id);
                        }}
                        aria-label={`Eliminar carpeta ${row.title}`}
                        className="rounded-full p-1.5 text-muted hover:bg-black/40 hover:text-white"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>
                {openFolders.has(row.id) && !collapsed ? (
                  <div className="ml-4 border-l border-white/10 pl-2">
                    {row.children.length ? (
                      row.children.map((p) => (
                        <PlaylistItem key={p.id} playlist={p} active={pathname === `/playlist/${p.id}`} collapsed={false} />
                      ))
                    ) : (
                      <p className="px-3 py-2 text-xs text-muted">
                        Vacía. Abre una playlist y usa &ldquo;Mover a carpeta&rdquo;.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            ) : row.kind === "playlist" ? (
              <PlaylistItem key={row.id} playlist={row.playlist} active={pathname === `/playlist/${row.id}`} collapsed={collapsed} sub={row.sub} />
            ) : (
              <SidebarItem
                key={`${row.kind}-${row.id}`}
                collapsed={collapsed}
                href={row.kind === "artist" ? `/artist/${row.id}` : `/album/${row.id}`}
                active={pathname === (row.kind === "artist" ? `/artist/${row.id}` : `/album/${row.id}`)}
                round={row.kind === "artist"}
                image={<CoverImage src={row.image} alt={row.title} rounded="rounded-none" className="h-full w-full" />}
                title={row.title}
                subtitle={row.sub}
              />
            )
          )}

          {!collapsed && !rows.length && !showLiked ? (
            <p className="col-span-full px-4 py-8 text-center text-sm text-muted">
              {find
                ? "Nada coincide con tu búsqueda."
                : filter === "artists"
                  ? "Sigue a artistas desde su página y aparecerán aquí."
                  : filter === "albums"
                    ? "Guarda álbumes con el botón + y aparecerán aquí."
                    : "Aún no hay nada aquí."}
            </p>
          ) : null}

          {!collapsed && !filter && !find ? <div className="col-span-full mt-2"><AddMusicButton /></div> : null}
        </div>
        </ViewCtx.Provider>
      </div>

      {/* resize handle */}
      <div
        onPointerDown={startResize}
        onDoubleClick={() => setCollapsed((c) => !c)}
        title="Arrastra para cambiar el tamaño"
        className="absolute top-0 -right-2 bottom-0 z-20 w-2 cursor-col-resize rounded transition hover:bg-white/20"
      />
    </aside>
  );
}

function CreateOption({ icon, title, text, onClick }: { icon: React.ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button onClick={onClick} role="menuitem" className="flex w-full items-center gap-4 rounded-md p-3 text-left transition hover:bg-highlight">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#3e3e3e] text-white">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[15px] font-bold">{title}</span>
        <span className="block text-[13px] leading-snug text-muted">{text}</span>
      </span>
    </button>
  );
}

function PlaylistItem({
  playlist: p,
  active,
  collapsed,
  sub,
}: {
  playlist: UserPlaylist;
  active: boolean;
  collapsed: boolean;
  sub?: string;
}) {
  return (
    <SidebarItem
      collapsed={collapsed}
      href={`/playlist/${p.id}`}
      active={active}
      image={
        p.trackIds.length ? (
          <span className="relative block h-full w-full">
            <PlaylistCover trackIds={p.trackIds} accent="#3a3a5c" alt={p.title} rounded="rounded-none" className="h-full w-full" />
            {p.blend ? (
              <span className="absolute right-0.5 bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70">
                <Blend size={12} />
              </span>
            ) : null}
          </span>
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#282828]">
            {p.blend ? <Blend size={22} className="text-muted" /> : <ListMusic size={22} className="text-muted" />}
          </div>
        )
      }
      title={p.title}
      subtitle={
        sub ??
        (p.blend
          ? `Fusión • Tú y ${p.blend.with}`
          : `Playlist • ${p.trackIds.length} ${p.trackIds.length === 1 ? "canción" : "canciones"}`)
      }
    />
  );
}

function SidebarItem({
  href,
  image,
  title,
  subtitle,
  active,
  collapsed,
  round,
}: {
  href: string;
  image: React.ReactNode;
  title: string;
  subtitle: string;
  active?: boolean;
  collapsed?: boolean;
  round?: boolean;
}) {
  const view = useContext(ViewCtx);
  if (view === "grid" || view === "grid-compact") {
    return (
      <Link href={href} title={title} className={cn("group block min-w-0 rounded-md p-2 transition hover:bg-highlight", active && "bg-highlight")}>
        <div className={cn("relative aspect-square w-full overflow-hidden shadow-lg", round ? "rounded-full" : "rounded-md")}>{image}</div>
        {view === "grid" ? (
          <>
            <p className={cn("mt-2 truncate text-[14px] font-medium", active ? "text-spotify" : "text-white")}>{title}</p>
            <p className="truncate text-[12px] text-muted">{subtitle}</p>
          </>
        ) : null}
      </Link>
    );
  }
  if (view === "compact" && !collapsed) {
    return (
      <Link href={href} className={cn("flex items-center gap-1 truncate rounded-md px-2 py-1.5 text-[14px] transition hover:bg-highlight", active && "bg-highlight")}>
        <span className={cn("truncate font-medium", active ? "text-spotify" : "text-white")}>{title}</span>
        <span className="shrink-0 text-muted">• {subtitle.split(" • ")[0].replace("📌 ", "")}</span>
      </Link>
    );
  }
  return (
    <Link
      href={href}
      title={collapsed ? title : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-md p-2 transition hover:bg-highlight",
        active && "bg-highlight",
        collapsed && "justify-center"
      )}
    >
      <div className={cn("relative h-12 w-12 shrink-0 overflow-hidden", round ? "rounded-full" : "rounded-md")}>{image}</div>
      {collapsed ? null : (
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-[15px] font-medium", active ? "text-spotify" : "text-white")}>{title}</p>
          <p className="truncate text-[13px] text-muted">{subtitle}</p>
        </div>
      )}
    </Link>
  );
}
