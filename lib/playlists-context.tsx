"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type UserPlaylist = {
  id: string;
  title: string;
  description: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
  /** Folder it lives in (sidebar), if any. */
  folderId?: string | null;
  /** Set on playlists made with "Fusión": who you blended with and how well your tastes match. */
  blend?: { with: string; match: number };
};

export type Folder = { id: string; title: string; createdAt: number };

type PlaylistsValue = {
  playlists: UserPlaylist[];
  folders: Folder[];
  getPlaylist: (id: string) => UserPlaylist | undefined;
  createPlaylist: (title?: string, trackIds?: string[], extra?: Partial<Pick<UserPlaylist, "description" | "blend" | "folderId">>) => string;
  updatePlaylist: (id: string, patch: Partial<Pick<UserPlaylist, "title" | "description">>) => void;
  deletePlaylist: (id: string) => void;
  /** Returns how many of the ids were actually added (duplicates are skipped). */
  addTracks: (id: string, trackIds: string[]) => number;
  removeTrack: (id: string, trackId: string) => void;
  moveTrack: (id: string, from: number, to: number) => void;
  createFolder: (title?: string) => string;
  renameFolder: (id: string, title: string) => void;
  /** Deletes the folder; its playlists go back to the top level. */
  deleteFolder: (id: string) => void;
  moveToFolder: (playlistId: string, folderId: string | null) => void;
};

const KEY = "wavemusic:playlists";
const FOLDERS_KEY = "wavemusic:folders";
const PlaylistsContext = createContext<PlaylistsValue | null>(null);

export const isUserPlaylistId = (id: string) => id.startsWith("up-");
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function PlaylistsProvider({ children }: { children: ReactNode }) {
  const [playlists, setPlaylists] = useState<UserPlaylist[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(KEY);
      if (stored) setPlaylists(JSON.parse(stored) as UserPlaylist[]);
      const storedFolders = localStorage.getItem(FOLDERS_KEY);
      if (storedFolders) setFolders(JSON.parse(storedFolders) as Folder[]);
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(playlists));
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
    } catch {
      /* ignore */
    }
  }, [playlists, folders, hydrated]);

  const edit = useCallback((id: string, fn: (p: UserPlaylist) => UserPlaylist) => {
    setPlaylists((prev) => prev.map((p) => (p.id === id ? { ...fn(p), updatedAt: Date.now() } : p)));
  }, []);

  const getPlaylist = useCallback((id: string) => playlists.find((p) => p.id === id), [playlists]);

  const createPlaylist = useCallback<PlaylistsValue["createPlaylist"]>((title, trackIds = [], extra = {}) => {
    const id = newId("up");
    const now = Date.now();
    setPlaylists((prev) => [
      ...prev,
      {
        id,
        title: title?.trim() || `Mi playlist n.º ${prev.length + 1}`,
        description: extra.description ?? "",
        trackIds: Array.from(new Set(trackIds)),
        createdAt: now,
        updatedAt: now,
        folderId: extra.folderId ?? null,
        blend: extra.blend,
      },
    ]);
    return id;
  }, []);

  const updatePlaylist = useCallback(
    (id: string, patch: Partial<Pick<UserPlaylist, "title" | "description">>) => edit(id, (p) => ({ ...p, ...patch })),
    [edit]
  );

  const deletePlaylist = useCallback((id: string) => setPlaylists((prev) => prev.filter((p) => p.id !== id)), []);

  const addTracks = useCallback(
    (id: string, trackIds: string[]) => {
      const current = playlists.find((p) => p.id === id);
      const fresh = trackIds.filter((t) => !current?.trackIds.includes(t));
      if (fresh.length) edit(id, (p) => ({ ...p, trackIds: [...p.trackIds, ...fresh] }));
      return fresh.length;
    },
    [playlists, edit]
  );

  const removeTrack = useCallback(
    (id: string, trackId: string) => edit(id, (p) => ({ ...p, trackIds: p.trackIds.filter((t) => t !== trackId) })),
    [edit]
  );

  const moveTrack = useCallback(
    (id: string, from: number, to: number) =>
      edit(id, (p) => {
        const ids = [...p.trackIds];
        const [moved] = ids.splice(from, 1);
        ids.splice(Math.max(0, Math.min(to, ids.length)), 0, moved);
        return { ...p, trackIds: ids };
      }),
    [edit]
  );

  const createFolder = useCallback((title?: string) => {
    const id = newId("uf");
    setFolders((prev) => [...prev, { id, title: title?.trim() || `Carpeta n.º ${prev.length + 1}`, createdAt: Date.now() }]);
    return id;
  }, []);

  const renameFolder = useCallback(
    (id: string, title: string) => setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, title: title.trim() || f.title } : f))),
    []
  );

  const deleteFolder = useCallback((id: string) => {
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setPlaylists((prev) => prev.map((p) => (p.folderId === id ? { ...p, folderId: null } : p)));
  }, []);

  const moveToFolder = useCallback(
    (playlistId: string, folderId: string | null) => edit(playlistId, (p) => ({ ...p, folderId })),
    [edit]
  );

  const value = useMemo(
    () => ({
      playlists,
      folders,
      getPlaylist,
      createPlaylist,
      updatePlaylist,
      deletePlaylist,
      addTracks,
      removeTrack,
      moveTrack,
      createFolder,
      renameFolder,
      deleteFolder,
      moveToFolder,
    }),
    [playlists, folders, getPlaylist, createPlaylist, updatePlaylist, deletePlaylist, addTracks, removeTrack, moveTrack, createFolder, renameFolder, deleteFolder, moveToFolder]
  );

  return <PlaylistsContext.Provider value={value}>{children}</PlaylistsContext.Provider>;
}

export function usePlaylists() {
  const ctx = useContext(PlaylistsContext);
  if (!ctx) throw new Error("usePlaylists must be used within PlaylistsProvider");
  return ctx;
}
