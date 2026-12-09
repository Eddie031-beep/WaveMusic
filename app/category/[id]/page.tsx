"use client";

import { use } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { albums, artists, browseCategories, playlists } from "@/lib/data";
import { MediaCard } from "@/components/media-card";
import { CoverImage } from "@/components/cover-image";

const coverForCategory: Record<string, string> = {
  podcasts: "/covers/sunroom.jpg",
  "live-events": "/covers/neon-skyline.jpg",
  "made-for-you": "/covers/midnight-drive.jpg",
  "new-releases": "/covers/afterglow.jpg",
  pop: "/covers/golden-hour.jpg",
  "hip-hop": "/covers/static-hearts.jpg",
  indie: "/covers/paper-planes.jpg",
  rock: "/covers/last-train-home.jpg",
  mood: "/covers/velvet-hours.jpg",
  chill: "/covers/glass-ocean.jpg",
  electronic: "/covers/neon-skyline.jpg",
  sleep: "/covers/honeycomb.jpg",
};

export default function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const category = browseCategories.find((c) => c.id === id);
  if (!category) notFound();
  const cover = coverForCategory[id] ?? "/covers/golden-hour.jpg";

  return (
    <div className="pb-12">
      <div
        className="flex h-[220px] items-end px-6 pb-6"
        style={{ background: `linear-gradient(to bottom, ${category.color}, #121212)` }}
      >
        <h1 className="text-5xl font-extrabold tracking-tighter sm:text-7xl">{category.title}</h1>
      </div>
      <div className="px-6">
        <section className="mt-6">
          <h2 className="mb-4 text-2xl font-extrabold">Playlists</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {playlists.map((p) => (
              <MediaCard
                key={p.id}
                href={`/playlist/${p.id}`}
                title={p.title}
                subtitle={p.description}
                image={p.accent}
                trackIds={p.trackIds}
                mosaic
              />
            ))}
          </div>
        </section>
        <section className="mt-10">
          <h2 className="mb-4 text-2xl font-extrabold">Albums</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {albums.map((a) => (
              <MediaCard
                key={a.id}
                href={`/album/${a.id}`}
                title={a.title}
                subtitle={`${a.year} • ${a.artist}`}
                image={a.cover}
                trackIds={a.trackIds}
              />
            ))}
          </div>
        </section>
        <section className="mt-10">
          <h2 className="mb-4 text-2xl font-extrabold">Artists</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {artists.map((a) => (
              <MediaCard
                key={a.id}
                href={`/artist/${a.id}`}
                title={a.name}
                subtitle="Artist"
                image={a.image}
                round
                trackIds={albums.filter((al) => al.artistId === a.id).flatMap((al) => al.trackIds)}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
