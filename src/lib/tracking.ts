/**
 * A carrier's own tracking page for a tracking number.
 *
 * One copy. This existed twice — in `account/page.tsx` (imported from there by
 * the order-detail page, which meant a page component was acting as a utility
 * module) and again inside `api/orders/route.ts` for the shipped email. Two
 * copies of a switch statement is how one carrier gets added in one place: the
 * customer's email would link to a Google search while the account page linked
 * to the carrier, and neither is visibly wrong until someone compares them.
 *
 * ⚠️ It switches on the carrier NAME — "Canada Post", not a URL. That is why
 * `buyLabel(provider, rateId, carrier)` takes the name off the chosen rate:
 * Shippo's transaction response also carries `tracking_url_provider`, which is a
 * URL, and storing that in `orders.carrier` broke every tracking link.
 *
 * Unknown carriers fall back to a search rather than a dead link, because a
 * customer with a tracking number and no working link will search anyway.
 *
 * 🔴 **The Purolator link was dead and had been since the carrier was added**
 * (reported 2026-09-15: *"tracking still not showing properly for Purolator"*).
 * It pointed at `eshiponline.purolator.com/ShipOnline/Public/Track.aspx?piecePIN=`
 * — Purolator's legacy E-Ship Online portal, whose tracking pages now sit behind
 * a **login** (`/ShipOnline/SecurePages/Public/FormsLogin.aspx?ReturnUrl=…track…`).
 * So a customer with a perfectly good PIN clicked "Track your package" and was
 * asked to sign in to an account they have never had. The public tracker is
 * `www.purolator.com/en/shipping/tracker?pins=<PIN>` — note **`pins`**, plural.
 *
 * 🔑 **Nothing caught it because the test asserted the wrong thing.**
 * `tracking.test.ts` checked `toContain('purolator.com')`, which the dead
 * `eshiponline.purolator.com` URL satisfies perfectly. A hostname is not a
 * destination. Each carrier is now pinned to the **path** that actually serves a
 * parcel, which is the part that rots.
 */

/**
 * Normalised carrier key. Spaces, underscores and hyphens are stripped for the
 * same reason `carrierAllowed()` and `shippoCarrierSlug()` strip them: the name
 * is typed by hand in the Ship dialog and echoed by two different providers, so
 * "Canada Post", "canada_post" and "CanadaPost" are one carrier.
 */
function carrierKey(carrier?: string): string {
  return (carrier || '').toLowerCase().replace(/[\s_-]+/g, '');
}

export function trackingUrl(carrier?: string, tracking?: string): string {
  if (!tracking) return '#';
  const t = encodeURIComponent(tracking);
  const key = carrierKey(carrier);
  switch (key) {
    case 'canadapost': return `https://www.canadapost-postescanada.ca/cpotools/apps/track/personal/findByTrackNumber?trackingNumber=${t}`;
    case 'ups':        return `https://www.ups.com/track?tracknum=${t}`;
    case 'fedex':      return `https://www.fedex.com/apps/fedextrack/?tracknumbers=${t}`;
    case 'purolator':  return `https://www.purolator.com/en/shipping/tracker?pins=${t}`;
    case 'dhl':        return `https://www.dhl.com/ca-en/home/tracking.html?tracking-id=${t}`;
  }
  // ⚠️ A PREFIX match, tried only once the exact names above have missed, and
  // only against those same names — it can never invent a carrier. Freightcom
  // and Shippo each label the carrier themselves, and a value like "Purolator
  // Courier" or "UPS Canada" is one character away from a real carrier while
  // landing in the search fallback below. `shippoCarrierSlug()` has always been
  // this forgiving, so without it an order could read its delivery status from
  // the carrier and still link the customer to a Google search.
  for (const known of ['canadapost', 'purolator', 'fedex', 'ups', 'dhl']) {
    if (key.startsWith(known)) return trackingUrl(known, tracking);
  }
  return `https://www.google.com/search?q=${encodeURIComponent((carrier ? carrier + ' ' : '') + tracking + ' tracking')}`;
}
