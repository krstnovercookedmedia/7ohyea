'use client';

/*
 * 🔴 WHERE THE TESTING ACTUALLY HAPPENS — read before writing any copy about
 * it, on this page or any other. Corrected 2026-09-06 on the owner's word,
 * because the site had been saying something stronger than the truth.
 *
 *   TRUE:  the 7OH, MGM-15 and mitragynine POWDERS are third-party lab-tested
 *          before the tablets are pressed. The tablets are made at a local
 *          facility in British Columbia to 7OHYEA's own formulation and
 *          specifications, from those powders. Nothing is repackaged from an
 *          unknown source.
 *
 *   FALSE: that the finished TABLETS are tested. They are not tested after
 *          production — not yet. So nothing may claim "every batch tested
 *          before it ships", "100% of batches lab-tested", "nothing goes out
 *          untested", a measured alkaloid content *per tablet*, or a
 *          certificate whose batch number matches the tablet in the customer's
 *          hand. All of those were on the site and all of them are gone.
 *
 * The distinction is easy to lose because both versions contain the words
 * "third-party lab-tested" — which is why every sentence about it now names
 * the POWDER explicitly rather than saying "it" or "every batch". If a
 * sentence could be read as being about the tablet, rewrite it.
 *
 * ⚠️ Some of this copy lives in the DATABASE, not here — `site_content` holds
 * the chat FAQs and canned replies, and they made the same claim. A code
 * search will not find them. See the SQL in the commit that made this change.
 */

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import ProductCard from '@/components/ProductCard';
import BuyItAgain from '@/components/BuyItAgain';
import AnimateIn from '@/components/AnimateIn';
import ShippingCountdown from '@/components/ShippingCountdown';
import NewsletterSignup from '@/components/NewsletterSignup';
import HeroCarousel from '@/components/HeroCarousel';
import { PRODUCTS, featuredProducts, FAQ } from '@/lib/products';
import { railVars } from '@/lib/productRail';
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
  { src: '/banner.jpg', alt: 'Woman in a car holding a pouch of 7OHYEA botanical blend', objectPosition: '75% 38%' },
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
// HeroCarousel renders this `alt` (since 2026-12-06). It used to hardcode
// alt="" because the photo sits behind the headline as decoration, but
// Babylovegrowth Site health flagged the empty alt, so it now describes the photo.
const HERO_SLIDES_MOBILE = [
  { src: '/banner.jpg', alt: 'Woman in a car holding a pouch of 7OHYEA botanical blend', objectPosition: '96% 50%' },
];

const REASSURANCE = [
  { k: 'Third-party tested powders', v: 'The powders the tablets are pressed from are independently lab-tested for purity and alkaloid content' },
  // 🔴 "clearly labelled" REMOVED, and 80 / 100 mg added (client, 2026-09-09:
  // "add in 80mg and 100mg and remove 'clearly labeled' for now since I don't
  // have proper labels and packaging yet"). The labelling claim described
  // packaging that does not exist — the same shape as the finished-tablet
  // testing claims, and a promise a customer can check against the parcel in
  // their hands. What replaces it is the mechanism that IS true and is already
  // claimed under "How it's made".
  // The strengths match the marquee below: 80 mg is a 7OH tablet (Spearmint),
  // 100 mg is the mitragynine tablet — hence "tablets" rather than "7OH
  // tablets", which would be false of the 100.
  { k: 'Calibrated strengths', v: '15 / 30 / 50 / 80 / 100 mg tablets, each pressed to a set recipe' },
  // 🔴 The billing company is NOT named here, and that is the whole point of
  // this wording (owner, 2026-10-08: *"a customers wife googled ember peaks Inc
  // and it came up 7oh related, search engines must have picked it up from my
  // site"*). It had been named, and this line is the sentence Google was
  // quoting back — see CLAUDE.md → "The billing name is not on any crawlable
  // page". The promise is unchanged; only the string a search engine can index
  // is gone. The real name is still on /cart and in the order email, which are
  // noindex and robots-disallowed.
  { k: 'Discreet, start to finish', v: 'Plain unmarked packaging, and card statements never read 7OHYEA or name a product' },
  { k: 'Research use only', v: 'Supplied for analytical and laboratory work. Not intended for human consumption' },
];

// Slim moving trust banner — small, subtle motion that signals an established brand.
const MARQUEE = [
  'Third-party tested powders',
  'Calibrated 15 / 30 / 50 / 80 / 100 mg',
  'Shipped discreetly from BC',
  // The client asked for a tax line on the banner. It is here AND on the
  // product page, deliberately: this bar is aria-hidden and moving, so it is
  // decorative reinforcement rather than the disclosure itself. The line a
  // customer can actually read while deciding sits beside the price.
  TAX_NOTE,
  // Names no company, for the reason on the reassurance line above.
  'Card statement never says 7OHYEA',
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
              <p className="faq-a">{f.a}</p>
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
  // 🔴 The H1 is a CODE constant now, and `site_content.home_headline` is
  // deliberately NOT read (owner-approved 2026-11-28 brief). It used to be
  // fetched from `/api/content` — a route since DELETED, because it served
  // every `site_content` row to anyone who asked, including the e-Transfer
  // bank security answer — and would silently override this string: the
  // standing site_content trap (free shipping, the Standard/Express menu, the
  // chat auto-reply address all outlived the code in those rows). A stale row
  // would have kept "clinical research" on the page's only H1 after this edit
  // shipped, with nothing in a diff to show it. Change it here, and leave the
  // row inert (or delete it). '\n' splits the display after "Canada." — the
  // second line renders in the italic style below.
  const headline = 'Buy 7OH and MGM-15 tablets in Canada.\nLab-tested, pressed in BC.';
  const [testimonials, setTestimonials] = useState<{ q: string; name: string; role: string }[]>([]);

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
        <div className="wrap hero-banner" style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingTop: 36, paddingBottom: 38 }}>
          <div className="grid-hero">
            <div>
              {/* 🔴 Each child of this column carries a `hero-row-*` class and the
                  mobile running order is set from THOSE, not from :nth-child.
                  It used to be positional, and the numbering silently went stale
                  the moment the eyebrow above the countdown was deleted: every
                  selector then addressed the element after the one its comment
                  named, so the headline — meant to sit below the photo — rendered
                  third, at the top of the phone screen, which is what the client
                  was looking at when he asked for it to go. Nothing errors; the
                  page just quietly reorders itself. Classes cannot drift. */}
              <AnimateIn className="hero-row-logo">
                <div className="hero-brand-repeat" style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 20 }}>
                  <Image src="/logo-lockup-dark.png" alt="7OHYEA" width={137} height={32} style={{ objectFit: 'contain' }} priority />
                </div>
              </AnimateIn>
              {/* 🔴 The "Research-grade · made & shipped in British Columbia"
                  eyebrow that sat here is REMOVED (owner, 2026-09-06). It was
                  the third thing above the fold saying the same thing: the
                  marquee bar directly above it already carries "Third-party
                  lab-tested" and "Shipped discreetly from BC", and the timer
                  below ends with "from Nanaimo". Its only other job was to
                  delay the countdown by a line.

                  It read `home_eyebrow` from `site_content`, so that row is now
                  unused — left in the table rather than deleted, since a row
                  nothing reads is harmless and dropping data is not. */}
              <AnimateIn delay={1} className="hero-row-timer">
                {/* Classed, not an inline margin: this gap and the box's own are
                    what pay for the payment marks' height on a phone, and an
                    inline style outranks the media query that does it. */}
                <div className="hero-timer-wrap"><ShippingCountdown /></div>
              </AnimateIn>
              {/* 🔴 THE HEADLINE IS GONE FROM THE HERO ON BOTH BREAKPOINTS.
                  Client, 2026-09-07: "just delete 'research grade…' text on
                  mobile or move it way down somewhere below the email box if it
                  may be important for SEO or legal reasons", and then "can you
                  also change it in Desktop". It IS important — this is the home
                  page's only H1 and it carries the head terms — so it moved
                  rather than being deleted, and it now renders once, below the
                  email panel, at every width (see `home-h1` further down).
                  🔑 One element, one mount point. The phone-only version of this
                  change needed a second copy of the sentence in the hero for
                  desktop; going the whole way removes that duplicate along with
                  it, which is the better shape — a second copy drifts. (The text
                  was admin-editable via `home_headline` until the 2026-11-28
                  brief; it is a code constant now.)
                  History: the hero headline was `clamp(2.1rem, 6.2vw, 5.4rem)`,
                  an 86px line at 1440px that pushed the first product below the
                  fold on desktop on its own. It was sized down on 2026-09-06 and
                  is now out of the hero altogether. */}
              {/* 🔴 THE HERO PARAGRAPH IS DELETED (owner, 2026-09-06: "delete
                  the text 'consistent alkaloid content......etc'").
                  
                  🔑 Why it could not be found by grepping `src` the first time
                  he asked: it was never in the code. This element rendered
                  `home_subtext` from the `site_content` table, so the sentence
                  on screen was the agency's, and the string in the source was
                  only the fallback for a database that could not answer. Same
                  lesson as the free-shipping claim that survived a whole code
                  sweep inside a chat FAQ row: when copy is being retired, the
                  table is part of the search.
                  
                  Deleting the ELEMENT rather than editing the row is what makes
                  this stick — there is now nowhere for any value of
                  `home_subtext` to appear, so it cannot come back through a
                  SQL edit nobody remembers making.
                  
                  ⚠️ An earlier note here argued this paragraph had to stay
                  because it carried the research-use framing. That was right
                  about the framing and wrong about this element being the only
                  place it lives. It is still on the page, in REASSURANCE below
                  the products: "Research use only — supplied for analytical and
                  laboratory work. Not intended for human consumption." The age
                  gate, /legality, /shop's H1 and every product page carry it
                  too. Check that before deleting any of THOSE. */}
              {/* 🔴 ONE button. "About our 7OH" is deleted (client, 2026-09-07).
                  It went to /learn, which is still in the header nav on desktop
                  and in the phone menu sheet as "Handling & Purity", so nothing
                  became unreachable — the hero simply stopped offering reading
                  as an alternative to shopping, on a storefront whose whole
                  complaint has been time-to-product. */}
              {/* 🔴 EXPRESS SHIPPING, above the button (client, 2026-09-09):
                  "that info is more important at first glance". It takes the
                  slot the three stats had, and the stats move onto the bottom of
                  the photo — so the phone gains this without losing that, and
                  her face stays where it lands today.

                  ⚠️ THE COPY IS NOT WHAT WAS ASKED FOR, DELIBERATELY. The
                  request was "express 1-2 day shipping available *most of
                  Canada*". Two problems, and the first is the real one:
                  dispatch is from Nanaimo, and Xpresspost from Vancouver Island
                  is 1-2 business days inside BC but 3-5 to Ontario, Quebec and
                  the Maritimes — which between them are about 61% of the
                  country's population. So "1-2 days for most of Canada" is not
                  approximate, it is backwards. Second, `shippingCopy.test.ts`
                  fails the build on a named tier carrying a transit promise,
                  because that exact claim ("Standard 2-4, Express 1-2") was on
                  the old site, then in the chat rows, and had to be stripped
                  twice.
                  What is TRUE and says the same thing: these are the only two
                  services the store sells (see shipServices.ts — Xpresspost and
                  Purolator Express, nothing slower), and the carrier's own
                  arrival date is on screen at checkout. If real transit data
                  ever backs a number, put it here per region rather than as one
                  national claim. */}
              <AnimateIn delay={2} className="hero-row-express">
                <div className="hero-express">
                  <svg className="hero-express-icon" width="22" height="22" viewBox="0 0 24 24" fill="none"
                       stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M13 3 4 14h6l-1 7 9-11h-6l1-7Z" />
                  </svg>
                  <div className="hero-express-copy">
                    <strong>Express shipping, Canada-wide</strong>
                    <span>Arrival date shown at checkout</span>
                  </div>
                </div>
              </AnimateIn>
              <AnimateIn delay={3} className="hero-row-cta">
                <div className="hero-cta-row" style={{ display: 'flex', gap: 10, marginBottom: 22, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Link href="/shop" className="btn btn-primary btn-lg hero-cta">Shop the catalog</Link>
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

              {/* On a phone this row is positioned over the bottom of the photo
                  (see .hero-stats in the mobile block) rather than sitting above
                  it in the flow, which is what makes room for the express line
                  without moving anything down. CSS only — one copy of the
                  markup, and desktop is untouched. */}
              <div className="hero-stats" style={{ display: 'flex', gap: 26, flexWrap: 'wrap' }}>
                {[
                  { n: '100%', l: 'powders third-party tested' },
                  { n: '15–100 mg', l: 'calibrated tablet strengths' },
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
            <div className="hero-scroll-cue" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, marginTop: 30 }}>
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
          shop, is worse than the section not being there.

          Its padding and the heading's margin live in CSS (`.home-picks`), not
          inline: "move everything closer together accordingly" is a phone-only
          change, and an inline style outranks a media query — the same trap as
          .buy-row and .nl-copy. Desktop keeps the values it had. */}
      {featured.length > 0 && (
      <section className="wrap home-picks">
        <AnimateIn>
          <div className="home-picks-head" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
            {/* The "Where most people start" eyebrow above this is deleted
                (client, 2026-09-07). Same instruction as the hero's own eyebrow
                a day earlier: a label whose only job is to delay the heading by
                a line, on the section people came for. */}
            <div>
              <h2 className="display" style={{ fontSize: 32 }}>Top Picks</h2>
            </div>
            <Link href="/shop" className="btn btn-ghost">Shop 7OH in Canada →</Link>
          </div>
        </AnimateIn>
        {/* `product-rail` + the item count: with fewer products ticked than the
            grid has columns, the row caps to their real width and centres
            rather than stranding the empty tracks on the right. Two were
            ticked, which left 598px of nothing — see productRail.ts. */}
        <div className="grid-4col product-rail" style={railVars(featured.length)}>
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

      {/* 🔴 THE PAGE'S <h1> — moved here from the hero, at every width. The
          client asked for it to stop taking the top of the screen on a phone
          ("delete 'research grade…' text on mobile or move it way down
          somewhere below the email box if it may be important for SEO"), then
          for the same on desktop. It IS important — the only H1 on the home
          page, carrying the head terms — so it moved rather than being deleted.
          Quiet type: it is a statement of what the store is, not a headline
          competing with Top Picks above it.
          ⚠️ ONE element, ONE mount point, at both breakpoints. The phone-only
          version of this needed a second copy of the sentence in the hero for
          desktop to keep showing it; that copy is gone. Keep it that way — a
          duplicate drifts. (`home_headline` is no longer read at all since the
          2026-11-28 brief; see the `headline` constant above.) */}
      <AnimateIn className="home-h1">
        <section className="wrap" style={{ padding: '0 32px 30px' }}>
          <h1 className="display home-h1-below">
            {headline.split('\n').map((line, i) =>
              i === 1 ? (
                <span key={i} className="serif-italic" style={{ display: 'block', fontSize: '0.96em', color: 'var(--ink-3)' }}>{line}</span>
              ) : (
                <span key={i}>{line}{headline.includes('\n') && i === 0 && <br />}</span>
              )
            )}
          </h1>
        </section>
      </AnimateIn>

      {/* HOW IT'S MADE — sits BELOW the products, deliberately (see above).
          🔴 REWRITTEN 2026-09-06 to match what actually happens. See the note
          at the top of this file on WHERE THE TESTING HAPPENS: the powders are
          third-party tested before they are pressed; the finished tablets are
          not tested after production. Every sentence here is now about the
          material and the specification, never about a finished-tablet test.
          Deliberately conservative for the usual reasons too. What it must NOT
          say, and does not: "GMP", "pharmaceutical grade", "Health Canada
          approved", or anything therapeutic. */}
      <section className="wrap" style={{ padding: '64px 32px 8px' }}>
        <AnimateIn>
          <div style={{ marginBottom: 30 }}>
            <span className="eyebrow" style={{ marginBottom: 12 }}>How it&apos;s made</span>
            <h2 className="display" style={{ fontSize: 32, marginBottom: 12 }}>
              Formulated and pressed in British Columbia.
            </h2>
            <p style={{ fontSize: 16, lineHeight: 1.7, color: 'var(--ink-2)', maxWidth: 640 }}>
              Every tablet is made using our own formulation and specifications, at a local facility
              in British Columbia, from the same powders we sell. Those powders are third-party
              lab-tested before anything is pressed. Nothing is repackaged from an unknown source.
            </p>
          </div>
        </AnimateIn>
        <div className="grid-reassurance" style={{ borderTop: '1px solid var(--line)' }}>
          {[
            // 🔴 No strength list here (client, 2026-09-09). It named 15, 30 and
            // 50 while the catalogue also sells 80 mg (Spearmint) and a 100 mg
            // mitragynine tablet — so the claim silently EXCLUDED two strengths
            // from the one thing this card is about. A list of doses in prose is
            // a copy of the catalogue that nothing keeps in step; "our tablets"
            // stays true as the range changes.
            { k: 'One formulation per strength',
              v: 'Our tablets are pressed to set recipes rather than mixed to order, so a repeat purchase matches the last one.' },
            { k: 'Made here, not imported',
              v: 'Production and dispatch both happen in British Columbia. No border crossing, no third-party repackaging in between.' },
            { k: 'The powder is tested first',
              v: 'The 7OH, MGM-15 and mitragynine powders are third-party lab-tested for alkaloid content and purity before they go into a tablet.' },
            { k: 'You can see the input material',
              v: 'The powders the tablets are pressed from are sold here too, so the material behind a tablet is not something you have to take on trust.' },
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
            <p style={{ fontSize: 15.5, margin: '14px auto 0' }}>
              <Link href="/7oh-near-me" style={{ fontWeight: 700, textDecoration: 'underline' }}>Looking for 7OH near me? See how delivery works →</Link>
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
