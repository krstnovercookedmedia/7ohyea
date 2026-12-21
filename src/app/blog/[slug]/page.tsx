import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import NewsletterInline from '@/components/NewsletterInline';
import { blogImage } from '@/lib/blogImages';
import { getPost, getPublishedPosts } from '@/lib/blogPost';
import { categoriesAreUseful } from '@/lib/blogCats';
import { absoluteUrl, absoluteImageUrl } from '@/lib/seo';
import { ORG_ID, breadcrumbSchema } from '@/lib/siteSchema';

// A SERVER component, deliberately.
//
// This page used to hold the article in `useState` and fetch it from
// `/api/blog/[slug]` in an effect, so the server sent a skeleton and the words
// arrived only after JavaScript ran. That is the exact failure the age-gate work
// fixed for the storefront — HTML with a title and nothing else — reappearing on
// the 39 imported articles, whose entire value is search traffic. Nothing here
// needs a browser: the only interactive part was two hover handlers on the
// "Keep reading" cards, which the .card-hover class already does in CSS.
//
// force-dynamic because the posts are rows the owner edits in /admin; statically
// generated, an edit would not appear until the next deploy.
export const dynamic = 'force-dynamic';

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);

  // A deleted or unpublished post 404s rather than falling back to a hardcoded
  // copy. The old page kept six articles' bodies inline and served them for any
  // matching slug, which is how posts removed in /admin stayed on the site.
  if (!post) return notFound();

  const all = await getPublishedPosts();
  const more = all.filter(p => p.id !== post.id).slice(0, 3);
  // Judged against the WHOLE blog, not against `more` — otherwise three
  // same-category neighbours would hide a badge the index is showing. All 39
  // imported articles are "General", so the badge names nothing; it returns on
  // its own once a post is given a real category. See blogCats.ts.
  const showCats = categoriesAreUseful(all);

  const body = post.body
    || '<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>';

  // Article structured data. Worth having on 39 imported posts: it is what lets
  // a result carry the headline and image rather than a bare link.
  //
  // No datePublished — `created_at` is the import time, not when the piece was
  // written, and dating 39 articles to the same afternoon would be a claim we
  // know to be false. Google treats a missing date as unknown; a wrong one it
  // takes at face value.
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt,
    image: absoluteImageUrl(blogImage(post.id, post.img)),
    mainEntityOfPage: { '@type': 'WebPage', '@id': absoluteUrl(`/blog/${post.id}`) },
    // The store writes these, so the author is the organisation itself
    // (Dec 21 audit). Same @id as the sitewide graph, so it is one entity.
    author: { '@type': 'Organization', '@id': ORG_ID, name: '7OHYEA', url: absoluteUrl('/') },
    publisher: { '@type': 'Organization', '@id': ORG_ID, name: '7OHYEA', url: absoluteUrl('/') },
    ...(post.updatedAt ? { dateModified: post.updatedAt } : {}),
  };

  return (
    <div className="rise">
      <script type="application/ld+json" suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <script type="application/ld+json" suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Blog', path: '/blog' },
          { name: post.title, path: `/blog/${post.id}` },
        ])) }} />

      <article className="wrap" style={{ maxWidth: 760, padding: '32px 32px 0' }}>
        <Link href="/blog" style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 24, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          ← All articles
        </Link>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 18, marginTop: 16 }}>
          {showCats && <span className="tag tag-lab">{post.cat}</span>}
          <span className="mono" style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>{post.date} · {post.read} read</span>
        </div>
        <h1 className="display" style={{ fontSize: 'clamp(30px,3.6vw,44px)', lineHeight: 1.08, marginBottom: 18 }}>{post.title}</h1>
        <p style={{ fontSize: 19, lineHeight: 1.55, color: 'var(--ink-2)', marginBottom: 28 }}>{post.excerpt}</p>
      </article>

      <div className="wrap" style={{ maxWidth: 760, padding: '0 32px' }}>
        {/* Decorative — the headline and excerpt above carry the meaning. priority
            because it is the largest element above the fold on an article. */}
        <div style={{ position: 'relative', aspectRatio: '16/9', borderRadius: 'var(--r-lg)', overflow: 'hidden', marginBottom: 36 }}>
          <Image src={blogImage(post.id, post.img)} alt={post.title} fill priority sizes="(max-width: 800px) 100vw, 760px" style={{ objectFit: 'cover' }} />
        </div>
      </div>

      <div
        className="wrap article-body"
        style={{ maxWidth: 680, padding: '0 32px' }}
        dangerouslySetInnerHTML={{ __html: body }}
      />

      {/* Signup at the END of the article, at the article's own width: the
          reader who got this far is the one worth asking, and it sits outside
          .article-body so that stylesheet's p/h2 rules cannot restyle it. A
          client island inside a server page — the page itself stays a server
          component (see blogSeo.test.ts). */}
      <div className="wrap" style={{ maxWidth: 680, padding: '36px 32px 0' }}>
        <div className="nl-inline-card">
          <NewsletterInline placement="blog" />
        </div>
      </div>

      {/* More articles — hidden when this is the only one. A "Keep reading"
          heading over an empty row is worse than no heading. */}
      {more.length > 0 && (
      <section className="wrap" style={{ padding: '60px 32px 0' }}>
        <h2 className="display" style={{ fontSize: 24, marginBottom: 22 }}>Keep reading</h2>
        <div className="grid-blog-posts">
          {more.map(p => (
            <Link key={p.id} href={`/blog/${p.id}`} style={{ textDecoration: 'none' }}>
              {/* .card-hover rather than onMouseEnter/onMouseLeave: the handlers
                  were the only thing making this page a client component, and
                  they did in JavaScript what one CSS rule already does. */}
              <article className="card card-hover" style={{ overflow: 'hidden', cursor: 'pointer' }}>
                <div style={{ position: 'relative', aspectRatio: '3/2', overflow: 'hidden' }}>
                  <Image src={blogImage(p.id, p.img)} alt={p.title} fill sizes="(max-width: 700px) 100vw, 33vw" style={{ objectFit: 'cover' }} />
                </div>
                <div style={{ padding: '18px 18px 20px' }}>
                  {showCats && <span className="tag tag-lab" style={{ marginBottom: 10, display: 'inline-flex' }}>{p.cat}</span>}
                  <h3 style={{ fontSize: 16.5, lineHeight: 1.18, marginTop: 8 }}>{p.title}</h3>
                </div>
              </article>
            </Link>
          ))}
        </div>
      </section>
      )}
    </div>
  );
}
