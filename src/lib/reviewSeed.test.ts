import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 🔴 The first HTML of a product page and of /reviews must carry the reviews
// (2026-12-21). Both pages are client components that loaded reviews in an
// effect, so the server HTML said "No reviews yet. Be the first." on every
// product — beside JSON-LD giving the real rating — and /reviews said
// "Loading…". The product page's related rail also started from the bundled
// PRODUCTS, linking retired products (mojito-15, fullspectrum-mint-15…) that
// only redirect. The layouts now read all of it on the server and seed it.
//
// These read source, like the rest of this repo's page guards. Comments are
// stripped first so the prose describing the bug is not read as the bug.

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const productLayout = () => noComments(read('src/app/product/[id]/layout.tsx'));
const productPage = () => noComments(read('src/app/product/[id]/page.tsx'));
const reviewsLayout = () => noComments(read('src/app/reviews/layout.tsx'));
const reviewsPage = () => noComments(read('src/app/reviews/page.tsx'));
const route = () => noComments(read('src/app/api/reviews/route.ts'));
const server = () => noComments(read('src/lib/reviewsServer.ts'));

describe('product page: reviews in the first HTML', () => {
  it('the layout reads the review list and hands it to the page', () => {
    const src = productLayout();
    expect(src).toMatch(/readProductReviews\(p\.id\)\.catch\(\(\)\s*=>\s*null\)/);
    expect(src).toMatch(/<ProductSeedProvider[^>]*\breviews=\{reviewList\}/);
  });

  it('a failed list read can never take the page down', () => {
    // `.catch(() => null)` is what makes a reviews outage cost the seed and
    // nothing else; without it the layout throws and the product 500s.
    expect(productLayout()).not.toMatch(/await readProductReviews\(/);
  });

  it('the page starts from the seed, not from null', () => {
    const src = productPage();
    expect(src).toMatch(/const reviewsSeed = useReviewsSeed\(\)/);
    expect(src).toMatch(/useState<ReviewsData \| null>\(reviewsSeed\)/);
    expect(src).not.toMatch(/useState<ReviewsData \| null>\(null\)/);
  });

  it('the aggregate behind the JSON-LD still comes from getReviewAggregate', () => {
    // The standing rule (productSchema.test.ts): never derive the published
    // rating from anything else. The list is read BESIDE it, not instead.
    expect(productLayout()).toMatch(/getReviewAggregate\(p\.id\)/);
  });
});

describe('product page: no retired products in the first HTML', () => {
  it('the layout reads the live catalogue and hands it to the page', () => {
    const src = productLayout();
    expect(src).toMatch(/const catalog = await getProducts\(\)/);
    expect(src).toMatch(/<ProductSeedProvider[^>]*\bcatalog=\{catalog\}/);
  });

  it('the page seeds its catalogue from the live one before the bundled list', () => {
    const src = productPage();
    expect(src).toMatch(/const catalogSeed = useCatalogSeed\(\)/);
    // The live catalogue must be the FIRST choice in the initialiser; the
    // bundled PRODUCTS is only the fallback for a failed server read.
    expect(src).toMatch(/useState<Product\[\]>\(\(\)\s*=>\s*catalogSeed \? catalogSeed/);
  });
});

describe('/reviews: reviews in the first HTML', () => {
  it('the layout reads every approved review and seeds the page', () => {
    const src = reviewsLayout();
    expect(src).toMatch(/readAllApprovedReviews\(\)/);
    expect(src).toMatch(/<ReviewsSeedProvider[^>]*\brows=\{rows\}/);
  });

  it('is dynamic, so a review approved in /admin shows without a deploy', () => {
    // Supabase's client is not a Next-instrumented fetch: without this the
    // seed would be frozen at build time.
    expect(reviewsLayout()).toMatch(/export const dynamic = 'force-dynamic'/);
  });

  it('the page starts from the seed, not from null', () => {
    const src = reviewsPage();
    expect(src).toMatch(/useState<Row\[\] \| null>\(seed\.rows\)/);
    expect(src).not.toMatch(/useState<Row\[\] \| null>\(null\)/);
  });
});

describe('one review query, shared by the API and the seeds', () => {
  it('/api/reviews answers from the same readers the layouts use', () => {
    const src = route();
    expect(src).toMatch(/readProductReviews\(productId\)/);
    expect(src).toMatch(/readAllApprovedReviews\(\)/);
    // A second copy of the query in the route is how the page and its refresh
    // would come to disagree about which reviews a product has.
    expect(src).not.toMatch(/\.from\('reviews'\)\s*\.select\(EXT\)/);
    expect(src).not.toMatch(/const ALL = /);
  });

  it('only approved reviews ever reach a page', () => {
    const src = server();
    const product = src.slice(src.indexOf('export async function readProductReviews'), src.indexOf('export async function readAllApprovedReviews'));
    const all = src.slice(src.indexOf('export async function readAllApprovedReviews'));
    // Both selects in the product reader (extended and base fallback) filter.
    expect(product.match(/\.eq\('approved', true\)/g)?.length).toBe(2);
    expect(all).toMatch(/\.eq\('approved', true\)/);
  });

  it('a failed /reviews read is null, never an empty list', () => {
    // `[]` would render "no reviews" on a store with 200 of them; null keeps
    // the page's old load-on-mount behaviour.
    const all = server().slice(server().indexOf('export async function readAllApprovedReviews'));
    expect(all).toMatch(/if \(r\.error\) return null;/);
    expect(all).toMatch(/catch\s*\{\s*return null;/);
    expect(all).not.toMatch(/return \[\];/);
  });

  it('the shared types stay import-free, because client pages read them', () => {
    expect(read('src/lib/reviewTypes.ts')).not.toMatch(/^import /m);
  });
});
