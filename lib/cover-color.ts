// Main color of a cover, for backgrounds (like Spotify's full screen view).
import { useEffect, useState } from "react";
import { hue } from "@/lib/art";
import { viaServer } from "@/components/cover-image";

const cache = new Map<string, string>();

/**
 * A calm, dark version of a cover color for lyrics backgrounds: same hue, little saturation,
 * low lightness, so big white lines stay easy to read whatever the cover is.
 */
export function darkTone(color: string) {
  let h = 0, s = 0, l = 0;
  const hsl = color.match(/hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/);
  const rgb = color.match(/rgb\(\s*(\d+)\s+(\d+)\s+(\d+)/);
  if (hsl) {
    [h, s, l] = [Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100];
  } else if (rgb) {
    const [r, g, b] = [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    l = (max + min) / 2;
    const d = max - min;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
  } else return "#242424";
  const sat = Math.min(s, 0.3) * 100;
  const light = Math.min(Math.max(l, 0.17), 0.24) * 100;
  return `hsl(${Math.round(h)} ${sat.toFixed(0)}% ${light.toFixed(0)}%)`;
}

export function useCoverColor(src: string | undefined, fallbackKey: string) {
  const fallback = `hsl(${hue(fallbackKey)} 55% 30%)`;
  const [color, setColor] = useState(() => (src && cache.get(src)) || fallback);
  useEffect(() => {
    if (!src) return setColor(fallback);
    const hit = cache.get(src);
    if (hit) return setColor(hit);
    let alive = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 24;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, 24, 24);
        const d = ctx.getImageData(0, 0, 24, 24).data;
        // Average of the colorful pixels (grey and near-black ones say little about a cover).
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          const max = Math.max(d[i], d[i + 1], d[i + 2]);
          const min = Math.min(d[i], d[i + 1], d[i + 2]);
          if (max < 40 || max - min < 30) continue;
          r += d[i];
          g += d[i + 1];
          b += d[i + 2];
          n++;
        }
        if (!n) {
          // Black-and-white cover: a dark grey from the cover itself, not an invented hue.
          for (let i = 0; i < d.length; i += 4) {
            r += d[i];
            g += d[i + 1];
            b += d[i + 2];
            n++;
          }
        }
        // Darken so white text stays readable.
        const k = 0.62 / n;
        const out = `rgb(${Math.round(r * k)} ${Math.round(g * k)} ${Math.round(b * k)})`;
        cache.set(src, out);
        if (alive) setColor(out);
      } catch {
        if (alive) setColor(fallback);
      }
    };
    img.onerror = () => alive && setColor(fallback);
    // Through the music server: it sends CORS headers, so the canvas can read the pixels.
    img.src = viaServer(src);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  return color;
}
