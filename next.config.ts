import type { NextConfig } from "next";
import { ALL_REDIRECTS, HOST_REDIRECTS, WWW_DIRECT_REDIRECTS } from "./src/lib/redirects";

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
    // www path rules first: an old Wix URL on www reaches its page in ONE hop
    // (see WWW_DIRECT_REDIRECTS); anything they don't cover falls to the host rule.
    return [...WWW_DIRECT_REDIRECTS, ...HOST_REDIRECTS, ...ALL_REDIRECTS];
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
      {
        // 🔴 THE BUILD INLINES `SITE` INTO A SHARED CLIENT CHUNK, AND THAT CHUNK
        // IS A CRAWLABLE URL. Measured 2026-10-10: `SITE.etransferEmail` —
        // which since 2026-10-09 literally contains the billing company — sits
        // in `/_next/static/chunks/*.js` as `etransferEmail:"…"`, that file is
        // referenced by ~130 prerendered pages, it answers 200, and
        // `app/robots.ts` disallows `/admin`, `/api/`, `/account`, `/cart` and
        // `/checkout` but NOT `/_next/`.
        //
        // 🔑 It is in NO page's HTML — not even `/cart`'s, since the pay panel
        // only renders after an order is placed. So the thing Kyle actually
        // asked about ("search engines can't find that email address and
        // associate it with my site") is already true of every *page*: Google
        // does not attribute text inside a JS resource to the page that loads
        // it. What was left open is the resource URL itself being indexed as a
        // document of its own, which would make the chunk a search result for
        // the address. That is what this closes.
        //
        // ⚠️ `noindex`, NEVER a robots.txt `Disallow: /_next/`. Blocking the
        // bundle stops Googlebot rendering the site at all — on a storefront
        // whose entire migration plan exists to protect its rankings, that trade
        // is catastrophic and the wrong way round. An indexing directive governs
        // whether a URL may be *listed*; it does not govern the render fetch,
        // which is bounded by robots.txt alone. Do not "simplify" this into a
        // disallow.
        //
        // ⚠️ It does not make the address secret and must not be described as
        // doing so: anyone who places an order sees it, and anyone can read the
        // bundle. What it buys is that no search engine lists the file.
        source: "/_next/static/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
    ];
  },
};

export default nextConfig;
