'use client';

import { useState } from 'react';
import Image from 'next/image';
import { subscribeToNewsletter } from '@/lib/newsletterClient';

/**
 * The email capture panel, shared by the home page and /shop.
 *
 * It lived inside `page.tsx` as a local function until 2026-09-06, when the
 * owner asked for the same box after the products on the catalogue page. Copied
 * rather than shared, the two would have drifted the moment one headline was
 * edited — and this panel's whole point is a specific promise ("Get promos &
 * discounts"), which is exactly the sort of wording somebody tunes on one page
 * and forgets on the other.
 *
 * ⚠️ `spacing` is the only thing the two callers differ on, and it is not a
 * style preference. On the home page this sits BETWEEN Top Picks and "How it's
 * made", so it needs no cushion of its own; on /shop it comes after the grid
 * and before the SEO block, which already carries a top border and 72px of
 * padding, so a matching 40px each side would double up. Anything else about
 * this panel should change for both callers at once.
 */
export default function NewsletterSignup({ spacing = 'inline', placement = 'home' }: { spacing?: 'inline' | 'section'; placement?: 'home' | 'shop' }) {
  const pad = spacing === 'section' ? '8px 32px 56px' : '40px 32px';
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  // 🔴 It used to `fetch` and then `setDone(true)` whatever came back — the
  // response was never read — so a 500 from /api/subscribe, which answers 500
  // exactly when the row did NOT store, still printed "You're subscribed".
  // `subscribeToNewsletter` reads `res.ok` and is the one path every signup
  // form shares, so they cannot disagree about what "subscribed" means.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || sending) return;
    setError('');
    setSending(true);
    const r = await subscribeToNewsletter(email, placement);
    setSending(false);
    if (r.ok) setDone(true);
    else setError(r.error);
  };

  return (
    /* 40px, not 76: this used to end the page, where a big cushion made sense.
       It now sits between Top Picks and How it's made, and 76px of air on each
       side of it re-introduces exactly the scrolling the rest of this page was
       just cut down to remove. */
    <section className="wrap" style={{ padding: pad }}>
      <div className="card grid-2col-newsletter" style={{
        padding: 0, overflow: 'hidden', border: 'none',
        background: 'var(--forest)', color: 'var(--on-accent)',
      }}>
        {/* .nl-copy, not an inline padding: on a phone this sits ON the
            photograph (see .nl-photo / .nl-scrim in globals.css) and the side
            padding has to come down with the viewport. An inline style outranks
            a media query, so padding written here could not be touched. */}
        <div className="nl-copy">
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
              <span style={{ width: 30, height: 30, borderRadius: 99, background: 'var(--forest-well)', display: 'grid', placeItems: 'center' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
              </span>
              You&apos;re subscribed. Watch your inbox.
            </div>
          ) : (
            <form onSubmit={submit} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', maxWidth: 460 }}>
              {/* --forest-well, not a white alpha: a light fill on the brand red
                  composites to a pale pink that reads as faded red beside the
                  panel — the client's note, twice. See globals.css. */}
              <input
                type="email" required value={email} onChange={e => setEmail(e.target.value)}
                placeholder="Enter your email here" className="field-on-red"
                style={{ flex: 1, minWidth: 220, padding: '14px 18px', fontFamily: 'var(--sans)', fontSize: 15, border: '1px solid var(--forest-well-line)', borderRadius: 'var(--r-pill)', background: 'var(--forest-well)', color: 'var(--on-accent)', outline: 'none' }}
              />
              <button type="submit" disabled={sending} className="btn" style={{ background: 'var(--paper)', color: 'var(--forest)', fontWeight: 700 }}>{sending ? 'Subscribing…' : 'Subscribe now'}</button>
            </form>
          )}
          {/* White, bold, on the red panel: a red error message on a red
              ground would be invisible, which is the one place an error must
              not be. role="alert" so a screen reader hears it too. */}
          {error && <p role="alert" style={{ fontSize: 14, fontWeight: 700, marginTop: 12 }}>{error}</p>}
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
              only just at the seam, now 6%.
              🔴 HISTORY, because it is the reason two numbers moved: the previous
              photo carried a red wash baked into its left quarter for exactly
              this seam, at ~#ec4e45 against the panel's #df413f — close enough
              to read as a mistake rather than a gradient if they butted up
              unblended, which is what the wide 14% stop was hiding. That comment
              ended "check both if it is ever replaced with a photo that lacks the
              wash", and on 2026-09-09 it was: the client supplied a clean version
              of the same scene. So both were re-checked and both changed — the
              seam 14% → 6% (14% of red over green foliage is a smear, not a
              blend) and the mobile object-position 80% → centre (80% only ever
              existed to push the wash out of frame).
              On mobile it does a different job entirely: the photo is BEHIND the
              copy there, so the scrim is what the text is read against rather
              than a seam blender — see .nl-scrim in globals.css. */}
          <div className="nl-scrim" aria-hidden />
        </div>
      </div>
    </section>
  );
}
