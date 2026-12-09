import type { Album, Artist, Track } from "./types";
import { gradientCover } from "@/lib/art";
import coversData from "@/data/covers.json";

const covers = coversData as Record<string, string>;
const albumKey = (id: string) => `fam-${id.replace(/[^a-z0-9-]/gi, "")}`;
const albumCover = (id: string, artist: string, title: string) =>
  covers[albumKey(id)] || gradientCover(`${id}|${artist}|album`, title);

type SongSpec = { title: string };

type AlbumSpec = {
  id: string;
  title: string;
  year: number;
  type: "Album" | "EP" | "Single";
  songs: SongSpec[];
};

type FamousArtistSpec = {
  id: string;
  name: string;
  accent: string;
  genres: string[];
  bio: string;
  albums: AlbumSpec[];
};

const spotifySearch = (q: string) => `https://open.spotify.com/search/${encodeURIComponent(q)}`;

const specs: FamousArtistSpec[] = [
  {
    id: "taylor-swift",
    name: "Taylor Swift",
    accent: "#4a3564",
    genres: ["Pop", "Synth-pop"],
    bio: "American singer-songwriter, one of the best-selling music artists of all time.",
    albums: [
      {
        id: "1989",
        title: "1989",
        year: 2014,
        type: "Album",
        songs: [{ title: "Shake It Off" }, { title: "Blank Space" }, { title: "Style" }, { title: "Wildest Dreams" }],
      },
    ],
  },
  {
    id: "bad-bunny",
    name: "Bad Bunny",
    accent: "#57301c",
    genres: ["Reggaeton", "Latin Trap"],
    bio: "Puerto Rican rapper and singer, also known as el Conejo Malo.",
    albums: [
      {
        id: "un-verano-sin-ti",
        title: "Un Verano Sin Ti",
        year: 2022,
        type: "Album",
        songs: [{ title: "Me Porto Bonito" }, { title: "Tití Me Preguntó" }, { title: "Ojitos Lindos" }, { title: "Efecto" }],
      },
    ],
  },
  {
    id: "billie-eilish",
    name: "Billie Eilish",
    accent: "#1d3a2a",
    genres: ["Alt Pop", "Electropop"],
    bio: "American singer-songwriter who broke through with her genre-bending debut album.",
    albums: [
      {
        id: "wwaafwdwg",
        title: "When We All Fall Asleep, Where Do We Go?",
        year: 2019,
        type: "Album",
        songs: [
          { title: "bad guy" },
          { title: "when the party's over" },
          { title: "all the good girls go to hell" },
          { title: "bury a friend" },
        ],
      },
    ],
  },
  {
    id: "bruno-mars",
    name: "Bruno Mars",
    accent: "#5c1d33",
    genres: ["Pop", "R&B", "Funk"],
    bio: "American singer-songwriter known for retro showmanship and multi-genre hits.",
    albums: [
      {
        id: "24k-magic",
        title: "24K Magic",
        year: 2016,
        type: "Album",
        songs: [{ title: "24K Magic" }, { title: "That's What I Like" }, { title: "Versace on the Floor" }],
      },
    ],
  },
  {
    id: "the-weeknd",
    name: "The Weeknd",
    accent: "#301230",
    genres: ["R&B", "Synth-pop"],
    bio: "Canadian singer-songwriter known for dark, atmospheric R&B.",
    albums: [
      {
        id: "after-hours",
        title: "After Hours",
        year: 2020,
        type: "Album",
        songs: [{ title: "Blinding Lights" }, { title: "Save Your Tears" }, { title: "In Your Eyes" }],
      },
    ],
  },
  {
    id: "dua-lipa",
    name: "Dua Lipa",
    accent: "#123448",
    genres: ["Dance-pop", "Disco"],
    bio: "English singer-songwriter known for her modern dance-pop.",
    albums: [
      {
        id: "future-nostalgia",
        title: "Future Nostalgia",
        year: 2020,
        type: "Album",
        songs: [{ title: "Don't Start Now" }, { title: "Levitating" }, { title: "Physical" }, { title: "Break My Heart" }],
      },
    ],
  },
  {
    id: "ed-sheeran",
    name: "Ed Sheeran",
    accent: "#4c3312",
    genres: ["Pop", "Singer-Songwriter"],
    bio: "English singer-songwriter known for loop-pedal live shows and heartfelt pop.",
    albums: [
      {
        id: "divide",
        title: "÷ (Divide)",
        year: 2017,
        type: "Album",
        songs: [{ title: "Shape of You" }, { title: "Perfect" }, { title: "Castle on the Hill" }, { title: "Galway Girl" }],
      },
    ],
  },
  {
    id: "ariana-grande",
    name: "Ariana Grande",
    accent: "#3d1f42",
    genres: ["Pop", "R&B"],
    bio: "American singer known for her wide vocal range and pop anthems.",
    albums: [
      {
        id: "thank-u-next",
        title: "thank u, next",
        year: 2019,
        type: "Album",
        songs: [
          { title: "7 rings" },
          { title: "thank u, next" },
          { title: "in my head" },
          { title: "break up with your girlfriend, i'm bored" },
        ],
      },
    ],
  },
  {
    id: "the-neighbourhood",
    name: "The Neighbourhood",
    accent: "#22252b",
    genres: ["Alt Rock", "Indie"],
    bio: "American alternative rock band from California.",
    albums: [
      {
        id: "i-love-you",
        title: "I Love You.",
        year: 2013,
        type: "Album",
        songs: [{ title: "Sweater Weather" }, { title: "Afraid" }, { title: "Female Robbery" }],
      },
      {
        id: "wiped-out",
        title: "Wiped Out!",
        year: 2015,
        type: "Album",
        songs: [{ title: "Cry Baby" }, { title: "The Beach" }, { title: "Daddy Issues" }],
      },
    ],
  },
  {
    id: "karol-g",
    name: "Karol G",
    accent: "#442054",
    genres: ["Reggaeton", "Latin Pop"],
    bio: "Colombian reggaeton performer, also known as La Bichota.",
    albums: [
      {
        id: "manana-sera-bonito",
        title: "Mañana Será Bonito",
        year: 2023,
        type: "Album",
        songs: [
          { title: "TQG (with Shakira)" },
          { title: "Provenza" },
          { title: "Mientras Me Curo del Cora" },
        ],
      },
    ],
  },
];

export const famousArtists: Artist[] = specs.map((s) => ({
  id: s.id,
  name: s.name,
  image: (s.albums[0] && covers[albumKey(s.albums[0].id)]) || gradientCover(`${s.id}|artist`, s.name),
  accent: s.accent,
  genres: s.genres,
  bio: s.bio,
  spotifyUrl: spotifySearch(s.name),
}));

export const famousAlbums: Album[] = specs.flatMap((s) =>
  s.albums.map((al) => ({
    id: `fam-${al.id.replace(/[^a-z0-9-]/gi, "")}`,
    title: al.title,
    artistId: s.id,
    artist: s.name,
    cover: albumCover(al.id, s.name, al.title),
    year: al.year,
    trackIds: al.songs.map((song) => `fam-${song.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`),
    accent: s.accent,
    type: al.type,
    spotifyUrl: spotifySearch(`${s.name} ${al.title}`),
  }))
);

export const famousTracks: Track[] = specs.flatMap((s) =>
  s.albums.flatMap((al) =>
    al.songs.map((song) => {
      const id = `fam-${song.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`;
      return {
        id,
        title: song.title,
        artistId: s.id,
        artist: s.name,
        albumId: `fam-${al.id.replace(/[^a-z0-9-]/gi, "")}`,
        album: al.title,
        cover: albumCover(al.id, s.name, al.title),
        audio: "",
        duration: 0,
        spotifyUrl: spotifySearch(`${s.name} ${song.title}`),
      };
    })
  )
);
