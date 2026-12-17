// Category landing pages: /7oh-tablets and /mgm-15 (2026-11-25 sprint), and
// /sr-17018 (2026-12-08).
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
  /**
   * Narrower membership, when `cat` alone is too coarse: the `powder` category
   * also holds the SR-17018 powder, which does not belong on a 7OH page. When
   * set it REPLACES the `cats` test on the page. A page that sets it should
   * leave `cats` empty, so `landingForCategory` (which only reads `cats`) never
   * sends a retired SR-17018 powder to a 7OH page.
   */
  include?: (p: { id: string; cat: string }) => boolean;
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
      'Shop 7-hydroxymitragynine research tablets in 15, 30, 50 and 80 mg strengths. Lab-tested powder, pressed in BC; ships Canada-wide. Research use only.',
    h1: '7OH tablets',
    crumb: '7OH tablets',
  },
  {
    // Added 2026-12-11. "7oh powder" (~110 searches a month in Canada) had no
    // page: this store ranked #6 with /shop while 7ohlabs.ca ranked #4 with a
    // dedicated powder category. Membership is "a 7OH powder" by id, NOT
    // cat === 'powder': that category also holds the SR-17018 powder.
    slug: '7oh-powder',
    cats: [],
    include: p => p.cat === 'powder' && p.id.startsWith('powder-7oh'),
    title: '7OH Powder Canada | Lab-Tested 7-Hydroxymitragynine',
    description:
      '7-hydroxymitragynine (7OH) research powder sold by weight from 0.5 g. Third-party tested powder, packed in BC; ships Canada-wide. Research use only.',
    h1: '7OH powder',
    crumb: '7OH powder',
  },
  {
    slug: 'mgm-15',
    cats: ['mgm'],
    title: 'MGM-15 Canada | MGM15 Tablets & Powder',
    description:
      'MGM-15 (MGM15, dihydro-7-hydroxymitragynine) research tablets and 98% pure powder, packed in British Columbia. Ships Canada-wide. Research use only.',
    h1: 'MGM-15 Canada: Tablets & Powder',
    crumb: 'MGM-15',
  },
  {
    // Added 2026-12-08: "sr-17018" / "sr17018" / "sr17" together run ~850
    // searches a month in Canada, 7ohlabs.ca ranks 11–20 on them with a
    // category page, and this store had only the two product pages.
    // ⚠️ No testing claim here: the third-party testing this site describes is
    // of the 7OH, MGM-15 and mitragynine powders (see CLAUDE.md, "WHERE THE
    // TESTING ACTUALLY HAPPENS"). "99% pure" is the products' own listed purity.
    slug: 'sr-17018',
    cats: ['sr17018'],
    title: 'SR-17018 Canada | SR17018 Tablets & Powder',
    description:
      'SR-17018 (SR17018) research tablets and 99% pure powder sold by weight, shipped Canada-wide from British Columbia. Distinct from 7-OH. Research use only.',
    h1: 'SR-17018',
    crumb: 'SR-17018',
  },
];

export const categoryPage = (slug: string) => CATEGORY_PAGES.find(c => c.slug === slug)!;

/**
 * Where a product page that is no longer served sends its visitor: the
 * landing page for its category, or /shop. A category page keeps the search
 * relevance a retired 30 mg tablet earned; /shop is the floor.
 */
/** The category landing page a product belongs to, if it has one. */
export function categoryPageFor(cat: string | undefined): CategoryPage | undefined {
  return CATEGORY_PAGES.find(c => cat && c.cats.includes(cat));
}

export function landingForCategory(cat: string | undefined): string {
  const page = CATEGORY_PAGES.find(c => cat && c.cats.includes(cat));
  return page ? `/${page.slug}` : '/shop';
}
