// Where a parcel actually is, normalised across providers.
//
// Until this existed the store knew only that an order had been *dispatched*
// (`fulfillment_status = 'fulfilled'` plus a tracking number) and linked out to
// the carrier's own page. Nobody — not the owner, not the customer — learned
// that it arrived without clicking through, so "did it get there?" had no answer
// on any screen.
//
// Two providers report differently and neither uses our words, so everything is
// mapped onto one small set. Kept pure and dependency-free: the mapping is the
// part that has to be right, and it can be tested without a network call or a
// database.

export type TrackingStatus =
  | 'pre_transit'   // label bought, carrier hasn't scanned it yet
  | 'transit'       // moving
  | 'out_for_delivery'
  | 'delivered'
  | 'returned'      // coming back to us
  | 'failure'       // carrier reported a problem
  | 'unknown';      // asked, got no usable answer

/** Whether this status means the parcel has stopped moving for good. */
export function isFinalStatus(s: TrackingStatus): boolean {
  return s === 'delivered' || s === 'returned' || s === 'failure';
}

/**
 * Human wording for a status, and whether it deserves attention.
 *
 * `alert` drives the admin's colour: 'returned' and 'failure' are the two a
 * human has to act on, and they are easy to miss in a list of green ticks.
 */
export const TRACKING_LABELS: Record<TrackingStatus, { label: string; alert: boolean }> = {
  pre_transit:      { label: 'Label created',    alert: false },
  transit:          { label: 'In transit',       alert: false },
  out_for_delivery: { label: 'Out for delivery', alert: false },
  delivered:        { label: 'Delivered',        alert: false },
  returned:         { label: 'Returned',         alert: true },
  failure:          { label: 'Delivery problem', alert: true },
  unknown:          { label: 'Unknown',          alert: false },
};

/**
 * Map a provider's own status word onto ours.
 *
 * Deliberately forgiving about case, separators and unknown values. Shippo
 * documents SCREAMING_SNAKE (`PRE_TRANSIT`, `DELIVERED`); Freightcom's shipment
 * status is a different vocabulary that nothing here has seen against the real
 * API, so anything unrecognised becomes 'unknown' rather than being guessed at.
 *
 * 'unknown' is a real answer, not a failure: it means the carrier was asked and
 * had nothing useful to say, which is different from the request having failed.
 */
export function normalizeTrackingStatus(raw: unknown): TrackingStatus {
  const s = String(raw ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!s) return 'unknown';

  // Checked before the substring tests below: 'delivery_failed' contains
  // 'deliver', and reading that as delivered would tell a customer their parcel
  // arrived when the carrier said the opposite.
  if (/fail|exception|problem|damag|refused|undeliverable|lost/.test(s)) return 'failure';
  if (/return/.test(s)) return 'returned';

  if (s === 'delivered' || /^deliver(ed|y_complete)/.test(s) || /_delivered$/.test(s)) return 'delivered';
  if (/out_for_delivery|on_vehicle|with_courier|final_delivery/.test(s)) return 'out_for_delivery';
  if (/pre_transit|label|created|booked|manifest|awaiting|pending|information_received/.test(s)) return 'pre_transit';
  if (/transit|in_progress|shipped|picked_up|processing|scanned|en_route/.test(s)) return 'transit';

  return 'unknown';
}

/**
 * Shippo's carrier token for a carrier NAME.
 *
 * Shippo's tracking endpoint is `/tracks/{carrier}/{tracking_number}` and wants
 * its own slug (`canada_post`), while `orders.carrier` holds the display name
 * ("Canada Post") — because `trackingUrl()` switches on the name to build the
 * customer's link. So the two have to be bridged, and the bridge is here rather
 * than inline, because getting it wrong produces a 404 from Shippo that looks
 * exactly like "no tracking information yet".
 *
 * Returns null for a carrier we have no slug for, so the caller can say
 * "tracking isn't wired up for this carrier" instead of asking a nonsense URL.
 */
export function shippoCarrierSlug(carrier: unknown): string | null {
  const c = String(carrier ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!c) return null;
  const map: Record<string, string> = {
    canadapost: 'canada_post',
    ups: 'ups',
    fedex: 'fedex',
    purolator: 'purolator',
    dhl: 'dhl_express',
    dhlexpress: 'dhl_express',
    dhlecommerce: 'dhl_ecommerce',
    usps: 'usps',
    sendle: 'sendle',
    loomis: 'loomis',
  };
  return map[c] ?? null;
}
