export function hue(key: string) {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}

export function gradientCover(key: string, letter: string) {
  const h1 = hue(key);
  const h2 = (h1 + 46) % 360;
  const safe = letter.replace(/[&<>"']/g, "").slice(0, 1).toUpperCase() || "#";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${h1} 58% 52%)"/>` +
    `<stop offset="1" stop-color="hsl(${h2} 55% 30%)"/>` +
    `</linearGradient></defs>` +
    `<rect width="320" height="320" fill="url(#g)"/>` +
    `<text x="160" y="205" font-size="130" font-family="Arial, sans-serif" font-weight="bold" fill="rgba(255,255,255,0.85)" text-anchor="middle">${safe}</text>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function normKey(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
