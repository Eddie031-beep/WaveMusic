export type Track = {
  id: string;
  title: string;
  artistId: string;
  artist: string;
  albumId: string;
  album: string;
  cover: string;
  audio: string;
  duration: number;
  explicit?: boolean;
  spotifyUrl?: string;
  /** Real play count from YouTube Music, e.g. "102 M". */
  plays?: string;
};

export type Album = {
  id: string;
  title: string;
  artistId: string;
  artist: string;
  cover: string;
  year: number;
  trackIds: string[];
  accent: string;
  type: "Album" | "EP" | "Single";
  spotifyUrl?: string;
};

export type Artist = {
  id: string;
  name: string;
  image: string;
  accent: string;
  monthlyListeners?: string;
  genres: string[];
  bio?: string;
  spotifyUrl?: string;
};

export type Playlist = {
  id: string;
  title: string;
  description: string;
  owner: string;
  trackIds: string[];
  accent: string;
};

export type BrowseCategory = {
  id: string;
  title: string;
  color: string;
};

export type SearchResults = {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
};
