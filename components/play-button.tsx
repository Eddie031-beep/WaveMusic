"use client";

import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

export function PlayButton({
  playing,
  onClick,
  size = "md",
  className,
  label = "Play",
}: {
  playing: boolean;
  onClick: (e: React.MouseEvent) => void;
  size?: "sm" | "md" | "lg";
  className?: string;
  label?: string;
}) {
  const dims = size === "sm" ? "h-8 w-8" : size === "lg" ? "h-14 w-14" : "h-12 w-12";
  const icon = size === "sm" ? 14 : size === "lg" ? 24 : 20;
  return (
    <button
      aria-label={playing ? "Pause" : label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick(e);
      }}
      className={cn(
        "flex items-center justify-center rounded-full bg-spotify text-black shadow-xl transition duration-150 hover:scale-105 hover:bg-spotify-hover active:scale-95",
        dims,
        className
      )}
    >
      {playing ? (
        <Pause size={icon} fill="currentColor" strokeWidth={0} />
      ) : (
        <Play size={icon} fill="currentColor" strokeWidth={0} className="ml-0.5" />
      )}
    </button>
  );
}
