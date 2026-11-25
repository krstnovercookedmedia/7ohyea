/* ============================================================
   7OHYEA — Product catalog, types, and constants
   Canadian (BC) · for laboratory & research use
   ============================================================ */

// ⚠️ The ONLY import this file may take, and it is safe for the same reason
// this file is: `packStock.ts` has no imports of its own. Everything here is
// read by client components, so anything reachable from here ships to every
// visitor. Keep it that way — see the note at the top of `packStock.ts`.
import { packSoldOut, allPacksSoldOut } from './packStock';

export interface Product {
  id: string;
  name: string;
  sub: string;
  cat: 'tab7oh' | 'mit' | 'powder' | 'sr17018' | 'mgm';
  /**
   * Shown in Top Picks on the home page. Chosen per product in /admin.
   *
   * ⚠️ `undefined` and `false` are different answers and the home page relies on
   * it: undefined means the `featured` column does not exist yet (an
   * unmigrated database), and the built-in FEATURED_IDS stand in; false means
   * the owner has not picked this product, and an empty Top Picks section
   * correctly renders nothing. Same distinction as dbFallback.ts draws between
   * "answered with nothing" and "could not answer".
   */
  featured?: boolean;
  strength: 's15' | 's30' | 's50' | 's80' | 'pure' | 'powder';
  tone: string;
  price: number;
  compareAt?: number;
  count: string;
  mg: string;
  purity: string;
  form: string;
  rating: number;
  reviews: number;
  badge?: string;
  blurb: string;
  use: string;
  serving: string;
  img?: string;
  gallery?: string[]; // additional real photos shown alongside img in the product gallery
  /**
   * Price for each pack size this product is sold in, keyed by quantity —
   * `{ 1: 6, 3: 17, 10: 55 }`. Absent means "no ladder", and the pack price
   * falls back to qty x `price`. See packPrice().
   */
  packPrices?: PackPrices | null;
  /** The "was" price per pack size, for the strikethrough. Same keys. */
  packCompareAt?: PackPrices | null;
  /**
   * How to *display* a quantity for a product that is not sold by the item.
   *
   * The powders are sold by weight, in sizes including 0.1 g and 0.5 g — and
   * `cleanPackPrices()` requires a whole quantity, for good reason: `pack` feeds
   * `unitsFor()` and the stock reservation, where a fraction would corrupt the
   * arithmetic. So the quantity stays an integer in a **scaled base unit** and
   * only the label divides: `{ label: 'g', per: 10 }` means the ladder is keyed
   * in tenths of a gram, so `5` is 0.5 g and `100` is 10 g.
   *
   * Absent means the product is sold by the item and quantities read as packs,
   * which is every tablet.
   */
  unit?: { label: string; per: number } | null;
  /**
   * A percentage off everything this product sells for — every pack tier and
   * the single-unit price alike. 0 or absent means no sale.
   *
   * 🔴 IT IS APPLIED AT READ TIME AND NOTHING IS OVERWRITTEN. Put a product on
   * 15% and `packPrices` still holds the regular ladder; take the sale off and
   * every price is exactly what it was, to the cent. The alternative — the
   * obvious one — is to multiply the stored ladder and save it back, and that
   * is a one-way door: the regular prices are gone, so "end the sale" has to
   * divide by 0.85 and lands a cent out on half the tiers, with no copy of the
   * original to check against. A store on and off sale four times a year would
   * drift its own price list.
   *
   * It also gives the strikethrough for free and honestly: the "was" price is
   * the real ladder rather than a number somebody typed.
   *
   * Everything that charges money goes through `packPrice()`, which applies
   * this — so the sale is server-authoritative in the same way the ladder is,
   * and a client cannot ask for a discount that is not on.
   */
  salePercent?: number;
  /**
   * Pack quantities the owner has taken off sale, e.g. `[100, 200]`.
   *
   * Separate from `stock` because they answer different questions. `stock` is a
   * count in UNITS that the reservation RPC decrements under a row lock; this
   * is a hand-set flag meaning "don't sell this size for now", with no
   * arithmetic behind it and nothing to race. A product can have plenty of
   * stock and still have one size marked off.
   *
   * Absent or empty means every size is on sale, which is every product today.
   * See `packStock.ts` for why a malformed value fails open.
   */
  soldOutPacks?: number[] | null;
  batch: string;
  stock?: number; // undefined = unlimited, 0 = out of stock
}

// 🔴 Every `cat` a product can carry needs a label here, or that product is
// unreachable from /shop's filters. It happened: `powder` (5 products),
// `sr17018` (2) and `mgm` had no entry, so the only way to those pages was
// search or a direct link. The shop derives its chips from the products it
// actually has and looks the label up here, so a missing one is now visible as
// a raw id rather than as products quietly vanishing.
export const CATEGORIES = [
  { id: 'all',     label: 'All products' },
  { id: 'tab7oh',  label: '7OH tablets' },
  { id: 'powder',  label: '7OH powder' },
  { id: 'mit',     label: 'Mitragynine' },
  { id: 'mgm',     label: 'MGM-15' },
  { id: 'sr17018', label: 'SR17018' },
];

export const STRENGTHS: Record<string, { label: string; mg: number; dot: string; note: string }> = {
  s15:  { label: '15 mg', mg: 15, dot: 'vein-green', note: 'lowest' },
  s30:  { label: '30 mg', mg: 30, dot: 'vein-gold',  note: 'mid' },
  s50:  { label: '50 mg', mg: 50, dot: 'vein-red',   note: 'high' },
  s80:  { label: '80 mg', mg: 80, dot: 'vein-red',   note: 'highest' },
  // 🔴 Labelled by DOSE, not by compound. It read "Mitragynine", which put the
  // word in the strength row as well as the category row — the same name in two
  // filters that mean different things, and the pair that produced the empty
  // grid (50 mg + Mitragynine matched nothing). The one product on this
  // strength is the 100 mg Mitragynine tablet, so the dose is both accurate and
  // consistent with the chips beside it.
  pure: { label: '100 mg', mg: 100, dot: 'vein-gold',  note: 'research grade' },
  powder: { label: 'Powder', mg: 0, dot: 'vein-gold', note: 'sold by weight' },
};

export const PRODUCTS: Product[] = [
  {
    id: 'berry-cherry-15', img: '/products/berry-cherry-15.webp', batch: '7OH-2501-BC',
    name: '15 mg 7OH Tablet - Berry Cherry',
    sub: 'Lowest strength',
    featured: true, cat: 'tab7oh', strength: 's15', tone: 't6',
    price: 3, compareAt: 3.5, count: 'Single tablet · 15 mg 7OH',
    mg: '15 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.9, reviews: 34,
    badge: 'On sale',
    blurb: 'A calibrated 15 mg 7-hydroxymitragynine reference tablet in a Berry Cherry profile. Research-grade and lab-tested for consistent, reproducible alkaloid content batch to batch.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    // 🔴 The id says grape; the product sold under it has been PINEAPPLE since
    // the owner renamed it in /admin (ids are fixed after creation). This
    // fallback still said Grape, and because the product page is a client
    // component seeded from this list, the server-rendered H1 read "Grape" under
    // a "Pineapple" <title> — the mismatch the 2026-11-25 sprint audit found.
    // Kept in step with the live row, image included.
    id: 'grape-15', batch: '7OH-2501-GR',
    img: 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/grape-15-4948fbef9e.webp',
    name: '15 mg 7OH Tablet - Pineapple',
    sub: 'Lowest strength',
    cat: 'tab7oh', strength: 's15', tone: 't3',
    price: 3, count: 'Single tablet · 15 mg 7OH',
    mg: '15 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 0, reviews: 0,
    blurb: 'A 15 mg 7-hydroxymitragynine tablet in a Pineapple profile, pressed in British Columbia from third-party lab-tested powder.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'mojito-15', img: '/products/mojito-15.webp', batch: '7OH-2505-MJ',
    name: '15 mg 7OH Tablet - Mojito (Mint/Lime)',
    sub: 'Lowest strength',
    cat: 'tab7oh', strength: 's15', tone: 't3',
    price: 3, compareAt: 3.5, count: 'Single tablet · 15 mg 7OH',
    mg: '15 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 9,
    badge: 'New',
    blurb: 'A calibrated 15 mg 7-hydroxymitragynine reference tablet in a Mojito (Mint/Lime) profile. Research-grade and lab-tested for consistent, reproducible alkaloid content.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'fullspectrum-mint-15', img: '/products/fullspectrum-mint-15.webp', batch: '7OH-2505-FM',
    name: '15 mg 7OH / 40 mg Mitragynine "Full Spectrum" Tablet - Mint',
    sub: 'Full spectrum',
    cat: 'tab7oh', strength: 's15', tone: 't5',
    price: 3.5, compareAt: 4, count: 'Single tablet · 15 mg 7OH + 40 mg MIT',
    mg: '15 mg 7OH', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 4,
    badge: 'Full spectrum',
    blurb: 'A full-spectrum reference tablet in a Mint profile, combining 15 mg 7-hydroxymitragynine, 40 mg mitragynine, and 40 mg of minor alkaloids (7 mg paynantheine, 29 mg speciociliatine, 4 mg speciogynine) — roughly 95 mg total alkaloid content. Made from a blend of our 77% 7OH powder and full-spectrum mitragynine powder, and lab-tested for consistent, reproducible alkaloid content batch to batch.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'fullspectrum-lemonade-15', batch: '7OH-2505-SL',
    name: '15 mg 7OH "Full Spectrum" Tablet - Strawberry Lemonade',
    sub: 'Full spectrum',
    cat: 'tab7oh', strength: 's15', tone: 't6',
    price: 3, count: 'Single tablet · 15 mg 7OH',
    mg: '15 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 0, reviews: 0,
    blurb: 'A 15 mg "Full Spectrum" tablet in a Strawberry Lemonade profile, pressed from our 65% full-spectrum powder for a higher secondary-alkaloid content than the isolate tablets.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'blue-razz-30', img: '/products/blue-razz-30.webp', batch: '7OH-2502-BR',
    name: '30 mg 7OH Tablet - Blue Raspberry',
    sub: 'Mid strength',
    featured: true, cat: 'tab7oh', strength: 's30', tone: 't2',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.9, reviews: 41,
    badge: '10% off',
    blurb: 'Our 30 mg 7OH reference tablet in a Blue Raspberry profile. Calibrated strength and verified purity for reproducible analytical work.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'strawberry-lime-30', img: '/products/strawberry-lime-30.webp', gallery: ['/products/strawberry-lime-30-pile.webp'], batch: '7OH-2502-SL',
    name: '30 mg 7OH Tablet - Strawberry Lime',
    sub: 'Mid strength',
    cat: 'tab7oh', strength: 's30', tone: 't1',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 22,
    badge: 'On sale',
    blurb: 'A 30 mg 7OH reference tablet in a Strawberry Lime profile. Lab-tested, consistent, and made for controlled research environments.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'lime-30', img: '/products/lime-30.webp', batch: '7OH-2503-LM',
    name: '30 mg 7OH Tablet - Lime',
    sub: 'Mid strength',
    cat: 'tab7oh', strength: 's30', tone: 't4',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.7, reviews: 19,
    badge: 'On sale',
    blurb: 'A 30 mg 7OH reference tablet in a Lime profile. Standardized strength and verified alkaloid content for reproducible study results.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'ice-berry-30', img: '/products/ice-berry-30.webp', batch: '7OH-2505-IB',
    name: '30 mg 7OH Tablet - Ice Berry',
    sub: 'Mid strength',
    cat: 'tab7oh', strength: 's30', tone: 't2',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 7,
    badge: 'New',
    blurb: 'A 30 mg 7OH reference tablet in an Ice Berry profile. Standardized strength and verified alkaloid content for reproducible study results.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    // ⚠️ A SEPARATE product from Ice Berry above, not a rename of it. The Wix
    // catalogue export carries both as distinct products, which settles the
    // open question in redirects.ts about whether the old "assorted fruit"
    // URL pointing at Ice Berry was a safe inference: there were two.
    id: 'mixed-berry-30', batch: '7OH-2505-MB',
    name: '30 mg 7OH Tablet - Mixed Berry',
    sub: 'Mid strength',
    cat: 'tab7oh', strength: 's30', tone: 't2',
    price: 6, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 0, reviews: 0,
    blurb: 'A 30 mg 7-hydroxymitragynine reference tablet in a Mixed Berry profile, pressed from our 93% 7OH powder. Lab-tested for reproducible alkaloid content batch to batch.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    // NOT a 7OH tablet — this is MGM-15, confirmed by the owner 2026-08-12. It
    // had been described and priced as 30 mg 7OH at $6, which was both the wrong
    // compound and a 33% underprice against the live $9.
    //
    // `cat` stays 'tab7oh' deliberately even though the label reads "7OH
    // tablets": productSupportsPacks() gates the 10/30/60 pack tiers on exactly
    // that value, so moving it to 'mit' would silently remove bulk pricing from a
    // product that sells in packs. The category name is the thing that's wrong
    // here, not this row.
    id: 'cherry-30', img: '/products/cherry-30.webp', batch: 'MGM-2505-CH',
    name: '30 mg MGM-15 Tablet - Cherry',
    sub: 'Higher concentration',
    featured: true, cat: 'mgm', strength: 's30', tone: 't6',
    price: 9, compareAt: 10, count: 'Single tablet · 30 mg MGM-15',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 6,
    badge: 'New',
    blurb: 'A 30 mg MGM-15 reference tablet in a Cherry profile. A higher-concentration material than the 7OH tablets, with a lab report available for the source powder.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'orange-50', img: '/products/orange-50.webp', batch: '7OH-2504-OR',
    name: '50 mg 7OH Tablet - Orange',
    sub: 'High strength',
    featured: true, cat: 'tab7oh', strength: 's50', tone: 't5',
    price: 9, compareAt: 10, count: 'Single tablet · 50 mg 7OH',
    mg: '50 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 47,
    blurb: 'A 50 mg 7OH reference tablet in an Orange profile. Calibrated for protocols that require a larger, consistent reference dose.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'sr17018-orange-50', batch: 'SR-2505-OR',
    name: '50 mg SR17018 Tablet - Orange',
    sub: 'Different compound',
    cat: 'sr17018', strength: 's50', tone: 't4',
    price: 6, count: 'Single tablet · 50 mg SR17018',
    mg: '50 mg', purity: '99% pure', form: 'Pressed tablet',
    rating: 0, reviews: 0,
    blurb: 'A 50 mg SR17018 reference tablet in an Orange profile. SR17018 is a distinct compound from 7-hydroxymitragynine and from mitragynine — it is not a 7OH product and should not be treated as one.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'fruit-punch-50', img: '/products/fruit-punch-50.webp', batch: '7OH-2504-FP',
    name: '50 mg 7OH Tablet - Fruit Punch',
    sub: 'High strength',
    cat: 'tab7oh', strength: 's50', tone: 't6',
    price: 9, compareAt: 10, count: 'Single tablet · 50 mg 7OH',
    mg: '50 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 31,
    blurb: 'A 50 mg 7OH reference tablet in a Fruit Punch profile. Verified purity and reproducible strength for demanding analytical workflows.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  // Added 2026-08-12 from the products live on the old Wix store. `img` is
  // deliberately empty: the photographs exist but were uploaded through /admin
  // into Supabase Storage, so the live row carries the URL and this fallback
  // renders ProductCard's tone placeholder instead of a 404.
  //
  // rating/reviews are 0 on purpose. Every older row here carries a seeded
  // marketing rating (4.8 from 47 reviews and similar), which must never reach
  // review markup — see the aggregateRating note in CLAUDE.md. New products
  // start honest.
  //
  // These two carry an absolute Supabase Storage URL rather than a /products/*
  // path, because they were photographed and uploaded through /admin rather than
  // committed to the repo. `img` is just a string, so both forms coexist — see
  // the "text input stays on purpose" note in CLAUDE.md.
  //
  // The DB row is the real source: <CatalogSync/> replaces this whole list at
  // runtime. These values matter in two narrower cases — when /api/products
  // fails and the storefront falls back to this list, and on first paint before
  // the sync lands, since the cart store persists `items` but not `catalog`.
  // Left empty they made those two products render a placeholder in both.
  {
    id: 'wild-berry-50', img: 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/wild-berry-50-cf19b8f0e9.webp', batch: '7OH-2508-WB',
    name: '50 mg 7OH Tablet - Wild Berry',
    sub: 'High strength',
    cat: 'tab7oh', strength: 's50', tone: 't1',
    price: 9, compareAt: 10, count: 'Single tablet · 50 mg 7OH',
    mg: '50 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 0, reviews: 0,
    badge: 'New',
    blurb: 'A 50 mg 7OH reference tablet in a Wild Berry profile. Calibrated strength and verified alkaloid content for reproducible study results.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'spearmint-80', img: 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/spearmint-80-1efea02b64.webp', batch: '7OH-2508-SM',
    name: '80 mg 7OH Tablet - Spearmint',
    sub: 'Highest strength',
    cat: 'tab7oh', strength: 's80', tone: 't3',
    price: 14, compareAt: 16, count: 'Single tablet · 80 mg 7OH',
    mg: '80 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 0, reviews: 0,
    badge: 'Highest strength',
    blurb: 'Our highest-strength 80 mg 7OH reference tablet. The spearmint profile masks the bitterness of the 7OH.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'powder-7oh-93', img: '/products/powder-7oh-93.webp', batch: '7OH-P-93',
    name: '93% pure 7OH powder',
    sub: 'Highest purity',
    cat: 'powder', strength: 'powder', tone: 't5',
    price: 13, count: 'Sold by weight · from 0.5 g',
    mg: 'By weight', purity: '93% pure', form: 'Loose powder',
    rating: 0, reviews: 0,
    blurb: 'Research-grade 7-hydroxymitragynine powder testing at roughly 93% purity across two samples (90.2-96.5% 7OH content). Lab reports available on request.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
    // Ladder keyed in TENTHS of a gram — see `unit`. 5 is 0.5 g, 100 is 10 g.
    unit: { label: 'g', per: 10 },
    packPrices: { 5: 65, 10: 120, 20: 235, 30: 340, 50: 550, 100: 1050 },
  },
  {
    id: 'powder-7oh-90', batch: '7OH-P-90',
    name: '90% pure 7OH powder',
    sub: 'High purity',
    cat: 'powder', strength: 'powder', tone: 't5',
    price: 12, count: 'Sold by weight · from 0.1 g',
    mg: 'By weight', purity: '90% pure', form: 'Loose powder',
    rating: 0, reviews: 0,
    blurb: 'Research-grade 7-hydroxymitragynine powder at 90% purity. Similar in appearance to the 93% but an entirely separate batch, with its own lab report.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
    // Ladder keyed in TENTHS of a gram — see `unit`. 5 is 0.5 g, 100 is 10 g.
    unit: { label: 'g', per: 10 },
    packPrices: { 1: 12, 5: 60, 10: 115, 20: 225, 30: 330, 50: 530, 100: 1000 },
  },
  {
    id: 'powder-7oh-83', batch: '7OH-P-83',
    name: '83% pure 7OH powder',
    sub: 'Currently unavailable',
    cat: 'powder', strength: 'powder', tone: 't5',
    price: 11, count: 'Sold by weight · from 0.5 g',
    mg: 'By weight', purity: '83% pure', form: 'Loose powder',
    rating: 0, reviews: 0,
    blurb: 'Research-grade 7-hydroxymitragynine powder at 83% purity. Lab reports available on request.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
    // Ladder keyed in TENTHS of a gram — see `unit`. 5 is 0.5 g, 100 is 10 g.
    unit: { label: 'g', per: 10 },
    packPrices: { 5: 55, 10: 106, 20: 210, 30: 305, 50: 490, 100: 935 },
    stock: 0,
  },
  {
    id: 'powder-7oh-81', batch: '7OH-P-81',
    name: '81% pure 7OH powder',
    sub: 'Research grade',
    cat: 'powder', strength: 'powder', tone: 't5',
    price: 10, count: 'Sold by weight · from 0.5 g',
    mg: 'By weight', purity: '81% pure', form: 'Loose powder',
    rating: 0, reviews: 0,
    blurb: 'A fresh batch of 7-hydroxymitragynine powder from the same supplier as the previous 77%, testing at 81% pure and noticeably less bitter than that batch.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
    // Ladder keyed in TENTHS of a gram — see `unit`. 5 is 0.5 g, 100 is 10 g.
    unit: { label: 'g', per: 10 },
    packPrices: { 5: 50, 10: 97, 20: 190, 30: 275, 50: 445, 100: 850 },
  },
  {
    id: 'powder-7oh-fullspectrum-65', batch: '7OH-P-FS65',
    name: '65% pure 7OH "Full Spectrum" powder',
    sub: 'Full spectrum',
    cat: 'powder', strength: 'powder', tone: 't5',
    price: 9, count: 'Sold by weight · from 0.1 g',
    mg: 'By weight', purity: '65% pure', form: 'Loose powder',
    rating: 0, reviews: 0,
    blurb: 'A 65% pure 7-hydroxymitragynine "Full Spectrum" powder with high secondary-alkaloid content, for a broader alkaloid profile than the isolates.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
    // Ladder keyed in TENTHS of a gram — see `unit`. 5 is 0.5 g, 100 is 10 g.
    unit: { label: 'g', per: 10 },
    packPrices: { 1: 9, 5: 45, 10: 85, 20: 165, 30: 240, 50: 385, 100: 735 },
  },
  {
    id: 'powder-mit-95', batch: 'MIT-P-95',
    name: '95% pure Mitragynine powder',
    sub: 'Highest purity',
    cat: 'mit', strength: 'powder', tone: 't5',
    price: 2.7, count: 'Sold by weight · from 0.5 g',
    mg: 'By weight', purity: '95% pure', form: 'Loose powder',
    rating: 0, reviews: 0,
    blurb: 'Mitragynine powder at 95% purity with 99% total alkaloid content. Lab report available on request. Not a beginner product — an accurate analytical balance is required to work with it.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
    // Ladder keyed in TENTHS of a gram — see `unit`. 5 is 0.5 g, 100 is 10 g.
    unit: { label: 'g', per: 10 },
    packPrices: { 5: 13.5, 10: 24, 20: 46, 30: 67, 50: 103, 100: 195 },
  },
  {
    id: 'powder-mit-fullspectrum-43', batch: 'MIT-P-FS43',
    name: '43% pure Mitragynine "Full Spectrum" powder',
    sub: 'Full spectrum',
    cat: 'mit', strength: 'powder', tone: 't5',
    price: 1.35, count: 'Sold by weight · from 0.5 g',
    mg: 'By weight', purity: '43.5% pure', form: 'Loose powder',
    rating: 0, reviews: 0,
    blurb: 'Mitragynine powder at 43.5% purity with 85.9% total alkaloid content, blended from three separate batches. Lab reports available on request.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
    // Ladder keyed in TENTHS of a gram — see `unit`. 5 is 0.5 g, 100 is 10 g.
    unit: { label: 'g', per: 10 },
    packPrices: { 5: 6.75, 10: 12, 20: 23, 30: 33.5, 50: 51.5, 100: 97.5, 200: 190, 500: 420 },
  },
  {
    id: 'powder-sr17018-99', batch: 'SR-P-99',
    name: '99% Pure SR17018 Powder',
    sub: 'Different compound',
    cat: 'sr17018', strength: 'powder', tone: 't5',
    price: 9.6, count: 'Sold by weight · from 0.5 g',
    mg: 'By weight', purity: '99% pure', form: 'Loose powder',
    rating: 0, reviews: 0,
    blurb: 'SR17018 powder at 99% purity. SR17018 is a distinct compound from 7-hydroxymitragynine and from mitragynine, and is not a 7OH product.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
    // Ladder keyed in TENTHS of a gram — see `unit`. 5 is 0.5 g, 100 is 10 g.
    unit: { label: 'g', per: 10 },
    packPrices: { 5: 48, 10: 93, 20: 180, 30: 260, 50: 420, 100: 780 },
  },
  {
    id: 'lemon-mit-100', img: '/products/lemon-mit-100.webp', batch: 'MIT-2501-LM',
    name: '100 mg Mitragynine Tablet - Lemon',
    sub: 'Mitragynine reference',
    cat: 'mit', strength: 'pure', tone: 't4',
    price: 2.4, compareAt: 3.5, count: 'Single tablet · 100 mg mitragynine',
    mg: '100 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.7, reviews: 16,
    badge: 'On sale',
    blurb: 'A 100 mg mitragynine extract reference tablet in a Lemon profile. Lab-tested for consistent mitragynine content in comparative studies.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
];

export const FAQ = [
  {
    q: 'Is 7OH legal in Canada?',
    a: "7-hydroxymitragynine is not listed as a controlled substance under Canada's Controlled Drugs and Substances Act (CDSA), so it is not illegal to purchase or possess for research purposes. It is not approved for human consumption. Provincial laws vary and can change, so confirm the rules where you are.",
  },
  {
    q: 'What are these products for?',
    a: 'They are research-grade reference materials for analytical and laboratory use only. They are not food, drugs, or supplements, and are not intended for human consumption.',
  },
  {
    q: "What does 'lab tested' mean here?",
    a: 'It means the 7OH, MGM-15 and mitragynine powders are tested by an independent lab for alkaloid content and purity before any tablet is pressed. The tablets are then made from that material to our own formulation and specifications, at a local facility in British Columbia. The pressed tablets are not separately tested. Nothing is repackaged from an unknown source.',
  },
  {
    q: 'What strengths and formats do you offer?',
    a: 'Calibrated 15, 30, and 50 mg 7OH tablets in several profiles, plus a 100 mg Mitragynine tablet and a full-spectrum 7OH/Mitragynine tablet.',
  },
  {
    q: 'Where do you ship from?',
    a: 'All orders are processed and shipped domestically from British Columbia, within Canada, for fast and dependable delivery without border fees or USD exchange.',
  },
  {
    q: 'How should material be stored?',
    a: "Keep sealed, cool, dark, and away from moisture, labelled with batch and date. Follow your lab's standard handling and safety procedures.",
  },
];

export const EDU = {
  dosing: [
    { range: 'PPE',   label: 'Always',      note: "Handle with gloves and eye protection in a ventilated space, following your lab's standard operating procedures." },
    { range: 'Store', label: 'Cool & dark',  note: 'Keep sealed and away from light and moisture. Label with batch number and date for traceability.' },
    { range: 'Measure', label: 'By mass',    note: 'Use a calibrated analytical balance. Never estimate research-grade material by eye.' },
    { range: 'Not for', label: 'Consumption', note: 'All materials are for analytical and laboratory use only, never for human or animal use.' },
  ],
  rules: [
    { t: 'Research use only',           d: 'Our 7OH is supplied for controlled laboratory environments and analytical study. It is not a supplement, food, or drug, and is not for human consumption.' },
    { t: 'Higher purity, cleaner results', d: "Higher-purity material leads to more predictable, reproducible results. Match the grade to your protocol's requirements." },
    { t: 'Follow institutional protocols', d: "Quantities and procedures depend on your study design. Always follow your institution's safety and handling guidelines." },
    { t: 'Use protective equipment',    d: "Standard PPE, proper ventilation, and your lab's health and safety procedures apply when handling any research chemical." },
    { t: 'Know the legal status',       d: "7OH is not listed under Canada's Controlled Drugs and Substances Act, but laws vary by province and change over time. Confirm the rules where you are." },
    { t: 'Effects remain under study',  d: "7OH's full range of effects is still being investigated. Findings are relevant only in controlled research, not as evidence of safety for consumption." },
  ],
  alkaloids: [
    // 🔴 MGM-15 and SR17018 are listed SEPARATELY, not folded in beside 7OH
    // (Kyle, 2026-09-06: "needs 80mg 7oh added as well as 30mg MGM, could add
    // 50mg SR17018 in there as well"). They are different compounds, and this
    // is the page whose job is telling people what is what — the same care
    // redirects.ts takes in refusing to send the `50mg-sr17018-tablet-orange`
    // slug to /product/orange-50 on the strength of the word "orange".
    { name: '7-hydroxymitragynine', pct: 'up to 80 mg', role: 'The primary research compound. Calibrated 15, 30, 50 and 80 mg reference tablets.' },
    { name: 'MGM-15',               pct: '30 mg',       role: 'A higher-concentration material than the 7OH tablets, offered as a 30 mg reference tablet.' },
    { name: 'SR17018',              pct: '50 mg',       role: 'A distinct compound from both 7OH and mitragynine — not a 7OH product. A 50 mg reference tablet, and a 99% powder.' },
    { name: 'Mitragynine',          pct: '100 mg',      role: 'Offered as a 100 mg reference tablet, plus a full-spectrum tablet alongside 7OH, for comparative work.' },
    { name: 'Tested before pressing', pct: '100%',   role: 'The powders are third-party lab-tested for purity and alkaloid content before a tablet is made from them.' },
  ],
  // `id` is what the COA button routes on — see coaSourceFor(). A row without
  // one still renders and falls back to requesting the certificate by email.
  coa: [
    { id: 'spearmint-80',      batch: '80mg-SM', product: '80 mg 7OH Tablet - Spearmint',      mit: '80 mg', metals: 'Pass', micro: 'Pass' },
    { id: 'orange-50',         batch: '50mg-OR', product: '50 mg 7OH Tablet - Orange',         mit: '50 mg', metals: 'Pass', micro: 'Pass' },
    { id: 'blue-razz-30',      batch: '30mg-BR', product: '30 mg 7OH Tablet - Blue Raspberry', mit: '30 mg', metals: 'Pass', micro: 'Pass' },
    { id: 'berry-cherry-15',   batch: '15mg-BC', product: '15 mg 7OH Tablet - Berry Cherry',   mit: '15 mg', metals: 'Pass', micro: 'Pass' },
    { id: 'cherry-30',         batch: 'MGM30',   product: '30 mg MGM-15 Tablet - Cherry',      mit: '30 mg', metals: 'Pass', micro: 'Pass' },
    { id: 'sr17018-orange-50', batch: 'SR50',    product: '50 mg SR17018 Tablet - Orange',     mit: '50 mg', metals: 'Pass', micro: 'Pass' },
    { id: 'lemon-mit-100',     batch: 'MIT100',  product: '100 mg Mitragynine Tablet - Lemon', mit: '100 mg', metals: 'Pass', micro: 'Pass' },
    // Two certificates each — 7OH and mitragynine. Listed so the two-button
    // case is on a real page rather than only in a test.
    { id: 'fullspectrum-mint-15', batch: 'FS15-MT', product: '15 mg 7OH / 40 mg MIT "Full Spectrum" - Mint', mit: '15 mg + 40 mg', metals: 'Pass', micro: 'Pass' },
  ],
};

// 🔴 THE FALLBACK ONLY. Top Picks is chosen per product in /admin now
// (`products.featured`, 2026_09_product_featured.sql); this list is what the
// home page uses when that column does not exist yet, so an unmigrated
// database still renders a sensible row instead of an empty one.
//
// Kept in step with the seed in that migration. It also has to hold only ACTIVE
// products: the home page filters the catalogue by these ids, so a retired one
// is silently dropped and the row renders three cards in a four-column grid —
// a missing product that reads as a layout fault. `orange-50` was here while
// switched off. Guarded by shopFilters.test.ts against RETIRED_PRODUCT_IDS.
//
// 🔑 THE TWO 50 mg TABLETS HAVE NOW SWAPPED PLACES TWICE, and that is the whole
// pattern in one line. `2026_09_product_featured.sql` put `fruit-punch-50` here
// *because* `orange-50` was switched off; on 2026-10-13 the cron found
// fruit-punch off and orange back on, so it is orange again. Neither swap was
// a merchandising decision — both are the catalogue moving underneath a list
// that lives in code, which is the same force behind `RETIRED_PRODUCT_IDS`.
// ⚠️ So do not read this slot as a preference. It holds whichever 50 mg tablet
// is on sale, and the test is what notices when that stops being true.
// ⚠️ `lemon-mit-100` swapped for `cherry-30` 2026-11-25 when the lemon tablet
// was found switched off — the fourth slot is the one mitragynine/MGM product
// line on sale, not a merchandising preference.
export const FEATURED_IDS = ['berry-cherry-15', 'blue-razz-30', 'cherry-30', 'orange-50'];

/**
 * How many products Top Picks shows.
 *
 * Capped rather than unlimited: the row is four across, and an admin who ticks
 * a dozen products would turn the home page's most valuable space into a second
 * copy of the shop — reintroducing exactly the scrolling that was just cut out
 * of that page. The admin checkbox states the cap, so ticking a fifth is not a
 * silent no-op.
 */
export const FEATURED_LIMIT = 4;

/**
 * Which products Top Picks should show, given whatever catalogue we have.
 *
 * Pure and shared so the home page and its tests agree — and so the
 * undefined/false distinction above is decided in exactly one place rather than
 * being re-derived at the call site, which is how the `unit` column came to be
 * written by a migration and silently dropped on the way out.
 */
export function featuredProducts(catalog: Product[]): Product[] {
  const columnExists = catalog.some(p => p.featured !== undefined);
  const picked = columnExists
    ? catalog.filter(p => p.featured)
    : catalog.filter(p => FEATURED_IDS.includes(p.id));
  return picked.slice(0, FEATURED_LIMIT);
}

// ── Which powder's certificate covers which product ──────────────────
//
// Kyle, 2026-09-06: "All COA's for 7oh tabs can link to the COA images for the
// 81% powder. SR17018 tablet can link to COA posted for that powder etc."
//
// 🔴 This is the same fact the testing correction rests on: the lab work is
// done on the POWDER, before pressing, so a tablet's certificate is its input
// powder's certificate. Wiring the links this way is not a convenience — it is
// what makes the COA button honest. See the note at the top of src/app/page.tsx.
//
// ⚠️ MAPPED BY ID, DELIBERATELY, NOT BY CATEGORY. A rule like "every `tab7oh`
// product uses the 7OH powder" would silently swallow a future product added
// to that category from a different source, and this table decides which
// certificate a customer is shown. A product that is missing here keeps the
// existing "request the COA by email" behaviour, which is correct rather than
// broken — better than pointing at a certificate that does not describe it.
//
// ⚠️ The full-spectrum tablets are the loose end. They carry mitragynine
// alongside 7OH, so the 7OH powder's certificate covers only part of what is
// in them. They are mapped because they are 7OH tablets and Kyle named those,
// but if a mitragynine COA is posted they should probably link to both.
export const COA_SOURCE: Record<string, string[]> = {
  // Plain 7OH tablets — the 81% isolate.
  'berry-cherry-15': ['powder-7oh-81'],
  'grape-15': ['powder-7oh-81'],
  'mojito-15': ['powder-7oh-81'],
  'blue-razz-30': ['powder-7oh-81'],
  'strawberry-lime-30': ['powder-7oh-81'],
  'lime-30': ['powder-7oh-81'],
  'ice-berry-30': ['powder-7oh-81'],
  'mixed-berry-30': ['powder-7oh-81'],
  'orange-50': ['powder-7oh-81'],
  'fruit-punch-50': ['powder-7oh-81'],
  'wild-berry-50': ['powder-7oh-81'],
  'spearmint-80': ['powder-7oh-81'],

  // 🔴 The full-spectrum tablets carry TWO materials, so they show two
  // certificates (owner, 2026-09-06: "show both"). One certificate on a tablet
  // containing two compounds covers half of what is in it, which is a subtler
  // version of the same problem as claiming the tablet itself was tested —
  // technically a real document, and not the whole answer.
  'fullspectrum-mint-15': ['powder-7oh-81', 'powder-mit-95'],
  'fullspectrum-lemonade-15': ['powder-7oh-81', 'powder-mit-95'],

  // Different compounds, their own powders. Never cross-linked: sending an
  // SR17018 tablet to a 7OH certificate is the confusion redirects.ts refuses
  // to make when it declines to send the `50mg-sr17018-tablet-orange` slug to
  // /product/orange-50 on the strength of the word "orange".
  'sr17018-orange-50': ['powder-sr17018-99'],
  'lemon-mit-100': ['powder-mit-95'],

  // ⚠️ NOT MAPPED, deliberately: `cherry-30`, the 30 mg MGM-15 tablet. There is
  // no MGM powder in the catalogue, so there is no product carrying its
  // certificate. It keeps the request-by-email fallback, which is honest —
  // pointing it at a 7OH or mitragynine COA would not be.
};

/**
 * The products whose certificates cover `id`, in the order they should be
 * shown. Empty when there are none.
 *
 * Filters out a product pointing at itself — a certificate link back to the
 * page it is already on is a loop, and reads as a broken button.
 */
export function coaSourcesFor(id: string): string[] {
  return (COA_SOURCE[id] ?? []).filter(src => src && src !== id);
}

/** The first source, for callers that can only show one. */
export function coaSourceFor(id: string): string | undefined {
  return coaSourcesFor(id)[0];
}

// ── Multi-pack pricing ───────────────────────────────────────────────
// Bulk-discount tiers applied to tablet products, shown as clickable blocks
// (no dropdowns). Server-authoritative: the order total is recomputed from
// packPrice() when the order is created, so customers can never be charged a
// client-forged amount.
export interface PackTier {
  qty: number;
  label: string;
  off: number;
  /**
   * Marked unavailable in /admin. The tier is still RETURNED rather than
   * filtered out, so the picker can grey it in place: a size that silently
   * disappears reads as the store never having sold it, and a returning
   * customer looking for the 30-pack they always buy concludes it was
   * discontinued. Greyed, it says "temporarily gone" — which is what it means.
   */
  soldOut?: boolean;
}

/** Pack quantity → price in dollars. Keys are stringified integers. */
export type PackPrices = Record<string, number>;

// ── Percentage sales ─────────────────────────────────────────────────
// "A way of applying a percentage discount to any product easily, so if I just
// want to put something on 15% sale I can punch that in and it would
// automatically change all the pack prices without anyone having to apply a
// discount code" — the owner, via the client, 2026-09-06.

/**
 * 🔴 The most a sale may take off, and it is a safety limit rather than a
 * preference.
 *
 * 100 means free: the order goes through at $0, stock is reserved, a label is
 * bought and the parcel ships for nothing. It is also exactly what a slipped
 * decimal point or a pasted "100" produces, and unlike a wrong price it does
 * not look wrong on the page — a $0.00 tile reads as a rendering bug, so
 * nobody reports it as a price. 90% is past any real sale and still leaves the
 * arithmetic visibly wrong if it was a mistake.
 */
export const MAX_SALE_PCT = 90;

/**
 * Read a sale percentage off a product, or 0.
 *
 * The value comes from a database column edited in /admin, so it is treated
 * like the ladder: anything that is not a finite number inside the allowed
 * range is dropped rather than trusted, and dropping it means "no sale", which
 * charges full price. A bad value can therefore never undercharge.
 */
export function salePercentFor(p: { salePercent?: number | null }): number {
  const pct = Number(p?.salePercent);
  if (!Number.isFinite(pct) || pct <= 0) return 0;
  return Math.min(pct, MAX_SALE_PCT);
}

/** Take a sale off an amount, to the cent. `pct` is a percentage, not a ratio. */
export function applySale(amount: number, pct: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (!(pct > 0)) return Math.round(amount * 100) / 100;
  const off = Math.min(pct, MAX_SALE_PCT);
  return Math.round(amount * (1 - off / 100) * 100) / 100;
}

/**
 * The single-unit price after any sale — what a card or a heading shows.
 *
 * ⚠️ Order history deliberately does NOT use this. `/account` and the order
 * detail page render `product.price` raw, so a parcel bought last month is not
 * restated at today's sale price. That reading is already approximate (it
 * ignores the pack ladder too) but it is approximate in the honest direction;
 * repricing a past order to a sale the customer never had would not be.
 */
export function unitPrice(p: Pick<Product, 'price' | 'salePercent'>): number {
  return applySale(Number(p.price), salePercentFor(p));
}

/**
 * The struck-through "was" for a single unit, or undefined when there is none.
 *
 * A product can carry both a `compareAt` and a sale — a $3.50 tablet already
 * marked down to $3.00, then put on 15%. The higher of the two is the truthful
 * "was": $3.50 is a price this store really did advertise, and it is the one
 * the customer would have paid before either markdown.
 */
export function unitCompareAt(p: Pick<Product, 'price' | 'compareAt' | 'salePercent'>): number | undefined {
  const now = unitPrice(p);
  const candidates = [Number(p.compareAt), Number(p.price)].filter(n => Number.isFinite(n) && n > now);
  if (!candidates.length) return undefined;
  return Math.max(...candidates);
}

/**
 * Validate a sale percentage typed into /admin. Returns an error message, or
 * null when the value is usable. Blank is valid and means "no sale".
 *
 * 🔴 It does NOT use parseFloat, for the reason `validateLoyaltySettings`
 * doesn't: `parseFloat('1.5x')` is 1.5 — it reads a leading number and silently
 * discards the rest. That is how `2%` got into `loyalty_earn_rate` and had the
 * store paying a 100% return with nothing on screen saying so.
 *
 * The regex is a second guard rather than the same one twice, and mutation
 * testing is what showed which job each does. `Number()` below already rejects
 * trailing junk, so the regex earns its place on the numeric literals
 * JavaScript honours and a person never means: `Number('0x10')` is 16 and
 * `Number('1e1')` is 10 — both finite, both inside the cap, both a real sale
 * from a value nobody typed.
 */
export function validateSalePercent(raw: string): string | null {
  const s = String(raw ?? '').trim().replace(/%$/, '').trim();
  if (s === '') return null;
  if (!/^\d*\.?\d+$/.test(s)) return 'Sale must be a number, like 15 or 12.5.';
  const pct = Number(s);
  if (!Number.isFinite(pct)) return 'Sale must be a number, like 15 or 12.5.';
  if (pct < 0) return 'A sale cannot be negative.';
  if (pct > MAX_SALE_PCT) return `A sale cannot be more than ${MAX_SALE_PCT}% — that would give the product away.`;
  if (Math.round(pct * 10) !== pct * 10) return 'Use at most one decimal place, like 12.5.';
  return null;
}

/** The stored value for a typed sale percentage. 0 for blank or unusable. */
export function parseSalePercent(raw: string): number {
  if (validateSalePercent(raw)) return 0;
  const s = String(raw ?? '').trim().replace(/%$/, '').trim();
  return s === '' ? 0 : Number(s);
}

// The pack sizes offered when a product has no ladder of its own. Quantities
// match the old site's dropdown so a returning customer finds the size they
// used to buy.
//
// `off` is 0 on every tier and stays that way. Real bulk pricing is NOT a
// percentage: the Wix catalogue export has six different discount ladders
// across the tablet range — the $6 30 mg tablets take 25% off at 100 while the
// $3 15 mg tablets take 16.67% at 100 and 25% only at 200 — so no single table
// can express it. Prices are per product, in `packPrices`. This list is the
// fallback shape for a product that has none.
export const PACK_TIERS: PackTier[] = [
  { qty: 1,   label: 'Single',   off: 0 },
  { qty: 3,   label: '3-pack',   off: 0 },
  { qty: 5,   label: '5-pack',   off: 0 },
  { qty: 10,  label: '10-pack',  off: 0 },
  { qty: 20,  label: '20-pack',  off: 0 },
  { qty: 30,  label: '30-pack',  off: 0 },
  { qty: 50,  label: '50-pack',  off: 0 },
  { qty: 100, label: '100-pack', off: 0 },
  { qty: 200, label: '200-pack', off: 0 },
];

/**
 * A price ladder, cleaned.
 *
 * The ladder arrives from the database and is editable in /admin, so it is
 * attacker-adjacent in exactly the way `price` is — except that a bad entry here
 * is worse, because a discount is *supposed* to be less than qty x price and
 * there is no upper bound to sanity-check against. So anything that is not a
 * finite number above zero, under a whole-number quantity of at least 1, is
 * dropped rather than trusted. A dropped entry falls through to qty x price,
 * which cannot undercharge.
 */
export function cleanPackPrices(raw: unknown): PackPrices | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: PackPrices = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const qty = Number(k);
    const price = Number(v);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) continue;
    if (!Number.isFinite(price) || price <= 0) continue;
    out[String(qty)] = Math.round(price * 100) / 100;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Which products offer packs. */
export function productSupportsPacks(p: Product): boolean {
  // A ladder is the strongest signal there is — it exists only because the
  // product is sold in packs. Category is the fallback for products that have
  // no ladder yet. This is why lemon-mit-100 offers packs despite being `mit`:
  // the old site sold it 1-200 and the ladder says so.
  if (cleanPackPrices(p.packPrices)) return true;
  return p.cat === 'tab7oh';
}

/**
 * The pack sizes to offer for a product, in ascending order.
 *
 * Driven by the product's own ladder when it has one, so a product with no
 * 200-pack does not advertise one. Falls back to PACK_TIERS.
 */
/**
 * The smallest quantity this product is actually sold in.
 *
 * 🔴 Not always 1. A powder's ladder starts at 5 (0.5 g) or 1 (0.1 g) depending
 * on whether it has a sample size, so defaulting a picker to 1 would select a
 * size that is not offered — `packPrice()` would fall through to `qty x price`
 * and quote an amount no tier button matches. Every caller that needs a starting
 * quantity should use this rather than assuming 1.
 */
export function smallestPackFor(p: Product): number {
  const tiers = packTiersFor(p);
  // 🔴 The smallest SELLABLE size, not the smallest size. Preselecting a tier
  // the owner has marked sold out puts the product page in a state where Add to
  // cart is disabled the moment it loads, for a product that is perfectly
  // buyable one tile along — which reads as the product being gone.
  const open = tiers.find(t => !t.soldOut);
  if (open) return open.qty;
  // Everything is sold out. Fall back to the first tier so the picker still has
  // a selection to render; `productAvailable()` is what disables Add to cart,
  // and returning a quantity the product does not sell would be worse.
  return tiers.length ? tiers[0].qty : 1;
}

/**
 * Is `qty` a size this product offers AND can be bought right now?
 *
 * 🔴 **The question a picker has to ask after the catalogue lands**, and the
 * one nothing asked until 2026-11-09. `/product/[id]` seeds its catalogue with
 * the bundled `PRODUCTS` and corrects it from `/api/products`, so for a product
 * added through /admin the FIRST render resolves `products.find(id)` to
 * undefined and falls through to `products[0]` — a tablet. A pack state seeded
 * from that tablet is `1`, and on a powder `1` renders as **0.1 g**: a size the
 * product does not sell, at `qty x price` because the ladder has no row for it.
 * Reported live on `MGM-15-powder` (*".5g of this keeps coming up as .1g in the
 * cart"*), whose ladder is 0.5 g and 1 g and which had shipped real orders at
 * "0.1 g".
 *
 * 🔑 **It asks whether the SELECTION is still valid, never whether the product
 * changed.** Re-seeding on identity would throw away a size the customer had
 * just picked every time the catalogue refreshed; this only moves a selection
 * the product cannot honour. Sold-out counts as not offered for the same reason
 * `smallestPackFor` skips those: a picker opening on a tier whose Add to cart
 * is disabled reads as the product being gone.
 */
export function packOffered(p: Product, qty: number): boolean {
  return packTiersFor(p).some(t => t.qty === qty && !t.soldOut);
}

export function packTiersFor(p: Product): PackTier[] {
  const ladder = cleanPackPrices(p.packPrices);
  const qtys = ladder
    ? Object.keys(ladder).map(Number).sort((a, b) => a - b)
    : PACK_TIERS.map(t => t.qty);
  return qtys.map(qty => ({
    qty,
    label: ladder ? packTierLabel(qty, p.unit) : (PACK_TIERS.find(t => t.qty === qty)?.label ?? packTierLabel(qty, p.unit)),
    off: 0,
    soldOut: packSoldOut(p, qty),
  }));
}

/**
 * Can a customer buy this product at all right now?
 *
 * 🔴 One definition, read by the product page AND `ProductCard`. It was the
 * same expression written out twice — `p.stock === undefined || p.stock === null
 * || p.stock > 0` in both files — which is the shape that produced the
 * `trackingUrl()` bug this codebase already paid for: the grid and the product
 * page disagreeing about whether something is for sale, with nothing to catch
 * it. Adding the sold-out-packs half to one copy and not the other would have
 * done exactly that.
 *
 * Two ways to be unavailable and they are checked in this order:
 *   1. tracked inventory has run out (`stock` at 0);
 *   2. every pack size the product sells is marked sold out.
 *
 * A product not sold in packs is judged on the single unit, since that is the
 * only thing it sells — otherwise marking `1` sold out would do nothing.
 */
export function productAvailable(p: Product): boolean {
  if (p.stock !== undefined && p.stock !== null && Number(p.stock) <= 0) return false;
  if (!productSupportsPacks(p)) return !packSoldOut(p, 1);
  return !allPacksSoldOut(p, packTiersFor(p).map(t => t.qty));
}

/**
 * Total price (to the cent) for one pack of `tierQty` units of `p`.
 *
 * Order of preference:
 *   1. the product's own ladder — the real Wix price for that pack size;
 *   2. `tierQty x p.price`, full price for the quantity asked for.
 *
 * An unknown quantity is charged at full price, NOT at the single-unit tier.
 * This used to fall back to `PACK_TIERS[0]` and price by *that tier's* qty,
 * which meant any pack size not in the list was billed as one unit while
 * `unitsFor()` still reserved and shipped `qty x pack`. `pack` is only bounded
 * by the order schema (1-1000), never checked against the tier list, so
 * `{ qty: 1, pack: 999 }` was 999 tablets for the price of one. Server-side
 * pricing doesn't help when it's the multiplier that's unvalidated.
 *
 * Falling back to the quantity requested is safe in both directions: it can
 * never undercharge, and a quantity that isn't an offered tier simply doesn't
 * get a discount.
 *
 * A percentage sale is taken off LAST, on the pack total rather than per unit.
 * Per unit it would round nine times over a 100-pack and drift by up to a
 * nickel from the figure on the tile; on the total it rounds once, so the
 * price shown and the price charged are the same arithmetic.
 */
export function packPrice(p: Pick<Product, 'price' | 'packPrices' | 'salePercent'>, tierQty: number): number {
  return applySale(packListPrice(p, tierQty), salePercentFor(p));
}

/**
 * The pack price BEFORE any sale — the regular ladder.
 *
 * Kept separate and exported because it is the honest "was": the strikethrough
 * on a sale tile is this number, not something typed in beside the sale. It is
 * also what makes the sale reversible — nothing here is ever rewritten.
 */
export function packListPrice(p: Pick<Product, 'price' | 'packPrices'>, tierQty: number): number {
  const qty = Math.max(1, Math.floor(Number(tierQty) || 1));
  const ladder = cleanPackPrices(p.packPrices);
  const listed = ladder?.[String(qty)];
  if (typeof listed === 'number') return listed;
  const base = Number(p.price);
  if (!Number.isFinite(base) || base < 0) return 0;
  return Math.round(base * qty * 100) / 100;
}

/**
 * The struck-through "was" total for a pack, or undefined when there is none.
 *
 * Only ever returned when it is strictly greater than what is being charged —
 * a "was" price at or below the real one is not a saving, and showing it would
 * be a false discount claim.
 */
export function packCompareAt(p: Product, tierQty: number): number | undefined {
  const qty = Math.max(1, Math.floor(Number(tierQty) || 1));
  const ladder = cleanPackPrices(p.packCompareAt);
  const listed = ladder?.[String(qty)]
    ?? (Number.isFinite(Number(p.compareAt)) && p.compareAt ? Math.round(Number(p.compareAt) * qty * 100) / 100 : undefined);
  // A percentage sale makes the regular ladder itself a "was", so a product
  // with no compare-at still gets a strikethrough — which is the whole point of
  // running a sale. Where both exist the higher one wins: a $3.50 tablet marked
  // down to $3.00 and then put on 15% was genuinely $3.50 before either
  // markdown, and that is the number a customer would recognise.
  const candidates = [listed, salePercentFor(p) > 0 ? packListPrice(p, qty) : undefined]
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (!candidates.length) return undefined;
  const was = Math.max(...candidates);
  return was > packPrice(p, qty) ? was : undefined;
}

/** Whole-percent saving against the "was" price, or 0 when there is none. */
export function packSavingPct(p: Product, tierQty: number): number {
  const was = packCompareAt(p, tierQty);
  if (!was) return 0;
  const now = packPrice(p, tierQty);
  return Math.round(((was - now) / was) * 100);
}

export function packTierLabel(tierQty: number, unit?: Product['unit']): string {
  // A product sold by weight labels the amount, not a pack count: 5 tenths of a
  // gram is "0.5 g", never "5-pack". `per` is checked for sanity because this
  // value can come from a database row.
  if (unit && Number.isFinite(unit.per) && unit.per > 0) {
    const amount = tierQty / unit.per;
    // Trim a trailing .0 so 1 g is not "1.0 g", but keep 0.5 and 0.1.
    const shown = Number.isInteger(amount) ? String(amount) : String(Number(amount.toFixed(2)));
    return `${shown} ${unit.label}`;
  }
  return PACK_TIERS.find(t => t.qty === tierQty)?.label
    ?? (tierQty === 1 ? 'Single' : `${tierQty}-pack`);
}

/**
 * Validate a `unit` value arriving from a database row.
 *
 * Returns undefined for anything unusable, which makes the product fall back to
 * pack labelling — "5-pack" is wrong for a powder but it is at least a coherent
 * quantity, where dividing by a missing or zero `per` yields Infinity or NaN on
 * a price picker.
 */
export function cleanUnit(raw: unknown): Product['unit'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const { label, per } = raw as { label?: unknown; per?: unknown };
  const n = Number(per);
  if (typeof label !== 'string' || !label.trim()) return undefined;
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return { label: label.trim(), per: n };
}
