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
  // Owner, 2026-12-11: Google crawled it Oct 6 and chose not to index it
  // ("Crawled - currently not indexed"), and it is the same generic
  // lab-procedure theme as the brief's entries above. Same terms.
  'forced-degradation-studies',
  // 2026-12-18 audit: a Promega / Repligen / Bayer / PerkinElmer comparison on a
  // 7-OH store. Indexed and ranking #3.9 for 2,840 impressions in Sep 14 – Dec 14,
  // 4 clicks, and no buyer in that audience. Same terms as the shipping posts.
  'sigma-aldrich-alternatives',
  // 🔴 Every remaining FRENCH-language article (owner, 2026-12-08: "hide the
  // french ones"). 36 BabyLoveGrowth-generated posts that drew almost no
  // clicks in Sep–Dec 2026 (the best, chromatographie-phase-inverse, 429
  // impressions and 0 clicks) while diluting what the site is about. The
  // service was cancelled the same day; the English posts are being
  // rewritten instead. Same terms as above: live at their URLs, noindex,
  // follow, out of the sitemap.
  'rendement-extraction-alcaloides',
  'resoudre-defaut-homogeneite-lot',
  'securite-etalon-alcaloide',
  'methode-des-ajouts-doses',
  'comprimes-de-mitragynine-recherche',
  'approvisionnement-etalons-laboratoire',
  'livraison-discrete-7oh-canada',
  'analyse-7-hydroxymitragynine',
  'signal-analytique-faible',
  'solvant-mitragynine',
  'conditionnement-7oh-laboratoire',
  'resultats-test-lot-chimique',
  'humidite-poudre-laboratoire',
  'livraison-rapide-7oh-canada',
  'standard-analytique-indisponible',
  'dosage-des-alcaloides',
  'materiaux-reference-certifies',
  'conformite-achat-chimique-canada',
  'poudre-mitragynine-analytique',
  'etalon-interne-chromatographie',
  'chromatographie-phase-inverse',
  'quantite-standard-necessaire',
  '7oh-produit-canadien',
  'certificat-analyse-7oh',
  '7oh-qualite-laboratoire',
  'conversion-concentration-molaire',
  'concentration-massique-definition',
  'reference-pour-etude-kratom',
  'poudre-7oh-laboratoire',
  'pic-chromatographique-deforme',
  'choisir-format-dosage-recherche',
  'preuve-test-laboratoire-tiers',
  'matiere-premiere-mitragynine',
  'valider-dosage-7oh',
  'erreur-de-pesee-poudre',
  'commande-7oh-laboratoire',
  'commande-mitragynine-laboratoire',
  'gestion-stock-etalons',
  // 🔴 The last eleven French posts, MISSED by the 2026-12-08 sweep above.
  // Found 2026-12-21: all eleven were still in sitemap.xml, served
  // `index, follow`, listed on /blog, and confirmed INDEXED in Search Console
  // (formats-poudre-alcaloides last crawled Dec 17) — the opposite of the
  // owner's "hide the french ones". Checked against `blog_posts` titles that
  // day: these eleven plus commande-mitragynine-laboratoire (already above)
  // are every French-language post in the table.
  'standardiser-dosage-alcaloides',
  'conditionnement-mitragynine-analytique',
  'formats-poudre-alcaloides',
  'protocole-etude-7oh',
  'remplacement-lot-etalon',
  'signal-chromatographique-instable',
  'ecart-controle-qualite-labo',
  'purete-7-hydroxymitragynine',
  'pesee-petite-quantite',
  'reactif-7-hydroxymitragynine',
  'choisir-etalon-7oh',
];

const NOINDEX = new Set(NOINDEX_BLOG_SLUGS);

export function isNoindexBlogSlug(slug: string): boolean {
  return NOINDEX.has(slug);
}

// 🔴 The French-language articles are also kept OFF THE BLOG LIST (owner,
// 2026-12-08, after the noindex change alone left them visible: "the french
// blogs are still there"). Noindex hides a page from Google, not from a
// visitor scrolling /blog. They stay live at their own URLs, so nothing is
// deleted and a bookmarked link still lands on a real page.
//
// Derived from the list above rather than copied, so the two cannot drift:
// the NOINDEX list is the English brief entries below plus every French post.
// A NEW English entry added to NOINDEX_BLOG_SLUGS must be added here too, or
// it is hidden from the list as if it were French — blogNoindex.test.ts pins
// the English ones so that mistake fails loudly.
const ENGLISH_NOINDEX_BLOG_SLUGS: readonly string[] = [
  'hazardous-materials-shipping-canada',
  'temperature-controlled-shipping-canada',
  'remote-lab-shipping-canada',
  'shipping-documentation-canada',
  'dissolution-apparatus-selection',
  'assay-recovery-7oh',
  '7oh-handling-procedures',
  'forced-degradation-studies',
  'sigma-aldrich-alternatives',
];
export const FRENCH_BLOG_SLUGS: readonly string[] =
  NOINDEX_BLOG_SLUGS.filter(slug => !ENGLISH_NOINDEX_BLOG_SLUGS.includes(slug));

export function isHiddenFromBlogList(slug: string): boolean {
  return FRENCH_BLOG_SLUGS.includes(slug);
}
