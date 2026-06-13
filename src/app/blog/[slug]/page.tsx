'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

type Post = { id: string; title: string; cat: string; read: string; date: string; tone: string; excerpt: string; featured?: boolean; body?: string };

const STATIC_POSTS: Post[] = [
  { id: 'what-is-7oh', title: 'What is 7-hydroxymitragynine, really?', cat: 'Science', read: '6 min', date: 'May 2026', tone: 't1', excerpt: 'The alkaloid behind the name 7OHYEA — what it is, how it differs from raw leaf, and why potency demands more care, not less.', featured: true },
  { id: 'start-low', title: "Start low, go slow: a beginner's first week", cat: 'Responsible use', read: '5 min', date: 'May 2026', tone: 't4', excerpt: 'A practical, no-hype walkthrough of finding your floor before your ceiling.' },
  { id: 'read-coa', title: 'How to actually read a certificate of analysis', cat: 'Transparency', read: '4 min', date: 'Apr 2026', tone: 't3', excerpt: 'Alkaloid percentages, heavy-metal limits, microbial screens — decoded line by line.' },
  { id: 'kratom-sleep', title: '7OH, rest, and recovery: what people report', cat: 'Wellness', read: '5 min', date: 'Apr 2026', tone: 't5', excerpt: 'Why some reach for a low evening dose — and the honest limits of what we can claim.' },
  { id: 'tolerance', title: 'Tolerance and rest days, explained', cat: 'Responsible use', read: '4 min', date: 'Mar 2026', tone: 't6', excerpt: 'How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.' },
  { id: 'storage', title: 'Storing botanicals so they actually last', cat: 'Practical', read: '3 min', date: 'Mar 2026', tone: 't2', excerpt: "Light, heat, and humidity are the enemies of alkaloid content. Here's the simple fix." },
];

const WHAT_IS_7OH_BODY = `<p>You&apos;ve probably seen &ldquo;7OH&rdquo; on labels and in forum threads, usually wrapped in either hype or fear. The truth is more ordinary, and more useful: <strong>7-hydroxymitragynine is one of the alkaloids that occurs naturally in the kratom leaf</strong> — present in small amounts, and considerably more active than the leaf&apos;s primary compound, mitragynine.</p><h2>It&apos;s a minor alkaloid by quantity, a major one by effect</h2><p>Raw kratom leaf is mostly mitragynine, with 7-hydroxymitragynine making up a fraction of a percent. But potency and quantity aren&apos;t the same thing. A little 7OH goes a long way, which is exactly why concentrated tablets deserve more respect — not less — than a scoop of powder.</p><blockquote>The more potent the format, the smaller your starting step should be. Potency is a reason to slow down, never to speed up.</blockquote><h2>Why we standardize and test every batch</h2><p>Because 7OH is so active, small variations matter. That&apos;s the entire reason we produce in a controlled facility and put each batch through an independent lab: so the number on the label is the number in the tablet. When you can see the alkaloid content, you can make a real decision instead of a hopeful guess.</p><ul><li><strong>Known content</strong> — every batch is quantified before it ships.</li><li><strong>No spiking</strong> — we don&apos;t lace products with mystery additives.</li><li><strong>Matched paperwork</strong> — the COA you read is the batch you receive.</li></ul><h2>What this means for how you use it</h2><p>If you&apos;re coming from raw leaf, do not assume your usual amount translates. Start at the lowest available step, wait a full 45 minutes, and judge from there. Keep rest days. Don&apos;t combine it with alcohol or other sedatives. And if any of this feels like it&apos;s slipping out of your control, that&apos;s a signal worth taking seriously — there&apos;s a support line on our contact page, no judgment attached.</p><div class="callout"><strong>Not medical advice.</strong> This article is general information, not a recommendation. 7OH products are sold for laboratory and research use and aren&apos;t approved to treat any condition. Talk to a healthcare professional about your situation.</div>`;

export default function ArticlePage({ params }: { params: { slug: string } }) {
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/blog/${params.slug}`)
      .then(r => r.json())
      .then(d => {
        setPost(d.post ?? null);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [params.slug]);

  if (loading) {
    return (
      <div className="rise wrap" style={{ padding: '80px 32px', textAlign: 'center', color: 'var(--ink-3)' }}>
        Loading…
      </div>
    );
  }

  if (!post) return notFound();

  const body = post.body || (post.id === 'what-is-7oh' ? WHAT_IS_7OH_BODY : '<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>');
  const more = STATIC_POSTS.filter(p => p.id !== post.id).slice(0, 3);

  return (
    <div className="rise">
      <article className="wrap" style={{ maxWidth: 760, padding: '32px 32px 0' }}>
        <Link href="/blog" style={{ fontSize: 13.5, color: 'var(--ink-3)', marginBottom: 24, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          ← All articles
        </Link>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 18, marginTop: 16 }}>
          <span className="tag tag-lab">{post.cat}</span>
          <span className="mono" style={{ fontSize: 12.5, color: 'var(--ink-4)' }}>{post.date} · {post.read} read</span>
        </div>
        <h1 className="display" style={{ fontSize: 'clamp(30px,3.6vw,44px)', lineHeight: 1.08, marginBottom: 18 }}>{post.title}</h1>
        <p style={{ fontSize: 19, lineHeight: 1.55, color: 'var(--ink-2)', marginBottom: 28 }}>{post.excerpt}</p>
      </article>

      <div className="wrap" style={{ maxWidth: 760, padding: '0 32px' }}>
        <div className={`ph ${post.tone}`} style={{ aspectRatio: '16/9', borderRadius: 'var(--r-lg)', marginBottom: 36 }}>
          <div className="ph-mark"><span>7ohyea</span></div>
          <span className="ph-label">article hero</span>
        </div>
      </div>

      <div
        className="wrap article-body"
        style={{ maxWidth: 680, padding: '0 32px' }}
        dangerouslySetInnerHTML={{ __html: body }}
      />

      {/* More articles */}
      <section className="wrap" style={{ padding: '60px 32px 0' }}>
        <h2 className="display" style={{ fontSize: 24, marginBottom: 22 }}>Keep reading</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 22 }}>
          {more.map(p => (
            <Link key={p.id} href={`/blog/${p.id}`} style={{ textDecoration: 'none' }}>
              <article className="card" style={{ overflow: 'hidden', cursor: 'pointer', transition: 'box-shadow .25s' }}
                onMouseEnter={e => ((e.currentTarget as HTMLElement).style.boxShadow = 'var(--sh-2)')}
                onMouseLeave={e => ((e.currentTarget as HTMLElement).style.boxShadow = 'none')}
              >
                <div className={`ph ${p.tone}`} style={{ aspectRatio: '3/2', borderRadius: 0 }}>
                  <div className="ph-mark"><span>7ohyea</span></div>
                </div>
                <div style={{ padding: '18px 18px 20px' }}>
                  <span className="tag tag-lab" style={{ marginBottom: 10, display: 'inline-flex' }}>{p.cat}</span>
                  <h3 style={{ fontSize: 16.5, lineHeight: 1.18, marginTop: 8 }}>{p.title}</h3>
                </div>
              </article>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
