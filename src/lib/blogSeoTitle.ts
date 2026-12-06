// Search-title overrides for blog articles, keyed by slug (2026-12-06).
//
// The article title is a database row and doubles as the on-page H1, so a
// title that is too long for search results is shortened HERE rather than in
// /admin, which would also rename the headline. Titles are BARE: the root
// layout's template appends ' — 7OHYEA', so keep each one at 51 characters or
// fewer to land at 45-60 in search (Babylovegrowth Site health).
//
// Import-free, so the metadata route can read it without pulling in a client.
export const BLOG_SEO_TITLES: Readonly<Record<string, string>> = {
  'mgm-15-vs-7oh': 'MGM-15 vs 7-OH: Differences, US Ban & Canada (2026)',
};

export function blogSeoTitle(slug: string, title: string): string {
  return BLOG_SEO_TITLES[slug] ?? title;
}
