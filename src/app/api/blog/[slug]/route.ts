import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

const STATIC_BODIES: Record<string, string> = {
  'what-is-7oh': `<p>You've probably seen "7OH" on labels and in forum threads, usually wrapped in either hype or fear. The truth is more ordinary, and more useful: <strong>7-hydroxymitragynine is one of the alkaloids that occurs naturally in the kratom leaf</strong> — present in small amounts, and considerably more active than the leaf's primary compound, mitragynine.</p><h2>It's a minor alkaloid by quantity, a major one by effect</h2><p>Raw kratom leaf is mostly mitragynine, with 7-hydroxymitragynine making up a fraction of a percent. But potency and quantity aren't the same thing. A little 7OH goes a long way, which is exactly why concentrated tablets deserve more respect — not less — than a scoop of powder.</p><blockquote>The more potent the format, the smaller your starting step should be. Potency is a reason to slow down, never to speed up.</blockquote><h2>Why we standardize and test every batch</h2><p>Because 7OH is so active, small variations matter. That's the entire reason we produce in a controlled facility and put each batch through an independent lab: so the number on the label is the number in the tablet. When you can see the alkaloid content, you can make a real decision instead of a hopeful guess.</p><ul><li><strong>Known content</strong> — every batch is quantified before it ships.</li><li><strong>No spiking</strong> — we don't lace products with mystery additives.</li><li><strong>Matched paperwork</strong> — the COA you read is the batch you receive.</li></ul><h2>What this means for how you use it</h2><p>If you're coming from raw leaf, do not assume your usual amount translates. Start at the lowest available step, wait a full 45 minutes, and judge from there. Keep rest days. Don't combine it with alcohol or other sedatives.</p><div class="callout"><strong>Not medical advice.</strong> This article is general information, not a recommendation. 7OH products are sold for laboratory and research use and aren't approved to treat any condition.</div>`,
};

const STATIC_POSTS = [
  { id: 'what-is-7oh', title: 'What is 7-hydroxymitragynine, really?', cat: 'Science', read: '6 min', date: 'May 2026', tone: 't1', excerpt: 'The alkaloid behind the name 7OHYEA — what it is, how it differs from raw leaf, and why potency demands more care, not less.', featured: true },
  { id: 'start-low', title: "Start low, go slow: a beginner's first week", cat: 'Responsible use', read: '5 min', date: 'May 2026', tone: 't4', excerpt: 'A practical, no-hype walkthrough of finding your floor before your ceiling.' },
  { id: 'read-coa', title: 'How to actually read a certificate of analysis', cat: 'Transparency', read: '4 min', date: 'Apr 2026', tone: 't3', excerpt: 'Alkaloid percentages, heavy-metal limits, microbial screens — decoded line by line.' },
  { id: 'kratom-sleep', title: '7OH, rest, and recovery: what people report', cat: 'Wellness', read: '5 min', date: 'Apr 2026', tone: 't5', excerpt: 'Why some reach for a low evening dose — and the honest limits of what we can claim.' },
  { id: 'tolerance', title: 'Tolerance and rest days, explained', cat: 'Responsible use', read: '4 min', date: 'Mar 2026', tone: 't6', excerpt: 'How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.' },
  { id: 'storage', title: 'Storing botanicals so they actually last', cat: 'Practical', read: '3 min', date: 'Mar 2026', tone: 't2', excerpt: "Light, heat, and humidity are the enemies of alkaloid content. Here's the simple fix." },
];

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const sb = createServiceClient();
    const { data } = await sb
      .from('blog_posts')
      .select('*')
      .eq('id', slug)
      .eq('published', true)
      .single();
    if (data) {
      return NextResponse.json({
        post: {
          id: data.id, title: data.title, cat: data.cat,
          read: data.read_time, date: data.date_label, tone: data.tone,
          excerpt: data.excerpt, featured: data.featured,
          body: data.body || '',
        },
        source: 'db',
      });
    }
  } catch {}

  const staticPost = STATIC_POSTS.find(p => p.id === slug);
  if (staticPost) {
    return NextResponse.json({
      post: { ...staticPost, body: STATIC_BODIES[slug] || '<p>This article is coming soon.</p>' },
      source: 'static',
    });
  }
  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}
