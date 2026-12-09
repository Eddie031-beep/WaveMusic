import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";
import { PlayerProvider } from "@/lib/player-context";
import { PlaylistsProvider } from "@/lib/playlists-context";
import { LibraryProvider } from "@/lib/library-context";
import { Sidebar } from "@/components/sidebar";
import { TopBar } from "@/components/top-bar";
import { PlayerBar } from "@/components/player-bar";
import { NowPlayingPanel } from "@/components/now-playing-panel";
import { AppShell } from "@/components/app-shell";

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
  display: "swap",
});

export const metadata: Metadata = {
  title: "WaveMusic — Tu música, a tu manera",
  description: "WaveMusic: reproductor personal para buscar, importar y escuchar música de cualquier género con ecualizador incluido.",
  icons: {
    icon: "/favicon.svg",
  },
};

// Phones: draw under the notch and home bar (the layout pads itself with the safe-area insets).
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={figtree.variable}>
      <body className="h-screen overflow-hidden bg-black font-sans text-white antialiased">
        <PlayerProvider>
          <PlaylistsProvider>
            <LibraryProvider>
            <AppShell>{children}</AppShell>
            </LibraryProvider>
          </PlaylistsProvider>
        </PlayerProvider>
      </body>
    </html>
  );
}
