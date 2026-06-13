import { MetadataRoute } from 'next';

const BASE = 'https://7ohyea.com';

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPages = [
    { url: BASE, priority: 1.0, changeFrequency: 'weekly' as const },
    { url: `${BASE}/shop`, priority: 0.9, changeFrequency: 'weekly' as const },
    { url: `${BASE}/about`, priority: 0.7, changeFrequency: 'monthly' as const },
    { url: `${BASE}/learn`, priority: 0.8, changeFrequency: 'monthly' as const },
    { url: `${BASE}/blog`, priority: 0.8, changeFrequency: 'weekly' as const },
    { url: `${BASE}/contact`, priority: 0.6, changeFrequency: 'yearly' as const },
    { url: `${BASE}/shipping`, priority: 0.5, changeFrequency: 'monthly' as const },
    { url: `${BASE}/terms`, priority: 0.4, changeFrequency: 'yearly' as const },
    { url: `${BASE}/privacy`, priority: 0.4, changeFrequency: 'yearly' as const },
    { url: `${BASE}/wholesale`, priority: 0.6, changeFrequency: 'monthly' as const },
    { url: `${BASE}/partner`, priority: 0.5, changeFrequency: 'monthly' as const },
  ];

  const products = [
    'berry-cherry-15', 'grape-15', 'blue-razz-30', 'strawberry-lime-30', 'lime-30',
    'orange-50', 'fruit-punch-50', 'lemon-mit-100', 'mit-fullspectrum-43', 'mit-95',
    'powder-7oh-77', 'powder-7oh-83', 'powder-7oh-93',
  ].map(id => ({
    url: `${BASE}/product/${id}`,
    priority: 0.85,
    changeFrequency: 'monthly' as const,
  }));

  const blogPosts = [
    'what-is-7oh', 'start-low', 'read-coa', 'kratom-sleep', 'tolerance', 'storage',
  ].map(slug => ({
    url: `${BASE}/blog/${slug}`,
    priority: 0.7,
    changeFrequency: 'monthly' as const,
  }));

  return [...staticPages, ...products, ...blogPosts].map(p => ({
    ...p,
    lastModified: new Date(),
  }));
}
