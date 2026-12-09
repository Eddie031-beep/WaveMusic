import Link from "next/link";
import { Music2 } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <Music2 size={56} className="text-spotify" />
      <h1 className="text-3xl font-extrabold">Page not found</h1>
      <p className="max-w-md text-sm text-muted">
        We can&apos;t seem to find the page you are looking for. It may have been removed, or the link may be
        broken.
      </p>
      <Link
        href="/"
        className="mt-2 rounded-full bg-white px-6 py-2 text-sm font-bold text-black transition hover:scale-105"
      >
        Go to Home
      </Link>
    </div>
  );
}
