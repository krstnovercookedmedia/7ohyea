'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import ErrorBoundary from '@/components/ErrorBoundary';
import AnimateIn from '@/components/AnimateIn';
import { SkeletonBlogCard } from '@/components/Skeleton';
import Image from 'next/image';
import { blogImage } from '@/lib/blogImages';
import { blogCategories, ALL_CATS } from '@/lib/blogCats';
import { sortPosts, BLOG_SORTS, type BlogSort } from '@/lib/blogSort';

type Post = { id: string; title: string; cat: string; read: string; date: string; tone: string; excerpt: string; featured?: boolean; img?: string };

const STATIC_POSTS: Post[] = [
  { id: 'what-is-7oh', title: 'What is 7-hydroxymitragynine, really?', cat: 'Science', read: '6 min', date: 'May 2026', tone: 't1', excerpt: 'The alkaloid behind the name 7OHYEA: what it is, how it differs from raw leaf, and why potency demands more care, not less.', featured: true },
  { id: 'start-low', title: "Start low, go slow: a beginner's first week", cat: 'Responsible use', read: '5 min', date: 'May 2026', tone: 't4', excerpt: 'A practical, no-hype walkthrough of finding your floor before your ceiling.' },
  { id: 'read-coa', title: 'How to actually read a certificate of analysis', cat: 'Transparency', read: '4 min', date: 'Apr 2026', tone: 't3', excerpt: 'Alkaloid percentages, heavy-metal limits, microbial screens, decoded line by line.' },
  { id: 'kratom-sleep', title: '7OH, rest, and recovery: what people report', cat: 'Wellness', read: '5 min', date: 'Apr 2026', tone: 't5', excerpt: 'Why some reach for a low evening dose, and the honest limits of what we can claim.' },
  { id: 'tolerance', title: 'Tolerance and rest days, explained', cat: 'Responsible use', read: '4 min', date: 'Mar 2026', tone: 't6', excerpt: 'How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.' },
  { id: 'storage', title: 'Storing botanicals so they actually last', cat: 'Practical', read: '3 min', date: 'Mar 2026', tone: 't2', excerpt: "Light, heat, and humidity are the enemies of alkaloid content. Here's the simple fix." },
];


export default function BlogPage() {
  const [cat, setCat] = useState(ALL_CATS);
  const [sort, setSort] = useState<BlogSort>('featured');
  // Starts empty, not with STATIC_POSTS. Seeding the built-in six here meant a
  // deleted post kept rendering — the length guard below then threw an empty
  // response away, so /blog showed six articles that no longer existed and no
  // edit in /admin could remove them. The API already substitutes the shipped
  // copies when the database is unreachable, so this component can just believe
  // what it is told.
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [nlEmail, setNlEmail] = useState('');
  const [nlDone, setNlDone] = useState(false);
  const [nlLoading, setNlLoading] = useState(false);

  useEffect(() => {
    fetch('/api/blog')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => setPosts(d.posts ?? []))
      // Kept apart from "no posts": a network blip must not tell the reader the
      // blog is empty.
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const subscribeNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlEmail.trim()) return;
    setNlLoading(true);
    try {
      await fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: nlEmail }) });
    } catch {}
    setNlDone(true);
    setNlLoading(false);
  };

  const feat = posts.find(p => p.featured) ?? posts[0];
  // Derived from the posts, not hardcoded — see src/lib/blogCats.ts. A category
  // the admin invents gets a chip; one nobody uses doesn't.
  const cats = blogCategories(posts);
  // The chips are re-derived when the real posts land, so a selection made
  // against the placeholder list can stop existing. Falling back to All beats
  // showing an empty grid with no lit chip to explain it.
  const active = cats.includes(cat) ? cat : ALL_CATS;
  // Sorted after filtering, so the count beside the control describes what is
  // on screen. 'featured' is the untouched sort_order the admin set, and stays
  // the default — adding this control must not silently rearrange a page
  // somebody curated by hand.
  const rest = sortPosts(
    posts.filter(p => !p.featured && (active === ALL_CATS || p.cat === active)),
    sort,
  );

  return (
    <div className="rise">
      {/* Hero */}
      <section style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <AnimateIn>
            <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--forest)' }}>Blog</span>
          </AnimateIn>
          <AnimateIn delay={1}>
            <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
              Notes on the leaf, and using it well.
            </h1>
          </AnimateIn>
          <AnimateIn delay={2}>
            <p style={{ fontSize: 17, lineHeight: 1.6, color: 'var(--ink-3)', maxWidth: 560, marginTop: 16 }}>
              Plain-spoken writing about kratom and 7OH: the science, the responsible-use practices, and the transparency the category usually skips.
            </p>
          </AnimateIn>
        </div>
      </section>

      {/* Featured — absent while loading and when there are no posts at all.
          `feat` is undefined in both cases and reading feat.id threw, which in
          a client component takes the whole page down, not just this card. */}
      {feat && (
      <section className="wrap" style={{ padding: '48px 32px 0' }}>
        <AnimateIn>
        <Link href={`/blog/${feat.id}`} style={{ textDecoration: 'none' }}>
          <article className="card product-card-hover grid-blog-featured" style={{
            overflow: 'hidden', cursor: 'pointer',
            transition: 'box-shadow .25s, transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.boxShadow = '0 12px 40px var(--amber-glow, rgba(232,129,58,0.18)), 0 4px 12px rgba(0,0,0,0.3)';
            (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.boxShadow = 'none';
            (e.currentTarget as HTMLElement).style.transform = 'none';
          }}
          >
            <div style={{ position: 'relative', minHeight: 320, overflow: 'hidden' }}>
              <Image src={blogImage(feat.id, feat.img)} alt="" fill sizes="(max-width: 900px) 100vw, 50vw" style={{ objectFit: 'cover' }} />
            </div>
            <div style={{ padding: '40px 38px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                <span className="tag tag-lab">{feat.cat}</span>
                <span style={{ fontSize: 12.5, color: 'var(--ink-4)' }} className="mono">{feat.date} · {feat.read}</span>
              </div>
              <h2 className="display" style={{ fontSize: 30, lineHeight: 1.1, marginBottom: 12 }}>{feat.title}</h2>
              <p style={{ fontSize: 15.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 22 }}>{feat.excerpt}</p>
              <span className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>Read article →</span>
            </div>
          </article>
        </Link>
        </AnimateIn>
      </section>
      )}

      {/* Filters + grid. The whole block is dropped when there is nothing to
          filter — a row of category chips above an empty grid reads as a bug. */}
      {(loading || posts.length > 0) && (
      <section className="wrap" style={{ padding: '36px 32px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 26 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {cats.map(c => (
              <button key={c} className={'chip' + (active === c ? ' active' : '')} onClick={() => setCat(c)}>{c}</button>
            ))}
          </div>
          {/* Same shape as the shop's control, so the two pages behave alike. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>
              {rest.length} {rest.length === 1 ? 'post' : 'posts'}
            </span>
            <label htmlFor="blog-sort" className="sr-only">Sort posts</label>
            <select
              id="blog-sort"
              value={sort}
              onChange={e => setSort(e.target.value as BlogSort)}
              style={{
                fontFamily: 'var(--sans)', fontSize: 14, padding: '9px 14px', borderRadius: 99,
                border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', cursor: 'pointer',
              }}
            >
              {BLOG_SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <ErrorBoundary>
        <div className="grid-blog-posts">
          {loading ? Array.from({ length: 5 }).map((_, i) => <SkeletonBlogCard key={i} />) : rest.map(p => (
            <Link key={p.id} href={`/blog/${p.id}`} style={{ textDecoration: 'none' }}>
              <article className="card product-card-hover" style={{
                overflow: 'hidden', cursor: 'pointer', display: 'flex', flexDirection: 'column',
                transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s cubic-bezier(0.16, 1, 0.3, 1)', height: '100%',
              }}
              >
                <div style={{ position: 'relative', aspectRatio: '3/2', overflow: 'hidden' }}>
                  <Image src={blogImage(p.id, p.img)} alt="" fill sizes="(max-width: 700px) 100vw, 33vw" style={{ objectFit: 'cover' }} />
                </div>
                <div style={{ padding: '20px 20px 22px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                    <span className="tag tag-lab">{p.cat}</span>
                    <span style={{ fontSize: 12, color: 'var(--ink-4)' }} className="mono">{p.read}</span>
                  </div>
                  <h3 style={{ fontSize: 18.5, lineHeight: 1.15, marginBottom: 8 }}>{p.title}</h3>
                  <p style={{ fontSize: 13.5, color: 'var(--ink-3)', lineHeight: 1.5, flex: 1 }}>{p.excerpt}</p>
                  <span style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 600, marginTop: 14 }}>Read →</span>
                </div>
              </article>
            </Link>
          ))}
        </div>
        </ErrorBoundary>
      </section>
      )}

      {/* Nothing to show. Two different reasons, and telling them apart matters:
          an empty blog is a state the owner chose in /admin, while a failed
          fetch is a fault the reader can retry. The newsletter card below still
          renders in both cases, so the page is never a dead end. */}
      {!loading && posts.length === 0 && (
        <section className="wrap" style={{ padding: '56px 32px 0' }}>
          <div className="card" style={{ padding: '44px 38px', textAlign: 'center' }}>
            <h2 className="display" style={{ fontSize: 22, marginBottom: 10 }}>
              {failed ? "We couldn't load the articles." : 'No articles yet.'}
            </h2>
            <p style={{ fontSize: 15, color: 'var(--ink-3)', lineHeight: 1.6, maxWidth: 460, margin: '0 auto 22px' }}>
              {failed
                ? 'Something went wrong fetching them. Refresh the page to try again.'
                : 'New writing is on the way. In the meantime, Handling & Purity covers what 7OH is, how to store it, and how to read a batch report.'}
            </p>
            {!failed && (
              <Link href="/learn" className="btn btn-primary btn-sm" style={{ textDecoration: 'none' }}>
                Handling &amp; Purity →
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Newsletter */}
      <section className="wrap" style={{ padding: '56px 32px 0' }}>
        <AnimateIn>
        <div className="card blog-newsletter" style={{ padding: '38px 40px', background: 'var(--forest)', color: 'var(--paper)', border: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 28, flexWrap: 'wrap' }}>
          <div style={{ maxWidth: 440 }}>
            <h3 className="display" style={{ fontSize: 24, marginBottom: 8 }}>Responsible-use notes, occasionally.</h3>
            <p style={{ fontSize: 14.5, color: '#c7ccd4', lineHeight: 1.55 }}>New drops and the occasional well-researched note. No spam.</p>
          </div>
          {nlDone ? (
            <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--sage-soft)' }}>You&apos;re subscribed. Thanks!</p>
          ) : (
            <form onSubmit={subscribeNewsletter} className="blog-newsletter-form" style={{ display: 'flex', gap: 10, flex: 1, minWidth: 280, maxWidth: 420 }}>
              {/* minWidth: 0 is load-bearing. `flex: 1` implies `min-width: auto`,
                  so the input refuses to shrink below its intrinsic width (~20
                  characters) and pushes the Subscribe button past the card's
                  edge — at 360px the button rendered as "Subscrib". The card
                  already has a mobile rule dropping its padding; that wasn't
                  enough on its own. */}
              <input type="email" required value={nlEmail} onChange={e => setNlEmail(e.target.value)} placeholder="you@email.com" style={{ flex: 1, minWidth: 0, padding: '13px 16px', fontFamily: 'var(--sans)', fontSize: 14.5, border: 'none', borderRadius: 'var(--r-pill)', background: 'rgba(255,255,255,.12)', color: 'var(--paper)', outline: 'none' }} />
              <button type="submit" className="btn" style={{ background: 'var(--paper)', color: 'var(--forest)', fontWeight: 700 }} disabled={nlLoading}>{nlLoading ? '…' : 'Subscribe'}</button>
            </form>
          )}
        </div>
        </AnimateIn>
      </section>
    </div>
  );
}
