import type { Track } from "@/lib/types";
import { dzGet, ytTracks, type YtSong } from "@/lib/discover";

/** The YouTube video id behind a track, when its audio already comes from YouTube. */
function videoIdOf(track: Track) {
  return /^wm-yt:([\w-]{11})$/.exec(track.id)?.[1] || /[?&]id=([\w-]{11})/.exec(track.audio || "")?.[1] || "";
}

/** Songs like this one (YouTube Music's radio), as playable track ids. */
export async function songRadioIds(track: Track) {
  const vid = videoIdOf(track);
  const q = vid ? `id=${vid}` : `title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`;
  const r = await dzGet<{ tracks: YtSong[] }>(`/yt/radio?${q}`);
  return ytTracks(r.tracks);
}

/** The radio of an artist: their most popular song, then songs like it. */
export async function artistRadioIds(artist: string) {
  const r = await dzGet<{ seed: string | null; tracks: YtSong[] }>(`/yt/radio?artist=${encodeURIComponent(artist)}&title=`);
  return ytTracks(r.tracks);
}

/** Replaces what plays next with the song's radio. */
export async function startSongRadio(track: Track, replaceUpcoming: (ids: string[]) => void, toast: (m: string) => void) {
  try {
    const ids = await songRadioIds(track);
    if (!ids.length) throw new Error("empty");
    replaceUpcoming(ids);
    toast(`Radio de “${track.title}”: ${ids.length} canciones a continuación`);
  } catch {
    toast("No se pudo crear la radio de esta canción");
  }
}
