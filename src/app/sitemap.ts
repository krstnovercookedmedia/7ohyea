import { MetadataRoute } from 'next';
import { isRemovedBlogSlug } from '@/lib/blogRemoved';
import { createServiceClient } from '@/lib/supabase';
import { PRODUCTS } from '@/lib/products';
import { CITY_SLUGS } from '@/lib/cities';
import { isNoindexBlogSlug } from '@/lib/blogNoindex';
import { STATIC_LASTMOD } from '@/lib/sitemapDates';

const BASE = 'https://7ohyea.ca';

const STATIC_BLOG_SLUGS = [
  'what-is-7oh', 'start-low', 'kratom-sleep', 'tolerance', 'storage',
];

// force-dynamic: the product/blog-post queries below go through Supabase's own
// client, not a Next-instrumented fetch, so `revalidate` alone doesn't
// reliably regenerate this — same issue found and confirmed live on
// /api/products. Without this, a new product or post (and every lastModified
// date here) would stay frozen at build time until the next deploy.
export const dynamic = 'force-dynamic';

// Static pages carry a fixed per-page last-modified date — see sitemapDates.ts.

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages: MetadataRoute.Sitemap = [
    { url: BASE, priority: 1.0, changeFrequency: 'weekly' as const, lastModified: STATIC_LASTMOD['/'] },
    { url: `${BASE}/shop`, priority: 0.9, changeFrequency: 'weekly' as const, lastModified: STATIC_LASTMOD['/shop'] },
    // Category landing pages (2026-11-25 sprint) — see categoryPages.ts.
    { url: `${BASE}/7oh-tablets`, priority: 0.85, changeFrequency: 'weekly' as const, lastModified: STATIC_LASTMOD['/7oh-tablets'] },
    { url: `${BASE}/7oh-powder`, priority: 0.85, changeFrequency: 'weekly' as const, lastModified: STATIC_LASTMOD['/7oh-powder'] },
    { url: `${BASE}/mgm-15`, priority: 0.8, changeFrequency: 'weekly' as const, lastModified: STATIC_LASTMOD['/mgm-15'] },
    { url: `${BASE}/sr-17018`, priority: 0.8, changeFrequency: 'weekly' as const, lastModified: STATIC_LASTMOD['/sr-17018'] },
    // "7oh near me" landing page and hub for the city pages (2026-12-08).
    { url: `${BASE}/7oh-near-me`, priority: 0.85, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/7oh-near-me'] },
    // Guides added 2026-12-13 (AI-visibility prompts on format and sourcing).
    { url: `${BASE}/tablets-vs-powder`, priority: 0.7, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/tablets-vs-powder'] },
    { url: `${BASE}/compare-7oh-suppliers`, priority: 0.6, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/compare-7oh-suppliers'] },
    { url: `${BASE}/about`, priority: 0.7, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/about'] },
    { url: `${BASE}/learn`, priority: 0.8, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/learn'] },
    { url: `${BASE}/blog`, priority: 0.8, changeFrequency: 'weekly' as const, lastModified: STATIC_LASTMOD['/blog'] },
    // /legality exists purely to own the "is this legal?" doubt — the
    // first-timer's biggest hesitation and a real search intent — and /reviews
    // is the only page collecting the 53 imported reviews in one place. Both
    // set their own canonical and both were simply missing from this list, so
    // the only route to either was a footer link. Reached by crawling
    // eventually; listed here, on the first pass.
    { url: `${BASE}/legality`, priority: 0.7, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/legality'] },
    { url: `${BASE}/reviews`, priority: 0.6, changeFrequency: 'weekly' as const, lastModified: STATIC_LASTMOD['/reviews'] },
    { url: `${BASE}/contact`, priority: 0.6, changeFrequency: 'yearly' as const, lastModified: STATIC_LASTMOD['/contact'] },
    { url: `${BASE}/shipping`, priority: 0.5, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/shipping'] },
    { url: `${BASE}/terms`, priority: 0.4, changeFrequency: 'yearly' as const, lastModified: STATIC_LASTMOD['/terms'] },
    { url: `${BASE}/privacy`, priority: 0.4, changeFrequency: 'yearly' as const, lastModified: STATIC_LASTMOD['/privacy'] },
    { url: `${BASE}/wholesale`, priority: 0.6, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/wholesale'] },
    { url: `${BASE}/partner`, priority: 0.5, changeFrequency: 'monthly' as const, lastModified: STATIC_LASTMOD['/partner'] },
  ];

  // Fetch active products from DB; fall back to static list
  let productIds: string[] = PRODUCTS.map(p => p.id);
  let productDates: Record<string, Date> = {};
  try {
    const sb = createServiceClient();
    const { data } = await sb
      .from('products')
      .select('id, updated_at')
      .eq('active', true)
      .order('sort_order');
    // `data` rather than `data?.length` — same rule as the blog block below.
    // Listing the seventeen built-in products against an emptied table sends
    // Google to seventeen 404s.
    if (data) {
      productIds = data.map(p => p.id);
      productDates = Object.fromEntries(data.map(p => [p.id, new Date(p.updated_at)]));
    }
  } catch {}

  const productPages: MetadataRoute.Sitemap = productIds.map(id => ({
    url: `${BASE}/product/${id}`,
    priority: 0.85,
    changeFrequency: 'monthly' as const,
    lastModified: productDates[id] ?? new Date(),
  }));

  // Fetch published blog posts from DB; fall back to static slugs
  let blogSlugs: string[] = STATIC_BLOG_SLUGS;
  let blogDates: Record<string, Date> = {};
  try {
    const sb = createServiceClient();
    const { data } = await sb
      .from('blog_posts')
      .select('id, updated_at')
      .eq('published', true)
      .order('sort_order');
    // `data` rather than `data?.length`: an empty table means there are no
    // posts, and listing the built-in six anyway points Google at six 404s.
    if (data) {
      blogSlugs = data.map(p => p.id);
      blogDates = Object.fromEntries(data.map(p => [p.id, new Date(p.updated_at)]));
    }
  } catch {}

  // Noindexed articles stay live but are not listed — a sitemap entry for a
  // page that says `noindex` is a contradiction Search Console reports.
  const blogPages: MetadataRoute.Sitemap = blogSlugs.filter(slug => !isNoindexBlogSlug(slug) && !isRemovedBlogSlug(slug)).map(slug => ({
    url: `${BASE}/blog/${slug}`,
    priority: 0.7,
    changeFrequency: 'monthly' as const,
    lastModified: blogDates[slug] ?? new Date(),
  }));

  const cityPages: MetadataRoute.Sitemap = CITY_SLUGS.map(slug => ({
    url: `${BASE}/cities/${slug}`,
    priority: 0.85,
    changeFrequency: 'monthly' as const,
    lastModified: STATIC_LASTMOD.cities,
  }));

  return [...staticPages, ...productPages, ...blogPages, ...cityPages];
}
