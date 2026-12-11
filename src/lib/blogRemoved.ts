// 🔴 Blog articles REMOVED from the site (owner, 2026-11-28: "The blog should be
// completely removed regarding COAs"). The COA is shown in every product's
// image carousel, so the guide to reading one pointed people away from it.
//
// Removed in THREE layers, because each covers a gap the others leave:
//  - the row is deleted by 2026_11_remove_coa_blog_post.sql — applied by hand,
//    so until it runs the database still holds it;
//  - every read path (getPost, the list, /api/blog, the sitemap) drops these
//    ids, so the article is gone from the deploy onward whether or not the
//    migration has run, and a re-run of the Wix import cannot bring it back;
//  - RETIRED_ROUTES in redirects.ts 308s the old URLs to /blog, so a ranking or
//    bookmarked link lands on the blog index rather than a 404.
//
// `read-coa` is the built-in fallback copy of the same article.
// Import-free: read by server routes and by the client blog index.
//
// The 43 FRENCH-language posts were removed 2026-12-08 (owner: "remove all 43
// French posts") — the store is English-only and they were auto-published by
// the writing tool. Hiding them does not stop new ones arriving via
// /api/blog/ingest.
export const FRENCH_BLOG_SLUGS: readonly string[] = [
  '7oh-produit-canadien',
  '7oh-qualite-laboratoire',
  'analyse-7-hydroxymitragynine',
  'approvisionnement-etalons-laboratoire',
  'certificat-analyse-7oh',
  'choisir-format-dosage-recherche',
  'chromatographie-phase-inverse',
  'commande-7oh-laboratoire',
  'comprimes-de-mitragynine-recherche',
  'concentration-massique-definition',
  'conditionnement-7oh-laboratoire',
  'conformite-achat-chimique-canada',
  'contamination-etalon-analytique',
  'conversion-concentration-molaire',
  'dosage-des-alcaloides',
  'erreur-de-pesee-poudre',
  'erreur-dilution-analytique',
  'etalon-interne-chromatographie',
  'gestion-stock-etalons',
  'humidite-poudre-laboratoire',
  'livraison-discrete-7oh-canada',
  'livraison-rapide-7oh-canada',
  'materiaux-reference-certifies',
  'matiere-premiere-mitragynine',
  'methode-des-ajouts-doses',
  'pic-chromatographique-deforme',
  'poudre-7oh-laboratoire',
  'poudre-mitragynine-analytique',
  'preuve-test-laboratoire-tiers',
  'quantite-standard-necessaire',
  'recuperation-echantillon-chimique',
  'reference-pour-etude-kratom',
  'rendement-extraction-alcaloides',
  'repetabilite-reproductibilite-laboratoire',
  'resoudre-defaut-homogeneite-lot',
  'resultats-test-lot-chimique',
  'securite-etalon-alcaloide',
  'signal-analytique-faible',
  'solvant-mitragynine',
  'standard-analytique-indisponible',
  'standardiser-protocole-laboratoire',
  'validation-methode-analytique',
  'valider-dosage-7oh',
];

export const REMOVED_BLOG_SLUGS: readonly string[] = [
  'how-to-read-coa',
  'read-coa',
  ...FRENCH_BLOG_SLUGS,
];

export function isRemovedBlogSlug(slug: string): boolean {
  return REMOVED_BLOG_SLUGS.includes(slug);
}
