"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** An artist you follow. Name/image are stored because online artists aren't in the catalog. */
export type FollowedArtist = { id: string; name: string; image: string; at: number };
/** An album you saved to your library. */
export type SavedAlbum = { id: string; title: string; artist: string; cover: string; at: number };

type LibraryValue = {
  following: FollowedArtist[];
  savedAlbums: SavedAlbum[];
  isFollowing: (id: string) => boolean;
  /** Returns true when the artist is now followed. */
  toggleFollow: (artist: Omit<FollowedArtist, "at">) => boolean;
  isSaved: (id: string) => boolean;
  /** Returns true when the album is now saved. */
  toggleSaveAlbum: (album: Omit<SavedAlbum, "at">) => boolean;
};

const KEY = "wavemusic:library";
const LibraryContext = createContext<LibraryValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [following, setFollowing] = useState<FollowedArtist[]>([]);
  const [savedAlbums, setSavedAlbums] = useState<SavedAlbum[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) || "{}");
      if (Array.isArray(stored.following)) setFollowing(stored.following);
      if (Array.isArray(stored.savedAlbums)) setSavedAlbums(stored.savedAlbums);
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ following, savedAlbums }));
    } catch {
      /* ignore */
    }
  }, [following, savedAlbums, hydrated]);

  const isFollowing = useCallback((id: string) => following.some((a) => a.id === id), [following]);
  const isSaved = useCallback((id: string) => savedAlbums.some((a) => a.id === id), [savedAlbums]);

  const toggleFollow = useCallback(
    (artist: Omit<FollowedArtist, "at">) => {
      const now = !following.some((a) => a.id === artist.id);
      setFollowing((prev) =>
        now ? [{ ...artist, at: Date.now() }, ...prev] : prev.filter((a) => a.id !== artist.id)
      );
      return now;
    },
    [following]
  );

  const toggleSaveAlbum = useCallback(
    (album: Omit<SavedAlbum, "at">) => {
      const now = !savedAlbums.some((a) => a.id === album.id);
      setSavedAlbums((prev) => (now ? [{ ...album, at: Date.now() }, ...prev] : prev.filter((a) => a.id !== album.id)));
      return now;
    },
    [savedAlbums]
  );

  const value = useMemo(
    () => ({ following, savedAlbums, isFollowing, toggleFollow, isSaved, toggleSaveAlbum }),
    [following, savedAlbums, isFollowing, toggleFollow, isSaved, toggleSaveAlbum]
  );
  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error("useLibrary must be used within LibraryProvider");
  return ctx;
}
