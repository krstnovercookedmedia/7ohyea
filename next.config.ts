import type { NextConfig } from "next";
import { ALL_REDIRECTS, HOST_REDIRECTS } from "./src/lib/redirects";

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
  // 301s from the old Wix site's URLs. The map and the reasoning live in
  // src/lib/redirects.ts, and redirects.test.ts checks it for the mistakes that
  // are invisible from the browser — chains, duplicates, destinations that 404,
  // and patterns that would shadow a real route.
  // Host rules first: 7ohyea.com is a second indexed copy of this store, and
  // folding it into the canonical domain has to happen before the path rules so
  // an alias URL is moved to the right host in one hop rather than being
  // rewritten on the wrong one.
  async redirects() {
    return [...HOST_REDIRECTS, ...ALL_REDIRECTS];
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
