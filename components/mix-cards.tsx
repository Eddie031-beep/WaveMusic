"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePlayer } from "@/lib/player-context";
import { CoverImage } from "@/components/cover-image";
import { PlayBadge, cardClass } from "@/components/shelf";
import { useDz } from "@/components/discover-shelves";
import { hue } from "@/lib/art";
import { mixHref, artistMixId, bandColor, type Mix } from "@/lib/mixes";
import { loadMixIds } from "@/lib/mix-loader";
import { likedTracksOf, topArtistsOf } from "@/lib/mixes";
import type { YtArtist } from "@/lib/discover";
import { cn } from "@/lib/utils";

/** WaveMusic's mark on made-for-you covers (top left). */
function Mark({ color }: { color: string }) {
  return (
    <span className="absolute top-2 left-2 flex h-[14px] w-[14px] items-center justify-center rounded-full bg-black/55">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
    </span>
  );
}

/** Square cover of a mix: a photo with a colored band and its name, or a typographic cover. */
export function MixCover({ mix, className, big }: { mix: Mix; className?: string; big?: boolean }) {
  if (!mix.image) return <TextCover title={mix.title} seed={mix.id} className={className} big={big} />;
  return (
    <div className={cn("relative aspect-square overflow-hidden rounded-md bg-[#282828] shadow-lg", className)}>
      <CoverImage src={mix.image} alt={mix.title} rounded="rounded-none" className="h-full w-full" />
      <Mark color={mix.color} />
      {mix.label ? (
        <div className={cn("absolute right-[6%] left-[6%] flex items-stretch", big ? "bottom-[10%]" : "bottom-[8%]")}>
          <span className="w-[3px] shrink-0" style={{ background: mix.color }} />
          <span
            className={cn("ml-[3px] flex-1 truncate px-1.5 py-0.5 font-bold text-black", big ? "text-2xl" : "text-[13px]")}
            style={{ background: mix.color }}
          >
            {mix.label}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** A typographic cover (moods, styles): a soft gradient and the name in big type. */
export function TextCover({ title, seed, className, big }: { title: string; seed: string; className?: string; big?: boolean }) {
  const h = hue(seed);
  // Long words ("Descubrimiento") must fit the cover width.
  const longest = Math.max(...title.split(/\s+/).map((w) => w.length));
  const size = big ? (longest > 11 ? "text-4xl" : "text-5xl") : longest > 11 ? "text-[17px]" : longest > 8 ? "text-[19px]" : "text-[22px]";
  return (
    <div
      className={cn("relative aspect-square overflow-hidden rounded-md shadow-lg", className)}
      style={{
        background: `radial-gradient(120% 90% at 80% 10%, hsl(${(h + 40) % 360} 70% 62%) 0%, transparent 60%), linear-gradient(160deg, hsl(${h} 55% 38%), hsl(${(h + 200) % 360} 45% 14%))`,
      }}
    >
      <Mark color="#ffffff" />
      <p
        className={cn(
          "absolute top-[9%] right-[8%] left-[14%] text-right leading-[1.02] font-extrabold tracking-tight break-words text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]",
          size
        )}
      >
        {title}
      </p>
    </div>
  );
}

/** Loads a mix's songs and plays them (cards that don't know their songs yet). */
function usePlayMix(id: string, ids?: string[]) {
  const { currentTrack, isPlaying, playContext, togglePlay, liked, plays, toast } = usePlayer();
  const [loaded, setLoaded] = useState<string[] | null>(ids ?? null);
  const list = ids ?? loaded ?? [];
  const isThis = Boolean(currentTrack && list.includes(currentTrack.id));
  const play = async () => {
    if (isThis) return togglePlay();
    let songs = list;
    if (!songs.length) {
      try {
        const likedTracks = likedTracksOf(liked);
        songs = await loadMixIds(id, { likedTracks, topArtists: topArtistsOf(likedTracks, plays) });
        setLoaded(songs);
      } catch {
        songs = [];
      }
    }
    if (songs.length) playContext(songs);
    else toast("No se pudo cargar este mix");
  };
  return { playing: isThis && isPlaying, play };
}

/** Card of a mix in a shelf: cover, title (or not) and description. */
export function MixCard({ mix, ids, showTitle }: { mix: Mix; ids?: string[]; showTitle?: boolean }) {
  const { playing, play } = usePlayMix(mix.id, ids);
  return (
    <Link href={mixHref(mix.id)} className={cn(cardClass, "block")}>
      <div className="relative mb-3">
        <MixCover mix={mix} />
        <PlayBadge
          playing={playing}
          label={playing ? "Pausar" : `Reproducir ${mix.title}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void play();
          }}
        />
      </div>
      {showTitle ? <p className="line-clamp-1 text-[15px] font-bold text-white">{mix.title}</p> : null}
      <p className={cn("line-clamp-2 text-sm text-muted", showTitle && "mt-1")}>{mix.description}</p>
    </Link>
  );
}

/** "Estaciones recomendadas": an artist's radio, with them in the middle and two similar artists. */
export function RadioCard({ artist, fallbackImage }: { artist: string; fallbackImage?: string }) {
  const yt = useDz<{ artist: YtArtist | null }>(`/yt/artist?name=${encodeURIComponent(artist)}`).data?.artist;
  const id = artistMixId(artist);
  const { playing, play } = usePlayMix(id);
  const color = `hsl(${hue(artist)} 70% 72%)`;
  const side = (yt?.related ?? []).filter((r) => r.picture).slice(0, 2);
  const others = (yt?.related ?? []).slice(0, 3).map((r) => r.name);
  return (
    <Link href={mixHref(id)} className={cn(cardClass, "block")}>
      <div className="relative mb-3 aspect-square overflow-hidden rounded-md shadow-lg" style={{ background: color }}>
        <Mark color="#121212" />
        <span className="absolute top-2.5 right-3 text-[11px] font-extrabold tracking-[0.14em] text-black/80">RADIO</span>
        <div className="absolute inset-x-0 top-[22%] flex items-center justify-center">
          {side[0] ? <CoverImage src={side[0].picture!} alt={side[0].name} rounded="rounded-full" className="-mr-4 h-[34%] w-[34%] opacity-90 ring-2 ring-black/10" /> : null}
          <CoverImage
            src={yt?.picture || fallbackImage || ""}
            alt={artist}
            rounded="rounded-full"
            className="relative z-10 aspect-square w-[46%] shadow-xl ring-2 ring-black/10"
          />
          {side[1] ? <CoverImage src={side[1].picture!} alt={side[1].name} rounded="rounded-full" className="-ml-4 h-[34%] w-[34%] opacity-90 ring-2 ring-black/10" /> : null}
        </div>
        <p className="absolute right-3 bottom-2.5 left-3 truncate text-[22px] leading-tight font-extrabold tracking-tight text-black">
          {yt?.name || artist}
        </p>
        <PlayBadge
          playing={playing}
          label={playing ? "Pausar" : `Reproducir radio de ${artist}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void play();
          }}
        />
      </div>
      <p className="line-clamp-2 text-sm text-muted">
        {others.length ? `Con ${artist}, ${others.slice(0, 2).join(", ")} y más` : `Con ${artist} y artistas parecidos`}
      </p>
    </Link>
  );
}

/** Big card of the "Creado para ti" grid: the mix over a large photo. */
export function SpotlightCard({ mix, kicker, ids, footer }: { mix: Mix; kicker: string; ids?: string[]; footer: string }) {
  const { playing, play } = usePlayMix(mix.id, ids);
  const router = useRouter();
  return (
    <div className="group min-w-0">
      <p className="mb-2 px-1 text-[13px] text-muted">{kicker}</p>
      <div
        role="link"
        tabIndex={0}
        onClick={() => router.push(mixHref(mix.id))}
        onKeyDown={(e) => e.key === "Enter" && router.push(mixHref(mix.id))}
        className="relative aspect-[3/4] max-h-[520px] w-full cursor-pointer overflow-hidden rounded-lg bg-[#1f1f1f] shadow-xl transition duration-300 hover:brightness-110"
      >
        {mix.image ? (
          <CoverImage src={mix.image} alt="" rounded="rounded-none" className="absolute inset-0 h-full w-full scale-105 transition duration-700 group-hover:scale-110" />
        ) : (
          <div className="absolute inset-0" style={{ background: `linear-gradient(170deg, hsl(${hue(mix.id)} 45% 32%), #101010 75%)` }} />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/20 to-black/80" />
        <div className="absolute top-5 right-5 left-5 flex items-start gap-4">
          <MixCover mix={{ ...mix, label: undefined }} className="w-[30%] shrink-0 shadow-2xl" />
          <div className="min-w-0 pt-1">
            <p className="line-clamp-2 text-[26px] leading-tight font-extrabold tracking-tight text-white">{mix.title}</p>
            <p className="mt-1 text-sm text-white/75">Playlist • WaveMusic</p>
          </div>
        </div>
        <p className="absolute right-5 bottom-5 left-5 line-clamp-2 text-sm font-medium text-white/90">{footer}</p>
        <div className="absolute right-4 bottom-12">
          <PlayBadge
            playing={playing}
            label={playing ? "Pausar" : `Reproducir ${mix.title}`}
            onClick={(e) => {
              e.stopPropagation();
              void play();
            }}
          />
        </div>
      </div>
    </div>
  );
}

export { bandColor };
