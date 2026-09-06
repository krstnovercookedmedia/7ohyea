'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import ProductCard from '@/components/ProductCard';
import BuyItAgain from '@/components/BuyItAgain';
import AnimateIn from '@/components/AnimateIn';
import ShippingCountdown from '@/components/ShippingCountdown';
import HeroCarousel from '@/components/HeroCarousel';
import { PRODUCTS, featuredProducts, FAQ } from '@/lib/products';
import type { Product } from '@/lib/products';
import { SITE } from '@/config/site';
import { CITIES } from '@/lib/cities';
import { fetchWithTimeout } from '@/lib/fetchTimeout';
import { TAX_NOTE } from '@/lib/tax';
// From shippingRates, not shipping: this is a client component, and the shipping
// module carries the whole Shippo/ClickShip stack.


const HERO_BG = SITE.bannerImage
  ? `linear-gradient(90deg, rgba(8,8,11,.60) 0%, rgba(8,8,11,.20) 52%, rgba(8,8,11,0) 80%), url('${SITE.bannerImage}') 72% center / cover no-repeat`
  : `radial-gradient(120% 75% at 12% 16%, rgba(223,65,63,.30), transparent 55%), radial-gradient(80% 70% at 90% 6%, rgba(191,34,32,.16), transparent 50%), linear-gradient(180deg, #121215 0%, #17171c 55%, #1d1d23 100%)`;

// Hero photo. A wide (2400x1200) plate with the subject pushed right and a dark
// gradient filling the left, which is what the headline stays legible against.
//
// Deliberately ONE slide (owner's call, 2026-08-12): this used to rotate through
// banner-2/3/4. The single slide is banner.jpg as of 2026-08-17; it was banner-2
// before that. HeroCarousel is kept rather than swapped for a bare <Image>
// because it already suppresses the arrows, the dots and the auto-advance timer
// when there's a single slide, so there's no dead UI — and going back to a
// rotation is then just re-adding array entries.
//
// ⚠️ banner.jpg is ALSO what SITE.bannerImage points at, and that value is only
// read as an on/off flag (does the hero use a photo at all?) plus a url in the
// HERO_BG fallback that nothing reaches while it's set. Changing the hero photo
// means editing the two arrays below — pointing SITE.bannerImage somewhere else
// on its own would switch the background treatment without changing the picture.
//
// banner-3.jpg and banner-4.jpg stay in public/ on purpose: they're the source
// plates that public/photos/{resting,grass}-blue-raspberry.webp were cropped
// from, and those crops are still used on the blog, /about and the newsletter
// panel. Deleting the plates would make them unregenerable. banner-2.jpg is kept
// for the same reason — it was the hero until 2026-08-17 and is the fastest way
// back if this photo is ever pulled.
const HERO_SLIDES = [
  { src: '/banner.jpg', alt: '', objectPosition: '75% 38%' },
];

// Same photo, positioned for the narrow 4:5 portrait frame mobile uses instead
// of the wide desktop band (see .hero-photo-frame below).
//
// WHY THE X IS SO FAR RIGHT. A 4:5 frame (ratio 0.8) filled by a 2:1 photo with
// object-fit: cover scales to the frame's height, so it shows only 0.8/2.0 = 40%
// of the image's WIDTH — the other 60% is cropped off. In this photo the face
// sits around 80% across and the pouch around 86%, so anything near the middle
// crops both of them out entirely and leaves a phone-sized rectangle of dark car
// interior. At 96% the visible window is roughly 58–98%, which holds the face and
// the pouch with a little air on the right.
// The Y is irrelevant here for the same reason — the full height is shown.
//
// The `alt` here is not rendered — HeroCarousel hardcodes alt="" because the
// photo sits behind the headline as decoration, and the headline carries the
// meaning. Kept as documentation of what the image shows, not as markup.
const HERO_SLIDES_MOBILE = [
  { src: '/banner.jpg', alt: 'Woman in a car holding a pouch of 7OHYEA botanical blend', objectPosition: '96% 50%' },
];

const REASSURANCE = [
  { k: 'Third-party lab tested', v: 'Independently verified for purity and alkaloid content before it ships' },
  { k: 'Calibrated strengths', v: '15 / 30 / 50 mg tablets, consistent and clearly labelled' },
  { k: 'Discreet, start to finish', v: 'Plain unmarked packaging, and card statements read “Ember Peaks Inc.” — never 7OHYEA' },
  { k: 'Research use only', v: 'Supplied for analytical and laboratory work. Not intended for human consumption' },
];

// Slim moving trust banner — small, subtle motion that signals an established brand.
const MARQUEE = [
  'Third-party lab-tested',
  'Certificate of analysis available',
  'Calibrated 15 / 30 / 50 mg',
  'Shipped discreetly from BC',
  // The client asked for a tax line on the banner. It is here AND on the
  // product page, deliberately: this bar is aria-hidden and moving, so it is
  // decorative reinforcement rather than the disclosure itself. The line a
  // customer can actually read while deciding sits beside the price.
  TAX_NOTE,
  'Card statement reads “Ember Peaks Inc.”',
  'Adults 19+ only',
];

// No fabricated testimonials. Three invented quotes used to sit here, shown
// under "Verified customer, BC" whenever fewer than two featured reviews
// existed — which was always, since there are barely any real ones yet. That is
// the same integrity problem as the seeded aggregateRating removed earlier, and
// worse for being words put in a customer's mouth. The section now renders only
// when real approved reviews exist, and shows nothing when they don't.

function MarqueeBanner() {
  // Duplicated content lets the -50% keyframe loop seamlessly.
  const items = [...MARQUEE, ...MARQUEE];
  return (
    <div className="sc-marquee-bar" style={{ position: 'sticky', top: 68, zIndex: 99, background: 'var(--forest-deep)', borderBottom: '1px solid var(--line-2)', overflow: 'hidden' }} aria-hidden>
      <div className="sc-marquee-track" style={{ padding: '9px 0' }}>
        {items.map((t, i) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', color: 'var(--platinum)', fontSize: 12.5, fontFamily: 'var(--mono)', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            <span style={{ padding: '0 26px' }}>{t}</span>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--forest)', flexShrink: 0 }} />
          </span>
        ))}
      </div>
    </div>
  );
}

function NewsletterSignup() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      await fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    } catch {}
    setDone(true);
  };

  return (
    /* 40px, not 76: this used to end the page, where a big cushion made sense.
       It now sits between Top Picks and How it's made, and 76px of air on each
       side of it re-introduces exactly the scrolling the rest of this page was
       just cut down to remove. */
    <section className="wrap" style={{ padding: '40px 32px' }}>
      <div className="card grid-2col-newsletter" style={{
        padding: 0, overflow: 'hidden', border: 'none',
        background: 'var(--forest)', color: 'var(--on-accent)',
      }}>
        <div style={{ padding: '48px 48px 50px' }}>
          {/* 🔴 Says what you get, in the words the client used: "make the header
              clear like Get promos/discounts, that's all people care about".
              "Stay in the loop" is a description of the mechanism — signing up
              for a mailing list — not of the benefit, and nobody wants the
              mechanism. The paragraph is shorter for the same reason: it listed
              four things ("new drops, product news, exclusive offers, important
              announcements") of which one is the actual draw. */}
          <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--sage-soft)' }}>Subscribers only</span>
          <h2 className="display" style={{ fontSize: 30, margin: '14px 0 10px', maxWidth: 420 }}>Get promos &amp; discounts</h2>
          <p style={{ fontSize: 15.5, lineHeight: 1.6, opacity: .82, maxWidth: 440, marginBottom: 22 }}>
            Discount codes, restock alerts and new drops, straight to your inbox.
          </p>
          {done ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 16, fontWeight: 600 }}>
              <span style={{ width: 30, height: 30, borderRadius: 99, background: 'rgba(255,255,255,.18)', display: 'grid', placeItems: 'center' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
              </span>
              You&apos;re subscribed. Watch your inbox.
            </div>
          ) : (
            <form onSubmit={submit} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', maxWidth: 460 }}>
              <input
                type="email" required value={email} onChange={e => setEmail(e.target.value)}
                placeholder="Enter your email here"
                style={{ flex: 1, minWidth: 220, padding: '14px 18px', fontFamily: 'var(--sans)', fontSize: 15, border: 'none', borderRadius: 'var(--r-pill)', background: 'rgba(255,255,255,.14)', color: 'var(--on-accent)', outline: 'none' }}
              />
              <button type="submit" className="btn" style={{ background: 'var(--paper)', color: 'var(--forest)', fontWeight: 700 }}>Subscribe now</button>
            </form>
          )}
          <p style={{ fontSize: 12, opacity: .6, marginTop: 16 }}>No spam. Unsubscribe anytime.</p>
        </div>
        {/* Was a striped grey placeholder with a watermark — visibly unfinished
            on the live site. Brand photography already in the repo; nothing stock.
            Decorative, so an empty alt keeps a screen reader from announcing a
            picture that adds nothing to the copy beside it. Below the fold, so it
            stays lazy and doesn't compete with the hero for largest paint.

            /photos/*, not /banner-*.jpg. This panel is roughly square, and a 2:1
            hero plate cropped that narrow keeps its black headline bed and cuts
            the subject off at the edge — which is what it did here: grass, a
            blanket, and a hand in the top corner. See src/lib/blogImages.ts. */}
        <div className="nl-photo">
          {/* `sizes` matches the CSS breakpoint (768px), which it did not before:
              it claimed 0px up to 900px while .hide-mobile only hid the column
              below 768px, so between those two widths the photo was on screen and
              the browser had been told to fetch the smallest file there was. */}
          <Image src="/photos/newsletter-bc.webp" alt="" fill sizes="(max-width: 768px) 100vw, 42vw"
            style={{ objectFit: 'cover' }} />
          {/* Ties the photo to the red panel so the join reads as one card — but
              only just at the seam. This photo ALREADY carries a red wash baked
              into its left quarter, so a wide gradient would paint red over red
              and turn that side muddy. What the CSS still has to do is fix the
              colour: the baked-in red is ~#ec4e45 and the panel is var(--forest)
              #df413f, close enough to look like a mistake rather than a gradient
              if they butt up unblended.
              The photo was swapped for the BC lake/pouch shot, which is supplied
              with the same wash at the same width — so the 14% stop and the
              mobile object-position: 78% both still hold. Check both if it is
              ever replaced with a photo that lacks the wash.
              The direction flips on mobile, where the panel sits ABOVE the photo
              rather than beside it — see .nl-scrim in globals.css. */}
          <div className="nl-scrim" aria-hidden />
        </div>
      </div>
    </section>
  );
}

function HomeFaq() {
  const [open, setOpen] = useState<number>(-1);
  const items = FAQ.slice(0, 6);
  return (
    <section className="wrap" style={{ padding: '80px 32px 20px' }}>
      <AnimateIn>
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <span className="eyebrow" style={{ marginBottom: 12, display: 'inline-block' }}>Questions</span>
          <h2 className="display" style={{ fontSize: 32 }}>Frequently asked</h2>
        </div>
      </AnimateIn>
      <div style={{ maxWidth: 760, margin: '0 auto' }}>
        {items.map((f, i) => (
          <div key={i} style={{ borderBottom: '1px solid var(--line)' }}>
            <button
              onClick={() => setOpen(open === i ? -1 : i)}
              style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '20px 0', textAlign: 'left', background: 'none' }}
            >
              <span style={{ fontSize: 16, fontWeight: 600 }}>{f.q}</span>
              <span style={{
                width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--line)',
                display: 'grid', placeItems: 'center', flexShrink: 0, fontSize: 18, color: 'var(--forest)',
                transform: open === i ? 'rotate(45deg)' : 'none', transition: 'transform .25s',
              }}>+</span>
            </button>
            <div style={{ maxHeight: open === i ? 400 : 0, overflow: 'hidden', transition: 'max-height .3s ease' }}>
              <p style={{ fontSize: 14.5, color: 'var(--ink-3)', lineHeight: 1.65, paddingBottom: 22, maxWidth: 640 }}>{f.a}</p>
            </div>
          </div>
        ))}
        <div style={{ textAlign: 'center', marginTop: 28 }}>
          <Link href="/learn#sec-faq" className="btn btn-ghost">See all FAQs →</Link>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  const [catalog, setCatalog] = useState<Product[]>(PRODUCTS);
  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      // `?? []` rather than a length check: an emptied catalogue is an answer,
      // and the featured row has to empty with it. The catch leaves the seeded
      // PRODUCTS alone, so a dropped request still renders a homepage.
      .then(d => setCatalog(d.products ?? []))
      .catch(() => {});
  }, []);
  // Chosen per product in /admin (products.featured). featuredProducts() owns
  // the fallback for a database without that column — see its note. Not
  // re-derived here, because the undefined/false distinction is exactly the
  // kind that gets flattened at a call site.
  const featured = featuredProducts(catalog);
  const [eyebrow, setEyebrow] = useState('Research-grade · made & shipped in British Columbia');
  const [headline, setHeadline] = useState('7OH tablets for\nclinical research.');
  const [subtext, setSubtext] = useState('Research-grade, lab-tested 7-hydroxymitragynine in calibrated strengths for controlled studies and analytical work. Not intended for human consumption. Fast, domestic shipping from British Columbia.');
  const [testimonials, setTestimonials] = useState<{ q: string; name: string; role: string }[]>([]);

  useEffect(() => {
    fetch('/api/content').then(r => r.json()).then(d => {
      if (d.content?.home_eyebrow) setEyebrow(d.content.home_eyebrow);
      if (d.content?.home_headline) setHeadline(d.content.home_headline);
      if (d.content?.home_subtext) setSubtext(d.content.home_subtext);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    fetch('/api/reviews?featured=true&limit=3')
      .then(r => r.json())
      .then(d => {
        if (d.reviews?.length) {
          setTestimonials(d.reviews.map((r: { comment: string; name: string; role?: string }) => ({ q: r.comment, name: r.name, role: r.role || '' })));
        }
      })
      .catch(() => {});
  }, []);

  return (
    <>
      {/* Slim moving trust banner — sticky so it stays visible while scrolling */}
      <MarqueeBanner />
      <div className="rise">

      {/* HERO — full-screen banner, then scroll down to products */}
      <section className={SITE.bannerImage ? 'hero-bg' : undefined} style={{ position: 'relative', overflow: 'visible', ...(SITE.bannerImage ? {} : { background: HERO_BG }) }}>
        {SITE.bannerImage && (
          <>
            <HeroCarousel slides={HERO_SLIDES} className="hero-carousel-layer" />
            <div className="hero-carousel-scrim" aria-hidden />
          </>
        )}
        <div className="breathe-glow" aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: -1, background: 'radial-gradient(46% 42% at 20% 24%, rgba(223,65,63,.30), transparent 62%)', animation: 'breathe 8s ease-in-out infinite' }} />
        <div className="wrap hero-banner" style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingTop: 40, paddingBottom: 52 }}>
          <div className="grid-hero">
            <div>
              <AnimateIn>
                <div className="hero-brand-repeat" style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 20 }}>
                  <Image src="/logo-lockup-dark.png" alt="7OHYEA" width={137} height={32} style={{ objectFit: 'contain' }} priority />
                </div>
              </AnimateIn>
              <AnimateIn delay={1}>
                <span className="eyebrow" style={{ marginBottom: 14, display: 'inline-block', color: '#df413f' }}>{eyebrow}</span>
              </AnimateIn>
              <AnimateIn delay={1}>
                <div style={{ marginBottom: 20 }}><ShippingCountdown /></div>
              </AnimateIn>
              {/* 🔴 Sized DOWN hard, on both breakpoints (owner's instruction via
                  the client, 2026-09-06): "people have no attention span, they
                  want product and price right there". It was
                  `clamp(2.1rem, 6.2vw, 5.4rem)` — at 1440px that is an 86px
                  headline, which on its own pushed the first product below the
                  fold on desktop and roughly a screen down on a phone. */}
              <AnimateIn delay={1}>
                <h1 className="display hero-headline" style={{ fontWeight: 800, lineHeight: 1.06, letterSpacing: '-0.02em', marginBottom: 14, color: '#fff' }}>
                  {headline.split('\n').map((line, i) =>
                    i === 1 ? (
                      <span key={i} className="serif-italic" style={{ display: 'block', fontSize: '0.96em', color: 'var(--platinum)' }}>{line}</span>
                    ) : (
                      <span key={i}>{line}{headline.includes('\n') && i === 0 && <br />}</span>
                    )
                  )}
                </h1>
              </AnimateIn>
              {/* Kept, not deleted, and deliberately quiet. This paragraph is the
                  research-use framing the whole storefront depends on — it is why
                  /legality and the age gate are defensible — so removing it to
                  save 40px would trade a legal position for a scroll. Shrunk to
                  the weight of a disclaimer instead, which is what it is. */}
              <AnimateIn delay={2}>
                <p className="hero-subtext" style={{ lineHeight: 1.5, color: 'var(--platinum-2)', maxWidth: 460, marginBottom: 18 }}>
                  {subtext}
                </p>
              </AnimateIn>
              {/* One loud button, one quiet one. They were both `btn-lg` and read
                  as an even choice between buying and reading — on a storefront
                  where the whole complaint is time-to-product, the catalogue link
                  should win by a mile. */}
              <AnimateIn delay={3}>
                <div className="hero-cta-row" style={{ display: 'flex', gap: 10, marginBottom: 22, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Link href="/shop" className="btn btn-primary btn-lg hero-cta">Shop the catalog</Link>
                  <Link href="/learn" className="btn btn-ghost hero-cta-2" style={{ color: 'var(--platinum-2)', borderColor: 'rgba(255,255,255,.2)' }}>About our 7OH</Link>
                </div>
              </AnimateIn>
              {/* Mobile-only framed banner photo. On desktop the photo bleeds
                  through the hero background; on phones that stretches it into a
                  dark blur, so here it's a clean framed band instead.

                  🔴 It lives INSIDE the copy column now, and that is what makes
                  the mobile running order possible. The requested order is
                  timer → photo → product, and the photo used to be a sibling of
                  `.grid-hero`, so no amount of CSS `order` could interleave it
                  between two of the column's own children. On desktop this
                  element is `display: none`, so where it sits in the DOM makes
                  no difference there. */}
              <div className="hero-photo-mobile">
                <div className="hero-photo-frame">
                  <HeroCarousel slides={HERO_SLIDES_MOBILE} />
                </div>
              </div>

              <div className="hero-stats" style={{ display: 'flex', gap: 26, flexWrap: 'wrap' }}>
                {[
                  { n: '100%', l: 'batches lab-tested' },
                  { n: '15–50 mg', l: 'calibrated tablet strengths' },
                  { n: 'BC', l: 'shipped from British Columbia' },
                ].map(({ n, l }, i) => (
                  <AnimateIn key={l} delay={(i + 4) as 4 | 5}>
                    <div>
                      <div className="display" style={{ fontSize: 25, fontWeight: 700, color: '#df413f' }}>{n}</div>
                      <div className="hero-stat-label" style={{ fontSize: 13, color: 'var(--platinum-2)', maxWidth: 130 }}>{l}</div>
                    </div>
                  </AnimateIn>
                ))}
              </div>
            </div>

            {/* right column left open so the banner photo (model + product) shows through */}
            <div aria-hidden />
          </div>

          <AnimateIn delay={5}>
            <div className="hero-scroll-cue" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, marginTop: 52 }}>
              <span className="mono" style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--platinum-2)' }}>Scroll to shop</span>
              <svg className="scroll-cue" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--platinum)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>
            </div>
          </AnimateIn>
        </div>

      </section>

      {/* 🔴 PRODUCTS COME FIRST, BEFORE "HOW IT'S MADE" (owner's instruction
          via the client, 2026-09-06): "here's the product right in your face".
          They used to be separated by the whole How it's made block, which put
          the first product 2834px down on a 390px phone — 3.4 screens, on the
          breakpoint carrying ~99% of traffic.

          How it's made keeps every word; it just sits below the thing people
          came for. It is still above testimonials and the FAQ, so the
          purity/BC-production claims are not buried. */}
      {/* BUY IT AGAIN — only renders for signed-in customers with past orders */}
      <BuyItAgain />

      {/* FEATURED PRODUCTS — the core of the page, and now genuinely straight
          after the hero rather than behind a block of prose.
          Dropped entirely when the catalogue is empty: "Top Picks" over an
          empty row, with a "View all products" button leading to an empty
          shop, is worse than the section not being there. */}
      {featured.length > 0 && (
      <section className="wrap" style={{ paddingTop: 60, paddingBottom: 30 }}>
        <AnimateIn>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 28, gap: 20, flexWrap: 'wrap' }}>
            <div>
              <span className="eyebrow" style={{ marginBottom: 12 }}>Where most people start</span>
              <h2 className="display" style={{ fontSize: 32 }}>Top Picks</h2>
            </div>
            <Link href="/shop" className="btn btn-ghost">View all products →</Link>
          </div>
        </AnimateIn>
        <div className="grid-4col">
          {featured.map((p, i) => (
            <AnimateIn key={p.id} delay={(Math.min(i + 1, 5)) as 1 | 2 | 3 | 4 | 5}>
              <ProductCard p={p} href={`/product/${p.id}`} />
            </AnimateIn>
          ))}
        </div>
      </section>
      )}

      {/* 🔴 EMAIL SIGN-UP, directly under Top Picks (owner's instruction via the
          client, 2026-09-06). It used to be the last thing on the page, below
          the fifteen city links — after everything, which on a page people were
          already leaving too early meant almost nobody reached it. Someone who
          has just looked at the products is exactly who is worth asking. */}
      <AnimateIn>
        <NewsletterSignup />
      </AnimateIn>

      {/* HOW IT'S MADE — sits BELOW the products, deliberately (see above).
          Deliberately conservative wording. Everything here is a claim the site
          already makes elsewhere (BC production, fixed calibrated strengths,
          independent per-batch testing, batch numbers matching the certificate).
          What it must NOT say, and does not: "GMP", "pharmaceutical grade",
          "Health Canada approved", or anything therapeutic. Those are either
          certifications nobody has produced or claims that turn a research-use
          product into a regulated medical one. */}
      <section className="wrap" style={{ padding: '64px 32px 8px' }}>
        <AnimateIn>
          <div style={{ marginBottom: 30 }}>
            <span className="eyebrow" style={{ marginBottom: 12 }}>How it&apos;s made</span>
            <h2 className="display" style={{ fontSize: 32, marginBottom: 12 }}>
              Formulated and pressed in British Columbia.
            </h2>
            <p style={{ fontSize: 16, lineHeight: 1.7, color: 'var(--ink-2)', maxWidth: 640 }}>
              Every tablet is made to a fixed formulation at our facility in BC, then checked against
              it by an independent lab before any of it ships. Nothing is repackaged from an unknown
              source, and nothing goes out untested.
            </p>
          </div>
        </AnimateIn>
        <div className="grid-reassurance" style={{ borderTop: '1px solid var(--line)' }}>
          {[
            { k: 'One formulation per strength',
              v: 'The 15, 30 and 50 mg tablets are pressed to set recipes rather than mixed to order, so a repeat purchase matches the last one.' },
            { k: 'Made here, not imported',
              v: 'Production and dispatch both happen in British Columbia. No border crossing, no third-party repackaging in between.' },
            { k: 'Every batch tested before it ships',
              v: 'An independent ISO 17025-accredited lab measures alkaloid content, heavy metals and microbials on each batch.' },
            { k: 'The paperwork matches the tablet',
              v: 'The batch number on the certificate of analysis is the batch number on what arrives, so the report describes your material.' },
          ].map((r, i) => (
            <div key={i} style={{ padding: '20px 22px 20px 0', borderLeft: i ? '1px solid var(--line-2)' : 'none', paddingLeft: i ? 22 : 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{r.k}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.45 }}>{r.v}</div>
            </div>
          ))}
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--ink-4)', marginTop: 16, lineHeight: 1.6 }}>
          Supplied for analytical and laboratory work. Not approved for human consumption, and not a
          drug, supplement or medical device.
        </p>
      </section>

      {/* 🔴 REASSURANCE STRIP — moved BELOW the products (owner's instruction
          via the client, 2026-09-06). It is 387px tall on a 390px phone, and it
          sat between the hero and the first product, which is most of the reason
          the grid started 2834px down. It is a trust signal, not a reason to
          visit, so it now reassures someone who has already seen the range.
          Moved on desktop too: the same complaint was made about that
          breakpoint, and one running order is easier to reason about than two.
          It was inside the hero <section> — hence the stray closing tag above
          this in the diff. */}
        {/* Reassurance strip */}
        <div style={{ position: 'relative', zIndex: 2, borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
          <div className="wrap grid-reassurance">
            {REASSURANCE.map((r, i) => (
              <div key={i} style={{ padding: '20px 22px 20px 0', borderLeft: i ? '1px solid var(--line-2)' : 'none', paddingLeft: i ? 22 : 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{r.k}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.45 }}>{r.v}</div>
              </div>
            ))}
          </div>
        </div>

      {/* TESTIMONIALS — real approved reviews only; the whole section disappears
          when there are none, rather than falling back to invented quotes. An
          empty space is honest; a fabricated one is not. */}
      {testimonials.length > 0 && (
      <section className="wrap" style={{ padding: '46px 32px 0' }}>
        <AnimateIn>
          <span className="eyebrow" style={{ marginBottom: 12 }}>What customers say</span>
          <h2 className="display" style={{ fontSize: 28, marginBottom: 24 }}>Trusted by customers across Canada</h2>
        </AnimateIn>
        <div className="grid-3col-testimonials">
          {testimonials.map((t, i) => (
            <AnimateIn key={i} delay={(i + 1) as 1 | 2 | 3}>
              <div className="card card-hover" style={{ padding: 28, borderTop: '3px solid var(--forest)', display: 'flex', flexDirection: 'column', height: '100%' }}>
                <div style={{ display: 'flex', gap: 3, marginBottom: 14 }} aria-label="5 out of 5 stars">
                  {[1, 2, 3, 4, 5].map(s => (
                    <svg key={s} width="18" height="18" viewBox="0 0 24 24" fill="var(--forest)" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  ))}
                </div>
                <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--ink-2)', flex: 1 }}>{t.q}</p>
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{t.name}</div>
                  <div style={{ color: 'var(--ink-3)', fontSize: 13 }}>{t.role}</div>
                </div>
              </div>
            </AnimateIn>
          ))}
        </div>
      </section>
      )}

      {/* FAQs live at the very bottom per IA brief */}
      <HomeFaq />

      {/* CITIES WE SERVE — internal links to all 15 city pages (SEO crawl) */}
      <section className="wrap" style={{ padding: '70px 32px 20px' }}>
        <AnimateIn>
          <div style={{ textAlign: 'center', marginBottom: 30 }}>
            <span className="eyebrow" style={{ marginBottom: 12, display: 'inline-block' }}>Local delivery</span>
            <h2 className="display" style={{ fontSize: 32, marginBottom: 10 }}>We Ship 7OH Tablets Across Canada</h2>
            <p style={{ fontSize: 15.5, color: 'var(--ink-3)', maxWidth: 560, margin: '0 auto', lineHeight: 1.6 }}>
              Fast tracked delivery from our Canadian facility to your city. No customs, no delays.
            </p>
          </div>
        </AnimateIn>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, maxWidth: 900, margin: '0 auto 22px' }}>
          {CITIES.map(c => (
            <Link key={c.slug} href={`/cities/${c.slug}`} className="card card-hover" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', textDecoration: 'none' }}>
              <span style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--ink)' }}>{c.name}</span>
              <span style={{ color: 'var(--forest)', fontWeight: 700 }}>→</span>
            </Link>
          ))}
        </div>
        <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--ink-4)', maxWidth: 640, margin: '0 auto' }}>
          {/* "Live carrier rates … calculated at checkout" was the previous line,
              and there are no live carrier rates: both providers are off until
              their keys are set, so every order pays the flat rate. */}
          Shipping is calculated from your address at checkout and shown before you pay. Orders placed before 2:00 PM PT on a business day are dispatched the same day; there is no dispatch at weekends, so weekend orders leave on Monday.
        </p>
      </section>

      </div>
    </>
  );
}
