// Blog articles kept LIVE but taken out of the index (owner-approved
// 2026-11-28 brief, item 5). Each one stays at its URL — links, redirects and
// anyone who bookmarked it still land on a real page — but asks search engines
// not to list it (`robots: { index: false, follow: true }`) and is left out of
// sitemap.xml.
//
// 🔴 ONE LIST, read by both the article metadata and the sitemap. Two copies
// would drift, and the failure is silent in both directions: a slug noindexed
// but still in the sitemap sends Google mixed signals ("list this" / "don't"),
// and one in the sitemap list only is simply indexed as before.
//
// ⚠️ `follow: true` on purpose: these articles link into the shop and other
// posts, and nofollow would throw that internal linking away along with the
// listing.
//
// ⚠️ Deliberately NOT here (brief, verbatim): how-to-store-7oh-tablets,
// analytical-use-only-alkaloids,
// laboratory-detection-methods-for-7-hydroxymitragynine-in-canada. A test pins
// their absence.
//
// Import-free, so the client-free metadata route and the sitemap can share it.
export const NOINDEX_BLOG_SLUGS: readonly string[] = [
  'hazardous-materials-shipping-canada',
  'temperature-controlled-shipping-canada',
  'remote-lab-shipping-canada',
  'shipping-documentation-canada',
  'dissolution-apparatus-selection',
  'assay-recovery-7oh',
  '7oh-handling-procedures',
  'standardiser-protocole-laboratoire',
  'recuperation-echantillon-chimique',
  'repetabilite-reproductibilite-laboratoire',
  'erreur-dilution-analytique',
  'validation-methode-analytique',
  'contamination-etalon-analytique',
];

const NOINDEX = new Set(NOINDEX_BLOG_SLUGS);

export function isNoindexBlogSlug(slug: string): boolean {
  return NOINDEX.has(slug);
}
