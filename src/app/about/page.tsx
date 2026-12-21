import Link from 'next/link';
import { OG_IMAGE } from '@/lib/seo';
import Image from 'next/image';
import type { Metadata } from 'next';
import { createServiceClient } from '@/lib/supabase';
import AnimateIn from '@/components/AnimateIn';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'About Us: Research Tablets Pressed in BC',
  description: 'Research-grade 7-hydroxymitragynine supplied from British Columbia. Third-party tested material, transparent, and built for reproducible analytical work.',
  // The second of the two pages that had no canonical. `/about` is also the
  // destination of a Wix redirect (`/about-7oh`), so it is reachable by two
  // paths from the index — which is the case a canonical exists to settle.
  alternates: { canonical: '/about' },
  // Next replaces the root openGraph wholesale, so without this block the
  // page shared the home page's og:url (Dec 21 audit). Images are required.
  openGraph: { title: 'About 7OHYEA — Research Tablets Pressed in BC', description: 'Research-grade 7-hydroxymitragynine supplied from British Columbia. Third-party tested powders, built for reproducible analytical work.', url: '/about', type: 'website', images: [OG_IMAGE] },
};

const VALUES = [
  { t: 'Calibrated & consistent', d: 'Produced in Canada with strict quality controls for consistency, in calibrated 15 mg, 30 mg, and 50 mg strengths.' },
  { t: 'Tested before it is pressed', d: 'The powders we press from are third-party lab-tested for purity and alkaloid content before a tablet is made.' },
  { t: 'Fast Canadian shipping', d: 'Every order ships from beautiful BC. No border fees, no US exchange rates, just fast domestic delivery.' },
  { t: 'Transparent & compliant', d: 'Clear handling guidance and a research-only sale model that stays within Canadian regulations.' },
];

const STATS = [
  { n: 'Beautiful BC', l: 'Where every order ships from' },
  { n: '100%', l: 'Powders third-party tested' },
  { n: 'Research', l: 'Use only, not for consumption' },
];

async function getContent() {
  try {
    const sb = createServiceClient();
    const { data } = await sb.from('site_content').select('key,value');
    const content: Record<string, string> = {};
    for (const row of data || []) content[row.key] = row.value;
    return content;
  } catch {
    return {};
  }
}

export default async function AboutPage() {
  const content = await getContent();

  const headline = content.about_headline || '7OH tablets for laboratory use, shipped fast from beautiful BC.';
  const body1 = content.about_body_1 || 'Located in beautiful BC, we\'re dedicated to providing Canadians with research-grade 7-hydroxymitragynine (7OH) tablets for laboratory use and testing purposes. These 7OH tablets are produced in Canada with strict quality controls for consistency.';
  const body2 = content.about_body_2 || '7-hydroxymitragynine is a naturally occurring alkaloid found in the leaves of Mitragyna speciosa (kratom) and one of its most-studied compounds. It is widely researched for its properties, but remains under study and is not approved for human consumption or medical use.';
  const body3 = content.about_body_3 || 'Every order ships fast from within Canada, with no border fees or US exchange rates. We offer calibrated 15 mg, 30 mg, and 50 mg tablets so labs have consistent reference material for comparative studies, method development, and reproducible alkaloid measurements.';
  // 4 and 5 were added 2026-08-18 because the copy ran out before the photo did,
  // leaving a band of empty page beside it. Every claim in them is one the site
  // already makes elsewhere — the 2pm PT cutoff and the no-weekend-dispatch rule
  // from ShippingCountdown, the plain packaging and card-statement line from the
  // homepage reassurance list and the cart, and the reviews policy from
  // /reviews. Nothing here is new marketing.
  //
  // Note they deliberately do NOT repeat "never 7OHYEA" about card statements,
  // which the homepage does say: e-Transfers go to an address with 7ohyea in it,
  // so the absolute version of that claim is not true on every payment method.
  //
  // 🔴 The billing company is not named, same reason as the homepage — it was,
  // and that is what put it in search results beside this store.
  // ⚠️ This is a FALLBACK. If `site_content.about_body_4` holds a row, it wins
  // and this edit changes nothing on screen — the standing `site_content` trap,
  // recorded three times in CLAUDE.md. Check the row, not just this line.
  const body4 = content.about_body_4 || 'Orders leave British Columbia the same day when they are placed before 2pm PT. There is no weekend dispatch, so a Saturday order goes out Monday. Packaging is plain, with nothing on the outside naming what is inside, and card statements show our billing company rather than the brand.';
  const body5 = content.about_body_5 || 'The reviews on this site are customers\' own words, kept as written — we do not tidy the typos, and we do not take down the critical ones. A two-star review with our reply underneath it tells you more about how we handle a problem than a wall of five stars ever could.';

  return (
    <div className="rise">
      {/* Hero */}
      <section style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <AnimateIn>
            <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--forest)' }}>Our story</span>
          </AnimateIn>
          <AnimateIn delay={1}>
            <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
              {headline}
            </h1>
          </AnimateIn>
        </div>
      </section>

      <section className="wrap" style={{ padding: '56px 32px 0' }}>
        <div className="grid-2col-about">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {[body1, body2, body3, body4, body5].map((p, i) => (
              <AnimateIn key={i} delay={(Math.min(i + 1, 5)) as 1 | 2 | 3 | 4 | 5}>
                <p style={{ fontSize: i === 0 ? 18 : 16, lineHeight: 1.65, color: i === 0 ? 'var(--ink-2)' : 'var(--ink-3)' }}>{p}</p>
              </AnimateIn>
            ))}
          </div>
          <AnimateIn delay={2}>
            {/* The caption read "facility, beautiful BC" over a grey placeholder.
                Captioning brand photography as the facility would claim the picture
                shows premises nobody has confirmed it shows, so the label is gone
                and the photo stands as what it is. Restore the caption when there
                is an actual photograph of the facility to put here. */}
            <div className="about-photo-frame">
              {/* Nothing here is cropped. The photo is shot 4:5 (1020x1272) and
                  .about-photo holds that ratio at every width, taking its height
                  from the copy beside it and its width from the ratio — so
                  `cover` has nothing to trim and objectPosition never applies.
                  See globals.css.

                  Left as a .jpg rather than converted to .webp like its
                  neighbours: those were converted from big lossless plates and
                  saved 90%+, whereas re-encoding this already-compressed file
                  only reached 267KB against 379KB — and cost a second generation
                  of compression across a face for it. next/image serves AVIF
                  from either source, so a visitor downloads the same bytes. */}
              <div className="about-photo">
                <Image src="/photos/about.jpg" alt="Woman at a kitchen counter beside a 7OHYEA pouch, a mug and a bowl of berries" fill sizes="(max-width: 768px) 100vw, 30vw"
                  style={{ objectFit: 'cover' }} />
              </div>
            </div>
          </AnimateIn>
        </div>
      </section>

      <section className="wrap" style={{ padding: '60px 32px 0' }}>
        <div className="grid-4col-gap16">
          {VALUES.map((v, i) => (
            <AnimateIn key={i} delay={(i % 4 + 1) as 1 | 2 | 3 | 4}>
              <div className="card card-hover" style={{ padding: 24, borderTop: '3px solid var(--forest)', height: '100%' }}>
                <h2 style={{ fontSize: 17, marginBottom: 8 }}>{v.t}</h2>
                <p style={{ fontSize: 13.5, color: 'var(--ink-3)', lineHeight: 1.5 }}>{v.d}</p>
              </div>
            </AnimateIn>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: '60px 32px 0' }}>
        <AnimateIn>
          <div className="card grid-3col-stats" style={{ padding: 0, overflow: 'hidden' }}>
            {STATS.map(({ n, l }, i) => (
              <div key={i} style={{ padding: '34px 28px', borderLeft: i ? '1px solid var(--line-2)' : 'none' }}>
                <div className="display" style={{ fontSize: 32, fontWeight: 700, color: 'var(--forest)' }}>{n}</div>
                <div style={{ fontSize: 14, color: 'var(--ink-3)', marginTop: 4 }}>{l}</div>
              </div>
            ))}
          </div>
        </AnimateIn>
      </section>

      <section className="wrap" style={{ padding: '44px 32px 0' }}>
        <AnimateIn>
          <div className="card" style={{ padding: '20px 24px', background: 'var(--warn-bg)', border: 'none', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--warn)" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}>
              <circle cx="12" cy="12" r="10"/><path d="M12 8v5M12 16h.01" strokeLinecap="round"/>
            </svg>
            <p style={{ fontSize: 13.5, color: 'var(--warn)', lineHeight: 1.55 }}>
              Products are sold for laboratory and research use. They are not approved by Health Canada or the FDA, and nothing on this site is intended to diagnose, treat, cure, or prevent any disease. You must be of legal age in your province to purchase.
            </p>
          </div>
        </AnimateIn>
      </section>

      <section className="wrap" style={{ padding: '64px 32px 0' }}>
        <AnimateIn>
          <div className="card" style={{ padding: '44px', textAlign: 'center', background: 'var(--sage-tint)', border: 'none' }}>
            <h2 className="display" style={{ fontSize: 28, marginBottom: 10 }}>Questions before you start?</h2>
            <p style={{ fontSize: 15, color: 'var(--ink-2)', marginBottom: 22, maxWidth: 440, margin: '0 auto 22px' }}>Read the handling guide, or reach out. We&apos;d rather you ask than guess.</p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link href="/learn" className="btn btn-primary">Handling guide</Link>
              <Link href="/contact" className="btn btn-ghost">Contact us</Link>
            </div>
          </div>
        </AnimateIn>
      </section>
    </div>
  );
}
