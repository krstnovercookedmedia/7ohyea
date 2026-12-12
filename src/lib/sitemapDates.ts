// 🔴 A REAL last-modified date per static page, never the request time.
// These used to share one `new Date()` taken per request, so every page
// claimed to have changed at the moment the sitemap was fetched — a claim
// Google learns to ignore, taking the honest dates on products and posts down
// with it.
//
// Each value is the git commit date (`git log -1 --format=%cs -- <file>`) of
// the page's source file, HARD-CODED because there is no git history on Vercel
// at runtime. City pages take the later of the shared template and
// `src/lib/cities.ts`; /7oh-tablets and /mgm-15 the later of their page and
// `src/lib/categoryPages.ts`.
// ⚠️ It goes stale by design: when a page's copy changes, move its date in the
// same commit. A date a little old is honest; a fresh timestamp is not.
export const STATIC_LASTMOD = {
  '/': '2026-11-28',
  '/shop': '2026-12-12',
  '/7oh-tablets': '2026-11-25',
  '/7oh-powder': '2026-12-11',
  '/mgm-15': '2026-12-11',
  '/7oh-near-me': '2026-12-07',
  '/tablets-vs-powder': '2026-12-12',
  '/compare-7oh-suppliers': '2026-12-12',
  '/sr-17018': '2026-12-07',
  '/about': '2026-10-12',
  '/learn': '2026-12-12',
  '/blog': '2026-10-08',
  '/legality': '2026-12-12',
  '/reviews': '2026-12-12',
  '/contact': '2026-10-08',
  '/shipping': '2026-10-08',
  '/terms': '2026-10-08',
  '/privacy': '2026-10-23',
  '/wholesale': '2026-10-08',
  '/partner': '2026-10-08',
  cities: '2026-12-12',
} as const;

export type StaticLastmodKey = keyof typeof STATIC_LASTMOD;
