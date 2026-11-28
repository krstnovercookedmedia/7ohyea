'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import ErrorBoundary from '@/components/ErrorBoundary';
import { SkeletonProductCard } from '@/components/Skeleton';
import AnimateIn from '@/components/AnimateIn';
import NewsletterSignup from '@/components/NewsletterSignup';
import ShippingCountdown from '@/components/ShippingCountdown';
// ⚠️ `CATEGORIES` / `STRENGTHS` are no longer imported here — the dropdowns
// that read them are gone. They are NOT dead: /admin derives its own Category
// and Strength menus from them and `gaEcommerce` sends `item_category` from
// them, so the taxonomy is still load-bearing, just not on this page.
import { PRODUCTS } from '@/lib/products';
import { SITE } from '@/config/site';
import type { Product } from '@/lib/products';
import { fetchWithTimeout } from '@/lib/fetchTimeout';
import { ecommerce } from '@/lib/gaEcommerce';
import { useFavorites, useHydrated } from '@/lib/favorites';


export default function ShopPage() {
  // 🔴 NO SEARCH, NO CATEGORY/STRENGTH/SORT CONTROLS (owner, 2026-11-15:
  // "I'm thinking we can as also just get rid of this search function and
  // these drop down menus, I've only got 16 products and there probably won't
  // be any more, I don't think anyone really needs this or uses it").
  //
  // 🔑 Sixteen products is the whole argument. Filtering earns its place on a
  // catalogue you cannot take in at a glance; at sixteen the controls cost
  // three rows at the top of the one page whose job is showing products —
  // which is the brief this page was already rebuilt around once ("people have
  // no attention span, they want product and price right there").
  //
  // ⚠️ The LIKED toggle stays. It is neither a search box nor a dropdown, it
  // renders only once the customer has saved something, and it is the only
  // route to saved products from /shop. So does `.shop-filter-meta` below —
  // it carries the product count and the dispatch countdown, which were
  // separately asked for and are not filters.
  //
  // ⚠️ Sorting is gone with them, so the grid is now always in the order
  // `sort_order` gives it — the order set by the arrows and drag-and-drop in
  // /admin → Products. That control existed and was being overridden by a
  // "Featured" default nobody chose; it is now the only order there is.
  //
  // To bring any of it back: `git show 0aa04a8:src/app/shop/page.tsx` has the
  // whole implementation — search box, both derived <select>s and the sort
  // menu — rather than a starting point. `CATEGORIES` / `STRENGTHS` are
  // untouched in `products.ts` and still drive /admin's own menus and GA4's
  // `item_category`, so nothing about the taxonomy was lost.
  const [likedOnly, setLikedOnly] = useState(false);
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

  // The grid, in the order the catalogue gives it — `getProducts()` sorts by
  // `sort_order`, so this is exactly the order set in /admin → Products.
  //
  // ⚠️ Not re-sorted here. With the Sort menu gone a second ordering in this
  // file would be one nobody can see or change, quietly overriding the arrows
  // and the drag handle that exist to decide it.
  //
  // `likedOnly` is held off until hydrated: saved ids live in localStorage, so
  // the first paint would filter against an empty list and flash "nothing
  // saved" at someone who has saved things.
  const list = products.filter(p => !likedOnly || (hydrated && favIds.includes(p.id)));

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
              {/* ⚠️ The second sentence — "Filter by strength or format to
                  match your protocol." — went with the dropdowns on
                  2026-11-15. It was already hidden on a phone; left on desktop
                  it would have been the page telling the reader to use a
                  control that is no longer there. A page that describes its own
                  missing furniture reads as broken, not as simplified.
                  The trust claim is the half that was never about the
                  controls, so it stays at every width. */}
              <p className="shop-hero-lede" style={{ fontSize: 14.5, color: 'var(--ink-3)', maxWidth: 280, lineHeight: 1.55 }}>
                Every item links to its certificate of analysis.
              </p>
            </div>
          </AnimateIn>
        </div>
      </section>

      <section className="wrap shop-controls" style={{ padding: '30px 32px 40px' }}>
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
              {/* ⚠️ With the filters gone, Liked is the ONLY way to empty this
                  grid while the catalogue has products in it — so the third
                  branch is no longer "no products match those filters", which
                  would name controls the page does not have and leave the
                  reader hunting for them. It is a saved product that has since
                  been retired: eight are `active = false` on purpose, and a
                  heart outlives the product it was tapped on. */}
              {products.length === 0
                ? "Our catalogue is being updated. Nothing is available to order right now — please check back shortly."
                : favCount === 0
                  ? "You haven't saved anything yet. Tap the heart on a product to keep it here."
                  : "Nothing you've saved is available right now."}
              {products.length > 0 && likedOnly && (
                <div style={{ marginTop: 14 }}>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => setLikedOnly(false)}
                  >
                    Show all products
                  </button>
                </div>
              )}
            </div>
          )}
        </ErrorBoundary>

        {/* Category landing pages (2026-11-25 sprint). BELOW the grid on
            purpose: /shop's first product card was fought down to 421px on a
            phone, and a row above it would spend that. Crawlers follow it
            wherever it sits. */}
        <p style={{ marginTop: 28, fontSize: 14.5, color: 'var(--ink-3)' }}>
          Shop by range: <Link href="/7oh-tablets">7OH tablets</Link> · <Link href="/mgm-15">MGM-15</Link>
        </p>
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
            7OH Tablets for Laboratory Research in Canada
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
              {/* 🔴 Rewritten to the owner-approved 2026-11-28 brief. The old
                  paragraphs named opioid receptors, analgesic, sedative,
                  mood-influencing and pain-relieving effects, and gave a
                  "dosage guide" — health and dosing claims a research-use-only
                  store may not make, even framed as "researched for". Do not
                  reintroduce effects language here: what we can state is what
                  is in the material, not what it does. Headings were renamed
                  away from "Dosage Guide" / "Effects" for the same reason; the
                  URL slugs are untouched. */}
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14 }}>What is 7OH?</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)' }}>
                7-hydroxymitragynine (7OH) is an alkaloid found in the leaves of <em>Mitragyna speciosa</em> (kratom). Our 7OH is supplied for analytical and laboratory work only. It is not approved for human consumption or medical use, and it is not a drug, supplement or medical device.
              </p>
            </div>

            <div>
              {/* ⚠️ There is no dedicated COA page route in this app. Owner, 2026-11-28:
                  say to email the contact address to request COAs instead. The
                  address comes from SITE.contactEmail (never a literal — see
                  contactEmail.test.ts). Previously "COA page" linked to the how-to-read-a-COA
                  article, the nearest real page, rather than to a 404. */}
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14 }}>Handling and laboratory use</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)' }}>
                Quantities depend on the analytical method and your institution&apos;s protocol. Follow your institution&apos;s handling and safety procedures, including protective equipment and ventilation. Each tablet is pressed to a set recipe, so lot-to-lot results are consistent. To request lot COAs, email <a href={`mailto:${SITE.contactEmail}?subject=${encodeURIComponent('COA request')}`} style={{ color: 'var(--forest-deep)', fontWeight: 600 }}>{SITE.contactEmail}</a>.
              </p>
            </div>

            <div>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 14 }}>Testing and verification</h3>
              <p style={{ fontSize: 15.5, lineHeight: 1.72, color: 'var(--ink-2)' }}>
                We do not make claims about effects. What we can show is what is in the material: third-party lab results for alkaloid content and purity on every powder lot, and calibrated tablet strengths of 15, 30, 50, 80 and 100 mg. For the numbers, email <a href={`mailto:${SITE.contactEmail}?subject=${encodeURIComponent('COA request')}`} style={{ color: 'var(--forest-deep)', fontWeight: 600 }}>{SITE.contactEmail}</a> to request the lot COAs.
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
