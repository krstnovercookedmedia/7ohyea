import Script from 'next/script';
import { gaMeasurementId, gaSnippet, gaLoadsInThisBuild } from '@/lib/analytics';
import GaRouteGuard from './GaRouteGuard';

/**
 * Google Analytics 4, or nothing at all.
 *
 * 🔴 **It renders NULL unless `NEXT_PUBLIC_GA_ID` holds a real GA4 id.** That
 * is the whole safety property: an unset, blank, placeholder or
 * wrong-generation value (a `UA-` or `GTM-` id) puts no script on the page, so
 * the site a visitor gets is byte-for-byte the one it was before this existed.
 * The alternative — interpolate whatever is in the variable — loads a script
 * that sets cookies and collects nothing, which is the only outcome here worse
 * than no analytics, because nobody would look again for weeks.
 *
 * ⚠️ **`afterInteractive`, never `beforeInteractive`.** Analytics must not sit
 * in front of the page's own hydration: ~99% of traffic is a phone, this store
 * already overlays an age gate on a first visit, and a third-party script
 * blocking that is a real cost paid by every visitor for a number nobody reads
 * in real time.
 *
 * ⚠️ Rendered in the BODY rather than `<head>`, per Next's own App Router
 * guidance for `next/script`; `strategy` decides when it runs, not placement.
 *
 * 🔑 It is a server component with no `'use client'`, so the id is read at
 * build time and the decision costs nothing on the client.
 */
export default function GoogleAnalytics() {
  const id = gaMeasurementId();
  if (!id) return null;
  // A preview build carries no tag at all (see gaLoadsInThisBuild); the
  // snippet's own host check is the second layer.
  if (!gaLoadsInThisBuild()) return null;

  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" />
      {/* `id` is required on an inline next/script — without one it can be
          injected twice across a client navigation, which double-counts. */}
      <Script id="ga4-init" strategy="afterInteractive" dangerouslySetInnerHTML={{ __html: gaSnippet(id) }} />
      <GaRouteGuard id={id} />
    </>
  );
}
