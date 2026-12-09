"use client";

import { cn } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { getTracks } from "@/lib/data";

export function PlaylistCover({
  trackIds,
  accent,
  alt,
  className,
  rounded = "rounded-md",
}: {
  trackIds: string[];
  accent: string;
  alt: string;
  className?: string;
  rounded?: string;
}) {
  const covers = getTracks(trackIds).slice(0, 4).map((t) => t.cover);
  while (covers.length < 4) covers.push(covers[0] ?? "");
  const hasImages = covers.some(Boolean);

  if (!hasImages) {
    return (
      <div
        className={cn("aspect-square w-full", rounded, className)}
        style={{ background: `linear-gradient(135deg, ${accent}, #121212)` }}
      />
    );
  }

  return (
    <div className={cn("grid aspect-square w-full grid-cols-2 grid-rows-2 overflow-hidden", rounded, className)}>
      {covers.map((c, i) => (
        <CoverImage key={`${c}-${i}`} src={c} alt={alt} rounded="rounded-none" className="h-full w-full" />
      ))}
    </div>
  );
}
