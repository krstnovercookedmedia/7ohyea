'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { recordVisit } from '@/lib/recentlyViewed';
import { useCart } from '@/lib/cart';
import { supabase } from '@/lib/supabase';
import StickyBuyBar from '@/components/StickyBuyBar';
import ShippingCountdown from '@/components/ShippingCountdown';
import { funnel } from '@/lib/track';
import { ecommerce } from '@/lib/gaEcommerce';
import NewsletterInline from '@/components/NewsletterInline';
import RestockNotify from '@/components/RestockNotify';
import { PRODUCTS, STRENGTHS, packPrice, packTierLabel, packTiersFor, packCompareAt, packSavingPct, packOffered, productSupportsPacks, smallestPackFor, unitPrice, unitCompareAt, salePercentFor, coaSourcesFor, productAvailable } from '@/lib/products';
import type { Product } from '@/lib/products';
import ProductCard from '@/components/ProductCard';
import { CATEGORY_PAGES } from '@/lib/categoryPages';
import FavoriteButton from '@/components/FavoriteButton';
import Stars from '@/components/Stars';
import ReviewImages from '@/components/ReviewImages';
import Lightbox from '@/components/Lightbox';
import ReviewPager from '@/components/ReviewPager';
import { pageSlice } from '@/lib/reviewPaging';
import { fetchWithTimeout } from '@/lib/fetchTimeout';
import { MAX_REVIEW_IMAGES } from '@/lib/reviewUpload';
import { validateUpload, ALLOWED_UPLOAD_TYPES } from '@/lib/upload';
import { TAX_NOTE } from '@/lib/tax';
import { railVars, RAIL_COLUMNS } from '@/lib/productRail';
import { useProductSeed, useCatalogSeed, useReviewsSeed } from '@/components/ProductSeed';
import type { ProductReviews } from '@/lib/reviewTypes';

const MAX_QTY = 20;

// 🔴 No "How to read our COAs" / "View the COA guide" links and no "Request
// PDF" button on this page (owner, 2026-11-28): the COA itself is already in
// every product's image carousel, so both were pointing people away from the
// document they were looking at. Guarded by coaGuideLink.test.ts.

// One definition, shared with /api/reviews and the server seed (reviewTypes.ts).
type ReviewsData = ProductReviews;

export default function ProductPage() {
  const params = useParams();
  const id = params.id as string;
  // The layout has already resolved THIS product from the live catalogue. Seed with
  // it so a product added in /admin (absent from the bundled PRODUCTS) renders as
  // itself on the first paint instead of as products[0] until /api/products lands.
  const seed = useProductSeed();
  // 🔴 And seed the WHOLE catalogue from the live one when the server has it
  // (2026-12-21). The bundled `PRODUCTS` still carries retired products, so
  // starting from it put `mojito-15`, `fullspectrum-mint-15` and the old
  // powders in the related rail of every product page's server HTML — links a
  // crawler follows into redirects. The bundled list remains the fallback for
  // a failed server read, as before.
  const catalogSeed = useCatalogSeed();
  const [products, setProducts] = useState<Product[]>(() =>
    catalogSeed ? catalogSeed
      : !seed ? PRODUCTS
      : PRODUCTS.some(x => x.id === seed.id) ? PRODUCTS.map(x => (x.id === seed.id ? seed : x)) : [...PRODUCTS, seed]);
  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      // `?? []` rather than a length check: a catalogue the owner emptied is an
      // answer, and this page has to stop serving a product that was deleted.
      // The catch leaves the seeded PRODUCTS alone so a dropped request still
      // renders the page.
      .then(d => setProducts(d.products ?? []))
      .catch(() => {});
  }, []);
  const found = products.find(x => x.id === id) || products[0];
  // Every hook below reads `p`, so it can never be undefined — an early return
  // above them would change the hook order between renders. This stand-in only
  // holds the shape together; `found` is what decides whether the page renders
  // at all, checked once past the last hook.
  const p = found ?? PRODUCTS[0];
  const galleryImages = [p.img, ...(p.gallery || [])].filter((s): s is string => !!s);

  const [qty, setQty] = useState(1);
  // Watched by <StickyBuyBar/>: while this row is off screen the bar stands in
  // for it, so the buy action is reachable from anywhere on the page.
  const buyRowRef = useRef<HTMLDivElement>(null);
  // 🔴 The smallest size actually offered, not 1. A powder's ladder starts at
  // 0.5 g (5 tenths) or 0.1 g (1), so hardcoding 1 would preselect a quantity
  // with no tier button — packPrice() falls through to qty x price and quotes a
  // figure nothing on screen matches. Lazy initialiser so it is computed once.
  const [pack, setPack] = useState(() => smallestPackFor(p));
  // 🔴 **And re-seeded once the real catalogue lands.** The initialiser above
  // runs ONCE, against `products` while it is still the bundled `PRODUCTS` — so
  // for a product added through /admin, `products.find(id)` is undefined on the
  // first render and `p` is `products[0]`, a TABLET. `pack` was therefore
  // seeded to 1 and never moved: on a powder that renders as **0.1 g**, a size
  // the product does not sell, priced by `packPrice()`'s `qty x price`
  // fallback. Reported live on `MGM-15-powder` (*".5g of this keeps coming up
  // as .1g in the cart"*) after it had shipped real orders reading "0.1 g".
  //
  // ⚠️ It corrects an IMPOSSIBLE selection, never a deliberate one — without
  // `packOffered` this would reset the customer's own choice to the smallest
  // size every time the catalogue refreshed under them.
  useEffect(() => {
    setPack(prev => (packOffered(p, prev) ? prev : smallestPackFor(p)));
  }, [p]);
  // 🔴 Reviews open first (owner, 2026-09-06). What other customers said is the
  // question a shopper actually arrives with; "About" restates the product name
  // and the intended-use line, both of which are already further up the page.
  //
  // ⚠️ It is a plain default, not a conditional one. Choosing the tab based on
  // whether a product has reviews would open a different panel per product, and
  // the panel that opened would then change under a returning customer the day
  // a first review landed. A product with none shows the empty state, which
  // says "Be the first to review" and is a better invitation than a paragraph.
  const [tab, setTab] = useState('reviews');
  // A `#lab` (or `#reviews`, `#about`, `#dosing`) fragment opens that tab.
  // /learn's COA buttons link to `/product/<powder>#lab`, and landing on the
  // Reviews tab after clicking a button labelled COA would look like the link
  // was wrong.
  //
  // ⚠️ Read in an EFFECT, not in the useState initialiser. The initialiser also
  // runs on the server, where there is no hash, so the server would render
  // Reviews and the client's first render would render Lab — a hydration
  // mismatch. /account can get away with the initialiser because it renders no
  // tab until the user loads; this page renders one immediately.
  useEffect(() => {
    const want = window.location.hash.replace('#', '');
    if (['about', 'lab', 'dosing', 'reviews'].includes(want)) setTab(want);
  }, []);
  const [added, setAdded] = useState(false);
  // Which image URLs failed to load, keyed by src rather than a single boolean.
  // As one flag it was sticky across the whole gallery: one bad image turned it
  // true and every OTHER image then rendered the placeholder too, including the
  // main product photo the visitor had already seen. Now a broken certificate
  // hides only itself. Caught while testing the gallery — the second image was
  // unloadable and the first stopped rendering with it.
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [activeThumb, setActiveThumb] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const activeSrc = galleryImages[activeThumb];
  const imgError = !!activeSrc && failedImages.includes(activeSrc);
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>([]);
  const [loyalty, setLoyalty] = useState<{ on: boolean; earnRate: number; reviewPoints: number; redeemRate: number; signedIn: boolean }>({ on: false, earnRate: 0, reviewPoints: 0, redeemRate: 0.5, signedIn: false });
  // The account's own email, attached to a review on submit.
  //
  // Without it the review reward could never be paid: approving a review looks
  // up `reviews.email` to find the account, and the form has never collected an
  // email — so `userIdForEmail(null)` returned null every time and the award was
  // skipped silently. The customer is asked for nothing extra; we already know
  // this if they're signed in.
  const [accountEmail, setAccountEmail] = useState('');
  const addItem = useCart(s => s.addItem);
  const startBuyNow = useCart(s => s.startBuyNow);
  const router = useRouter();

  // 🔴 Seeded from the server (2026-12-21), so the first HTML carries the
  // reviews instead of "No reviews yet. Be the first." beside JSON-LD that
  // gives the real rating. The effect below still refreshes it. Null when the
  // server read failed, which renders exactly what this page always rendered
  // before the fetch landed.
  const reviewsSeed = useReviewsSeed();
  const [reviewsData, setReviewsData] = useState<ReviewsData | null>(reviewsSeed);
  const [reviewForm, setReviewForm] = useState({ name: '', role: '', rating: 0, comment: '' });
  const [reviewImages, setReviewImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewDone, setReviewDone] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewFilter, setReviewFilter] = useState(0); // 0 = all stars
  const [reviewSort, setReviewSort] = useState<'newest' | 'highest' | 'helpful'>('newest');
  // Which page of the filtered list is on screen. Reset to 1 by the filter and
  // sort handlers below rather than by an effect watching them: an effect would
  // be a second place the rule lives, and the failure it prevents — filtering to
  // two reviews while sitting on page 3, so the panel is simply blank — is
  // silent. pageSlice clamps as well, for the shortenings the handlers can't see.
  const [reviewPage, setReviewPage] = useState(1);
  // Scrolled back into view on a page change, so Next doesn't leave the reader
  // looking at the middle of the next page.
  const reviewListRef = useRef<HTMLDivElement>(null);
  const [helpfulClicked, setHelpfulClicked] = useState<Record<string, boolean>>({});
  const [helpfulLocal, setHelpfulLocal] = useState<Record<string, number>>({});

  const markHelpful = async (rid: string, current: number) => {
    if (helpfulClicked[rid]) return;
    setHelpfulClicked(prev => ({ ...prev, [rid]: true }));
    setHelpfulLocal(prev => ({ ...prev, [rid]: (prev[rid] ?? current) + 1 }));
    try {
      const res = await fetch('/api/reviews/helpful', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: rid }),
      });
      const d = await res.json();
      if (typeof d.helpful_count === 'number') {
        setHelpfulLocal(prev => ({ ...prev, [rid]: d.helpful_count }));
      }
    } catch {}
  };

  const catPage = CATEGORY_PAGES.find(c => c.cats.includes(p.cat));
  const related = products.filter(x => x.id !== p.id && (x.cat === p.cat || x.strength === p.strength)).slice(0, 3);

  // White backdrop to match the product photos themselves (shot on white).
  const pc = { bg: '#ffffff' };

  // recordVisit never throws — see src/lib/recentlyViewed.ts. This was three
  // unguarded localStorage/JSON calls, and `localStorage` ITSELF throws on
  // access in Safari private browsing, so a shopper browsing privately hit the
  // error screen on every product page while the home and shop pages loaded
  // fine. A convenience rail must not be able to break the page it decorates.
  useEffect(() => {
    setRecentlyViewed(recordVisit(id));
  }, [id]);

  // Navigating to another product starts its gallery from the top. The failed
  // list is cleared too — it is keyed by URL, so it would be harmless to keep,
  // but nothing should carry over between products.
  useEffect(() => { setFailedImages([]); setActiveThumb(0); setLightboxOpen(false); }, [id]);

  // Is the loyalty program on? (Controls whether we show the "earn points" note.)
  useEffect(() => {
    // The token is what makes `signedIn` meaningful. Posting an empty body — as
    // this used to — returns signedIn:false for everyone, including customers
    // who are logged in, so the review note would have told them to create an
    // account they already have.
    supabase.auth.getSession().then(({ data: { session } }) => {
      setAccountEmail(session?.user?.email ?? '');
      return fetch('/api/loyalty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: session?.access_token }),
      })
        .then(r => r.json()).then(d => setLoyalty({
          on: !!d?.enabled,
          // Fall back to 0, never to a guess: every surface reading these is gated
          // on > 0, so a missing field promises nothing instead of a wrong number.
          earnRate: d?.earnRate || 0,
          reviewPoints: d?.reviewPoints || 0,
          redeemRate: d?.redeemRate || 0.5,
          signedIn: !!d?.signedIn,
        })).catch(() => {});
    }).catch(() => {});
  }, []);

  useEffect(() => {
    fetch(`/api/reviews?product_id=${id}`)
      .then(r => r.json())
      .then(d => { if (!d.error) setReviewsData(d); })
      .catch(() => {});
  }, [id]);

  const hasPacks = productSupportsPacks(p);
  // packPrice() already takes a percentage sale off; unitPrice() is the same
  // arithmetic for a product sold as a single item, so the two branches cannot
  // disagree about whether a sale is on.
  const unitTotal = hasPacks ? packPrice(p, pack) : unitPrice(p);
  // One read, shared by the banner over the image and anything else that needs
  // to know a sale is on. `salePercentFor` clamps and rejects junk, so this can
  // never be NaN or above the cap — see products.ts.
  const salePct = salePercentFor(p);
  // The powder whose certificate covers this product, resolved against the LIVE
  // catalogue rather than the static one — a powder switched off in /admin must
  // not be linked to, or the button lands on "This product isn't available".
  // ⚠️ A LIST, not one. A full-spectrum tablet carries two materials and so two
  // certificates; showing one would cover half of what is in it.
  //
  // Resolved against the LIVE catalogue rather than the static one — a powder
  // switched off in /admin must not be linked to, or the link lands on "This
  // product isn't available". A source that resolves to nothing is dropped
  // rather than rendered as a dead link.
  const coaSources = coaSourcesFor(p.id)
    .map(id => products.find(x => x.id === id))
    .filter((x): x is Product => !!x);
  const unitWas = unitCompareAt(p);

  // GA4 `view_item`, once per product, and only for a product that is really
  // there — `found` falls back to products[0] so the hooks stay in order, and
  // counting that stand-in would record a view of a product nobody opened.
  const viewedRef = useRef<string | null>(null);
  const realProduct = products.find(x => x.id === id);
  useEffect(() => {
    if (!realProduct || viewedRef.current === realProduct.id) return;
    viewedRef.current = realProduct.id;
    ecommerce.viewItem(realProduct, smallestPackFor(realProduct));
  }, [realProduct]);

  const handleAdd = () => {
    if (!inStock) return;
    addItem(p.id, qty, hasPacks ? pack : 1);
    funnel.addToCart(p.id, p.name, unitTotal, qty);
    ecommerce.addToCart(p, hasPacks ? pack : 1, qty);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };

  // Buy it now: an express purchase of THIS item only.
  //
  // It used to call addItem() and navigate to checkout, so it bought whatever
  // was already in the cart too — the opposite of what the button says. It now
  // sets a separate buy-now line, leaving the cart untouched: replacing the cart
  // would be worse still, silently discarding a basket someone had built.
  const handleBuyNow = () => {
    if (!inStock) return;
    startBuyNow(p.id, qty, hasPacks ? pack : 1);
    funnel.addToCart(p.id, p.name, unitTotal, qty);
    ecommerce.addToCart(p, hasPacks ? pack : 1, qty);
    router.push('/cart?checkout=1');
  };

  const uploadReviewImage = async (file: File) => {
    // Checked here as well as on the server so a 5 MB photo over mobile data
    // never leaves the phone just to be refused. Same function the route calls,
    // so the two can't drift.
    const check = validateUpload(file);
    if (!check.ok) { setReviewError(check.error); return; }
    if (reviewImages.length >= MAX_REVIEW_IMAGES) return;
    setUploading(true); setReviewError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/reviews/upload', { method: 'POST', body });
      const d = await res.json();
      if (res.ok && d.url) setReviewImages(prev => [...prev, d.url].slice(0, MAX_REVIEW_IMAGES));
      else setReviewError(d.error || 'That image could not be uploaded.');
    } catch {
      setReviewError('That image could not be uploaded.');
    } finally {
      setUploading(false);
    }
  };

  const submitReview = async () => {
    if (!reviewForm.rating) { setReviewError('Please select a star rating.'); return; }
    if (!reviewForm.name.trim()) { setReviewError('Please enter your name.'); return; }
    if (reviewForm.comment.trim().length < 10) { setReviewError('Comment must be at least 10 characters.'); return; }
    setReviewSubmitting(true); setReviewError('');
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_id: id,
          ...reviewForm,
          images: reviewImages,
          // Signed-in only. A guest has no account for points to land in, and
          // asking one for an address would be friction collecting data we
          // have no use for.
          ...(accountEmail ? { email: accountEmail } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.id) { setReviewDone(true); }
      else { setReviewError(data.error || 'Something went wrong. Try again.'); }
    } catch {
      setReviewError('Network error. Check your connection and try again.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  // Real reviews only. These used to fall back to p.reviews / p.rating, which are
  // seeded marketing values in the catalogue (e.g. 4.8 from 47 reviews) — so a
  // product with no reviews at all displayed a rating and a count to customers.
  // A product with no reviews now says so.
  const reviewCount = reviewsData?.count ?? 0;
  const displayRating = reviewCount > 0 ? (reviewsData?.avg ?? 0) : 0;

  const tabs = [
    { id: 'reviews', label: `Reviews${reviewCount ? ` (${reviewCount})` : ''}` },
    { id: 'about', label: 'About' },
    { id: 'lab', label: 'Lab report' },
    { id: 'dosing', label: 'Handling' },
  ];

  const inStock = productAvailable(p);

  // Past every hook, so the early return is safe. Reached only when the
  // catalogue came back empty — the product this URL names has been removed in
  // /admin, and rendering the stand-in above would show a different product
  // under this one's name and price.
  if (!found) {
    return (
      <div className="rise">
        <div className="wrap" style={{ padding: '80px 32px', textAlign: 'center' }}>
          <h1 className="display" style={{ fontSize: 28, marginBottom: 12 }}>This product isn&apos;t available.</h1>
          <p style={{ fontSize: 15.5, color: 'var(--ink-3)', lineHeight: 1.6, maxWidth: 460, margin: '0 auto 24px' }}>
            It may have been discontinued, or the catalogue is being updated.
          </p>
          <Link href="/shop" className="btn btn-primary btn-sm" style={{ textDecoration: 'none' }}>Browse the shop →</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rise">

      <div className="wrap" style={{ paddingTop: 26, paddingBottom: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, marginBottom: 16, marginLeft: -8 }}>
          <Link href="/shop" style={{ fontSize: 13.5, color: 'var(--ink-3)', padding: '8px', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            ← Back to shop
          </Link>
          {/* Category landing page (/mgm-15, /7oh-tablets, /sr-17018): a crawlable link from each
              product to the page that should rank for the category search. */}
          {catPage && (
            <Link href={`/${catPage.slug}`} style={{ fontSize: 13.5, color: 'var(--ink-3)', padding: '8px', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              All {catPage.crumb} in Canada →
            </Link>
          )}
        </div>

        <div className="grid-2col-product" style={{ marginTop: 16 }}>
          {/* Gallery */}
          <div className="product-gallery">
            <div style={{
              aspectRatio: '1/1', borderRadius: 'var(--r-xl)', overflow: 'hidden', position: 'relative',
              background: pc.bg,
              border: '1px solid var(--line)',
              display: 'grid', placeItems: 'center',
              boxShadow: 'var(--sh-2)',
            }}>
              {/* 🔴 SALE BANNER over the image (owner, 2026-09-06). The shop
                  card already carries a corner badge, but this page is where
                  the pack sizes and the price live, so a sale had to be
                  announced here too — the tier grid shows "save 15%" on every
                  tile, which reads as nine small labels rather than as one
                  offer.

                  Placed on the IMAGE, above it in the stacking order, and
                  rendered for `salePct > 0` only — never for a compare-at
                  price. A compare-at is a permanent "was", and a banner that
                  never comes down stops being read within a week. This one
                  appears when a sale starts and disappears when it ends,
                  because it reads the same `salePercent` the price does.

                  Not `aria-hidden`: the discount is real information, and the
                  struck-through price beside the buy button is the only other
                  place it is stated. */}
              {salePct > 0 && (
                <div style={{
                  position: 'absolute', top: 0, left: 0, right: 0, zIndex: 4,
                  background: 'var(--forest)', color: '#fff',
                  fontFamily: 'var(--mono)', fontSize: 12.5, fontWeight: 700,
                  letterSpacing: '.1em', textTransform: 'uppercase',
                  textAlign: 'center', padding: '8px 12px',
                }}>
                  {salePct}% off sale
                </div>
              )}
              {galleryImages[activeThumb] && !imgError ? (
                // Opens the viewer over the page. The tile is square and crops to
                // fill, which is right for a product photo and useless for a lab
                // certificate — a portrait page loses its top and bottom, and the
                // alkaloid table is unreadable at tile size regardless.
                //
                // A <button>, not a link: it opens a dialog rather than going
                // anywhere, and a link that doesn't navigate is a link a screen
                // reader announces wrongly and middle-click opens into nothing.
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={`View ${p.name} full size`}
                  title="View full size"
                  style={{ position: 'absolute', inset: 0, display: 'block', cursor: 'zoom-in', border: 0, padding: 0, background: 'none' }}
                >
                  <Image
                    src={galleryImages[activeThumb]}
                    alt={p.name}
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    style={{ objectFit: 'cover' }}
                    onError={() => setFailedImages(f => (activeSrc && !f.includes(activeSrc) ? [...f, activeSrc] : f))}
                    priority
                  />
                  {/* 🔴 The "Full size" pill that sat here is REMOVED (owner,
                      2026-09-06: "no need to have a full size button on any of
                      the images"). It was a black badge over the bottom-right
                      corner of the product photo — the first thing on the page
                      after the picture itself, and covering part of it.

                      ⚠️ The TAP still opens the viewer, and the button, its
                      `aria-label` and `cursor: zoom-in` are all still here. Only
                      the visible badge is gone. Tapping a product photo to
                      enlarge it is what everyone expects, so the affordance did
                      not need announcing — and the certificates in the gallery
                      are unreadable at tile size, so the viewer is the only way
                      to read them. Don't remove the button with the badge. */}
                </button>
              ) : (
                <div className={`ph ${p.tone}`} style={{ width: '100%', height: '100%' }}>
                  <div className="ph-mark"><span>7ohyea</span></div>
                  <span className="ph-label">{p.form.toLowerCase()}</span>
                </div>
              )}
            </div>
            {/* Paging inside the viewer moves the page's own selection too, so
                closing it leaves the thumbnail you were last looking at active
                rather than snapping back to where you opened it. */}
            {lightboxOpen && (
              <Lightbox
                images={galleryImages}
                index={activeThumb}
                alt={p.name}
                onIndex={setActiveThumb}
                onClose={() => setLightboxOpen(false)}
              />
            )}
            {/* Thumbnails only when the product actually has more than one image
                — a lone thumbnail (or empty placeholder tiles) just looks broken. */}
            {galleryImages.length > 1 && (
              <div className="grid-product-thumbs">
                {galleryImages.map((src, i) => (
                  <div key={i} onClick={() => setActiveThumb(i)} style={{
                    aspectRatio: '1/1',
                    borderRadius: 'var(--r)',
                    overflow: 'hidden',
                    position: 'relative',
                    cursor: 'pointer',
                    opacity: activeThumb === i ? 1 : 0.6,
                    border: activeThumb === i ? '2px solid var(--forest)' : '1px solid var(--line)',
                    transition: 'opacity .15s, border-color .15s',
                  }}>
                    <div style={{ position: 'absolute', inset: 0, background: pc.bg }}>
                      <Image src={src} alt={p.name} fill sizes="80px" style={{ objectFit: 'cover' }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Rating, under the image. Driven ONLY by reviewsData — the approved
                rows in the reviews table. It must never fall back to
                products.rating / products.reviews: those are seeded marketing
                values, and publishing them as review markup is snippet spam.
                With no reviews yet this shows five empty stars and an
                invitation, which is a true statement rather than a rating. */}
            {/* A readout, not a control. It reports the current rating and
                nothing else — writing a review lives in the Reviews tab, and a
                clickable pill here read as "leave a review" instead. So: no
                button, no border, no hover. */}
            <div className="product-rating" role="img"
              aria-label={reviewCount > 0
                ? `Rated ${displayRating} out of 5, from ${reviewCount} review${reviewCount === 1 ? '' : 's'}`
                : 'Not yet rated — no reviews'}>
              <Stars value={displayRating} />
              {reviewCount > 0 ? (
                <>
                  <span className="product-rating-avg">{displayRating}</span>
                  <span className="product-rating-count">({reviewCount} review{reviewCount === 1 ? '' : 's'})</span>
                </>
              ) : (
                <span className="product-rating-count">No reviews yet</span>
              )}
            </div>
          </div>

          {/* Info */}
          <div className="product-info">
            {/* 🔴 Dispatch countdown, first thing in this column (client,
                2026-09-09): "a smaller version of the timer up top as well
                since no one is probably going to go back to the landing page".
                Top of the INFO column rather than above the gallery, which is
                the same position on both breakpoints without costing anything
                the product photo needs: on a desktop it is top-right and in
                view immediately, and on a phone the column follows the image,
                so the line is the first thing under it. Above the gallery it
                would push the photo down, which is the one thing this page has
                been measured against all along.

                🔴 PHONE ONLY since 2026-09-11. The desktop copy moved down to
                the top of the purchase card — client: "on PC, the timer could
                go on top of the pack sizes box on the product page so it's more
                visible, or closer to the add to cart button, just somewhere
                near where people have to look while placing an order". On a
                desktop this column is tall and the timer sat a whole screen
                above the pack tiles, so it was read (if at all) long before it
                could affect the decision it exists to hurry.
                ⚠️ It stays HERE on a phone, deliberately. The info column
                follows the image there, so this position is already directly
                under the photo and about 600px above the purchase card — the
                placement the same client asked for on 2026-09-09 ("a smaller
                version of the timer up top as well"). Moving it on both
                breakpoints would have undone that. One component, two positions,
                one visible at a time — see `.product-ship-top` in globals.css. */}
            <div className="product-ship-top">
              <ShippingCountdown variant="compact" />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                padding: '6px 12px', borderRadius: 'var(--r-sm)',
                background: 'var(--sage-tint)', color: 'var(--forest-deep)',
                fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.04em', textTransform: 'uppercase',
              }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2V9M9 21H5a2 2 0 01-2-2V9m0 0h18"/>
                </svg>
                Batch #{p.batch} · COA
              </span>
              {p.badge && <span className="tag tag-clay">{p.badge}</span>}
            </div>

            {/* 🔴 Sized down on both breakpoints (owner's instruction via the
                client, 2026-09-06): "make the headings on the home page and
                product pages much smaller on both PC and mobile". It was a flat
                38px, which on a 390px phone is a third of the first screen spent
                on a product name that is also in the browser tab and the
                breadcrumb directly above it. The pack picker and the price are
                what someone is here for. */}
            <h1 className="display product-title" style={{ marginBottom: 6 }}>{p.name}</h1>
            <p className="product-sub" style={{ color: 'var(--ink-3)', marginBottom: 14 }}>{p.sub}</p>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 22 }}>
              {STRENGTHS[p.strength] && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <span className={'dot ' + STRENGTHS[p.strength].dot} style={{ width: 8, height: 8, borderRadius: '50%', display: 'inline-block' }} />
                  {STRENGTHS[p.strength].label}
                  <span style={{ color: 'var(--ink-4)' }}>· {STRENGTHS[p.strength].note}</span>
                </span>
              )}
            </div>

            <p style={{ fontSize: 16, lineHeight: 1.65, color: 'var(--ink-2)', marginBottom: 24 }}>{p.blurb}</p>

            {/* 🔴 The three-panel spec strip that sat here — "7OH / tablet",
                "Purity", "Count" — was REMOVED (owner's instruction,
                2026-09-06). It pushed the pack picker a whole panel further down
                on a screen where ~99% of traffic is a phone, and it restated
                things already on the page: the mg is in the product name and the
                strength line above, and `p.count` on a powder read as "single
                tablet" regardless.

                Nothing is lost. All three figures are still in the **Lab
                results** tab below, which quotes `p.mg` and `p.purity` beside the
                COA batch number — the place a customer checking a spec would
                actually look. Don't re-add it above the buy box. */}

            {/* Purchase */}
            <div className="card" style={{ padding: 22, marginBottom: 22 }}>
              {/* 🔴 The desktop dispatch timer, at the top of the box the
                  customer is actually working in. Rendered here as well as at
                  the top of the column, with exactly one of the two visible at
                  any width (`.product-ship-top` / `.product-ship-buy`) — see
                  the note on the other one for why the phone keeps its own
                  position. Two mounted instances of one component, so there is
                  still a single clock implementation and the two cannot drift
                  into different promises about the same parcel. */}
              <div className="product-ship-buy">
                <ShippingCountdown variant="compact" />
              </div>
              {/* Pack selector — clickable blocks, no dropdown */}
              {hasPacks && (
                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-3)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Choose your pack</div>
                  {/* 🔑 Sizes live in `.pack-grid` / `.pack-tier*` in
                      globals.css, NOT inline. They were inline, and an inline
                      style outranks a media query — so these tiles were stuck at
                      their phone sizes on a desktop and could not be enlarged
                      without moving them out first. Same trap as .buy-row,
                      .nl-copy and .ship-countdown.
                      Only the state-dependent colours stay inline below.
                      76px on a phone (not 62px): nine tiers, and the largest
                      total is four figures ($2800.00 for 200 x Spearmint). The
                      tile text is `nowrap`, so a narrower track overflows rather
                      than wrapping — invisible until the priciest product. */}
                  <div className="pack-grid">
                    {packTiersFor(p).map(t => {
                      const total = packPrice(p, t.qty);
                      const per = total / t.qty;
                      const active = pack === t.qty && !t.soldOut;
                      // From the product's own was-price, not a percentage off
                      // the tier — the ladders differ per product, and a badge
                      // computed from the wrong one is a false discount claim.
                      const save = packSavingPct(p, t.qty);
                      const wasTotal = packCompareAt(p, t.qty);
                      return (
                        <button key={t.qty} onClick={() => setPack(t.qty)} type="button"
                          className="pack-tier"
                          // A real `disabled`, not just a grey tile: it takes
                          // the control out of the tab order and tells a screen
                          // reader, which a colour change does neither of.
                          disabled={t.soldOut}
                          aria-label={t.soldOut ? `${t.label} — sold out` : undefined}
                          // Only what depends on the SELECTED state stays inline.
                          style={{
                            background: active ? 'var(--sage-tint)' : 'var(--card)',
                            border: active ? '2px solid var(--forest)' : '1px solid var(--line)',
                          }}>
                          {/* The sold-out badge takes the save badge's slot
                              rather than sitting beside it. The tile is a 76px
                              track with `nowrap` text on a phone, so two badges
                              overflow silently — and "save 25%" on a size
                              nobody can buy is the wrong thing to shout. */}
                          {t.soldOut
                            ? <span className="pack-tier-gone">Sold out</span>
                            : save > 0 && <span className="pack-tier-save">save {save}%</span>}
                          <div className="pack-tier-qty">{t.label}</div>
                          <div className="display pack-tier-total" style={{ color: active ? 'var(--forest)' : 'var(--ink)' }}>${total.toFixed(2)}</div>
                          {wasTotal && <div className="pack-tier-was">${wasTotal.toFixed(2)}</div>}
                          <div className="pack-tier-ea">${per.toFixed(2)}/ea</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <span style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                  <span className="display" style={{ fontSize: 30, fontWeight: 700, color: (unitWas !== undefined || (hasPacks && pack > 1)) ? 'var(--warn)' : 'inherit' }}>
                    ${unitTotal.toFixed(2)}
                  </span>
                  {hasPacks && pack > 1 ? (
                    <span style={{ fontSize: 14, color: 'var(--ink-3)' }}>${(unitTotal / pack).toFixed(2)}/ea</span>
                  ) : unitWas !== undefined && (
                    <>
                      {/* The saving is measured against what is CHARGED, not
                          against `p.price` — with a percentage sale on, those
                          are different numbers, and subtracting the wrong one
                          understates the saving on a product that also carries
                          a compare-at. */}
                      <span style={{ fontSize: 18, color: 'var(--ink-3)', textDecoration: 'line-through' }}>${unitWas.toFixed(2)}</span>
                      <span className="tag tag-lab" style={{ fontSize: 11 }}>Save ${(unitWas - unitTotal).toFixed(2)}</span>
                    </>
                  )}
                </span>
                <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>{hasPacks && pack > 1 ? packTierLabel(pack, p.unit) : p.serving}</span>
              </div>
              {/* 🔴 The tax disclosure, beside the number it qualifies.
                  The client asked for it "on the banner and other areas near
                  prices" — the banner carries it too, but that bar is
                  aria-hidden and scrolling, so this is the one a customer
                  actually reads, at the moment they are deciding. It names no
                  rate on purpose: the rate depends on their province, so any
                  figure here is wrong for most of the country. */}
              <p style={{ fontSize: 12.5, color: 'var(--ink-4)', marginTop: -8, marginBottom: 14 }}>
                {TAX_NOTE}
              </p>
              {/* .buy-row rather than an inline style: the row now holds three
                  controls, and at 390px it only fits if the media query can trim
                  their padding — which an inline style would outrank. */}
              <div ref={buyRowRef} className="buy-row">
                <div>
                  <div className="qty-step">
                    <button onClick={() => setQty(q => Math.max(1, q - 1))} style={{ fontSize: 18, color: 'var(--ink-2)' }}>−</button>
                    <span className="tnum" style={{ width: 28, textAlign: 'center', fontWeight: 600 }}>{qty}</span>
                    <button onClick={() => setQty(q => Math.min(MAX_QTY, q + 1))} style={{ fontSize: 18, color: qty >= MAX_QTY ? 'var(--ink-4)' : 'var(--ink-2)' }} disabled={qty >= MAX_QTY}>+</button>
                  </div>
                  {qty >= MAX_QTY && <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 4, textAlign: 'center' }}>Max {MAX_QTY} per order</p>}
                </div>
                {/* Beside the quantity rather than after Add to cart. It is a
                    small secondary control, and sitting between the two it read
                    as a third call to action; next to the stepper it groups with
                    the other small control instead. Rendered for out-of-stock
                    products too — saving is the only useful thing left on the
                    page when there is nothing to buy. */}
                <FavoriteButton id={p.id} name={p.name} variant="row" />
                {/* minWidth 0 because a flex item defaults to min-width:auto, so
                    the label's intrinsic width would otherwise push the row wider
                    than the card instead of the button taking what's left. */}
                <button className="btn btn-primary btn-block" style={{ flex: 1, minWidth: 0, opacity: inStock ? 1 : 0.6 }} onClick={handleAdd} disabled={!inStock}>
                  {!inStock ? 'Out of stock' : added ? 'Added to cart ✓' : `Add to cart · $${(unitTotal * qty).toFixed(2)}`}
                </button>
              </div>
              {/* Out of stock: "Buy it now" becomes "Notify me". A sold-out
                  page used to offer nothing at all, so the customer who wanted
                  the product most simply left (owner's to-do 2026-10-22). */}
              {inStock ? (
                <button className="btn btn-dark btn-block" style={{ marginTop: 10 }} onClick={handleBuyNow}>
                  Buy it now, checkout →
                </button>
              ) : (
                <RestockNotify productId={p.id} />
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, fontSize: 12.5, color: 'var(--ink-3)' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                {/* 🔴 "ships in 1 business day" was REMOVED (client,
                    2026-09-11): "that might imply that it's not going to ship
                    that day or it's only going to take a day to arrive". Both
                    readings are wrong and they pull in opposite directions —
                    one undersells the same-day cutoff the timer above promises,
                    the other promises a transit time no carrier here guarantees.
                    The dispatch timer is the honest version of this claim and it
                    is on the same screen; don't restate it here in words. */}
                Discreet packaging · age verified at delivery
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12.5, color: 'var(--ink-3)' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="3" width="15" height="13"/><path d="M16 8h4l3 5v3h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
                {/* Was "Flat $12", which stopped being true when live carrier rates
                    went on: a Niagara Falls order quotes $15.35. */}
                Shipping calculated at checkout · anywhere in Canada
              </div>
              {loyalty.on && Math.floor(unitTotal * qty * loyalty.earnRate) > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12.5, color: 'var(--forest)', fontWeight: 600 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  Earn {Math.floor(unitTotal * qty * loyalty.earnRate)} loyalty point{Math.floor(unitTotal * qty * loyalty.earnRate) === 1 ? '' : 's'} . Sign in to collect &amp; redeem
                </div>
              )}
            </div>

          </div>

          {/* Details — placed in column 1 BELOW the image on desktop, which is
              where the empty space was; the buy panel spans both rows in column
              2. On mobile the grid collapses to one column and source order
              applies, so it lands after the buy panel rather than pushing "Add
              to cart" off screen. Placement is in globals.css, not `order`. */}
          <div className="product-details">
          {/* Tabs */}
          <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--line)', marginBottom: 18, overflowX: 'auto' }}>
            {tabs.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{
                padding: '10px 16px', fontSize: 14.5, fontWeight: 600, whiteSpace: 'nowrap',
                color: tab === t.id ? 'var(--forest)' : 'var(--ink-3)',
                borderBottom: tab === t.id ? '2px solid var(--forest)' : '2px solid transparent',
                marginBottom: -1, background: 'none',
              }}>{t.label}</button>
            ))}
          </div>

          <div style={{ minHeight: 150 }}>
            {tab === 'about' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 15, lineHeight: 1.6, color: 'var(--ink-2)' }}>
                <p><strong style={{ color: 'var(--ink)' }}>Intended use:</strong> {p.use}.</p>
                {/* 🔴 Was: "Produced and lab-tested in British Columbia, Canada
                    in small, traceable batches. We rotate batches often, so the
                    certificate you see always matches the material you receive."
                    Both halves were untrue of a tablet — the finished tablets
                    are not tested, so no certificate describes the one in the
                    customer's hand. See the note at the top of src/app/page.tsx.
                    The testing is real; it happens to the powder first. */}
                <p>Pressed in British Columbia to our own formulation and specifications, at a local
                facility, from the same powders we sell. Those powders are third-party lab-tested for
                alkaloid content and purity before anything is pressed. Nothing is repackaged from an
                unknown source.</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                  {/* "Lab-tested" on its own read as a claim about the tablet. */}
                  {['Research-grade', 'Tested powders', 'No fillers', 'Made in Canada'].map(t => (
                    <span key={t} className="chip static">{t}</span>
                  ))}
                </div>
              </div>
            )}
            {tab === 'lab' && (
              <div>
                {/* 🔴 THIS TABLE DESCRIBES THE POWDER, NOT THE TABLET, and the
                    heading has to say so. It used to read "Certificate of
                    Analysis · Batch #…" over a row measuring content "/ tablet"
                    and a "Tablet weight uniformity: Pass" — three separate
                    assertions that the finished tablet had been through a lab.
                    It has not been. The lab work is real and happens to the
                    input powder; presenting it as a per-tablet result is the
                    part that was false. `Tablet weight uniformity` is deleted
                    outright rather than reworded — there is no honest version of
                    it, because nothing weighs the tablets.
                    See the note at the top of src/app/page.tsx. */}
                <div style={{ marginBottom: 6 }}>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>Certificate of Analysis · input powder, lot #{p.batch}</span>
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 14, lineHeight: 1.55 }}>
                  These are the lab results for the powder this product is pressed from, tested
                  before production. The pressed tablets are not separately tested.
                  {/* 🔴 Names the powder and links to it (Kyle, 2026-09-06). The
                      sentence above already says the results belong to the input
                      material; without this, that is a claim the reader has no
                      way to check. The powder is sold here, so the certificate,
                      the purity and the price of the exact material this tablet
                      is made from are one click away. Rendered only when the
                      product has a mapped source — a powder linking to itself
                      would be a loop, which coaSourceFor() already refuses. */}
                </p>
                {/* 🔴 Names each powder and links to it (Kyle, 2026-09-06). The
                    sentence above already says the results belong to the input
                    material; without these, that is a claim the reader has no
                    way to check. The powders are sold here, so the certificate,
                    the purity and the price of the exact material this tablet
                    is made from are one click away.
                    One line per certificate: the full-spectrum tablets have two,
                    and running them into a sentence would bury the second. */}
                {coaSources.length > 0 && (
                  <div style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {coaSources.map(src => (
                      <Link key={src.id} href={`/product/${src.id}#lab`}
                        style={{ fontSize: 12.5, color: 'var(--forest)', fontWeight: 600 }}>
                        See the {src.name} it is pressed from →
                      </Link>
                    ))}
                  </div>
                )}
                {[
                  ['Active ingredient', p.mg + ' per tablet, as formulated'],
                  ['Purity of the input powder', p.purity],
                  ['Heavy metals', 'Below limit'],
                  // 🔴 'Salmonella / E. coli — Not detected' was REMOVED here
                  // 2026-09-12. A customer asked to see it on the certificate
                  // and it is not on there: the COA does not carry a microbial
                  // screen, so the row was a specific, checkable claim about a
                  // document that does not make it. Exactly the class of thing
                  // the testing-copy sweep exists to keep off the site — the
                  // row simply predated the sweep. Banned by testingCopy.test.ts
                  // so it cannot come back; put it back only when a COA that
                  // reports it is actually in hand.
                ].map(([k, val]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--line-2)', fontSize: 14 }}>
                    <span style={{ color: 'var(--ink-2)' }}>{k}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                      {val}
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--forest)', display: 'inline-block' }} />
                    </span>
                  </div>
                ))}
                <p style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 12 }}>The powder is tested by an ISO-17025 accredited independent lab.</p>
              </div>
            )}
            {tab === 'dosing' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Compact, always-visible essential notice */}
                <div style={{ padding: 14, background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)', fontSize: 13, color: 'var(--warn)', lineHeight: 1.5 }}>
                  Not for human or animal consumption. For research and analytical use only. <strong>{p.serving}</strong>.
                </div>
                {/* Long handling detail tucked into a click-to-expand */}
                <details style={{ border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', padding: '0 15px' }}>
                  <summary style={{ cursor: 'pointer', padding: '13px 0', fontWeight: 600, fontSize: 14 }}>Handling &amp; safety details</summary>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 15 }}>
                    <p style={{ fontSize: 14.5, lineHeight: 1.6, color: 'var(--ink-2)' }}>
                      Supplied strictly for laboratory and analytical research. Handle only in a controlled environment by trained personnel.
                    </p>
                    {[
                      { t: 'Use protective equipment', d: 'Gloves, eye protection, and proper ventilation when handling reference material.' },
                      { t: 'Store securely', d: 'Cool, dark, sealed, and away from children and untrained persons.' },
                      { t: 'Follow your protocol', d: 'Quantities and methods depend on your study design and institutional safety guidelines.' },
                    ].map((d, i) => (
                      <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'baseline' }}>
                        <span className="mono" style={{ width: 60, fontWeight: 700, color: 'var(--forest-deep)', fontSize: 13.5 }}>{String(i + 1).padStart(2, '0')}</span>
                        <div>
                          <span style={{ fontWeight: 600, fontSize: 14 }}>{d.t}</span>
                          <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>{d.d}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
                <Link href="/learn" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start', marginTop: 4 }}>Learn more →</Link>
              </div>
            )}
            {tab === 'reviews' && (
              <div>
                {reviewsData && reviewsData.count > 0 && (
                  <div style={{ display: 'flex', gap: 28, alignItems: 'center', marginBottom: 28, padding: '20px 22px', background: 'var(--sage-tint)', borderRadius: 'var(--r)', border: '1px solid var(--line)' }}>
                    <div style={{ textAlign: 'center', flexShrink: 0 }}>
                      <div className="display" style={{ fontSize: 44, fontWeight: 700, lineHeight: 1, color: 'var(--forest)' }}>{reviewsData.avg}</div>
                      <Stars value={reviewsData.avg} />
                      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4 }}>{reviewsData.count} reviews</div>
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {reviewsData.dist.map(({ star, count }) => (
                        <div key={star} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                          <span style={{ color: 'var(--ink-3)', width: 8 }}>{star}</span>
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="var(--forest)" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                          <div style={{ flex: 1, height: 6, background: 'var(--line)', borderRadius: 99, overflow: 'hidden' }}>
                            <div style={{ height: '100%', background: 'var(--forest)', borderRadius: 99, width: reviewsData.count ? `${(count / reviewsData.count) * 100}%` : '0%' }} />
                          </div>
                          <span style={{ color: 'var(--ink-4)', width: 14, textAlign: 'right' }}>{count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {reviewsData && reviewsData.reviews.length > 0 ? (() => {
                  const list = reviewsData.reviews
                    .filter(r => reviewFilter === 0 || Math.round(r.rating) === reviewFilter)
                    .slice()
                    .sort((a, b) => {
                      if (reviewSort === 'highest') return b.rating - a.rating;
                      if (reviewSort === 'helpful') return (helpfulLocal[b.id] ?? b.helpful_count ?? 0) - (helpfulLocal[a.id] ?? a.helpful_count ?? 0);
                      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
                    });
                  return (
                  <>
                    {/* Filter + sort */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {[0, 5, 4, 3, 2, 1].map(s => (
                          <button key={s} onClick={() => { setReviewFilter(s); setReviewPage(1); }}
                            className={'btn btn-sm' + (reviewFilter === s ? ' btn-primary' : ' btn-ghost')}
                            style={{ fontSize: 12.5, padding: '5px 11px' }}>
                            {s === 0 ? 'All stars' : `${s}★`}
                          </button>
                        ))}
                      </div>
                      <label style={{ fontSize: 13, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        Sort by
                        <select value={reviewSort} onChange={e => { setReviewSort(e.target.value as 'newest' | 'highest' | 'helpful'); setReviewPage(1); }}
                          style={{ fontFamily: 'var(--sans)', fontSize: 13, padding: '6px 10px', border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)' }}>
                          <option value="newest">Newest</option>
                          <option value="highest">Highest rated</option>
                          <option value="helpful">Most helpful</option>
                        </select>
                      </label>
                    </div>

                    {/* scrollMarginTop clears the sticky header — without it a
                        page change scrolls the first review up underneath it. */}
                    <div ref={reviewListRef} style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 28, scrollMarginTop: 76 }}>
                      {list.length === 0 ? (
                        <p style={{ fontSize: 14, color: 'var(--ink-3)' }}>No {reviewFilter}★ reviews yet.</p>
                      ) : list.slice(...pageSlice(reviewPage, list.length)).map(r => {
                        const hc = helpfulLocal[r.id] ?? r.helpful_count ?? 0;
                        return (
                        <div key={r.id} style={{ padding: '16px 18px', border: '1px solid var(--line)', borderRadius: 'var(--r)', background: 'var(--card)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 600, fontSize: 14 }}>{r.name}</span>
                              {r.verified && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--forest)', background: 'var(--sage-tint)', padding: '2px 7px', borderRadius: 99 }}>
                                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                                  Verified
                                </span>
                              )}
                              {r.role && <span style={{ fontSize: 12, color: 'var(--ink-4)' }}>{r.role}</span>}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <Stars value={r.rating} />
                              <span style={{ fontSize: 12, color: 'var(--ink-4)' }}>{new Date(r.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                            </div>
                          </div>
                          {/* pre-wrap: a reviewer who writes paragraphs gets them.
                              Without it every newline collapses to a space and a
                              three-paragraph review renders as one wall of text.
                              Wrap still applies, so long lines behave normally. */}
                          <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--ink-2)', margin: 0, whiteSpace: 'pre-wrap' }}>{r.comment}</p>
                          <ReviewImages images={r.images} />

                          {r.owner_reply && (
                            <div style={{ marginTop: 12, padding: '12px 14px', background: 'var(--red-glow)', borderRadius: 'var(--r-sm)', borderLeft: '3px solid var(--forest)' }}>
                              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--forest-deep)', marginBottom: 3 }}>Store Owner</div>
                              <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)', margin: 0 }}>{r.owner_reply}</p>
                            </div>
                          )}

                          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
                            <button
                              onClick={() => markHelpful(r.id, r.helpful_count ?? 0)}
                              disabled={!!helpfulClicked[r.id]}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: helpfulClicked[r.id] ? 'var(--forest)' : 'var(--ink-3)', background: 'none', border: '1px solid var(--line)', borderRadius: 99, padding: '5px 12px', cursor: helpfulClicked[r.id] ? 'default' : 'pointer' }}>
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3z"/><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>
                              {helpfulClicked[r.id] ? 'Thanks!' : 'Was this helpful?'}{hc > 0 ? ` · ${hc}` : ''}
                            </button>
                          </div>
                        </div>
                      );})}

                      {/* `list` is the filtered, sorted set, so the page count is
                          always what this reader would actually get — not the
                          product's total. */}
                      <ReviewPager
                        page={reviewPage}
                        total={list.length}
                        onChange={setReviewPage}
                        scrollTo={reviewListRef}
                      />
                    </div>
                  </>
                  );
                })() : (
                  <p style={{ fontSize: 14, color: 'var(--ink-3)', marginBottom: 24 }}>No reviews yet. Be the first.</p>
                )}

                <div style={{ borderTop: '1px solid var(--line)', paddingTop: 22 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Leave a review</h2>
                  {/* What a review is worth. Two versions, because the advice
                      differs: a signed-in customer just needs to write one,
                      while a guest earns nothing at all — loyalty is
                      account-holders only, and the points are matched to the
                      account owning the review's email. Telling a guest "you'll
                      earn a point" would be false. The number comes from the
                      live config, so changing it in /admin changes the promise
                      here, and the whole block hides when loyalty is off or the
                      reward is zero. */}
                  {loyalty.on && loyalty.reviewPoints > 0 && (
                    <p style={{
                      fontSize: 13, color: 'var(--ink-2)', marginBottom: 16, lineHeight: 1.6,
                      padding: '10px 14px', background: 'var(--sage-tint)',
                      border: '1px solid var(--line)', borderRadius: 'var(--r-sm)',
                    }}>
                      <strong style={{ color: 'var(--forest)' }}>
                        {loyalty.signedIn ? "You'll earn " : 'Earn '}
                        {loyalty.reviewPoints} loyalty point{loyalty.reviewPoints === 1 ? '' : 's'}
                        {loyalty.redeemRate > 0 && ` ($${(loyalty.reviewPoints * loyalty.redeemRate).toFixed(2)} off)`}
                      </strong>{' '}
                      {loyalty.signedIn ? (
                        <>once your review is approved.</>
                      ) : (
                        <>
                          for a review — but you&apos;ll need an account to collect it.{' '}
                          <Link href="/account" style={{ color: 'var(--forest)', textDecoration: 'underline' }}>Create one now</Link>, then leave your review.
                        </>
                      )}
                    </p>
                  )}
                  {/* 🔴 The success panel MUST say the review is held, and this is
                      the half that matters. Reviews insert `approved: false`, so
                      a customer who is only thanked goes looking for their words
                      on this page, does not find them, and reads that as the site
                      having lost the submission — or worse, as the shop hiding a
                      review it did not like. "Thanks for your feedback!" was the
                      whole panel. */}
                  {reviewDone ? (
                    <div style={{ padding: '16px 18px', background: 'var(--sage-tint)', borderRadius: 'var(--r)', border: '1px solid var(--line)', fontSize: 14, color: 'var(--forest-deep)', lineHeight: 1.6 }}>
                      <strong>Thanks — we&apos;ve got your review.</strong>
                      <br />
                      It&apos;s waiting to be approved{reviewImages.length > 0 ? ', along with your photos,' : ''} so it won&apos;t appear on this page straight away. There&apos;s nothing else you need to do.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div>
                        <label style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>Rating <span style={{ color: 'var(--warn)' }}>*</span></label>
                        <Stars value={reviewForm.rating} interactive onChange={v => setReviewForm(f => ({ ...f, rating: v }))} />
                      </div>
                      <div className="grid-2col-cart">
                        <div>
                          <label style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Name <span style={{ color: 'var(--warn)' }}>*</span></label>
                          <input value={reviewForm.name} onChange={e => setReviewForm(f => ({ ...f, name: e.target.value }))} placeholder="Your name"
                            style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
                        </div>
                        <div>
                          <label style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Role <span style={{ color: 'var(--ink-4)', fontWeight: 400 }}>(optional)</span></label>
                          <input value={reviewForm.role} onChange={e => setReviewForm(f => ({ ...f, role: e.target.value }))} placeholder="e.g. Verified customer, BC"
                            style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none' }} />
                        </div>
                      </div>
                      <div>
                        <label style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 5 }}>Your review <span style={{ color: 'var(--warn)' }}>*</span></label>
                        <textarea value={reviewForm.comment} onChange={e => setReviewForm(f => ({ ...f, comment: e.target.value }))} placeholder="Share your experience with this product…" rows={4}
                          style={{ width: '100%', padding: '11px 14px', fontFamily: 'var(--sans)', fontSize: 14, border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', background: 'var(--paper)', color: 'var(--ink)', outline: 'none', resize: 'vertical' }} />
                      </div>
                      {/* Photos. Optional, capped, and uploaded one at a time so a slow
                          connection shows progress per file rather than stalling on the
                          whole set. Nothing is published here — the review still has to be
                          approved before any of it appears. */}
                      {
                        <div>
                          <label style={{ fontSize: 12.5, color: 'var(--ink-3)', display: 'block', marginBottom: 6 }}>
                            Photos <span style={{ color: 'var(--ink-4)' }}>· optional, up to {MAX_REVIEW_IMAGES}</span>
                          </label>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            {reviewImages.map(url => (
                              <span key={url} style={{ position: 'relative', display: 'inline-block' }}>
                                {/* Plain <img>: next/image throws for a host missing from
                                    remotePatterns, and this bucket is created at runtime. A
                                    thrown image would blank the whole page. */}
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={url} alt="" width={64} height={64}
                                  style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', display: 'block' }} />
                                <button type="button" aria-label="Remove this photo"
                                  onClick={() => setReviewImages(prev => prev.filter(u => u !== url))}
                                  style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 99, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink-3)', fontSize: 12, lineHeight: 1, cursor: 'pointer' }}>×</button>
                              </span>
                            ))}
                            {reviewImages.length < MAX_REVIEW_IMAGES && (
                              <label className="btn btn-ghost btn-sm" style={{ cursor: uploading ? 'default' : 'pointer', margin: 0 }}>
                                {uploading ? 'Uploading…' : '+ Add photo'}
                                <input type="file" accept={ALLOWED_UPLOAD_TYPES.join(',')} disabled={uploading} style={{ display: 'none' }}
                                  onChange={e => {
                                    const f = e.target.files?.[0];
                                    // Cleared first: picking the same file twice running fires
                                    // no change event otherwise.
                                    e.target.value = '';
                                    if (f) void uploadReviewImage(f);
                                  }} />
                              </label>
                            )}
                          </div>
                        </div>
                      }
                      {reviewError && <p style={{ fontSize: 13, color: 'var(--warn)', padding: '10px 14px', background: 'var(--warn-bg)', borderRadius: 'var(--r-sm)' }}>{reviewError}</p>}
                      {/* 🔴 ABOVE the button, and it names the CONSEQUENCE rather
                          than the process. This sat below the button at 12px
                          `--ink-4`, the faintest type on the page — so it was read
                          after pressing, if at all, and "moderated before appearing
                          publicly" describes what the shop does, not what the
                          customer is about to experience. Kept short deliberately:
                          this is the last thing between them and the button. */}
                      <p style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.5, margin: 0 }}>
                        Reviews are checked before they go up, so yours won&apos;t appear straight away.
                      </p>
                      <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={submitReview} disabled={reviewSubmitting}>
                        {reviewSubmitting ? 'Submitting…' : 'Submit review'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          </div>
        </div>

        {/* Newsletter, after the product and before the rails (owner's to-do
            2026-10-22). Deliberately NOT in the buy card: the one thing that
            card is for is adding to cart, and a second form there competes
            with it on the ~99%-phone path. Here it reaches the visitor who
            read the details and is still deciding. Capped width so a desktop
            field is not 1200px long. */}
        {/* Not on a sold-out page: that one already asks for an address in
            the buy card, and two email forms on one screen is the same
            question twice with different answers. */}
        {inStock && (
          <div style={{ marginTop: 56, maxWidth: 620 }}>
            <div className="nl-inline-card">
              <NewsletterInline placement="product" />
            </div>
          </div>
        )}

        {related.length > 0 && (
          <div style={{ marginTop: 70 }}>
            <h2 className="display" style={{ fontSize: 26, marginBottom: 22 }}>Pairs well with</h2>
            {/* `related` is a category filter sliced to 3, so one or two
                is routine — the three-column count is passed, not four. */}
            <div className="grid-3col-related product-rail" style={railVars(related.length, RAIL_COLUMNS.three)}>
              {related.map(r => <ProductCard key={r.id} p={r} href={`/product/${r.id}`} />)}
            </div>
          </div>
        )}

        {recentlyViewed.length > 0 && (() => {
          const rvProducts = recentlyViewed.map(rid => products.find(x => x.id === rid)).filter(Boolean);
          if (!rvProducts.length) return null;
          return (
            <div style={{ marginTop: 60 }}>
              <h2 className="display" style={{ fontSize: 26, marginBottom: 22 }}>Recently viewed</h2>
              {/* The worst case of the four: a browsing history is one or
                  two products far more often than four. */}
              <div className="grid-4col product-rail" style={railVars(rvProducts.length)}>
                {rvProducts.map(r => r && <ProductCard key={r.id} p={r} href={`/product/${r.id}`} />)}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Mobile only (CSS), and only while the real buy row is off screen. Same
          qty and same handler — it stands in for that control, it doesn't add a
          second one. */}
      <StickyBuyBar
        anchorRef={buyRowRef}
        name={p.name}
        total={unitTotal * qty}
        qty={qty}
        maxQty={MAX_QTY}
        onQty={setQty}
        onAdd={handleAdd}
        added={added}
        inStock={inStock}
      />
    </div>
  );
}
