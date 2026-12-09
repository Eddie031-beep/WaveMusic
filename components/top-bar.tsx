"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Download,
  Check,
  ExternalLink,
  LogOut,
  Settings,
  User,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { usePlayer } from "@/lib/player-context";
import { SearchBox } from "@/components/search-box";

export function TopBar() {
  const router = useRouter();
  const { toast } = usePlayer();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <header
      ref={containerRef}
      className="relative z-30 flex h-16 shrink-0 items-center justify-between rounded-lg bg-base px-4"
    >
      <div className="flex items-center gap-2">
        <button
          onClick={() => router.back()}
          aria-label="Go back"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white transition hover:bg-black"
        >
          <ChevronLeft size={20} />
        </button>
        <button
          onClick={() => router.forward()}
          aria-label="Go forward"
          className="hidden h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white transition hover:bg-black sm:flex"
        >
          <ChevronRight size={20} />
        </button>
        <SearchBox />
      </div>

      <div className="relative flex items-center gap-2">
        <button
          onClick={() => toast("Install App is not available in the browser demo")}
          className="hidden items-center gap-1 rounded-full px-4 py-2 text-sm font-bold text-muted transition hover:scale-105 hover:text-white lg:flex"
        >
          <Download size={16} />
          Install App
        </button>

        <div className="relative">
          <button
            onClick={() => {
              setNotifOpen((v) => !v);
              setMenuOpen(false);
            }}
            aria-label="What's new"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-muted transition hover:text-white"
          >
            <Bell size={18} />
          </button>
          {notifOpen ? (
            <div className="absolute right-0 top-11 w-[320px] rounded-lg bg-elevated p-4 shadow-2xl slide-in">
              <p className="mb-3 text-[16px] font-bold">What&apos;s New</p>
              <div className="flex gap-3 rounded-md p-2 hover:bg-highlight">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-spotify/15">
                  <Sparkles size={18} className="text-spotify" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Your Release Radar is fresh</p>
                  <p className="text-xs text-muted">12 new tracks from artists you follow.</p>
                </div>
              </div>
              <div className="mt-1 flex gap-3 rounded-md p-2 hover:bg-highlight">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e13300]/15">
                  <Bell size={18} className="text-[#ff6a3d]" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Nova Kane announced a tour</p>
                  <p className="text-xs text-muted">Neon District World Tour — 24 dates.</p>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="relative">
          <button
            onClick={() => {
              setMenuOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1f3a2c] text-sm font-bold text-spotify ring-2 ring-black transition hover:scale-105"
          >
            D
          </button>
          {menuOpen ? (
            <div className="absolute right-0 top-11 w-[220px] overflow-hidden rounded-md bg-elevated py-1 shadow-2xl slide-in">
              <MenuRow icon={<User size={16} />} label="Profile" onClick={() => { setMenuOpen(false); toast("Profile page coming soon"); }} />
              <MenuRow icon={<ExternalLink size={16} />} label="Account" onClick={() => { setMenuOpen(false); toast("Account settings coming soon"); }} />
              <MenuRow icon={<Settings size={16} />} label="Settings" onClick={() => { setMenuOpen(false); toast("Settings coming soon"); }} />
              <div className="my-1 h-px bg-white/10" />
              <MenuRow icon={<LogOut size={16} />} label="Log out" onClick={() => { setMenuOpen(false); toast("Logged out (demo)"); }} />
            </div>
          ) : null}
        </div>

      </div>
    </header>
  );
}

function MenuRow({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-muted transition hover:bg-highlight hover:text-white"
    >
      {icon}
      {label}
      {label === "Settings" ? <Check size={14} className="ml-auto text-spotify" /> : null}
    </button>
  );
}
