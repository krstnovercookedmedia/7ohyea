// Category landing pages: /7oh-tablets and /mgm-15 (2026-11-25 sprint).
//
// 🔑 WHY PAGES, NOT /shop FILTERS. /shop's category and strength filters live
// in component state and read no query parameter, so there is no filtered URL
// a search engine could index — "7oh tablets canada" and "mgm 15 canada" had
// nowhere to land except the home page and one product. These pages reuse the
// shop's own category ids (`CATEGORIES` in products.ts) and the same product
// card, so they cannot disagree with /shop about what a 7OH tablet is.
//
// ⚠️ Membership is the product's `cat`, read from the LIVE catalogue
// (`getProducts()`), never a hand-written id list — eight products are
// switched off on purpose and that list has drifted in both directions.
//
// ⚠️ Import-free: read by server pages, the product layout and tests.

export interface CategoryPage {
  slug: string;
  /** `products.cat` values that belong on the page. */
  cats: string[];
  title: string;
  description: string;
  h1: string;
  crumb: string;
}

export const CATEGORY_PAGES: CategoryPage[] = [
  {
    slug: '7oh-tablets',
    cats: ['tab7oh'],
    // ⚠️ NOT "Buy 7OH Canada" — that head term belongs to the home page, and a
    // second page carrying it splits the signal rather than adding to it.
    title: '7OH Tablets Canada | 15, 30, 50 & 80 mg',
    description:
      '7-hydroxymitragynine research tablets in 15, 30, 50 and 80 mg, pressed in British Columbia from third-party lab-tested powder. Ships Canada-wide. Research use only.',
    h1: '7OH tablets',
    crumb: '7OH tablets',
  },
  {
    slug: 'mgm-15',
    cats: ['mgm'],
    title: 'MGM-15 Canada | Tablets & Powder',
    description:
      'MGM-15 research tablets and powder, pressed and packed in British Columbia from third-party lab-tested MGM-15. Ships Canada-wide. Research use only.',
    h1: 'MGM-15',
    crumb: 'MGM-15',
  },
];

export const categoryPage = (slug: string) => CATEGORY_PAGES.find(c => c.slug === slug)!;

/**
 * Where a product page that is no longer served sends its visitor: the
 * landing page for its category, or /shop. A category page keeps the search
 * relevance a retired 30 mg tablet earned; /shop is the floor.
 */
export function landingForCategory(cat: string | undefined): string {
  const page = CATEGORY_PAGES.find(c => cat && c.cats.includes(cat));
  return page ? `/${page.slug}` : '/shop';
}
