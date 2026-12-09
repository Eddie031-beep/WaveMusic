"use client";

// Style chips of "Tus me gusta" (Pop, Anime, Latino, Gaming, Chill…): each song gets its styles from
// its artist's genres (asked to the music server, which keeps them on disk) plus words in the title,
// artist and album ("sped up" → Rápida, "Jujutsu Kaisen" → Anime, "GTA" → Gaming…).
import { useCallback, useEffect, useState } from "react";
import { API_DIRECT } from "@/lib/resolve-audio";
import { primaryArtist } from "@/lib/data";
import type { Track } from "@/lib/types";

const KEY = "wavemusic:artist-genres";
const TTL = 30 * 24 * 60 * 60 * 1000;
const BATCH = 60;

type Known = Record<string, { g: string[]; at: number }>;

function readKnown(): Known {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") as Known;
  } catch {
    return {};
  }
}

/** Genres of each artist (Deezer names, e.g. "Pop", "Rap/Hip Hop", "Reggaetón"), filled in batches. */
export function useArtistGenres(artists: string[]) {
  const [known, setKnown] = useState<Known>({});
  const [loading, setLoading] = useState(false);
  const wanted = artists.join("|");

  useEffect(() => {
    let cancelled = false;
    const cur = readKnown();
    setKnown(cur);
    const missing = [...new Set(wanted.split("|").filter(Boolean))].filter((a) => {
      const k = cur[a.toLowerCase()];
      return !k || Date.now() - k.at > TTL;
    });
    if (!missing.length) return;
    setLoading(true);
    (async () => {
      for (let i = 0; i < missing.length && !cancelled; i += BATCH) {
        try {
          const res = await fetch(`${API_DIRECT}/dz/artist-genres`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ artists: missing.slice(i, i + BATCH) }),
          });
          if (!res.ok) break;
          const { genres } = (await res.json()) as { genres: Record<string, string[]> };
          const next = readKnown();
          for (const [name, g] of Object.entries(genres)) next[name.toLowerCase()] = { g, at: Date.now() };
          try {
            localStorage.setItem(KEY, JSON.stringify(next));
          } catch {
            /* ignore */
          }
          if (!cancelled) setKnown(next);
        } catch {
          break; // server off: the chips from words in the titles still work
        }
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  const genresOf = useCallback((artist: string) => known[artist.toLowerCase()]?.g ?? [], [known]);
  return { genresOf, loading };
}

// Deezer genre -> chips.
const FROM_GENRE: Record<string, string[]> = {
  Pop: ["Pop"],
  "Rap/Hip Hop": ["Hip hop"],
  Reggaetón: ["Reggaetón", "Latino"],
  Latino: ["Latino"],
  "Música Mexicana": ["Regional mexicano", "Latino"],
  Cumbia: ["Cumbia", "Latino"],
  "Música Brasileña": ["Brasil"],
  Dance: ["Dance", "Energía"],
  Electro: ["Electrónica", "Energía"],
  Rock: ["Rock"],
  Alternativo: ["Alternativo"],
  Metal: ["Metal", "Energía"],
  "R&B": ["R&B"],
  "Soul & Funk": ["Soul y funk"],
  Reggae: ["Reggae"],
  Jazz: ["Jazz"],
  Blues: ["Blues"],
  Folk: ["Folk"],
  Clásica: ["Clásica"],
  "Películas/Juegos": ["Bandas sonoras"],
  Infantil: ["Infantil"],
  Cristiana: ["Cristiana"],
};

const ANIME =
  /\b(anime|jujutsu|jjk|naruto|boruto|one piece|demon slayer|kimetsu|attack on titan|shingeki|chainsaw man|bleach|dragon ball|my hero academia|boku no hero|spy ?x ?family|haikyuu|tokyo ghoul|death note|hunter ?x ?hunter|evangelion|frieren|solo leveling|dandadan|kaiju no|oshi no ko|blue lock|bocchi|jojo|gojo|sukuna|cyberpunk edgerunners|kpop demon hunters)\b/i;
const GAMING =
  /\b(gta|grand theft auto|minecraft|fortnite|valorant|league of legends|arcane|genshin|honkai|zelda|pok[eé]mon|sonic|super mario|halo|undertale|deltarune|elden ring|hollow knight|geometry dash|roblox|call of duty|overwatch|apex legends|persona \d|final fantasy|kingdom hearts|video ?game)\b/i;

const RULES: [string, RegExp][] = [
  ["Phonk", /\b(phonk|montagem|funk do|brazilian funk)\b/i],
  ["Rápida", /\b(sped up|speed up|nightcore|jumpstyle|hardstyle|hyper ?pop)\b/i],
  ["Chill", /\b(lo-?fi|chill|slowed|reverb|acoustic|ac[uú]stic[oa]|piano|ambient)\b/i],
  ["Remixes", /\b(remix|bootleg|vip mix)\b/i],
  ["Navidad", /\b(christmas|navidad|xmas|santa claus|jingle bell)\b/i],
  ["En vivo", /\b(live|en vivo|ao vivo)\b/i],
];

const KANA = /[぀-ヿ]/;
const HANGUL = /[가-힯]/;

/** The chips of one song. */
export function stylesOf(t: Track, genresOf: (artist: string) => string[]) {
  const out = new Set<string>();
  for (const g of genresOf(primaryArtist(t.artist))) for (const s of FROM_GENRE[g] ?? []) out.add(s);
  const text = `${t.title} ${t.artist} ${t.album}`;
  if (KANA.test(text)) out.add("J-pop");
  if (HANGUL.test(text)) out.add("K-pop");
  if (ANIME.test(text)) out.add("Anime");
  if (GAMING.test(text)) out.add("Gaming");
  for (const [style, re] of RULES) if (re.test(text)) out.add(style);
  if (out.has("Phonk") || out.has("Rápida")) out.add("Energía");
  // Japanese songs from a show (album "…オリジナル・サウンドトラック") count as anime too.
  if (out.has("J-pop") && out.has("Bandas sonoras")) out.add("Anime");
  return out;
}

/** Chips worth showing (at least `min` songs), most common first. */
export function topStyles(styles: Map<string, Set<string>>, min = 3, max = 16) {
  const count = new Map<string, number>();
  for (const set of styles.values()) for (const s of set) count.set(s, (count.get(s) ?? 0) + 1);
  return [...count.entries()]
    .filter(([, n]) => n >= min)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([s]) => s);
}
