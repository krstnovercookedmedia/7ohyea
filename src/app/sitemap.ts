import { MetadataRoute } from 'next';
import { createServiceClient } from '@/lib/supabase';
import { PRODUCTS } from '@/lib/products';
import { CITY_SLUGS } from '@/lib/cities';

const BASE = 'https://7ohyea.com';

const STATIC_BLOG_SLUGS = [
  'what-is-7oh', 'start-low', 'read-coa', 'kratom-sleep', 'tolerance', 'storage',
];

export const revalidate = 3600; // regenerate every hour

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticPages: MetadataRoute.Sitemap = [
    { url: BASE, priority: 1.0, changeFrequency: 'weekly' as const, lastModified: now },
    { url: `${BASE}/shop`, priority: 0.9, changeFrequency: 'weekly' as const, lastModified: now },
    { url: `${BASE}/about`, priority: 0.7, changeFrequency: 'monthly' as const, lastModified: now },
    { url: `${BASE}/learn`, priority: 0.8, changeFrequency: 'monthly' as const, lastModified: now },
    { url: `${BASE}/blog`, priority: 0.8, changeFrequency: 'weekly' as const, lastModified: now },
    { url: `${BASE}/contact`, priority: 0.6, changeFrequency: 'yearly' as const, lastModified: now },
    { url: `${BASE}/shipping`, priority: 0.5, changeFrequency: 'monthly' as const, lastModified: now },
    { url: `${BASE}/terms`, priority: 0.4, changeFrequency: 'yearly' as const, lastModified: now },
    { url: `${BASE}/privacy`, priority: 0.4, changeFrequency: 'yearly' as const, lastModified: now },
    { url: `${BASE}/wholesale`, priority: 0.6, changeFrequency: 'monthly' as const, lastModified: now },
    { url: `${BASE}/partner`, priority: 0.5, changeFrequency: 'monthly' as const, lastModified: now },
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
    if (data?.length) {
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
    if (data?.length) {
      blogSlugs = data.map(p => p.id);
      blogDates = Object.fromEntries(data.map(p => [p.id, new Date(p.updated_at)]));
    }
  } catch {}

  const blogPages: MetadataRoute.Sitemap = blogSlugs.map(slug => ({
    url: `${BASE}/blog/${slug}`,
    priority: 0.7,
    changeFrequency: 'monthly' as const,
    lastModified: blogDates[slug] ?? new Date(),
  }));

  const cityPages: MetadataRoute.Sitemap = CITY_SLUGS.map(slug => ({
    url: `${BASE}/cities/${slug}`,
    priority: 0.85,
    changeFrequency: 'monthly' as const,
    lastModified: now,
  }));

  return [...staticPages, ...productPages, ...blogPages, ...cityPages];
}
