"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { gradientCover } from "@/lib/art";
import { API_DIRECT } from "@/lib/resolve-audio";

// Google image hosts throttle browsers that load many covers (HTTP 429): load those through
// the music server, which caches them.
const PROXIED = /^https:\/\/([\w-]+\.)*(googleusercontent\.com|ytimg\.com|ggpht\.com)\//;
export const viaServer = (src: string) => (PROXIED.test(src) ? `${API_DIRECT}/img?u=${encodeURIComponent(src)}` : src);

export function CoverImage({
  src,
  alt,
  className,
  rounded = "rounded",
}: {
  src: string;
  alt: string;
  className?: string;
  rounded?: string;
}) {
  const fallback = gradientCover(alt || "cover", alt || "#");
  // 0 = via server (or direct for other hosts), 1 = direct, 2 = placeholder
  const [attempt, setAttempt] = useState<{ src: string; step: number }>({ src, step: 0 });
  const step = attempt.src === src ? attempt.step : 0;
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const effectiveSrc = !src || step >= 2 ? fallback : step === 0 ? viaServer(src) : src;

  useEffect(() => {
    setLoaded(false);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true);
  }, [effectiveSrc]);

  return (
    <div className={cn("relative overflow-hidden bg-highlight", rounded, className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={effectiveSrc}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (!src || step >= 2) return setLoaded(true);
          // proxied URL failed -> try the original; anything else -> placeholder
          setAttempt({ src, step: step === 0 && PROXIED.test(src) ? 1 : 2 });
        }}
        className={cn("h-full w-full object-cover transition-opacity duration-500", loaded ? "opacity-100" : "opacity-0")}
      />
      {!loaded ? <div className="absolute inset-0 animate-pulse bg-highlight" /> : null}
    </div>
  );
}
