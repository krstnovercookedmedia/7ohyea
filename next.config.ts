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
        // 🔴 Security headers. Measured 2026-12-07: the live site served ONLY
        // Vercel's own `strict-transport-security` — no CSP, no frame, nosniff,
        // referrer or permissions policy on any route, storefront or `/admin`.
        //
        // 🔑 WHAT THIS DOES **NOT** DO, stated first because the opposite is the
        // natural assumption: `script-src` carries `'unsafe-inline'`, and
        // `'unsafe-inline'` permits inline EVENT HANDLERS as well as inline
        // `<script>`. So this CSP does **not** stop an injected `onerror=`.
        // The stored-XSS fix is `escapeText` in `src/lib/wixImport.ts`; this is
        // defence in depth beside it, never a substitute. Do not weaken that
        // escape on the strength of a header.
        //
        // ⚠️ `'unsafe-inline'` is not laziness and cannot currently be dropped:
        // Next emits a per-page inline `self.__next_f.push(...)` bootstrap whose
        // content differs on every route (so hashes cannot cover it), and
        // `layout.tsx` carries three pre-paint `localStorage` scripts that the
        // age gate and the notice bar depend on running BEFORE first paint.
        // A nonce needs per-request rendering, which would take ~130 prerendered
        // pages dynamic — a real cost on a storefront that is ~99% mobile. If
        // that trade is ever worth making it is a middleware change, not a
        // header edit.
        //
        // 🔑 What it DOES buy, all of which are real and none of which need
        // inline to be solved: a script injected as `<script src="//evil">`
        // cannot load; `base-uri` blocks a `<base>` tag silently repointing
        // every relative URL on the page; `form-action` stops an injected form
        // posting a customer's address somewhere else; `frame-ancestors` plus
        // `X-Frame-Options` close clickjacking on `/admin`, which was framable.
        //
        // 🔴 **THE SQUARE CARD FORM IS NOT ALLOWED BY THIS POLICY, AND THAT IS
        // A LANDMINE FOR WHOEVER TURNS IT ON.** `squareClient.ts` loads the Web
        // Payments SDK from `web.squarecdn.com` (or `sandbox.web.squarecdn.com`)
        // as a real `<script>`, and the SDK then frames and calls further Square
        // origins. None of them are in `script-src`, `frame-src` or
        // `connect-src` below.
        //
        // 🔑 Nothing is broken TODAY, and that is exactly why this is easy to
        // miss: `squareFormAllowed()` refuses to render the form on a LIVE_HOST
        // while the environment is sandbox, which is the state production has
        // been in since 2026-12-01. So the script is never requested and the CSP
        // blocks nothing. It bites in two places instead — a preview or
        // localhost, where the sandbox form DOES render, and the live storefront
        // the moment `NEXT_PUBLIC_SQUARE_ENVIRONMENT` is set to `production`.
        // The symptom is a card form that never initialises, reported weeks
        // after a header change nobody connects to it.
        //
        // ⚠️ The origins are deliberately NOT guessed here. Square's docs
        // (`developer.squareup.com`) are unreachable from the dev sandbox, and a
        // partial allowlist is worse than none: it looks handled and still
        // fails. **Read Square's own CSP documentation and add the full set in
        // the same change that re-enables the form**, then tokenize one real
        // card before trusting it.
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // GA4 is the only third-party script. See the note above on why
              // 'unsafe-inline' is here and what it costs.
              "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com",
              // ~1,900 inline style={{}} objects across the app.
              "style-src 'self' 'unsafe-inline'",
              // Supabase Storage serves every uploaded product and blog image.
              "img-src 'self' data: blob: https://*.supabase.co https://www.googletagmanager.com https://*.google-analytics.com",
              // next/font self-hosts at build time, so no Google Fonts origin.
              "font-src 'self' data:",
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com",
              // 🔴 `blob:` is LOAD-BEARING, not boilerplate. labelPrint.ts fetches
              // the carrier's PDF through our own proxy, turns it into a Blob and
              // points a hidden iframe at the blob: URL — that is the whole reason
              // the admin can print a shipping label without putting the session
              // token in a query string. Drop it and buying a label still works
              // and printing it silently stops.
              "frame-src 'self' blob:",
              "worker-src 'self' blob:",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
              "upgrade-insecure-requests",
            ].join("; "),
          },
          // Older browsers that do not honour frame-ancestors.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Send the origin cross-site, the full path same-site. Carrier and
          // payment links must not leak an order path in a Referer header.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Nothing here uses any of these; a review photo is a file input.
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
          },
        ],
      },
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
