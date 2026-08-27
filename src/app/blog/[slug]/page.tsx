'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ErrorBoundary from '@/components/ErrorBoundary';
import { SkeletonArticle } from '@/components/Skeleton';
import Image from 'next/image';
import { blogImage } from '@/lib/blogImages';

type Post = { id: string; title: string; cat: string; read: string; date: string; tone: string; excerpt: string; featured?: boolean; body?: string; img?: string };

const STATIC_POSTS: Post[] = [
  { id: 'what-is-7oh', title: 'What is 7-hydroxymitragynine, really?', cat: 'Science', read: '6 min', date: 'May 2026', tone: 't1', excerpt: 'The alkaloid behind the name 7OHYEA: what it is, how it differs from raw leaf, and why potency demands more care, not less.', featured: true },
  { id: 'start-low', title: "Start low, go slow: a beginner's first week", cat: 'Responsible use', read: '5 min', date: 'May 2026', tone: 't4', excerpt: 'A practical, no-hype walkthrough of finding your floor before your ceiling.' },
  { id: 'read-coa', title: 'How to actually read a certificate of analysis', cat: 'Transparency', read: '4 min', date: 'Apr 2026', tone: 't3', excerpt: 'Alkaloid percentages, heavy-metal limits, microbial screens, decoded line by line.' },
  { id: 'kratom-sleep', title: '7OH, rest, and recovery: what people report', cat: 'Wellness', read: '5 min', date: 'Apr 2026', tone: 't5', excerpt: 'Why some reach for a low evening dose, and the honest limits of what we can claim.' },
  { id: 'tolerance', title: 'Tolerance and rest days, explained', cat: 'Responsible use', read: '4 min', date: 'Mar 2026', tone: 't6', excerpt: 'How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.' },
  { id: 'storage', title: 'Storing botanicals so they actually last', cat: 'Practical', read: '3 min', date: 'Mar 2026', tone: 't2', excerpt: "Light, heat, and humidity are the enemies of alkaloid content. Here's the simple fix." },
];

const ARTICLE_BODIES: Record<string, string> = {
  'what-is-7oh': `<p>You've probably seen "7OH" on labels and in forum threads, usually wrapped in either hype or fear. The truth is more ordinary, and more useful: <strong>7-hydroxymitragynine is one of the alkaloids that occurs naturally in the kratom leaf</strong>, present in small amounts, and considerably more active than the leaf's primary compound, mitragynine.</p><h2>It's a minor alkaloid by quantity, a major one by effect</h2><p>Raw kratom leaf is mostly mitragynine, with 7-hydroxymitragynine making up a fraction of a percent. But potency and quantity aren't the same thing. A little 7OH goes a long way, which is exactly why concentrated tablets deserve more respect, not less, than a scoop of powder.</p><blockquote>The more potent the format, the smaller your starting step should be. Potency is a reason to slow down, never to speed up.</blockquote><h2>Why we standardize and test every batch</h2><p>Because 7OH is so active, small variations matter. That's the entire reason we produce in a controlled facility and put each batch through an independent lab: so the number on the label is the number in the tablet. When you can see the alkaloid content, you can make a real decision instead of a hopeful guess.</p><ul><li><strong>Known content</strong>: every batch is quantified before it ships.</li><li><strong>No spiking</strong>: we don't lace products with mystery additives.</li><li><strong>Matched paperwork</strong>: the COA you read is the batch you receive.</li></ul><h2>What this means for how you use it</h2><p>If you're coming from raw leaf, do not assume your usual amount translates. Start at the lowest available step, wait a full 45 minutes, and judge from there. Keep rest days. Don't combine it with alcohol or other sedatives. And if any of this feels like it's slipping out of your control, that's a signal worth taking seriously. There's a support line on our contact page, no judgment attached.</p><div class="callout"><strong>Not medical advice.</strong> This article is general information, not a recommendation. 7OH products are sold for laboratory and research use and aren't approved to treat any condition. Talk to a healthcare professional about your situation.</div>`,

  'start-low': `<p>If you're new to 7-hydroxymitragynine, the most important thing we can tell you isn't about the compound itself. It's about your approach. 7OH is a potent alkaloid, and the difference between a useful research experience and an uncomfortable one often comes down to dose discipline in week one.</p><div class="callout"><strong>Research use only.</strong> 7OHYEA tablets are intended for laboratory and research purposes only. They are not for human consumption. The information below is provided for harm reduction and research context.</div><h2>What "Start Low, Go Slow" Actually Means</h2><p>It means resisting the urge to find your ceiling before you've found your floor. Your floor is the lowest amount that produces any noticeable effect. You can't find it by jumping straight to a mid-range dose. You'll overshoot it and lose the data point entirely.</p><p>Potent compounds punish impatience. Starting low gives you:</p><ul><li>A personal baseline before any tolerance develops</li><li>A clear sense of how your system responds at minimal amounts</li><li>Room to titrate upward with real information, not guesswork</li></ul><h2>A Suggested First-Week Framework</h2><p><strong>Day 1:</strong> Begin at the lowest possible dose. Wait a full 45 minutes before evaluating effects. Do not re-dose. Record what you notice, or don't notice.</p><p><strong>Days 2–3:</strong> Rest. Give your receptors a reset. Note any lingering observations.</p><p><strong>Day 4:</strong> If Day 1 produced no meaningful response, you may consider a modest step up. Same rules apply: 45-minute wait, no stacking, document everything.</p><p><strong>Days 5–7:</strong> Continue alternating observation days with rest days. You're building a personal dataset, not racing toward an effect.</p><h2>What to Watch For</h2><p>Pay attention to duration, not just intensity. Some people notice effects that are subtle but long-lasting. Others feel a sharp onset that fades quickly. Neither is better or worse, but knowing your pattern is useful research data.</p><blockquote>If you feel nauseous, dizzy, or overly sedated at any point, that's your signal that less, not more, is the right direction.</blockquote><h2>What to Avoid Entirely</h2><p>Do not combine 7OH with alcohol, benzodiazepines, opioids, or any other CNS depressants. The interaction risk is real and the ceiling on that combination is unpredictable. This isn't a precautionary disclaimer added for legal reasons. It's the most important safety note on this page.</p><h2>Why Patience Pays Off</h2><p>Researchers who establish a low, disciplined baseline before escalating consistently report more consistent results and fewer unwanted experiences. The first week sets the tone for everything that follows. Slow down now, and the data you collect will actually mean something.</p>`,

  'read-coa': `<p>A Certificate of Analysis (COA) is the document that separates a credible supplier from a guessing game. It's a third-party lab report confirming what's in the product, what's not in it, and whether it meets safety thresholds. If a company can't produce one, that tells you something important.</p><div class="callout"><strong>Research use only.</strong> 7OHYEA tablets are intended for laboratory and research purposes only. They are not for human consumption. COAs are provided for research transparency and verification purposes.</div><h2>The Three Sections That Matter</h2><p><strong>1. Potency / Alkaloid Profile</strong></p><p>This section tells you how much of each active alkaloid is present, usually expressed as a percentage by weight or in milligrams per gram. For 7-hydroxymitragynine products, you're looking for a clearly stated 7OH concentration alongside any co-occurring alkaloids like mitragynine.</p><p>Red flags: vague ranges instead of specific numbers, missing alkaloid breakdowns, or concentrations that seem implausibly high without explanation.</p><p><strong>2. Heavy Metals Panel</strong></p><p>Botanical products absorb metals from soil. A proper COA tests for lead, arsenic, cadmium, and mercury at minimum. Acceptable limits are typically set by USP or California Prop 65 standards, and the COA should reference which standard was applied.</p><ul><li><strong>Lead:</strong> Below 0.5 mcg/serving (USP guideline)</li><li><strong>Arsenic:</strong> Below 1.5 mcg/serving</li><li><strong>Cadmium:</strong> Below 0.5 mcg/serving</li><li><strong>Mercury:</strong> Below 1.5 mcg/serving</li></ul><p>If a COA lists heavy metals as "not detected" without detection limits noted, ask for the methodology. "Not detected" is meaningless without knowing the instrument's sensitivity.</p><p><strong>3. Microbial Screening</strong></p><p>This section tests for harmful bacteria, mould, and yeast. Look for results on total aerobic count, total yeast and mould count, E. coli, Salmonella, and Staph aureus. Each should show a Pass result against the applicable standard.</p><h2>Third-Party vs In-House Testing</h2><p>A COA is only as trustworthy as the lab that produced it. In-house testing, where a company tests its own products, has an obvious conflict of interest. Third-party labs have no financial stake in the outcome. At 7OHYEA, all COAs are produced by accredited independent laboratories. The lab name, accreditation number, and analyst signature should all be present on any legitimate COA.</p><h2>Matching the COA to Your Batch</h2><p>Every package should carry a batch or lot number. The COA should reference that same number. If the numbers don't match, the document may have been produced for a different production run. Always verify before assuming the COA applies to what's in your hand.</p><blockquote>A COA isn't a marketing document. It's a verification tool. Read it like one.</blockquote>`,

  'kratom-sleep': `<p>Sleep research is complicated. Anecdotal reports from communities of 7-hydroxymitragynine users are even more complicated. They're uncontrolled, self-reported, and impossible to verify. With that caveat clearly on the table, there is a consistent pattern in what users describe when they talk about evening use at low doses: a sense of physical ease that makes winding down feel more accessible.</p><div class="callout"><strong>Research use only.</strong> 7OHYEA tablets are intended for laboratory and research purposes only and are not for human consumption. Nothing in this article constitutes medical advice. If you have concerns about sleep or recovery, consult a qualified healthcare provider.</div><h2>What Users Anecdotally Report</h2><p>In forums and user communities, low evening doses of 7OH are frequently described in terms of muscle relaxation, reduced mental chatter, and a general easing of physical tension. People recovering from physically demanding activity seem to mention this pattern more often than others.</p><p>These reports are not clinical evidence. They are observations from individuals using a compound in an uncontrolled setting. We are not claiming 7OH treats, prevents, or improves sleep or recovery. We're noting that people talk about it in these terms, and that's a meaningful distinction.</p><h2>Low Doses vs High Doses: A Noted Difference</h2><p>Kratom alkaloids, including 7OH, are generally described as dose-dependent in their character. Higher doses are more commonly associated with sedation and heaviness. Lower doses are more often described as gently relaxing without the grogginess that can interfere with sleep quality.</p><blockquote>The dose that helps you unwind is often much lower than the dose that knocks you flat. These are not the same experience.</blockquote><p>This is why evening users in these communities tend to report using less, not more. It's also why starting low matters. Overshooting into sedative territory can leave you groggy the next morning, which is the opposite of recovery.</p><h2>What We Won't Claim</h2><p>We won't tell you that 7OH improves sleep. We don't have evidence to support that claim, and making it would be irresponsible. Sleep disorders are medical conditions. Insomnia, sleep apnea, circadian rhythm disruption: these require proper evaluation and, often, professional treatment.</p><h2>The Risk of Relying on Any Substance for Sleep</h2><p>This applies to melatonin, antihistamines, cannabis, alcohol, and 7OH equally: using any external compound as a nightly sleep aid creates a dependency pattern that can make unassisted sleep harder over time. If you find yourself unable to wind down without a substance of any kind, that's a conversation to have with a doctor, not something to manage with dosage adjustments.</p>`,

  'tolerance': `<p>Tolerance is not a character flaw or a sign you're doing something wrong. It's a predictable biological response to repeated receptor activation: your body adapting to a new normal. Understanding it clearly is the difference between a sustainable research protocol and a slow escalation you barely notice until you're well past where you intended to be.</p><div class="callout"><strong>Research use only.</strong> 7OHYEA tablets are intended for laboratory and research purposes only and are not for human consumption. This article is provided for harm reduction and research context only.</div><h2>How Tolerance Builds at the Receptor Level</h2><p>7-hydroxymitragynine acts primarily at opioid receptors, specifically mu-opioid receptors. When these receptors are activated repeatedly, the body responds by reducing their sensitivity and, in some cases, their number. The result: the same dose produces a diminished effect. This is called receptor downregulation, and it happens with most compounds that work through this pathway.</p><p>The practical consequence is straightforward: daily use of any set dose will, over time, require more of that dose to produce the same result. You're not getting stronger. The baseline is shifting under you.</p><h2>Why Daily Use Backfires</h2><p>It's tempting to think that daily use maintains consistency. In practice, it compresses the window between your effective dose and your ceiling dose. You end up chasing an effect that keeps moving. The dose that worked two weeks ago no longer works, so you step up, and the cycle continues.</p><blockquote>Daily use doesn't maintain your baseline. It erodes it.</blockquote><h2>Rest Days: The Reset Mechanism</h2><p>A rest day, sometimes called a T-break (tolerance break), is simply a day where you don't use the compound. It allows receptor sensitivity to begin recovering. One rest day won't fully reset tolerance, but consistent rest days prevent it from compounding.</p><p>Common rotation patterns that users report working well:</p><ul><li><strong>2 on / 1 off:</strong> Two days of use, one day off. Simple and sustainable for most protocols.</li><li><strong>5 on / 2 off:</strong> Aligns rest days with weekends for some users. Works if your off days are genuinely off.</li><li><strong>Alternating days:</strong> Most conservative. Best for early-stage research or after a tolerance reset.</li></ul><h2>Tracking Your Baseline</h2><p>Keep a simple log. Date, dose, effect on a 1–5 scale, duration. After two to three weeks, patterns become visible. If you're consistently needing more for the same effect, that's tolerance signalling, not a reason to escalate, but a reason to insert more rest days.</p><h2>Signs Your Tolerance Has Crept Up</h2><ul><li>Your standard dose feels weaker than it did two weeks ago</li><li>You're thinking about re-dosing earlier than before</li><li>Rest days feel noticeably different from use days</li><li>Your dose log shows a clear upward trend over time</li></ul><p>Lower doses combined with disciplined rest days consistently outperform chasing the ceiling. The ceiling moves. Your patience doesn't have to.</p>`,

  'storage': `<p>Alkaloids are not indestructible. The same compounds that make 7-hydroxymitragynine research-relevant are also susceptible to degradation from the environment around them. Proper storage isn't a minor consideration. It's the difference between a product that holds its character for 12+ months and one that loses measurable potency in weeks.</p><div class="callout"><strong>Research use only.</strong> 7OHYEA tablets are intended for laboratory and research purposes only and are not for human consumption. Store all materials in compliance with your laboratory's safety and handling protocols.</div><h2>The Three Enemies of Alkaloid Stability</h2><p><strong>1. UV Light</strong></p><p>Ultraviolet light is the fastest way to degrade botanical alkaloids. UV photons break molecular bonds directly, and the damage is cumulative and irreversible. A product left in indirect sunlight for several weeks can lose a meaningful percentage of its alkaloid content, quietly and with no visible indication that anything has changed.</p><p><strong>2. Heat and Temperature Fluctuation</strong></p><p>Heat accelerates chemical reactions, including the ones that degrade alkaloids. But consistent heat is actually less damaging than fluctuation. Products that cycle between warm and cool repeatedly, like anything stored in a car, experience expansion and contraction stress on both the compound and its container, which can introduce moisture and accelerate breakdown.</p><p><strong>3. Moisture and Humidity</strong></p><p>Water is a catalyst for hydrolysis, the chemical reaction that breaks alkaloids apart. A damp storage environment doesn't just affect texture or tablet integrity; it actively degrades the compounds you're trying to preserve. Bathrooms, kitchen counters near sinks, and any space with humidity fluctuation are poor choices.</p><h2>Ideal Storage Conditions</h2><ul><li><strong>Temperature:</strong> Cool and consistent. Room temperature in a climate-controlled space is fine. Aim for below 25°C (77°F).</li><li><strong>Light:</strong> Dark. A cupboard, drawer, or opaque container.</li><li><strong>Humidity:</strong> Dry. Below 60% relative humidity is a reasonable target.</li></ul><h2>Best Container Options</h2><p><strong>Amber glass jars</strong> with airtight lids are the gold standard. They block UV, seal against moisture, and don't interact chemically with the contents. Food-grade airtight plastic containers are an acceptable second option. Silica gel desiccant packets inside the container add meaningful protection against moisture ingress.</p><p>Avoid: original packaging left half-open, zip bags (not airtight enough), clear glass, or any container that gets left out on a surface.</p><h2>Should You Refrigerate?</h2><p>Refrigeration sounds logical (cool and dark), but the moisture risk often outweighs the temperature benefit. Every time a cold container is opened in a warmer room, condensation can form inside. Over time, this introduces the humidity you were trying to avoid. If you do refrigerate, seal the container tightly and allow it to reach room temperature before opening.</p><h2>How Long Does Properly Stored 7OH Last?</h2><p>Well-stored tablets in a stable, dark, dry environment can maintain meaningful alkaloid integrity for 12–18 months. Poorly stored product, left in a car, a sunny windowsill, or a humid bathroom, can show degradation in as little as four to eight weeks.</p><blockquote>The container you choose and the spot you choose to store it are part of the research protocol. Treat them accordingly.</blockquote>`,
};

export default function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [post, setPost] = useState<Post | null>(null);
  // Empty, not STATIC_POSTS: seeding the built-in six made "Keep reading" link
  // to articles the owner had deleted, and the `d.posts?.length` guard below
  // meant an empty blog never cleared them.
  const [allPosts, setAllPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/blog/${slug}`)
      .then(r => r.json())
      .then(d => {
        setPost(d.post ?? null);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [slug]);

  // "Keep reading" used to be hardcoded to STATIC_POSTS, so an article written
  // in /admin never appeared there and every article — including the new ones —
  // linked only back to the six that ship in the codebase. Deliberately does
  // NOT gate the page's loading state: the article is what the reader came for,
  // and the placeholder list below is a reasonable thing to show while the real
  // one arrives.
  useEffect(() => {
    fetch('/api/blog')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => setAllPosts(d.posts ?? []))
      .catch(() => {});
  }, []);

  if (loading) return <div className="rise"><SkeletonArticle /></div>;

  if (!post) return notFound();

  const body = post.body || ARTICLE_BODIES[post.id] || '<p>This article is coming soon. Check back for the full piece, or subscribe to our newsletter to be notified when new articles go live.</p><div class="callout"><strong>Research use only.</strong> Content on this site is for informational purposes and does not constitute medical advice.</div>';
  const more = allPosts.filter(p => p.id !== post.id).slice(0, 3);

  return (
    <ErrorBoundary>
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
        {/* Decorative — the headline and excerpt above carry the meaning. priority
            because it is the largest element above the fold on an article. */}
        <div style={{ position: 'relative', aspectRatio: '16/9', borderRadius: 'var(--r-lg)', overflow: 'hidden', marginBottom: 36 }}>
          <Image src={blogImage(post.id, post.img)} alt="" fill priority sizes="(max-width: 800px) 100vw, 760px" style={{ objectFit: 'cover' }} />
        </div>
      </div>

      <div
        className="wrap article-body"
        style={{ maxWidth: 680, padding: '0 32px' }}
        dangerouslySetInnerHTML={{ __html: body }}
      />

      {/* More articles — hidden when this is the only one. A "Keep reading"
          heading over an empty row is worse than no heading. */}
      {more.length > 0 && (
      <section className="wrap" style={{ padding: '60px 32px 0' }}>
        <h2 className="display" style={{ fontSize: 24, marginBottom: 22 }}>Keep reading</h2>
        <div className="grid-blog-posts">
          {more.map(p => (
            <Link key={p.id} href={`/blog/${p.id}`} style={{ textDecoration: 'none' }}>
              <article className="card" style={{ overflow: 'hidden', cursor: 'pointer', transition: 'box-shadow .25s' }}
                onMouseEnter={e => ((e.currentTarget as HTMLElement).style.boxShadow = 'var(--sh-2)')}
                onMouseLeave={e => ((e.currentTarget as HTMLElement).style.boxShadow = 'none')}
              >
                <div style={{ position: 'relative', aspectRatio: '3/2', overflow: 'hidden' }}>
                  <Image src={blogImage(p.id, p.img)} alt="" fill sizes="(max-width: 700px) 100vw, 33vw" style={{ objectFit: 'cover' }} />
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
      )}
    </div>
    </ErrorBoundary>
  );
}
