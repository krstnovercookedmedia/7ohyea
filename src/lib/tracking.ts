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
 */
export function trackingUrl(carrier?: string, tracking?: string): string {
  if (!tracking) return '#';
  const t = encodeURIComponent(tracking);
  switch ((carrier || '').toLowerCase()) {
    case 'canada post': return `https://www.canadapost-postescanada.ca/cpotools/apps/track/personal/findByTrackNumber?trackingNumber=${t}`;
    case 'ups':         return `https://www.ups.com/track?tracknum=${t}`;
    case 'fedex':       return `https://www.fedex.com/apps/fedextrack/?tracknumbers=${t}`;
    case 'purolator':   return `https://eshiponline.purolator.com/ShipOnline/Public/Track.aspx?piecePIN=${t}`;
    case 'dhl':         return `https://www.dhl.com/ca-en/home/tracking.html?tracking-id=${t}`;
    default:            return `https://www.google.com/search?q=${encodeURIComponent((carrier ? carrier + ' ' : '') + tracking + ' tracking')}`;
  }
}
