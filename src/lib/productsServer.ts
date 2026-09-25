// Server-only product data access — the admin panel's Products tab manages
// the `products` table in Supabase, and this is what makes that the real
// source of truth everywhere else (checkout, the shop, order emails, the
// sitemap, all of it) instead of the static list below just sitting there
// disconnected from what an admin actually edits.
//
// Falls back to the static PRODUCTS array only if the DB is unreachable or
// genuinely empty, so a Supabase hiccup can't take the whole storefront down.
import { createServiceClient } from './supabase';
import { cleanPackPrices, cleanUnit, salePercentFor } from './products';
import { cleanSoldOutPacks } from './packStock';
import { PRODUCTS as STATIC_PRODUCTS } from './products';
import { rowsOrFallback } from './dbFallback';
import type { Product } from './products';

/**
 * One mapping from a `products` row, exported so the reports route can read the
 * catalogue **including retired SKUs** without writing a second, drifting copy.
 * `getProducts()` filters to `active = true`, which would hide a product that
 * sold during the range and has since been switched off — and three columns in
 * here (`unit`, `sale_percent`, `sold_out_packs`) have each been silently
 * dropped by a hand-written mapping before.
 */
export function dbToProduct(r: Record<string, unknown>): Product {
  return {
    id:        r.id as string,
    name:      r.name as string,
    sub:       (r.sub as string) || '',
    cat:       r.cat as Product['cat'],
    strength:  r.strength as Product['strength'],
    tone:      (r.tone as string) || 't1',
    price:     Number(r.price),
    compareAt: r.compare_at ? Number(r.compare_at) : undefined,
    count:     (r.count as string) || '',
    mg:        (r.mg as string) || '',
    purity:    (r.purity as string) || 'Lab-tested',
    form:      (r.form as string) || 'Pressed tablet',
    rating:    Number(r.rating) || 4.8,
    reviews:   Number(r.reviews) || 0,
    badge:     r.badge as string | undefined,
    blurb:     (r.blurb as string) || '',
    use:       (r.use_note as string) || 'Analytical & research use only',
    serving:   (r.serving as string) || 'Not for human consumption',
    img:       r.img as string | undefined,
    gallery:   (r.gallery as string[] | null) || undefined,
    // Cleaned here as well as in packPrice: a bad ladder should never travel
    // any further than the row it came from.
    packPrices:   cleanPackPrices(r.pack_prices),
    packCompareAt: cleanPackPrices(r.pack_compare_at),
    // 🔴 Without this the powders render as "5-pack" instead of "0.5 g", but
    // ONLY when served from the database — the static fallback carries `unit`
    // inline, so every test passed and the bug would have appeared in
    // production alone. Validated here rather than trusted: `per` comes from a
    // jsonb column, and packTierLabel divides by it.
    unit:      cleanUnit(r.unit),
    // 🔴 This is what a sale IS — there is no rewritten ladder to fall back on,
    // so a column dropped here means every sale on the store silently stops
    // applying and every customer is charged full price with the tile still
    // saying 15% off. Same shape as `unit`, which was written by a migration
    // and never read back: the static fallback carries it inline, so nothing
    // in the test suite would have noticed.
    salePercent: salePercentFor({ salePercent: Number(r.sale_percent) }),
    // 🔴 Third column in this mapping whose absence would be silent, after
    // `unit` and `sale_percent`. Dropped here, every pack size the owner has
    // taken off sale goes straight back on sale — the tile renders normally,
    // the order prices normally, and the only way to find out is a customer
    // buying something there is none of. The static fallback carries this
    // inline like the other two, so no test would notice either.
    soldOutPacks: cleanSoldOutPacks(r.sold_out_packs),
    // 🔴 undefined when the column does not exist, NOT false — see the note on
    // Product.featured. `r.featured === undefined` is what tells the home page
    // to fall back to FEATURED_IDS rather than render an empty Top Picks. A
    // `Boolean(r.featured)` here would erase that distinction and empty the row
    // on every database that has not run 2026_09_product_featured.sql.
    // This mapping is also where the `unit` column was silently dropped, which
    // every test passed through because the static fallback carries it inline.
    featured:  r.featured === undefined || r.featured === null ? undefined : Boolean(r.featured),
    batch:     (r.batch as string) || '',
    stock:     r.stock !== undefined && r.stock !== null ? Number(r.stock) : undefined,
  };
}

export async function getProducts(): Promise<Product[]> {
  try {
    const sb = createServiceClient();
    const { data, error } = await sb
      .from('products')
      .select('*')
      .eq('active', true)
      .order('sort_order');
    // An empty catalogue is an answer, not a failure — see dbFallback.ts. This
    // used to fall back on `!data?.length`, so deleting every product in /admin
    // left the seventeen built-in ones on the storefront with no way to remove
    // them. An outage still falls back, which is what keeps checkout working.
    return rowsOrFallback(data?.map(dbToProduct), error, STATIC_PRODUCTS);
  } catch {
    return STATIC_PRODUCTS;
  }
}

export async function getProductById(id: string): Promise<Product | undefined> {
  const products = await getProducts();
  return products.find(p => p.id === id);
}
