// What a card already knows about an album it links to (cover, title, artist), so the album page
// can show its header straight away while the tracklist loads, and the cover can glide from the
// card into the header (browser view transition with the same name on both pages).
export type AlbumPreview = { cover: string; title: string; artist: string; transition: string };

export const albumPreview = new Map<string, AlbumPreview>();

type Doc = Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };

/**
 * Navigate to an album with the cover gliding from the clicked card into the album header.
 * The old page stays on screen until the album cover is there (at most ~0.9 s), then the browser
 * animates between the two. Without browser support, or with reduced motion, it just navigates.
 */
export function openAlbumWithTransition(albumId: string, navigate: () => void) {
  const doc = document as Doc;
  if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    navigate();
    return;
  }
  doc.startViewTransition(async () => {
    navigate();
    const t0 = performance.now();
    while (!document.querySelector(`[data-album-cover="${CSS.escape(albumId)}"]`) && performance.now() - t0 < 900) {
      // Not requestAnimationFrame: rendering is paused while the transition captures the page.
      await new Promise((r) => setTimeout(r, 16));
    }
  });
}
