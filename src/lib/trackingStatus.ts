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

/**
 * Freightcom's shipment record, reduced to the one word that says where the
 * parcel is, plus what was actually in the payload when that fails.
 *
 * 🔴 **The payload is nested under `shipment`, and reading the ROOT is what
 * broke tracking for every ClickShip parcel ever booked.** `trackShipment` read
 * `body.status` and `body.state`, neither of which exists at that level — so
 * `raw` was always `''`, `normalizeTrackingStatus('')` answered `unknown`, and
 * **2,449 Purolator and UPS parcels** sat at `unknown`, re-checked daily, for
 * the life of the integration. Nothing failed: the request was a 200 and the
 * row was written, so the only symptom was a status that never moved.
 * 🔑 `clickshipBuy()`'s booking poll had the shape right the whole time
 * (`pd.shipment.labels`), 150 lines up in the same file, reading the SAME
 * endpoint. **The answer was already in the response** — the third time this
 * integration has paid for that lesson, after the 4x6 label size and the
 * `Walmart`/`Amazon` card nicknames.
 *
 * 🔑 **The field INSIDE `shipment` is still not known**, and this does not
 * pretend otherwise: it hunts the plausible spellings and, when none matches,
 * hands back `keys` — what the record actually contained. That is the
 * `shipping.clickship.labelshape` pattern, which is how "what does Freightcom
 * call this?" got answered last time: by recording one real response, not by
 * guessing a second set of names. Nothing in this sandbox can reach Freightcom.
 *
 * ⚠️ **`done: true` is deliberately NOT read as a status.** It means the
 * BOOKING finished, not that the parcel moved. Mapping it to `booked` — as the
 * version this replaces did — normalises to `pre_transit` and would write a
 * plausible-looking status over every parcel, **including the delivered and the
 * returned ones**. A returned parcel reading `pre_transit` never fires
 * `shipping.delivery.problem`, which is the one alert this whole path feeds and
 * the only thing that catches a parcel needing a refund or a re-ship. An honest
 * `unknown` is visible and gets re-checked; a confident wrong answer is neither.
 */
export function clickshipTrackStatus(body: unknown): { raw: string; keys: string[] } {
  const obj = (v: unknown): Record<string, unknown> | null =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

  const root = obj(body) ?? {};
  // The record, or the root if Freightcom ever answers flat. Falling back
  // rather than requiring `shipment` means a future shape change costs the
  // hunt, never the whole read.
  const rec = obj(root.shipment) ?? root;

  const text = (v: unknown): string =>
    typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';

  // Ordered by how likely each is to be the real one; the first non-empty wins.
  const NAMES = ['status', 'state', 'shipment_status', 'tracking_status', 'current_status', 'delivery_status'];
  // A status that arrives as an object rather than a word.
  const INNER = ['name', 'status', 'state', 'code', 'value', 'description', 'current', 'label'];

  for (const n of NAMES) {
    const direct = text(rec[n]);
    if (direct) return { raw: direct, keys: [] };
    const nested = obj(rec[n]);
    if (nested) {
      for (const k of INNER) {
        const v = text(nested[k]);
        if (v) return { raw: v, keys: [] };
      }
    }
  }

  // Nothing matched. Report what was there — including one level into any
  // status-shaped object — so the next real run names the vocabulary instead of
  // prompting another guess.
  const keys = Object.keys(rec).slice(0, 25);
  for (const n of NAMES) {
    const nested = obj(rec[n]);
    if (nested) keys.push(...Object.keys(nested).slice(0, 10).map((k) => `${n}.${k}`));
  }
  return { raw: '', keys: keys.slice(0, 35) };
}
