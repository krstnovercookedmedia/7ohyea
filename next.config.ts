import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Uploaded product images live in Supabase Storage, and next/image refuses any
    // host that isn't listed here. Scoped to the public object path so this can't
    // be used as a general-purpose image proxy for arbitrary Supabase content.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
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
