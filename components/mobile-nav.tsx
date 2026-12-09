"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Search, Library } from "lucide-react";
import { cn } from "@/lib/utils";
import { AddMusicButton } from "@/components/add-music-dialog";

export function MobileNav() {
  const pathname = usePathname();
  const items = [
    { href: "/", label: "Home", icon: Home },
    { href: "/search", label: "Search", icon: Search },
    { href: "/collection/tracks", label: "Your Library", icon: Library },
  ];

  return (
    <nav className="relative z-40 flex shrink-0 justify-around bg-black pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden">
      {items.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn("flex flex-col items-center gap-0.5 px-4 py-1 text-[10px] font-medium", active ? "text-white" : "text-muted")}
          >
            <Icon size={22} strokeWidth={active ? 2.6 : 2} />
            {label}
          </Link>
        );
      })}
      <AddMusicButton variant="nav" />
    </nav>
  );
}
