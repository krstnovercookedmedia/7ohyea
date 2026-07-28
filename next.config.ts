import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    formats: ["image/avif", "image/webp"],
    // 75 is Next's implicit default; 90 lets hero photos opt into less
    // compression without opening the optimizer up to arbitrary quality
    // values (which it otherwise rejects outright).
    qualities: [75, 90],
  },
  async headers() {
    return [
      {
        // Product photos change rarely; cache hard for repeat visits
        source: "/products/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/logo.png",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400" },
        ],
      },
    ];
  },
};

export default nextConfig;
