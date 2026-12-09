import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  env: {
    NEXT_PUBLIC_WAVEMUSIC_API: process.env.NEXT_PUBLIC_WAVEMUSIC_API || "http://localhost:8787/v1",
    NEXT_PUBLIC_WAVEMUSIC_MEDIA: process.env.NEXT_PUBLIC_WAVEMUSIC_MEDIA || "http://localhost:8787/media",
  },
  async rewrites() {
    return [
      {
        source: "/api/wavemusic/:path*",
        destination: `${process.env.WAVEMUSIC_API_URL || "http://localhost:8787"}/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
