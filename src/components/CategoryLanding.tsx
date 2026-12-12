import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import { getProducts } from '@/lib/productsServer';
import { categoryCollectionSchema } from '@/lib/siteSchema';
import type { CategoryPage } from '@/lib/categoryPages';

/**
 * A category landing page, rendered on the SERVER so the intro, the product
 * links and the structured data are all in the HTML a crawler receives — the
 * reason these exist at all, since /shop's filters are client state with no
 * URL of their own. See categoryPages.ts.
 */
export interface LandingFaq { q: string; a: string }

export default async function CategoryLanding({ page, intro, faqs }: { page: CategoryPage; intro: React.ReactNode; faqs?: LandingFaq[] }) {
  const all = await getProducts();
  const products = all.filter(p => (page.include ? page.include(p) : page.cats.includes(p.cat)));
  const jsonLd = categoryCollectionSchema(page.slug, page.crumb, products.map(p => ({ id: p.id, name: p.name })));

  return (
    <main className="wrap" style={{ paddingTop: 40, paddingBottom: 80 }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 18 }}>
        <Link href="/">Home</Link> <span aria-hidden="true">›</span>{' '}
        <Link href="/shop">Shop</Link> <span aria-hidden="true">›</span>{' '}
        <span aria-current="page">{page.crumb}</span>
      </nav>
      <h1 className="display" style={{ fontSize: 36, lineHeight: 1.12, marginBottom: 14 }}>{page.h1}</h1>
      <div style={{ maxWidth: 760, fontSize: 16, lineHeight: 1.7, color: 'var(--ink-2)', marginBottom: 32 }}>
        {intro}
      </div>

      {products.length ? (
        <div className="shop-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 22 }}>
          {products.map(p => <ProductCard key={p.id} p={p} href={`/product/${p.id}`} headingLevel="h2" />)}
        </div>
      ) : (
        <p style={{ fontSize: 15.5, color: 'var(--ink-2)' }}>
          Nothing in this range is on sale right now. <Link href="/shop">Browse the full shop</Link>.
        </p>
      )}

      <div style={{ marginTop: 40 }}>
        <Link href="/shop" className="btn btn-ghost">View all products →</Link>
      </div>

      {faqs && faqs.length > 0 && (
        <section style={{ maxWidth: 760, marginTop: 56 }}>
          {/* ⚠️ The FAQPage schema above is built from this SAME array. */}
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
          }) }} />
          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 18 }}>Frequently asked questions</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {faqs.map(f => (
              <section key={f.q}>
                <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 7 }}>{f.q}</h3>
                <p style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--ink-2)', margin: 0 }}>{f.a}</p>
              </section>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
