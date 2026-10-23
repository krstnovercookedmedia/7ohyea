'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import ErrorBoundary from '@/components/ErrorBoundary';
import { SkeletonProductCard } from '@/components/Skeleton';
import AnimateIn from '@/components/AnimateIn';
import NewsletterSignup from '@/components/NewsletterSignup';
import ShippingCountdown from '@/components/ShippingCountdown';
import { PRODUCTS, CATEGORIES, STRENGTHS } from '@/lib/products';
import type { Product } from '@/lib/products';
import { fetchWithTimeout } from '@/lib/fetchTimeout';
import { ecommerce } from '@/lib/gaEcommerce';
import { useFavorites, useHydrated } from '@/lib/favorites';


export default function ShopPage() {
  const [cat, setCat] = useState('all');
  const [strength, setStrength] = useState('all');
  const [sort, setSort] = useState('featured');
  const [likedOnly, setLikedOnly] = useState(false);
  const [search, setSearch] = useState('');
  // Seeded with the built-in catalogue, and that is deliberate even though the
  // blog's equivalent is not.
  //
  // This is a client component, so the initial state IS the server-rendered
  // HTML — seeding it empty would strip every product out of /shop's markup for
  // a crawler, which is the regression the age-gate work existed to fix. The
  // built-in seventeen are approximately the real catalogue, so rendering them
  // server-side and correcting on hydration is honest. The blog's six are not
  // approximately anything: they were deleted, so seeding them would serve
  // articles that no longer exist.
  //
  // What was actually broken is below — the response was thrown away when it
  // came back empty, so emptying the catalogue in /admin changed nothing here.
  const [products, setProducts] = useState<Product[]>(PRODUCTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // Saved products live in localStorage, so they don't exist during SSR or on
  // the first client render. `hydrated` gates anything that would otherwise
  // render one value on the server and another a frame later — see the note on
  // useHydrated in lib/favorites.
  const favIds = useFavorites(s => s.ids);
  const hydrated = useHydrated();
  const favCount = hydrated ? favIds.length : 0;

  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      // `?? []` rather than a length check: an empty catalogue is an answer.
      // The catch leaves the seeded PRODUCTS in place and raises the notice
      // above the grid — an empty shop is the worst failure a store has, and a
      // dropped request must never look like one.
      .then(d => setProducts(d.products ?? []))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  // GA4 `view_item_list`, once per page view, after the live catalogue has
  // landed (or failed and left the seed in place) — firing on the seed would
  // report prices the shop is about to correct.
  const listedRef = useRef(false);
  useEffect(() => {
    if (loading || listedRef.current || !products.length) return;
    listedRef.current = true;
    ecommerce.viewItemList(products, 'shop');
  }, [loading, products]);

  // ── Filters derived from the catalogue, not hardcoded ─────────────────────
  //
  // 🔴 They used to be two literal arrays, and the catalogue outgrew them. By
  // the time this was reported, `powder` (5 products), `sr17018` (2) and the
  // 80 mg tablet had no chip at all — reachable only by search or a direct
  // link. Adding a product simply did not add it to the filters, and nothing
  // said so. Deriving them means that can't happen again.
  const catsPresent = CATEGORIES.filter(
    c => c.id === 'all' || products.some(p => p.cat === c.id));

  // 🔴 Strengths are scoped to the SELECTED CATEGORY, which is the actual fix
  // for the reported bug. "Mitragynine" used to sit in the strength row as
  // `pure`, matching exactly one product — so 50 mg + Mitragynine matched
  // nothing and the shop went blank, which reads as "sold out" rather than "bad
  // filter combination". Now a strength chip only exists if the current
  // category has products at that strength, so an empty grid cannot be reached
  // by chips at all. Mitragynine is a category now, where it belongs: it is a
  // compound, not a dose.
  const inCat = products.filter(p => cat === 'all' || p.cat === cat);
  const strengthsPresent = Object.keys(STRENGTHS)
    .filter(id => inCat.some(p => p.strength === id));

  // Selecting a category the current strength doesn't exist in resets the
  // strength rather than showing nothing — "clicking mit should clear the 50mg".
  // Computed during render rather than in an effect, so there is no frame where
  // the grid is empty before a state update lands.
  const activeStrength = strength !== 'all' && !strengthsPresent.includes(strength)
    ? 'all' : strength;

  const q = search.toLowerCase();
  let list = products.filter(p =>
    (cat === 'all' || p.cat === cat) &&
    (activeStrength === 'all' || p.strength === activeStrength) &&
    // Composes with the other filters rather than replacing them, so "liked
    // 30 mg" is a thing you can ask for. Held off until hydrated, or the first
    // paint would filter against an empty list and flash "no products".
    (!likedOnly || (hydrated && favIds.includes(p.id))) &&
    (!q || p.name.toLowerCase().includes(q) || p.blurb.toLowerCase().includes(q) || p.mg.toLowerCase().includes(q))
  );
  if (sort === 'low') list = [...list].sort((a, b) => a.price - b.price);
  if (sort === 'high') list = [...list].sort((a, b) => b.price - a.price);
  if (sort === 'rated') list = [...list].sort((a, b) => b.rating - a.rating);

  return (
    <div className="rise">
      {/* Header band */}
      <section style={{ background: 'var(--card)', borderBottom: '1px solid var(--line)' }}>
        <div className="wrap shop-hero-wrap" style={{ padding: '44px 32px 40px' }}>
          <AnimateIn>
            {/* Decorative on a phone: the headline underneath says "the shop"
                more plainly than a 10px caption does, and it costs 32px of the
                first screen. Hidden by CSS rather than removed, so the desktop
                band keeps its structure. */}
            <span className="eyebrow shop-hero-eyebrow" style={{ marginBottom: 14 }}>The shop</span>
          </AnimateIn>
          <AnimateIn delay={1}>
            <div className="shop-hero-row" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
              {/* 40px was a three-line headline on a phone before a single
                  product was visible. The client quoted this exact sentence as
                  the thing nobody reads. It is KEPT -- it is the research-use
                  framing the age gate and /legality rest on -- and sized as the
                  standing statement it is rather than as a page title. */}
              <h1 className="display shop-hero-title" style={{ maxWidth: 520 }}>
                Lab-tested, research-grade 7OH, calibrated for your studies.
              </h1>
              {/* Two sentences doing different jobs, so they are separately
                  droppable. The first is a trust claim and survives on a phone;
                  the second explains two controls that are three inches below it
                  and clearly labelled, so on a phone it is 45px spent telling
                  someone to use a dropdown they can already see. */}
              <p className="shop-hero-lede" style={{ fontSize: 14.5, color: 'var(--ink-3)', maxWidth: 280, lineHeight: 1.55 }}>
                Every item links to its certificate of analysis.{' '}
                <span className="shop-hero-lede-2">Filter by strength or format to match your protocol.</span>
              </p>
            </div>
          </AnimateIn>
        </div>
      </section>

      <section className="wrap shop-controls" style={{ padding: '30px 32px 40px' }}>
        {/* Search */}
        <div className="shop-search" style={{ position: 'relative', marginBottom: 18 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
            <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
          </svg>
          <input
            type="search"
            placeholder="Search products…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              width: '100%', padding: '11px 14px 11px 40px', fontFamily: 'var(--sans)',
              fontSize: 14.5, border: '1px solid var(--line)', borderRadius: 'var(--r-pill)',
              background: 'var(--paper)', color: 'var(--ink)', outline: 'none',
            }}
            onFocus={e => (e.target.style.borderColor = 'var(--forest)')}
            onBlur={e => (e.target.style.borderColor = 'var(--line)')}
          />
        </div>

        {/* 🔴 DROPDOWNS, not chip rows (owner's instruction via the client,
            2026-09-06: "can we use dropdown instead? so that it won't take a lot
            of space"). On a 390px phone the chips ran to FIVE wrapped rows —
            six categories, seven strengths — and pushed the first product most
            of a screen further down, on the page whose whole job is showing
            products. Two <select>s and the sort control fit on one or two.

            Native <select> rather than a custom menu, deliberately: on a phone
            it opens the OS picker, which is a better control than anything
            rebuilt here, and it is keyboard- and screen-reader-correct for
            free. The chips were prettier at three options and became a wall at
            thirteen.

            The lists are still derived from the catalogue — see above — so a
            new category still appears on its own, and a strength still only
            appears if the chosen category has products at it. */}
        <div className="shop-filter-row">
          <label className="shop-filter">
            <span className="shop-filter-label">Product</span>
            <select
              className="shop-select"
              value={cat}
              onChange={e => setCat(e.target.value)}
            >
              {catsPresent.map(c => (
                <option key={c.id} value={c.id}>
                  {c.label}
                  {c.id !== 'all' ? ` (${products.filter(p => p.cat === c.id).length})` : ''}
                </option>
              ))}
            </select>
          </label>

          {/* Hidden when the chosen category has one strength or none: a control
              whose only options select the same products twice is noise. */}
          {strengthsPresent.length > 1 && (
            <label className="shop-filter">
              <span className="shop-filter-label">Strength</span>
              <select
                className="shop-select"
                value={activeStrength}
                onChange={e => setStrength(e.target.value)}
              >
                <option value="all">All strengths</option>
                {strengthsPresent.map(id => (
                  <option key={id} value={id}>
                    {STRENGTHS[id].label} ({inCat.filter(p => p.strength === id).length})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="shop-filter">
            <span className="shop-filter-label">Sort</span>
            <select
              className="shop-select"
              value={sort}
              onChange={e => setSort(e.target.value)}
            >
              <option value="featured">Featured</option>
              <option value="low">Price: low → high</option>
              <option value="high">Price: high → low</option>
              <option value="rated">Top rated</option>
            </select>
          </label>
        </div>

        <div className="shop-filter-meta">
          <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>
            {list.length} {list.length === 1 ? 'product' : 'products'}
          </span>
          {/* Saved items stays a toggle rather than joining a dropdown: it
              stacks with the other two ("liked 30 mg"), which an option in a
              single-choice menu cannot express. Rendered only once there is
              something to show — an always-visible "Liked (0)" on a first visit
              advertises a feature the visitor cannot use yet. */}
          {(favCount > 0 || likedOnly) && (
            <button
              className={'chip' + (likedOnly ? ' active' : '')}
              onClick={() => setLikedOnly(v => !v)}
              aria-pressed={likedOnly}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill={likedOnly ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ marginRight: 2 }}>
                <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>
              </svg>
              Liked{favCount > 0 ? ` (${favCount})` : ''}
            </button>
          )}
          {/* 🔴 "Can you also add the shipping time in the Shop?" (client,
              2026-09-09). It goes in THIS row rather than the hero band because
              the row already exists and already has the horizontal space: on a
              desktop the line sits hard right of the product count and the first
              product does not move at all. See "/shop above the fold" —
              measured, not eyeballed, and the phone cost is recorded there.

              Directly above the grid is also where it is read: "25 products …
              ships today, order in 3:24" is the answer to the client's own brief
              ("when am I gonna get it, when will it ship") at the moment the eye
              lands on the products. */}
          <ShippingCountdown variant="inline" />
        </div>

        {/*
          A failed /api/products used to replace the whole grid with the words
          "Could not load products. Showing defaults." — which showed no products
          at all, so the message was false and the shop was empty. `products`
          state is seeded from the built-in catalogue and is never cleared, so the
          defaults are always there to render: this is now a notice ABOVE the
          grid, not instead of it. An empty shop is the worst failure a store has.
        */}
        {error && (
          <div role="status" style={{ marginBottom: 18, padding: '10px 14px', fontSize: 13, color: 'var(--ink-2)', background: 'var(--warn-bg)', border: '1px solid var(--warn)', borderRadius: 'var(--r-sm)' }}>
            Live prices couldn&apos;t be loaded just now. Showing our standard catalogue.
          </div>
        )}

        {/* Grid */}
        <ErrorBoundary>
          {loading ? (
            <div className="shop-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 22 }}>
              {Array.from({ length: 6 }).map((_, i) => <SkeletonProductCard key={i} />)}
            </div>
          ) : list.length ? (
            <div className="shop-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 22 }}>
              {list.map((p: Product) => (
                <div key={p.id}>
                  <ProductCard p={p} href={`/product/${p.id}`} />
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--ink-3)' }}>
              {/* Three different reasons for an empty grid, and offering
                  "Clear filters" for the third is a dead end — there are no
                  filters to clear when the catalogue itself is empty. */}
              {products.length === 0
                ? "Our catalogue is being updated. Nothing is available to order right now — please check back shortly."
                : likedOnly && favCount === 0
                  ? "You haven't saved anything yet. Tap the heart on a product to keep it here."
                  : 'No products match those filters.'}
              {products.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => { setCat('all'); setStrength('all'); setSearch(''); setLikedOnly(false); }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          )}
        </ErrorBoundary>
      </section>

      {/* Email capture, straight after the grid (owner, 2026-09-06 — the same
          box as the home page). It goes HERE rather than at the foot of the
          page: below this sits ~900 words of SEO prose that a shopper scrolls
          past rather than reads, and anything after it is asking someone who
          has already left. The person worth asking is the one who has just
          finished looking at the products.
          Shared component, not a copy — see NewsletterSignup.tsx. */}
      <AnimateIn>
        <NewsletterSignup spacing="section" placement="shop" />
      </AnimateIn>

      {/* SEO content */}
      <section style={{ borderTop: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '72px 32px', maxWidth: 860 }}>
          <AnimateIn>
            <span className="eyebrow" style={{ marginBottom: 18 }}>Research supply</span>
          </AnimateIn>
          <AnimateIn delay={1}>
          <h2 className="display" style={{ fontSize: 36, marginBottom: 20, lineHeight: 1.1 }}>
            7OH Tablets for Clinical Research in Canada
          </h2>
          <p style={{ fontSize: 16, lineHeight: 1.72, color: 'var(--ink-2)', marginBottom: 40 }}>
            Buy 7OH tablets here in Canada for your controlled studies. Check our official lab supply catalog above. Our Canadian 7OH products are not intended for human consumption. Developed for analytical research only.
          </p>

          {/* The legality answer stays OUT of the accordion: "is this legal
              where I am" is a real buying question, not filler, and hiding it
              sends people to Google it instead. */}
          <div style={{ marginBottom: 40 }}>
            <div style={{ background: 'var(--sage-tint)', borderRadius: 'var(--r-lg)', padding: '28px 32px', border: '1px solid var(--line)' }}>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14, color: 'var(--forest-deep)' }}>Is 7OH Legal in Canada?</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)' }}>
                In Canada, 7-hydroxymitragynine is not listed as a controlled substance under the
                Controlled Drugs and Substances Act (CDSA), so it is not illegal to purchase or possess
                for research purposes. It is not approved for human consumption. Provincial laws vary
                and can change, so confirm the rules where you are.
              </p>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)', marginTop: 14 }}>
                <Link href="/legality" style={{ color: 'var(--forest-deep)', fontWeight: 600 }}>
                  Read the full answer, including what research-use-only means for your order →
                </Link>
              </p>
            </div>
          </div>

          {/* One <details>, not six. Real HTML rather than a React toggle, so the
              prose is in the DOM whether or not it is open — Google indexes
              accordion content normally, and this block is why the page ranks
              for "buy 7OH Canada". Collapsing it is a layout decision, not an
              SEO one; fetching it on click would be the mistake.
              ~900 words used to sit between the grid and the footer, which a
              shopper only ever scrolls past. */}
          <details className="shop-seo-more">
            <summary>
              <span>More about research-grade 7OH in Canada</span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6"/></svg>
            </summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 48, paddingTop: 34 }}>

            <div>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14 }}>Buy 7OH Research Grade Tablets in Canada</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)' }}>
                Research teams across Canada rely on 7OH Canada tablets for various analytical and structured study environments. To support these needs, 7OHyea offers tablets in calibrated strengths of 15 mg, 30 mg, and 50 mg that meet the specific requirements of laboratories. These sizes ensure consistent availability of 7-OH reference material for use in comparative studies, controlled workflows, and research requiring stable and reproducible alkaloid measurements. Whether referencing &ldquo;buy 7-OH Canada&rdquo; specifications or integrating 7OH structures into method development, 7OHyea offers reliable, domestic access to high-quality formulations. All orders are processed and shipped from British Columbia, Canada, ensuring fast and dependable delivery. All materials are intended strictly for research and laboratory purposes.
              </p>
            </div>

            <div>
              {/* 🔴 Rewritten 2026-09-06. This paragraph made three claims about
                  the finished tablet — that it was lab-tested, that a certificate
                  matched its batch number, and that a report stated its measured
                  alkaloid content per tablet. None is true: the tablets are not
                  tested after pressing. The lab work is real and happens to the
                  powder. See the note at the top of src/app/page.tsx. */}
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14 }}>How the material is verified</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)' }}>
                The 7OH, MGM-15 and mitragynine powders are tested by an independent ISO
                17025-accredited lab before any tablet is pressed, and the certificate of analysis for
                that material is linked from each product page. It states the alkaloid content and
                purity of the powder, heavy-metal limits and a microbial screen. Tablets are then made
                from it to our own formulation and specifications, at a local facility in British
                Columbia — the pressed tablets are not separately tested. Nothing is repackaged from an
                unknown source. This product is not for human consumption.
              </p>
            </div>

            <div>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14 }}>What is 7OH?</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)' }}>
                7-hydroxymitragynine (7OH) is a naturally occurring alkaloid found in the leaves of <em>Mitragyna speciosa</em>, better known as Kratom. It is one of the most-studied compounds derived from Kratom, researched for its potential effects on opioid receptors in the brain. 7OH is widely studied for its analgesic properties, as well as its potential mood-influencing and sedative effects. It has not been approved for human consumption or medical use. Our 7OH is supplied strictly for research purposes, intended for use in controlled laboratory environments where scientists and professionals can conduct experiments to understand its potential applications.
              </p>
            </div>


            <div>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14 }}>7OH Dosage Guide Canada</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)', marginBottom: 16 }}>
                While our 7OH product is not for human consumption, the appropriate dosage for laboratory use depends on the type of experiments being conducted and the specific protocol. Always ensure that you follow standard safety protocols when handling research chemicals, including use of protective equipment, proper ventilation, and adherence to your institution&apos;s health and safety guidelines. Key factors to consider:
              </p>
              <ul style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)', paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <li><strong style={{ color: 'var(--ink)' }}>Purity of the compound</strong>: higher purity 7OH leads to more predictable and consistent results in experiments.</li>
                <li><strong style={{ color: 'var(--ink)' }}>Type of research</strong>: different study designs may require different quantities of the chemical.</li>
                <li><strong style={{ color: 'var(--ink)' }}>Safety guidelines</strong>: always follow your institution&apos;s handling procedures.</li>
              </ul>
            </div>

            <div>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14 }}>7OH Effects Canada</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)' }}>
                7OH is known for its analgesic and sedative effects, and research has suggested that it may interact with opioid receptors in the brain. However, the full range of 7OH effects remains under study. These effects are only relevant in controlled research environments and are not an indication of safety for human consumption. Researchers use 7OH to gain deeper insights into its possible interactions with the body, its pain-relieving properties, and its potential to influence various neurological pathways.
              </p>
            </div>

            </div>
          </details>

          <div style={{ marginTop: 52, padding: '20px 24px', background: 'var(--warn-bg)', borderRadius: 'var(--r)', border: '1px solid rgba(180,83,9,.15)' }}>
            <p style={{ fontSize: 13, color: 'var(--warn)', lineHeight: 1.6 }}>
              <strong>Disclaimer:</strong> Our 7OH product is strictly for research use only and is not intended for human consumption. Always follow local regulations and safety guidelines when handling research chemicals.
            </p>
          </div>
          </AnimateIn>
        </div>
      </section>
    </div>
  );
}
