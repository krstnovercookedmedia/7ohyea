import { reportError } from './report';
import { FLAT_RATE_FALLBACK } from './shippingRates';
import { contentWeightKg, type WeighedItem } from './parcelWeight';
import { applyServiceRules, SERVICE_RULES, serviceAllowed } from './shipServices';
import { SITE } from '../config/site';
import { isCanadianPostal, normalizePostal } from './postal';
import { isPoBox, PO_BOX_CARRIERS } from './poBox';
import { isShippingDay } from './shippingHolidays';
import { clickshipTrackStatus, normalizeTrackingStatus, shippoCarrierSlug, type TrackingStatus } from './trackingStatus';
import { verifyQuote } from './quoteToken';
// ── Shipping labels: Shippo + ClickShip ──────────────────────────────────────
// One place that talks to the shipping services. Both are OFF until their API
// keys are set as environment variables, so this never affects a live store
// until you turn it on:
//   SHIPPO_API_KEY               – from Shippo → Settings → API
//   CLICKSHIP_API_KEY            – from ClickShip (their API/Developer settings)
//   CLICKSHIP_API_BASE           – override the API base URL; REQUIRED for their
//                                  test environment, which is on a different host
//   CLICKSHIP_PAYMENT_METHOD_ID  – which account the postage is charged to, from
//                                  GET /finance/payment-methods. Buying a label
//                                  fails with a clear message without it.
//   SHIP_FROM_*                  – where your parcels ship from (see shipFrom())
//   SHIP_SIGNATURE               – (optional, ClickShip) 'required' or
//                                  'adult-required'; default is no signature
//
// Both halves are now built to their published specs — Shippo's public API, and
// the Freightcom Customer API v2.10.0 that ClickShip runs on.

export interface ShipAddress {
  name: string; street1: string; street2?: string;
  city: string; province: string; postal: string; country: string;
  phone?: string; email?: string;
}
export interface Parcel {
  length: number; width: number; height: number; distanceUnit: 'cm' | 'in';
  weight: number; massUnit: 'kg' | 'lb';
}
export interface ShipRate {
  provider: 'shippo' | 'clickship';
  id: string;               // opaque token we hand back to buyLabel()
  carrier: string;          // e.g. "Canada Post"
  service: string;          // e.g. "Expedited Parcel"
  amount: number;           // price
  currency: string;         // e.g. "CAD"
  days: number | null;      // estimated transit days, if known
}
export interface LabelResult {
  provider: string; tracking: string; carrier: string; labelUrl?: string;
  trackingUrl?: string;   // carrier's own tracking page, when the API returns one
  /**
   * The provider's transaction id. Persisted on the order because it's the only
   * handle a refund accepts — without it a bought label can never be refunded,
   * and unused postage is money already spent.
   */
  txn?: string;
}
export interface Shipment { from: ShipAddress; to: ShipAddress; parcel: Parcel; }

// Where your orders ship from — set these in the environment. Falls back to a
// BC placeholder so nothing crashes, but real rates need your real address.
/**
 * A country as the carriers want it: an ISO 3166-1 alpha-2 code.
 *
 * 🔴 This cost most of a day. `SHIP_FROM_COUNTRY` was set to `Canada` in Vercel
 * instead of `CA`, and the consequence was not "an error somewhere obvious" —
 * Freightcom stopped recognising the origin as Canadian, decided the shipment
 * was international, and refused every booking with
 * `{"customs_invoice":"required"}` on a Nanaimo-to-Ontario parcel. Rating was
 * perfectly happy throughout (23 rates across 7 carriers), and Shippo tolerated
 * it too, so Canada Post kept working. The one screen that could have shown it
 * printed only which fields were EMPTY.
 *
 * So: normalise rather than trust. A two-letter value is passed through
 * uppercased; a handful of long forms people actually type are mapped; anything
 * else is passed through unchanged, because inventing a code for a country we
 * do not recognise would be worse than letting the carrier reject it and say so.
 *
 * The raw env value is still reported by both checks and still warned about, so
 * this makes the store work without hiding the misconfiguration.
 */
const COUNTRY_ALIASES: Record<string, string> = {
  canada: 'CA', ca: 'CA',
  'united states': 'US', 'united states of america': 'US', usa: 'US', us: 'US',
};

export function normalizeCountry(raw: string): string {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (/^[A-Za-z]{2}$/.test(v)) return v.toUpperCase();
  return COUNTRY_ALIASES[v.toLowerCase()] ?? v;
}

/** True when the configured value was not already a bare ISO-2 code. */
export function countryNeedsFixing(raw: string): boolean {
  const v = String(raw || '').trim();
  return !!v && !/^[A-Z]{2}$/.test(v);
}

export function shipFrom(): ShipAddress {
  return {
    // 🔴 **NO COMPANY NAME AT ALL — a bare `.`** (owner, 2026-10-08:
    // *"can you take the 'ember peaks' off the return address on both API's…
    // Just put a '.' in there"*, and when a substitute address was offered,
    // *"Still need the same return address, just take the company off it"*).
    // His reasoning, in his own words: *"imagine this scenario: someone uses
    // the product alongside other dangerous opiates/drugs/alcohol and they are
    // found dead. They find my product with them with my company name all over
    // it… Who gets the blame"*.
    //
    // 🔑 **The street address is UNCHANGED.** Only the name comes off, so
    // returns, carrier pickups and undeliverable parcels all still come back to
    // the same place. This is not a ghost address.
    //
    // ⚠️ It reaches BOTH carriers and, on ClickShip, as both `name` and
    // `contact_name` — see `clickshipEstablishment()`, where `contact_name` is
    // REQUIRED to book and ignored when quoting. A rate quote therefore proves
    // nothing about whether a label can still be bought with this value; the
    // only confirmation is a real label, which is the standing rule for every
    // change to what the carriers receive.
    //
    // ⚠️ **This supersedes the old `Ember Peaks Inc.` fallback, which was
    // deliberate at the time** (it matched the card statement, so parcel and
    // statement agreed). The statement is unchanged and still reads
    // "Ember Peaks Inc." — that is a different surface, and the client's own
    // instruction of 2026-09-09 names it twice on the card screen on purpose.
    // Only the parcel changes. `SITE.brandName` stays 7OHYEA; neither the legal
    // entity nor the brand belongs here now.
    //
    // ⚠️ **Trimmed.** Vercel's env field keeps a trailing newline if one is
    // pasted and does not show it — the trap that made a correct
    // `DEVELOPER_PASSWORD` read as wrong — and a one-character name with a
    // newline welded to it is exactly the shape a carrier rejects. Unlike
    // `ADMIN_PASSWORD` this value signs nothing, so trimming is free.
    name: (process.env.SHIP_FROM_NAME || '').trim() || '.',
    street1: process.env.SHIP_FROM_STREET || '',
    city: process.env.SHIP_FROM_CITY || 'Vancouver',
    province: process.env.SHIP_FROM_PROVINCE || 'BC',
    postal: process.env.SHIP_FROM_POSTAL || '',
    country: normalizeCountry(process.env.SHIP_FROM_COUNTRY || '') || 'CA',
    phone: process.env.SHIP_FROM_PHONE || '',
    email: process.env.SHIP_FROM_EMAIL || process.env.ADMIN_EMAIL || '',
  };
}

/**
 * The size declared to the carriers: **22 × 15 × 5 cm**, in WHOLE centimetres.
 *
 * 🔴 **Declared size is a PRICE, not a description, and this one was costing
 * real money on every Purolator order.** Owner, 2026-09-15: *"Should be a
 * 6"x9"x2" package and everything should be under 1lb… customer paid $37.67 and
 * my click ship account comes up at $33.92. $37.61 is the rate for a 2lb
 * package"*, then *"if I make the package 6x10x3 it gives me that rate so it's
 * probably set wrong"*. He was right, and the mechanism is dimensional weight:
 * couriers bill the GREATER of actual and volumetric weight, so an oversized box
 * is charged as a heavy one however light the contents are.
 *
 *   what we sent   20 × 15 × 8 cm  = 7.87 × 5.91 × 3.15 in = 146.5 in³
 *                  → 146.5 / 139 = 1.05 lb volumetric → billed at 2 lb
 *   his 6×10×3 test                                   = 180.0 in³
 *                  → 1.29 lb → billed at 2 lb  ← reproduced the $37.61 exactly
 *   6 × 9 × 2                                         = 108.0 in³
 *                  → 0.78 lb → billed at 1 lb  → $33.92
 *
 * 🔑 **The parcel was never weighed at 2 lb — it was MEASURED at 2 lb.** That is
 * why it looked like a weight bug and why nothing in the weight arithmetic
 * explained it: a 0.55 lb parcel and a 1.05 lb box quote identically, because
 * the box is the bigger of the two.
 *
 * 🔴 **THE DECIMALS WERE THE REST OF IT — still 2 lb after the mailer was
 * corrected** (Kyle via Kristine, 2026-09-26: *"those dimensions are coming up
 * with a dimensional weight of 2lbs when it really should be 1lb… if I make a
 * quote directly on freightcom with those dimensions I get a dimensional weight
 * of 1lb… Just try like 22x15x5 cm or something please"*).
 * 🔑 **The same box quoted differently through the API and through their own
 * screen, which is what identifies this: nothing about the mailer changed, only
 * how the numbers were written down.** 6 × 9 × 2 in is `22.86 × 15.24 × 5.08`
 * cm — three decimals — and a carrier rounds each dimension **UP** before it
 * measures anything. 5.08 becomes 6, an 18% rise on the shortest side, and the
 * volume goes 1770 → **2208 cm³**, a quarter larger, for a box nobody changed:
 *
 *   22.86 × 15.24 × 5.08   = 1770 cm³ → 0.98 lb at /4000  → 1 lb
 *   rounded up to 23×16×6  = 2208 cm³ → 1.22 lb at /4000  → **2 lb**  ← the bill
 *   22 × 15 × 5            = 1650 cm³ → 0.91 lb at /4000  → 1 lb, nothing to
 *                            round, so the rounded figure IS the figure
 *
 * 🔴 **So the rule is WHOLE CENTIMETRES with headroom, not a smaller box.** The
 * old size had 22% of margin under the 1 lb line and rounding ate all of it.
 * 22 × 15 × 5 lands at 1 lb under every divisor a Canadian courier uses (4000,
 * 5000, 6000 cm³/kg, and 139 in³/lb) and under every rounding rule — ceiling to
 * whole centimetres, or to whole inches — which is what `shipping.test.ts` pins.
 * **A future size must be whole centimetres and must survive that sweep.**
 * ⚠️ It is ~4 mm shorter and 8 mm shallower than the real mailer, which the
 * carrier may re-measure and re-bill; it is Kyle's own figure, checked against
 * his Freightcom quote, and the margin is a few millimetres on a mailer that is
 * not packed to its seams.
 *
 * ⚠️ **Not overridable by an env var any more, on purpose.** These were
 * `SHIP_PARCEL_L/W/H`, and this is the second time in this file that a value
 * which decides a carrier's answer sat in Vercel where no screen shows it
 * (`SHIP_FROM_COUNTRY` reading `Canada` cost a day of refused bookings). The
 * mailer is a fact about what is on the shelf, not a per-deployment setting, and
 * the request was *"Make sure it's set to that size for all couriers"* — a
 * guarantee, which a variable somebody may already have set cannot give. Same
 * reasoning as `shipServices.ts`: a decision belongs in code. If the mailer ever
 * changes, change it here and buy one label to confirm the new rate.
 *
 * ⚠️ **Sent in CENTIMETRES even though the mailer is spec'd in inches.**
 * `distanceUnit` allows `'in'` and nothing has ever sent it to Freightcom — and
 * this integration has produced five separate rejections over field values it
 * had never been given before, each costing a deploy. Declaring the metric
 * figure directly is also what keeps it a round number: converting 6 × 9 × 2 in
 * is precisely what produced the decimals above.
 */
const PARCEL_CM = { length: 22, width: 15, height: 5 } as const;

// A sensible default box for tablet/powder orders; scales weight by item count.
//
// The estimate matters in one direction only: under-declaring weight gets you a
// quote the carrier won't honour, and you eat the difference at the counter. The
// old cap of 2 kg silently flattened every large order (100 tablets estimated to
// 5.2 kg, quoted as 2 kg), so the ceiling is now the carrier's practical limit
// rather than a number small enough to be wrong on a real order.
// Set SHIP_PARCEL_MAX_KG if you use a courier with a lower cap. The DIMENSIONS
// are deliberately not env-overridable — see PARCEL_CM above.
export function defaultParcel(itemCount = 1, items?: WeighedItem[]): Parcel {
  const perItem = Number(process.env.SHIP_PARCEL_PER_ITEM_KG || 0.05);
  const base    = Number(process.env.SHIP_PARCEL_BASE_KG || 0.2);
  const maxKg   = Number(process.env.SHIP_PARCEL_MAX_KG || 30);
  // 🔴 The real contents when the caller can supply the lines, the old
  // per-PACK guess when it cannot. That guess was wrong by fifty times per
  // pack — `itemCount` counts packs, so one tablet and a 100-pack declared the
  // same 0.25 kg — and it survives only as the fallback for the two
  // diagnostics, which have no order behind them.
  const contents = items?.length ? contentWeightKg(items) : itemCount * perItem;
  // 🔴 Passed through UNCONVERTED, and that is the fix rather than a tidy-up.
  // These used to be inches multiplied by 2.54 here, which is where the decimals
  // that cost a tier came from — see PARCEL_CM. Whole centimetres are exact in
  // binary, so `shippoShipmentBody()`'s String() cannot emit a 17-digit float
  // either (the trap the weight below already paid for, one field along).
  return {
    length: PARCEL_CM.length,
    width: PARCEL_CM.width,
    height: PARCEL_CM.height,
    distanceUnit: 'cm',
    // Rounded to whole grams. Unrounded this is binary floating point: with the
    // default 0.2 base and 0.05 per item, two items give 0.30000000000000004 and
    // three give 0.35000000000000003. shippoShipmentBody() does String(weight),
    // so all 17 digits went to the carriers, and both Canada Post and UPS reject
    // a weight like that — the shipment came back with zero rates and the
    // customer silently got the flat $12. One item (0.25) and four (0.4) happen
    // to land on exact binaries, which is why it looked like an intermittent
    // fault rather than an arithmetic one.
    weight: Math.round(Math.min(maxKg, base + contents) * 1000) / 1000,
    massUnit: 'kg',
  };
}

/**
 * What the carrier is actually told about the box — as a report, for a screen.
 *
 * 🔴 **This exists because the check could not answer "what size are we
 * sending?", and the answer was costing money on every order.** The parcel went
 * out at 20 × 15 × 8 cm, which measures 1.05 lb volumetric, so Purolator billed
 * the 2 lb tier on parcels weighing half a pound — and nothing on any screen
 * said what the box was. The owner had to reverse it out by re-quoting sizes by
 * hand in his own ClickShip account until one matched.
 *
 * 🔑 Same shape as the `SHIP_FROM_COUNTRY` incident, which cost a day: the
 * report listed which origin fields were EMPTY and never what the non-empty
 * ones contained, so `Canada` instead of `CA` was invisible. A diagnostic that
 * only reports absences cannot find a wrong value. Both checks print this now.
 *
 * ⚠️ The **weight** halves are still env-overridable (`SHIP_PARCEL_BASE_KG`,
 * `_PER_ITEM_KG`, `_MAX_KG`) where the dimensions are not, so their raw values
 * are printed too: a weight set once in Vercel and forgotten is the remaining
 * way this can be wrong without anything showing it.
 */
export interface ParcelReport {
  /** "8.66 × 5.91 × 1.97 in  (22 × 15 × 5 cm)" — what the carrier receives. */
  size: string;
  /** Volumetric ("dimensional") weight in lb — what the box alone bills at. */
  volumetricLb: number;
  /** Declared weight for the sample order, both ways round. */
  weightKg: number;
  weightLb: number;
  /** The tier a carrier charges: the greater of the two, rounded up. */
  billedLb: number;
  /** Raw env values for the weight, blank when unset. */
  weightEnv: { base: string; perItem: string; max: string };
  /** Rates work and the setup still costs money — separate from an error. */
  warning: string | null;
}

// Couriers in Canada quote volumetric weight as cubic inches over 139 for
// imperial billing. It is the carrier's divisor, not ours — used here only to
// report the tier the box lands in, never to price anything.
const DIM_DIVISOR_IN3_PER_LB = 139;
const KG_PER_LB = 0.45359237;

/**
 * The tier a carrier charges: the greater of volumetric and actual, rounded up.
 *
 * 🔑 Exported and pure so the RULE can be tested apart from the constants.
 * Inlined, `Math.max` here is unobservable while the box is correctly sized —
 * both weights sit under a pound, so dropping the volumetric side changes
 * nothing and a mutation survives every test. It is precisely the half that
 * mattered when the box was wrong, so it is pinned on synthetic values instead.
 */
export function billedTierLb(volumetricLb: number, actualLb: number): number {
  return Math.max(1, Math.ceil(Math.max(volumetricLb, actualLb)));
}

/**
 * Everything wrong with the declared parcel, in plain words.
 *
 * 🔑 Pure, and separate from `describeParcel`, for the reason `billedTierLb` is:
 * with the box correctly sized these branches are UNREACHABLE through the real
 * constants, so deleting the most important one — the oversized-box warning,
 * the very line that would have caught the Purolator overcharge — fails no test
 * at all. Synthetic inputs are the only way to pin a guard whose whole purpose
 * is a state the code is not currently in.
 */
export function parcelWarnings(
  volumetricLb: number,
  weightLb: number,
  weightEnv: { base: string; perItem: string; max: string },
): string | null {
  const warnings: string[] = [];
  // The fault this whole report exists for, stated as the number that decides
  // the bill rather than as three dimensions somebody has to multiply.
  if (volumetricLb > 1) {
    warnings.push(`The BOX alone measures ${volumetricLb} lb volumetric, so the carrier bills at least the ${Math.ceil(volumetricLb)} lb tier however light the parcel is.`);
  }
  if (weightLb > 1 && weightLb > volumetricLb) {
    warnings.push(`The declared WEIGHT for this order is ${weightLb} lb, over the 1 lb tier.`);
  }
  const set = Object.entries(weightEnv).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`);
  if (set.length) {
    // ⚠️ `SHIP_PARCEL_PER_ITEM_KG` now applies ONLY where no order lines were
    // passed — the two diagnostics. A real quote weighs its actual contents, so
    // naming that variable as the thing that sets an order's weight would send
    // somebody to change a value that no longer decides it.
    warnings.push(`Weight is overridden in the environment (${set.join(', ')}) — the code default is a 0.2 kg mailer plus the real weight of the goods (1 g a tablet). SHIP_PARCEL_PER_ITEM_KG is only used where an order's lines are unavailable.`);
  }
  return warnings.length ? warnings.join(' ') : null;
}

export function describeParcel(itemCount = 1): ParcelReport {
  const p = defaultParcel(itemCount);
  const inches = (cm: number) => Math.round((cm / 2.54) * 100) / 100;
  const [l, w, h] = [inches(p.length), inches(p.width), inches(p.height)];
  const volumetricLb = Math.round((l * w * h / DIM_DIVISOR_IN3_PER_LB) * 100) / 100;
  const weightLb = Math.round((p.weight / KG_PER_LB) * 100) / 100;
  const billedLb = billedTierLb(volumetricLb, weightLb);

  const weightEnv = {
    base: String(process.env.SHIP_PARCEL_BASE_KG || ''),
    perItem: String(process.env.SHIP_PARCEL_PER_ITEM_KG || ''),
    max: String(process.env.SHIP_PARCEL_MAX_KG || ''),
  };

  const warning = parcelWarnings(volumetricLb, weightLb, weightEnv);

  return {
    size: `${l} × ${w} × ${h} in  (${p.length} × ${p.width} × ${p.height} ${p.distanceUnit})`,
    volumetricLb,
    weightKg: p.weight,
    weightLb,
    billedLb,
    weightEnv,
    warning,
  };
}

// Everything on the storefront is priced and charged in CAD, so a rate quoted in
// any other currency must not be used as-is — Shippo returns rates in the
// currency of the carrier account, and a USD account would hand back a smaller
// number that we'd then charge as dollars-Canadian and silently undercharge.
const STORE_CURRENCY = (process.env.STORE_CURRENCY || 'CAD').toUpperCase();

// Shippo can only quote with a complete origin. Without these the API rejects
// every shipment and rates come back empty, which looks identical to "no keys
// set" — i.e. the flat rate forever, with nothing to indicate it's misconfigured.
function missingShipFrom(): string[] {
  const a = shipFrom();
  return (['street1', 'city', 'province', 'postal', 'country'] as const).filter(k => !String(a[k] || '').trim());
}

/**
 * Which providers may quote.
 *
 * 🔴 **ClickShip needs BOTH its key and its payment method id**, and that is a
 * safety property, not tidiness. `CLICKSHIP_PAYMENT_METHOD_ID` is only read when
 * a label is bought, so with the key alone checkout would quote ClickShip rates
 * perfectly, a customer would pick the cheapest one and pay, and the purchase
 * would then fail with no account to charge the postage to — money taken, order
 * stuck. Exactly the shape of the UPS bug, where quoting and buying were
 * separate permissions and only the second was missing.
 *
 * Requiring both here means the two variables can be set in either order, and
 * the key can be set on its own to read the payment method id off the admin
 * panel without any customer ever seeing a rate that can't be bought.
 */
export function providersEnabled() {
  return {
    shippo: !!process.env.SHIPPO_API_KEY,
    clickship: !!clickshipKey() && !!(process.env.CLICKSHIP_PAYMENT_METHOD_ID || '').trim(),
  };
}

/**
 * Carriers the store is allowed to quote, from `SHIP_CARRIERS`.
 *
 * Unset or empty means **allow everything**, which is the previous behaviour —
 * a config that silently hid carriers when nobody had set it would be worse
 * than the problem it solves.
 *
 * ## Why an allowlist rather than reading Shippo's `active` flag
 *
 * Because `active` does not mean "you can buy a label". UPS quoted $15.35
 * happily, a customer paid it, and the purchase then failed with "The UPS
 * account is not yet registered". Quoting and purchasing are separate
 * permissions in Shippo and only the second one was missing, so any
 * auto-detection based on the rate response or the account flag would have let
 * that order through exactly as it did.
 *
 * The only thing that reliably knows whether a label can actually be bought is
 * the person who tried. So this is a deliberate switch, not an inference.
 */
export function allowedCarriers(): string[] {
  return parseCarrierList(process.env.SHIP_CARRIERS || '');
}

function parseCarrierList(raw: string): string[] {
  return raw.split(',').map(c => c.trim().toLowerCase()).filter(Boolean);
}

export type ShipProvider = 'shippo' | 'clickship';

const PROVIDER_CARRIER_ENV: Record<ShipProvider, string> = {
  shippo: 'SHIPPO_CARRIERS',
  clickship: 'CLICKSHIP_CARRIERS',
};

/**
 * The allow-list that applies to ONE provider, and where it came from.
 *
 * 🔴 The same carrier can be reachable through both providers, and which one
 * sells the label is not a detail — it decides whether the label can be bought
 * at all. Purolator quotes from ClickShip and from nowhere in Shippo (that
 * account has no Purolator contract); UPS quotes from Shippo and cannot be
 * *bought* there. A single `SHIP_CARRIERS` filters the MERGED list by carrier
 * name only, so it cannot say "Purolator, but only from ClickShip" — the rule
 * the store actually needs.
 *
 * `SHIPPO_CARRIERS` / `CLICKSHIP_CARRIERS` express it. Each **overrides**
 * `SHIP_CARRIERS` for its own provider; unset (or blank) falls back to it, so a
 * deployment that sets neither behaves exactly as before.
 *
 * Note the consequence of that fallback: to allow everything from one provider
 * while `SHIP_CARRIERS` is set, name the carriers explicitly rather than
 * blanking the variable — blank means "no override", not "no filter".
 */
export function carrierAllowlistFor(provider: ShipProvider): { source: string; raw: string; entries: string[] } {
  const name = PROVIDER_CARRIER_ENV[provider];
  const own = (process.env[name] || '').trim();
  const raw = own || (process.env.SHIP_CARRIERS || '');
  return { source: own ? name : 'SHIP_CARRIERS', raw, entries: parseCarrierList(raw) };
}

export function allowedCarriersFor(provider: ShipProvider): string[] {
  return carrierAllowlistFor(provider).entries;
}

/**
 * Is it worth asking this provider at all for a PO box destination?
 *
 * 🔑 **DERIVED from the provider's own allow-list, never a hardcoded "skip
 * ClickShip".** With the live `CLICKSHIP_CARRIERS=Purolator,UPS` this answers
 * false and saves ~12s of polling plus a `shipping.clickship.norates` row on
 * every PO box order — but if a Canada Post contract were ever added to that
 * provider, the same expression starts asking it again with nothing to update.
 *
 * ⚠️ **An EMPTY allow-list means allow-everything, so it cannot rule anything
 * out and must answer true.** Skipping a provider we have not constrained
 * would drop carriers that might serve the address; the positive filter in
 * `getRates()` is what makes that safe, and this is only the optimisation.
 */
function providerServesPoBox(provider: ShipProvider, poBox: boolean): boolean {
  if (!poBox) return true;
  const allow = allowedCarriersFor(provider);
  if (!allow.length) return true;
  return allow.some(a => carrierAllowed(a, PO_BOX_CARRIERS));
}

/**
 * Case- and spacing-insensitive, so "canada post" matches "Canada Post".
 *
 * ⚠️ **Both sides are lowercased.** It used to normalise the carrier and take
 * the allow-list entries as given, which worked only because `parseCarrierList`
 * happens to lowercase what it reads out of the environment — an invariant
 * nothing stated and nothing checked. `PO_BOX_CARRIERS` is display-cased
 * (`'Canada Post'`, which is also what the admin badge and the error rows
 * print), so against the old version it matched **nothing** and silently
 * dropped every carrier for a PO box. A comparison that normalises one side is
 * a trap for the next caller, not a shortcut.
 */
function carrierAllowed(carrier: string, allow: string[]): boolean {
  if (!allow.length) return true;
  const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, '');
  const want = norm(carrier);
  return allow.some(a => norm(a) === want);
}

// ── Shippo ───────────────────────────────────────────────────────────────────
const SHIPPO_BASE = 'https://api.goshippo.com';
function shippoHeaders() {
  return { Authorization: `ShippoToken ${process.env.SHIPPO_API_KEY}`, 'Content-Type': 'application/json' };
}

/**
 * Which kind of Shippo token is configured.
 *
 * Shared by the guards below and by diagnoseShipping() on purpose — a
 * diagnostic that classifies the key differently from the code paths it's
 * diagnosing is worse than none.
 *
 * This matters because Shippo's test mode is not a sandbox that fails loudly.
 * It returns carriers and rates that look entirely real, and buys transactions
 * that carry a real-shaped tracking number for postage that was never
 * purchased. Every downstream consumer — the customer's shipping charge, the
 * order's fulfillment status, the tracking link in the shipped email — treats
 * those as genuine, because nothing about them looks otherwise.
 */
export function shippoKeyKind(): 'live' | 'test' | 'none' {
  const key = process.env.SHIPPO_API_KEY || '';
  if (!key) return 'none';
  return /^shippo_test/i.test(key) ? 'test' : 'live';
}
/**
 * 🔴 The postal code a CARRIER is given, with no separator.
 *
 * Canada Post's schema type is six characters and nothing else, and Shippo
 * passes the value straight through — so a customer who types `L5H-0A9`, which
 * is an entirely ordinary thing to type, gets
 * `cvc-simple-type 1: element postal-code is not a valid instance of type
 * PostalCodeType` back from Canada Post and **no Canada Post rate at all**.
 *
 * 🔑 **It fails in the one way nobody reports.** `CA_POSTAL` accepts `[ -]?`
 * deliberately (rejecting a code the post office would take is worse than
 * passing a typo to the carrier), so the address validates, the customer sees
 * nothing wrong, and the only visible consequence is that the carrier list
 * comes back short. With Canada Post gone, Shippo returns UPS alone — which
 * `SHIPPO_CARRIERS` correctly excludes, because its labels cannot be bought —
 * so **every quoted rate is filtered out and the order silently pays
 * `FLAT_RATE_FALLBACK`**. Found 2026-11-02 at 13 occurrences of
 * `shipping.shippo.carrier` beside 10 of `shipping.carriers`.
 *
 * ⚠️ **Normalised HERE, at the carrier boundary, not at the callers.** Five
 * build an address — the cart's quote, the order's re-quote, the admin Ship
 * modal, and both diagnostics — and a copy of this at each is the
 * `trackingUrl()` failure, where the one that matters is the one that drifts.
 *
 * ⚠️ **Only a value that IS a Canadian postal code is touched.** A US ZIP+4
 * carries a meaningful hyphen (`12345-6789`), and stripping it would corrupt an
 * address this store does not ship to today but might. Anything unrecognised
 * passes through unchanged, for the same reason `normalizeCountry()` does.
 */
function carrierPostal(v: string | undefined): string {
  const s = String(v ?? '');
  return isCanadianPostal(s) ? normalizePostal(s) : s;
}

function toShippoAddr(a: ShipAddress) {
  return {
    name: a.name, street1: a.street1, street2: a.street2 || '',
    city: a.city, state: a.province, zip: carrierPostal(a.postal), country: a.country,
    phone: a.phone || '', email: a.email || '',
  };
}
/**
 * The exact request body used for a rate quote.
 *
 * Shared with diagnoseShipping() on purpose: a diagnostic that builds its own
 * slightly different request can pass while the real path fails, which is worse
 * than no diagnostic.
 */
function shippoShipmentBody(s: Shipment) {
  return {
    address_from: toShippoAddr(s.from),
    address_to: toShippoAddr(s.to),
    parcels: [{
      length: String(s.parcel.length), width: String(s.parcel.width), height: String(s.parcel.height),
      distance_unit: s.parcel.distanceUnit, weight: String(s.parcel.weight), mass_unit: s.parcel.massUnit,
    }],
    async: false,
  };
}

async function shippoRates(s: Shipment): Promise<ShipRate[]> {
  // Discard test-mode rates instead of charging them. Shippo's test mode quotes
  // simulated amounts that are indistinguishable from real ones, and a customer
  // charged a made-up shipping figure is worse than one charged the flat rate —
  // they already see a notice explaining the flat rate, and it's at least a
  // number the store chose.
  //
  // Same treatment as the currency mismatch below, and for the same reason: a
  // rate we can't stand behind must not reach a money column. diagnoseShipping()
  // makes its own request, so this doesn't blind the diagnostic.
  if (shippoKeyKind() === 'test') {
    void reportError('shipping.shippo.testkey',
      'SHIPPO_API_KEY is a test token — test-mode rates are simulated, so they were discarded and the flat rate applies',
      { detail: { to: s.to.postal } });
    return [];
  }

  // Report rather than silently flat-rate: a missing origin is the single most
  // likely setup mistake, and it's indistinguishable from "Shippo is off".
  const missing = missingShipFrom();
  if (missing.length) {
    void reportError('shipping.shippo.config', `SHIP_FROM_* incomplete: ${missing.join(', ')}`, { detail: { missing } });
    return [];
  }

  const res = await fetch(`${SHIPPO_BASE}/shipments/`, {
    method: 'POST', headers: shippoHeaders(),
    body: JSON.stringify(shippoShipmentBody(s)),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) {
    // 401 = bad token, 400 = rejected address/parcel. Either way the customer
    // just sees the flat rate, so this needs to surface somewhere.
    void reportError('shipping.shippo.rates', `HTTP ${res.status}`, {
      detail: { body: JSON.stringify(d).slice(0, 600), to: s.to.postal },
    });
    return [];
  }
  // A 200 with no rates at all used to return silently, which is the single most
  // confusing outcome: the key is valid, the address is accepted, and the customer
  // still just sees the flat rate. The usual cause is a Shippo account with no
  // carrier accounts enabled yet. Shippo puts the reason in `messages`.
  if (!Array.isArray(d.rates) || d.rates.length === 0) {
    const messages = Array.isArray(d.messages)
      ? (d.messages as { text?: string; source?: string }[])
          .map(m => [m.source, m.text].filter(Boolean).join(': ')).filter(Boolean)
      : [];
    void reportError('shipping.shippo.norates',
      messages.length
        ? `Shippo returned no rates: ${messages.join(' | ')}`
        : 'Shippo returned no rates and gave no reason — check that carrier accounts are enabled in Shippo',
      { detail: { messages, to: s.to.postal, from: s.from.postal } });
    return [];
  }

  const rates: ShipRate[] = [];
  const wrongCurrency = new Set<string>();
  for (const r of d.rates as Record<string, unknown>[]) {
    // Prefer the local pair when Shippo provides one in our currency.
    const localCur = String(r.currency_local || '').toUpperCase();
    const useLocal = localCur === STORE_CURRENCY && r.amount_local != null;
    const currency = useLocal ? localCur : String(r.currency || '').toUpperCase();
    const amount = Number(useLocal ? r.amount_local : r.amount);

    if (currency !== STORE_CURRENCY) { wrongCurrency.add(currency || 'unknown'); continue; }
    if (!Number.isFinite(amount) || amount <= 0) continue;

    rates.push({
      provider: 'shippo',
      id: String(r.object_id),
      carrier: String(r.provider || ''),
      service: String((r.servicelevel as { name?: string })?.name || ''),
      amount,
      currency,
      days: (r.estimated_days as number) ?? null,
    });
  }

  // A carrier that quoted nothing while others succeeded used to vanish without
  // trace: the messages block below only ran when the WHOLE response was empty.
  // So "Canada Post stopped appearing but UPS still works" had no recorded
  // reason anywhere, which is exactly the case someone has to debug.
  //
  // Only messages from carriers that returned no rates are reported. UPS attaches
  // RatedShipmentAlert to perfectly good quotes, and logging those would bury the
  // real failures. `alert: false` — one carrier dropping out while others answer
  // is a gap in coverage, not an outage worth an email.
  if (rates.length > 0 && Array.isArray(d.messages) && d.messages.length) {
    const key = (v: unknown) => String(v || '').toLowerCase().replace(/[^a-z]/g, '');
    const quoted = new Set(rates.map(r => key(r.carrier)));
    // 🔴 A carrier the ALLOW-LIST excludes is one we deliberately never offer
    // from this provider, so its silence is the configured outcome, not a
    // fault. Without this, every quote to a PO box or to another province
    // logged Shippo's UPS refusing — and UPS is excluded here on purpose,
    // because its labels cannot be bought on that account. It produced ~40 of
    // the ~45 shipping rows in `error_log` over four days, which is how a log
    // stops being read. Same rule as the permanently-red pipeline.
    const allow = allowedCarriersFor('shippo');
    const failed = (d.messages as { text?: string; source?: string }[])
      .filter(m => m.source && !quoted.has(key(m.source)))
      .filter(m => carrierAllowed(String(m.source), allow))
      // ⚠️ `RatedShipmentAlert` is UPS's ADVISORY, not a reason. It rides along
      // with perfectly good quotes, and the existing `!quoted` guard only kept
      // it out while that carrier quoted something — so the moment a carrier
      // went silent its alerts became the bulk of the recorded "reason", three
      // lines of surcharge notices around the one line that says why.
      .filter(m => !/ratedshipmentalert/i.test(String(m.text || '')))
      .map(m => [m.source, m.text].filter(Boolean).join(': '))
      .filter(Boolean);
    if (failed.length) {
      void reportError('shipping.shippo.carrier', `carrier quoted nothing: ${failed.join(' | ')}`, {
        detail: { failed, quoted: [...quoted], to: s.to.postal },
        alert: false,
      });
    }
  }

  // Dropping every rate on currency grounds means the account is set up in the
  // wrong currency — worth knowing, since the symptom is just "no live rates".
  if (rates.length === 0 && wrongCurrency.size) {
    void reportError('shipping.shippo.currency',
      `no ${STORE_CURRENCY} rates; Shippo quoted ${[...wrongCurrency].join(', ')}`,
      { detail: { quoted: [...wrongCurrency], expected: STORE_CURRENCY } });
  }
  return rates;
}
async function shippoBuy(rateId: string, carrier?: string): Promise<LabelResult> {
  // Refuse outright on a test token. Shippo's test mode returns a SUCCESS
  // transaction with a real-shaped tracking number for postage that was never
  // bought — and the caller then sets fulfillment_status to 'fulfilled' and
  // stores the tracking number, which sends the customer a shipped email with a
  // link that will never resolve for a parcel that will never move.
  //
  // An error in the admin is recoverable in seconds. A customer waiting on a
  // parcel that was never posted is not, and nothing in the flow would have
  // revealed it — this is the one place where failing closed is obviously right.
  if (shippoKeyKind() === 'test') {
    void reportError('shipping.shippo.testkey', 'refused to buy a label with a test Shippo token', {
      detail: { rateId, carrier },
    });
    throw new Error(
      'SHIPPO_API_KEY is a test token, so this would produce a fake label and a ' +
      'tracking number for postage that was never bought. Switch to a live token ' +
      '(Shippo → Settings → API), set it in Vercel, and redeploy.',
    );
  }
  // 🔴 `PDF_4x6`, not `PDF`. Plain `PDF` is a full 8.5×11 sheet with the label
  // printed on part of it, so sending it to a 4×6 thermal printer scales the
  // whole page down and the label comes out small and off-centre — reported on
  // the first real order (2026-09-12: "when I go to download the PDF to print
  // it the scale is wrong"). `PDF_4x6` is a 4×6 page, which is what the printer
  // expects and what "fit to page" then leaves alone.
  // ⚠️ This affects the label the admin DOWNLOADS, not what the carrier scans,
  // so the only symptom is at the printer and no error is raised anywhere.
  const res = await fetch(`${SHIPPO_BASE}/transactions/`, {
    method: 'POST', headers: shippoHeaders(),
    body: JSON.stringify({ rate: rateId, label_file_type: 'PDF_4x6', async: false }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.status !== 'SUCCESS') {
    throw new Error((d.messages?.[0]?.text as string) || 'Shippo could not buy that label.');
  }
  // carrier must be the carrier NAME ("Canada Post"), because trackingUrl() in
  // the account pages switches on it to build the tracking link — anything else
  // silently degrades every customer's link to a web search. It comes from the
  // rate the caller already chose; Shippo's transaction response carries the
  // tracking *URL* (tracking_url_provider), which is a different thing and was
  // previously being stored in this field.
  return {
    provider: 'shippo',
    tracking: String(d.tracking_number || ''),
    carrier: carrier || '',
    labelUrl: d.label_url,
    trackingUrl: d.tracking_url_provider ? String(d.tracking_url_provider) : undefined,
    txn: d.object_id ? String(d.object_id) : undefined,
  };
}

export type RefundState = 'queued' | 'success' | 'error';
export interface RefundResult { state: RefundState; message?: string }

/**
 * Ask the carrier to refund an unused label.
 *
 * Shippo refunds are **asynchronous**: a successful request usually comes back
 * QUEUED or PENDING, and the money appears later. So `queued` is a success, not a
 * failure — treating it as one would have the admin chasing a refund that's
 * already on its way. The state is stored on the order so an ERROR is findable
 * afterwards instead of vanishing into a response nobody kept.
 *
 * Only ever refunds a label that was never used. A scanned label can't be
 * refunded by anyone, which is why cancelling asks before it ships.
 *
 * ClickShip works differently and is handled separately below: there is no
 * refund endpoint, you cancel the shipment, and it is synchronous.
 */
export async function refundLabel(provider: string, txn: string): Promise<RefundResult> {
  if (provider === 'clickship') return clickshipCancel(txn);
  if (provider !== 'shippo') {
    return { state: 'error', message: `Refunds aren't wired up for ${provider} — refund the label in their dashboard.` };
  }
  if (!process.env.SHIPPO_API_KEY) return { state: 'error', message: 'No SHIPPO_API_KEY set.' };

  const res = await fetch(`${SHIPPO_BASE}/refunds/`, {
    method: 'POST', headers: shippoHeaders(),
    body: JSON.stringify({ transaction: txn, async: false }),
  });
  const d = await res.json().catch(() => ({} as Record<string, unknown>));

  if (!res.ok) {
    const detail = typeof d.detail === 'string' ? d.detail : JSON.stringify(d).slice(0, 200);
    return { state: 'error', message: `Shippo refused the refund (HTTP ${res.status}): ${detail}` };
  }
  const status = String(d.status || '').toUpperCase();
  if (status === 'SUCCESS') return { state: 'success' };
  if (status === 'ERROR') {
    const msgs = Array.isArray(d.messages)
      ? (d.messages as { text?: string }[]).map(m => m.text).filter(Boolean).join('; ')
      : '';
    return { state: 'error', message: msgs || 'Shippo rejected the refund.' };
  }
  // QUEUED / PENDING / anything else Shippo accepted: in progress, not failed.
  return { state: 'queued', message: status ? `Shippo status: ${status}` : undefined };
}

// ── ClickShip (Freightcom API) ───────────────────────────────────────────────
// Built against the Freightcom Customer API spec, v2.10.0.
//
// The default below is the `servers` entry from that spec, so it is the real
// production host rather than a guess. The test environment ClickShip issues is
//   https://customer-external-api.ssd-test.freightcom.com
// which differs by more than the `ssd-test` part — note the `customer-` prefix —
// so CLICKSHIP_API_BASE must be set explicitly when pointing at test. It is not
// inferable from the live hostname.
function clickshipBase() { return process.env.CLICKSHIP_API_BASE || 'https://external-api.freightcom.com'; }
/**
 * The Freightcom token, **trimmed**, and the one place it is read.
 *
 * 🔴 **Vercel's env field keeps a pasted trailing newline and does not show
 * it.** That is the trap `DEVELOPER_PASSWORD` already cost a day on, where the
 * correct password read as "Incorrect password" with nothing on any screen to
 * explain it — and it is worse here, because the untrimmed value goes straight
 * into an `Authorization` header: Freightcom answers **403 Forbidden**, which
 * is byte-for-byte the same answer a revoked token gets. So the one state the
 * check cannot distinguish is "the token is dead" from "the token is fine and
 * has a newline on the end", and somebody re-pasting a good token would loop.
 *
 * ⚠️ **Unlike `ADMIN_PASSWORD`, trimming here is free.** That one doubles as
 * the HMAC signing key for every admin session, so changing what it resolves to
 * would invalidate live tokens; this signs nothing. Same reasoning as
 * `SHIP_FROM_NAME`, and the same rule `CLICKSHIP_PAYMENT_METHOD_ID` has always
 * followed two lines below.
 */
function clickshipKey() { return (process.env.CLICKSHIP_API_KEY || '').trim(); }

// The spec's only security scheme: the raw token in `Authorization`, with no
// `Bearer ` prefix and no other scheme name.
function clickshipHeaders() {
  return { Authorization: clickshipKey(), 'Content-Type': 'application/json' };
}

export interface ClickshipPaymentMethod {
  id: string;
  label: string;
  /**
   * Everything else the entry carries, as `key: value`.
   *
   * Load-bearing when two methods share a label. The production account
   * returned two entries both typed `credit-card`, which the label alone cannot
   * tell apart — and picking the wrong one charges the wrong card for every
   * label bought from then on.
   */
  detail: string;
}

export interface ClickshipMethodsResult {
  keyPresent: boolean;
  /** Whether CLICKSHIP_PAYMENT_METHOD_ID is already set. */
  configured: boolean;
  /** What it is set to, so the value on screen can be compared against it. */
  current: string;
  methods: ClickshipPaymentMethod[];
  /** The response body, truncated — shown only when nothing could be parsed. */
  raw: string | null;
  error: string | null;
}

/**
 * Pull the payment methods out of whatever shape ClickShip answers with.
 *
 * Deliberately forgiving about the envelope. Nothing here has ever seen the real
 * response — the sandbox has no egress to Freightcom — so guessing one key name
 * and failing on the rest would turn "your account has one method, here it is"
 * into "something went wrong", which is the least useful possible outcome for
 * the one person who needs the value.
 *
 * Exported so it can be tested against every plausible envelope without a
 * network call. `raw` on the result above is the honest fallback: if none of
 * these match, the caller shows the body itself rather than pretending.
 */
export function extractPaymentMethods(payload: unknown): ClickshipPaymentMethod[] {
  const rows: unknown[] = [];
  const take = (v: unknown) => { if (Array.isArray(v)) rows.push(...v); };

  if (Array.isArray(payload)) take(payload);
  else if (payload && typeof payload === 'object') {
    const o = payload as Record<string, unknown>;
    for (const k of ['payment-methods', 'payment_methods', 'paymentMethods', 'methods', 'data', 'items', 'results']) take(o[k]);
    // Last resort: the first array-valued property, whatever it's called.
    if (!rows.length) {
      for (const v of Object.values(o)) if (Array.isArray(v)) { take(v); break; }
    }
  }

  const str = (o: Record<string, unknown>, keys: string[]) => {
    for (const k of keys) {
      const v = o[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };

  const out: ClickshipPaymentMethod[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const o = row as Record<string, unknown>;
    const id = str(o, ['id', 'payment_method_id', 'paymentMethodId', '_id']);
    // An entry with no id is useless here — it is the only thing being looked
    // for — so it is dropped rather than listed as a choice that can't be used.
    if (!id) continue;
    const label = str(o, ['name', 'nickname', 'description', 'label', 'type', 'payment_type']) || 'payment method';
    out.push({ id, label, detail: describeEntry(o, id, label) });
  }
  return out;
}

/**
 * Every other scalar the entry carries, as `key: value`.
 *
 * Generic on purpose — it prints what is actually there rather than reaching for
 * field names nobody here has seen. The production account came back with two
 * entries both typed `credit-card`, identical on screen, and choosing between
 * them decides which card every shipping label is charged to. Whatever
 * distinguishes them is in the payload; this shows it without having to guess
 * what it's called.
 *
 * Objects and arrays are skipped: nested billing addresses would swamp the row,
 * and the distinguishing field is a scalar in every plausible shape.
 */
function describeEntry(o: Record<string, unknown>, id: string, label: string): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'object') continue;
    const s = String(v).trim();
    // Skip what is already on the row, and anything holding the id itself —
    // repeating it twice per row makes the real difference harder to spot.
    if (!s || s === id || s === label) continue;
    parts.push(`${k}: ${redactLongDigits(s)}`);
  }
  return parts.join(' · ');
}

/**
 * Mask any 12+ digit run down to its last four.
 *
 * Freightcom should never return a full card number and nothing suggests it
 * does. But this renders straight into a page, and "should never" is a poor
 * reason to be the thing that puts a PAN on screen — the cost of being wrong is
 * far higher than the cost of the guard.
 */
function redactLongDigits(s: string): string {
  return s.replace(/\d[\d\s-]{10,}\d/g, m => {
    const d = m.replace(/\D/g, '');
    return d.length >= 12 ? `••••${d.slice(-4)}` : m;
  });
}

/**
 * List the account's ClickShip payment methods, so the id can be read off a
 * screen instead of a terminal.
 *
 * `CLICKSHIP_PAYMENT_METHOD_ID` is generated by ClickShip and exists nowhere in
 * this codebase, so the only way to learn it is to ask them. That used to mean a
 * curl with the production token in it, which is a poor thing to ask of the
 * person who most needs the answer.
 *
 * Reachable with only `CLICKSHIP_API_KEY` set — which is safe now that quoting
 * requires the payment method id as well, so the key alone can no longer put an
 * unbuyable ClickShip rate in front of a customer.
 */
export async function clickshipPaymentMethods(): Promise<ClickshipMethodsResult> {
  const current = (process.env.CLICKSHIP_PAYMENT_METHOD_ID || '').trim();
  const out: ClickshipMethodsResult = {
    keyPresent: !!clickshipKey(),
    configured: !!current,
    current,
    methods: [],
    raw: null,
    error: null,
  };

  if (!out.keyPresent) {
    out.error = 'CLICKSHIP_API_KEY is not set, so there is no account to ask. Add it in Vercel, redeploy, then run this again.';
    return out;
  }

  try {
    const res = await fetch(`${clickshipBase()}/finance/payment-methods`, { headers: clickshipHeaders() });
    const text = await res.text();

    if (!res.ok) {
      out.error = res.status === 401 || res.status === 403
        // The single most likely mistake, and the error ClickShip returns for it
        // is indistinguishable from a wrong token.
        ? `ClickShip rejected the token (HTTP ${res.status}). Check CLICKSHIP_API_KEY — the token goes in the header raw, with no "Bearer " in front of it — and that a production token is being used against the production host.`
        : `ClickShip returned HTTP ${res.status}.`;
      out.raw = text.slice(0, 600) || null;
      return out;
    }

    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch {
      out.error = 'ClickShip answered, but not with JSON.';
      out.raw = text.slice(0, 600) || null;
      return out;
    }

    out.methods = extractPaymentMethods(parsed);
    // Kept even on success, behind a toggle in the UI. Two entries came back
    // sharing a label on the real account, and when the parsed rows aren't
    // enough to choose between them the answer is in here.
    out.raw = redactLongDigits(text).slice(0, 4000) || null;
    if (!out.methods.length) {
      out.error = 'ClickShip answered, but no payment method could be read from the response. The raw reply is below — the value needed is an entry\'s "id".';
    }
  } catch (e) {
    out.error = `Could not reach ClickShip: ${e instanceof Error ? e.message : 'unknown error'}`;
  }

  return out;
}

export interface ClickshipDiagnosis {
  keyPresent: boolean;
  paymentMethodPresent: boolean;
  /** Both set — the condition under which ClickShip is actually asked to quote. */
  enabled: boolean;
  base: string;
  /** The base points at ClickShip's sandbox, whose rates mean nothing in production. */
  baseIsTest: boolean;
  storeCurrency: string;
  missingFrom: string[];
  /**
   * The whole resolved origin, exactly as the Shippo check prints it.
   *
   * 🔴 `missingFrom` says which SHIP_FROM_* fields are EMPTY and nothing about
   * what the rest contain, which is the difference between "the postal code is
   * missing" and "the country says Canada instead of CA". The second is
   * invisible to an empty-field check and is the kind of value Freightcom
   * rejects at BOOK time while rating shrugs — it demanded a customs invoice on
   * a domestic parcel on 2026-09-02 and there was no way to read the country
   * back from this screen.
   */
  from: {
    name: string; street1: string; city: string; province: string;
    postal: string; country: string; phone: string; email: string;
  };
  /** The box being declared — the same report the Shippo check prints, because
   *  "make sure it's set to that size for all couriers" is answerable only if
   *  both screens can be read. */
  parcel: ParcelReport;
  /**
   * Surcharges this provider is asked for that Shippo is not.
   *
   * 🔴 `residential` was hardcoded true here and does not exist in the Shippo
   * body at all, so Purolator and UPS quoted a surcharge Canada Post was never
   * asked about — and nothing on any screen said so while `bestRateChoices()`
   * compared them on price. A quote difference nobody can see the cause of is
   * how that ran for weeks.
   */
  surcharges: { residential: boolean; signature: string };
  /**
   * Whether the configured payment method id actually exists on the account.
   *
   * The direct analogue of Shippo's `/carrier_accounts/` lookup: it turns
   * "present" — which only ever meant "the variable is not empty" and read as
   * far more than that — into a fact from ClickShip. It matters because the id
   * is read at BUY time only, so a wrong one quotes perfectly and then refuses
   * every booking.
   */
  paymentMethod: {
    checked: boolean;
    /** The configured id, so the screen can be compared against the account. */
    id: string;
    /** Present in the account's own list. */
    found: boolean;
    count: number;
    error: string | null;
  };
  attempted: boolean;
  /** The rate submit's HTTP status. 202 is the accepted-and-polling case. */
  httpStatus: number | null;
  /** Poll rounds spent. Its own ceiling is 8 at 1.5s, so 7-8 means it ran out. */
  polls: number;
  rateCount: number;
  carriers: string[];
  /** Every currency quoted, before STORE_CURRENCY drops the rest. */
  currencies: string[];
  /** Freightcom's own messages, including the field-error map. */
  messages: string[];
  /** Every field on a returned rate, and any weight-shaped one — see ClickshipTrace. */
  rateKeys: string[];
  rateWeights: string[];
  /**
   * `expected_ship_date` as `YYYYMMDD` — the one field in the request that is a
   * clock read rather than a fact about the shipment, and the one no screen
   * could show. See ClickshipTrace.shipDate.
   */
  shipDate: string | null;
  /** Carriers that survive the allow-list and would reach checkout. */
  offered: string[];
  /** Carriers ClickShip quoted that the allow-list drops. */
  blocked: string[];
  /**
   * 🔴 **Every rate ClickShip returned, with its PRICE and whether we sell it.**
   *
   * The check reported carrier NAMES and nothing else, which is why "the rates
   * are too high on Purolator" could not be answered from any screen: there was
   * no way to see what Freightcom actually quoted, at which service, for how
   * much, or which of them our own rules then dropped. The conversation ran for
   * days on two numbers nobody could line up (Kyle, 2026-09-17: *"we are still
   * checking it why the rates are high"*).
   *
   * 🔑 It matters most for the services we deliberately do NOT sell. Purolator
   * is **Express only** and UPS is **Standard only** (owner's instruction,
   * 2026-09-06), so a cheaper Purolator Ground can be quoted, dropped, and
   * never appear — and from the cart that is indistinguishable from Freightcom
   * quoting an expensive rate. That exact blindness is what let the UPS rule
   * ship INVERTED for two days, selling the expensive air tier while the
   * service the owner asked for was explicitly blocked.
   *
   * `sold` is the whole point: false means we had this price and chose not to
   * offer it, and `reason` says which rule made that choice.
   */
  quotes: {
    carrier: string; service: string; amount: number; days: number | null;
    sold: boolean; reason: string | null;
  }[];
  /** `source` names which variable is in force: CLICKSHIP_CARRIERS or SHIP_CARRIERS. */
  allowlist: { source: string; raw: string; entries: string[] };
  error: string | null;
  /**
   * Working, but the setup is unsafe — kept separate from `error` for the same
   * reason the Shippo check does it: a misconfiguration that still returns
   * rates is the dangerous one, because nothing looks wrong until a purchase
   * fails.
   */
  warning: string | null;
}

/**
 * Ask ClickShip for real rates and report what came back.
 *
 * The Shippo check (`diagnoseShipping`) reads `SHIPPO_API_KEY` and calls Shippo,
 * so it will happily report "live rates are working" while ClickShip is
 * misconfigured — the two providers merge into one list at checkout and nothing
 * on screen says which one produced a rate. With both quoting Canada Post,
 * `bestRateChoices()` keeps the cheaper and the other provider becomes invisible.
 * So "is ClickShip on?" had no answer short of an order.
 *
 * Runs on the KEY alone, deliberately. Quoting requires the payment method id as
 * well, and a ClickShip that is off for that reason is off *silently* — which is
 * the state most likely to need diagnosing.
 */
export async function diagnoseClickship(): Promise<ClickshipDiagnosis> {
  const key = clickshipKey();
  const base = clickshipBase();
  // ClickShip's own allow-list, not the global one — the whole point of the
  // per-provider split is that these two can differ, and a check that reads the
  // other provider's filter reports carriers this one never offers.
  const list = carrierAllowlistFor('clickship');
  const allow = list.entries;
  const a = shipFrom();
  const pmId = (process.env.CLICKSHIP_PAYMENT_METHOD_ID || '').trim();

  const d: ClickshipDiagnosis = {
    keyPresent: !!key,
    paymentMethodPresent: !!(process.env.CLICKSHIP_PAYMENT_METHOD_ID || '').trim(),
    enabled: providersEnabled().clickship,
    base,
    // The sandbox host differs by more than the `ssd-test` part — note the
    // `customer-` prefix — so this matches on the distinctive fragment.
    baseIsTest: /ssd-test/i.test(base),
    storeCurrency: STORE_CURRENCY,
    missingFrom: missingShipFrom(),
    from: {
      name: a.name, street1: a.street1, city: a.city, province: a.province,
      postal: a.postal, country: a.country, phone: a.phone || '', email: a.email || '',
    },
    parcel: describeParcel(1),
    surcharges: { residential: clickshipResidential(), signature: clickshipSignature() },
    paymentMethod: { checked: false, id: pmId, found: false, count: 0, error: null },
    attempted: false,
    httpStatus: null,
    polls: 0,
    rateCount: 0,
    carriers: [],
    currencies: [],
    messages: [],
    rateKeys: [],
    rateWeights: [],
    shipDate: null,
    offered: [],
    blocked: [],
    quotes: [],
    allowlist: list,
    error: null,
    warning: null,
  };

  if (!key) {
    d.error = 'CLICKSHIP_API_KEY is not set, so ClickShip is switched off entirely.';
    return d;
  }
  if (d.missingFrom.length) {
    d.error = `The origin address is incomplete (${d.missingFrom.join(', ')}), so every ClickShip request would be rejected.`;
    return d;
  }

  // The same destination the Shippo check uses, so the two are comparable.
  const shipment: Shipment = {
    from: shipFrom(),
    to: { name: 'Test Recipient', street1: '1055 W Georgia St', city: 'Vancouver', province: 'BC', postal: 'V6E 3P3', country: 'CA' },
    parcel: defaultParcel(1),
  };

  // Ask the account which payment methods it actually has, the way the Shippo
  // check asks for carrier accounts. This is what turns "present" — which only
  // ever meant "the variable is not empty" — into a fact, and it matters
  // because the id is read at BUY time only: a wrong one quotes perfectly and
  // then refuses every single booking.
  //
  // Runs before the rate call and independently of it, so a rating problem and
  // a billing problem are two separate lines rather than one round trip each.
  try {
    const pm = await clickshipPaymentMethods();
    d.paymentMethod.checked = !pm.error;
    d.paymentMethod.count = pm.methods.length;
    d.paymentMethod.error = pm.error;
    // Compared case-insensitively and trimmed: these ids get copied by hand out
    // of a dashboard and into Vercel.
    const norm = (x: string) => x.trim().toLowerCase();
    d.paymentMethod.found = !!pmId && pm.methods.some(m => norm(m.id) === norm(pmId));
  } catch (e) {
    d.paymentMethod.error = `Could not read the account's payment methods: ${e instanceof Error ? e.message : 'unknown error'}`;
  }

  const trace = newClickshipTrace();
  try {
    d.attempted = true;
    // The real rate path, not a near-identical request assembled here. A
    // diagnostic that builds its own body can pass while checkout fails, which
    // is worse than having no diagnostic — same rule as the Shippo check. The
    // trace is how the internals reach this report without a second request.
    const rates = await clickshipRates(shipment, trace);
    d.httpStatus = trace.httpStatus;
    d.polls = trace.polls;
    d.currencies = trace.currencies;
    d.messages = trace.messages;
    d.rateKeys = trace.rateKeys;
    d.rateWeights = trace.rateWeights;
    d.shipDate = trace.shipDate;
    d.rateCount = rates.length;
    d.carriers = [...new Set(rates.map(r => r.carrier).filter(Boolean))];
    d.offered = d.carriers.filter(c => carrierAllowed(c, allow));
    d.blocked = d.carriers.filter(c => !carrierAllowed(c, allow));
    // 🔴 Every quote with its price and whether we actually sell it. Reported
    // in the order Freightcom returned them, NOT sorted by price: the whole
    // question being answered is "why is the cheap one not on my checkout",
    // and re-ordering the list hides which ones arrived together.
    //
    // ⚠️ The carrier rule is checked BEFORE the service rule, because that is
    // the order getRates() applies them in — a screen that reports the reasons
    // in a different order than the code applies them will eventually name the
    // wrong one.
    d.quotes = rates.map(r => {
      const carrierOk = carrierAllowed(r.carrier, allow);
      const serviceOk = serviceAllowed(r.carrier, r.service);
      return {
        carrier: r.carrier, service: r.service, amount: r.amount, days: r.days,
        sold: carrierOk && serviceOk,
        reason: !carrierOk
          ? `${r.carrier} is not in ${list.source}`
          : !serviceOk
            // The rule's own `why` string — "Purolator: Express only" — rather
            // than a sentence assembled here, so the screen and the rule can
            // never describe the policy differently.
            ? (SERVICE_RULES.find(x => x.carrier.test(r.carrier))?.why
                || `${r.service} is not sold`)
            : null,
      };
    });

    if (!rates.length) {
      // Prefer a fact over the generic pointer, the way the Shippo check
      // prefers its carrier-account answer to a hypothesis.
      d.error =
        trace.httpStatus && trace.httpStatus >= 400
          ? `Freightcom rejected the rate request with HTTP ${trace.httpStatus}.${trace.messages.length ? ` It said: ${trace.messages.join('; ')}` : ''}`
        : trace.currencies.length && !trace.currencies.includes(STORE_CURRENCY)
          ? `ClickShip quoted in ${trace.currencies.join(', ')} but the store charges ${STORE_CURRENCY}, so every rate was discarded. The ClickShip account needs to be set up in ${STORE_CURRENCY}.`
        : trace.polls >= 8
          ? 'Freightcom accepted the rate request and never finished within its poll budget (~12s). That usually means a slow carrier rather than a misconfiguration — try again.'
        : trace.messages.length
          ? `ClickShip returned no rates. It said: ${trace.messages.join('; ')}`
          : 'ClickShip completed the request and returned no rates at all, with no reason given. The usual cause is that no carrier on the account serves this origin/destination pair. More in Errors under shipping.clickship.norates.';
    }
  } catch (e) {
    d.error = `Could not reach ClickShip: ${e instanceof Error ? e.message : 'unknown error'}`;
  }

  // Warnings are things that are wrong while everything still looks fine, which
  // is the state that costs money. Separate branches, not else-if: more than one
  // can be true, and the quiet one is usually the expensive one.
  const warnings: string[] = [];
  if (d.paymentMethod.checked && pmId && !d.paymentMethod.found) {
    warnings.push(
      `CLICKSHIP_PAYMENT_METHOD_ID is set to "${pmId}", which is not one of the ` +
      `${d.paymentMethod.count} payment method(s) on this account. Rating does not use it, so ` +
      `quotes look perfect — but every label purchase will be refused. Use "Look up ID" and ` +
      `copy the value from there.`,
    );
  }
  if (!pmId && key) {
    warnings.push('CLICKSHIP_API_KEY is set but CLICKSHIP_PAYMENT_METHOD_ID is not, so ClickShip is not asked for rates at all. Both are required — quoting without the id would sell a rate whose label cannot be bought.');
  }
  if (d.baseIsTest) {
    warnings.push('CLICKSHIP_API_BASE points at the ssd-test sandbox. It quotes happily and means nothing about production. Leave it unset for live.');
  }
  // The value is normalised before it reaches a carrier, so the store works —
  // but the variable is still wrong, and this is the only place that says so.
  if (countryNeedsFixing(process.env.SHIP_FROM_COUNTRY || '')) {
    warnings.push(
      `SHIP_FROM_COUNTRY is set to "${(process.env.SHIP_FROM_COUNTRY || '').trim()}" instead of a ` +
      `two-letter code. Freightcom stops treating the shipment as domestic and refuses every ` +
      `booking with customs_invoice: required, while rating carries on working. It is being ` +
      `normalised to "${normalizeCountry(process.env.SHIP_FROM_COUNTRY || '')}" so labels can be ` +
      `bought — set it to that in the hosting environment and redeploy.`,
    );
  }
  if (d.rateCount > 0 && !allow.length) {
    warnings.push(`${d.allowlist.source} is not set, so every carrier ClickShip quotes reaches checkout: ${d.carriers.join(', ')}. Quoting and label-buying are separate permissions — name the carriers you have actually bought a label from.`);
  }
  d.warning = warnings.length ? warnings.join(' ') : null;

  return d;
}

/**
 * Freightcom quotes money **in cents, as a string**: `{currency:'CAD', value:'4250'}`
 * is $42.50.
 *
 * This was the single most dangerous thing in the pre-spec code, which read
 * `Number(total.value)` and got 4250. That number is not a plausible-looking
 * error — it is a shipping charge of four thousand two hundred and fifty
 * dollars, presented to the customer at checkout, and if anyone ever paid it the
 * store would owe them a refund of more than the whole order. Every other field
 * mismatch produced an HTTP 400; this one would have produced a sale.
 */
function clickshipMoney(m: unknown): { amount: number; currency: string } {
  const o = (m || {}) as { currency?: unknown; value?: unknown };
  const cents = Number(o.value);
  return {
    amount: Number.isFinite(cents) ? Math.round(cents) / 100 : NaN,
    currency: String(o.currency || '').toUpperCase(),
  };
}
/**
 * The dispatch date to quote for, as Freightcom's {year, month, day}.
 *
 * `expected_ship_date` is REQUIRED on both /rate and /shipment, and it is not
 * cosmetic — it drives which services are offered and what transit times come
 * back. Quoting "today" at 11pm on a Saturday asks carriers for a Saturday
 * pickup that will not happen.
 *
 * So it is the same dispatch day the storefront's countdown promises: today if
 * it is a shipping day before the cutoff, otherwise the next one. That rule lives
 * in ShippingCountdown's computeCutoff() — a 'use client' module this server file
 * must not import — so the arithmetic is repeated here and shipping.test.ts
 * asserts the two agree, rather than trusting them to.
 *
 * 🔴 **It skipped weekends and NOT statutory holidays until 2026-10-14.** A
 * holiday is a day no carrier runs, so Freightcom has no rate for one — and
 * `shippingHolidays.ts` has taught the countdown about them since 2026-09-04,
 * and is import-free precisely so a server file can share it. This one never
 * picked it up, so the storefront and the carrier request disagreed on exactly
 * the days that matter: the Friday before a long weekend, every time.
 *
 * 🔑 **The symptom is a BOOKING that fails after the quote succeeded** — this
 * integration's signature shape, and the reason the last five diagnoses went
 * looking at Freightcom rather than at us. `shipping.clickship.buy`, 5
 * occurrences by 2026-10-13: `booking failed: bad or missing data` with
 * `fields: ["rate (not found)"]`. Freightcom accepts the submit, then cannot
 * find a rate for that `service_id` on the date it was handed. Thanksgiving
 * (Mon 2026-10-12) sits inside the window those five fall in.
 *
 * ⚠️ **The whole field is a CLOCK READ, which is the other half of the same
 * fault.** `clickshipDetails()` is shared by /rate and /shipment and a test
 * diffs the two bodies, so nothing else can differ between quoting and
 * booking — but this is recomputed at each call, so a Ship modal left open
 * across the 2pm PT cutoff books against a date its own rates were never
 * quoted for. That half is NOT fixed here: it needs the date captured when the
 * rates are quoted and replayed at book time.
 *
 * ⚠️ **Nine days, not seven, and it has to match computeCutoff().** A holiday
 * next to a weekend pushes dispatch more than a week out from a Saturday, and
 * the fallback below returns TODAY — which on a closed day is the one answer
 * this function exists never to give.
 */
export function clickshipShipDate(now = Date.now()): { year: number; month: number; day: number } {
  const { cutoffHour, cutoffMinute, timeZone } = SITE.shipping;
  const parts = (ms: number) => {
    const f = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date(ms));
    const g = (t: string) => f.find(x => x.type === t)?.value || '';
    return { y: +g('year'), mo: +g('month'), d: +g('day'), h: +g('hour') % 24, mi: +g('minute') };
  };

  const t = parts(now);
  const beforeCutoff = t.h < cutoffHour || (t.h === cutoffHour && t.mi < cutoffMinute);
  if (isShippingDay(t.y, t.mo, t.d) && beforeCutoff) return { year: t.y, month: t.mo, day: t.d };

  // Anchor on local noon so adding whole days cannot land on a DST-shifted
  // instant — the same guard computeCutoff() uses.
  const noon = Date.UTC(t.y, t.mo - 1, t.d, 12, 0, 0);
  for (let i = 1; i <= 9; i++) {
    const p = parts(noon + i * 86_400_000);
    if (isShippingDay(p.y, p.mo, p.d)) return { year: p.y, month: p.mo, day: p.d };
  }
  return { year: t.y, month: t.mo, day: t.d };
}

/**
 * What goes in the package's `description`, which Freightcom requires.
 *
 * Deliberately generic. This is a field that can reach a carrier's paperwork, and
 * the store's whole packaging stance — plain outer packaging, and since
 * 2026-10-08 no sender name on the label either — is that nothing on the outside
 * names the contents or who sent them. Naming the product here would undo that
 * on the one document that travels with it.
 */
const CLICKSHIP_PACKAGE_DESCRIPTION = 'Merchandise';

/**
 * Freightcom's `Establishment` — the shared half of origin and destination.
 *
 * Two details that don't survive a glance at the JSON:
 *  • `phone_number` is an OBJECT, `{ number, extension }`. This was the shape
 *    most likely to pass review by eye and still 400: `phone_number:
 *    '2505550134'` looks entirely reasonable.
 *  • the spec says "phone number without any special characters", so the number
 *    is stripped to digits. Checkout collects a free-text phone and people type
 *    `(250) 555-0134`, which is exactly what that sentence rules out.
 */
function clickshipEstablishment(a: ShipAddress) {
  const digits = String(a.phone || '').replace(/\D/g, '');
  return {
    name: a.name,
    // 🔴 REQUIRED to book, ignored when quoting — the third rate-vs-book
    // asymmetry in this integration, after the destination phone and the
    // destination address itself. Freightcom's rejection is
    // `details.origin.contact_name: contact-name-required` inside a response
    // whose only human-readable message is "bad or missing data", so a quote
    // succeeds and the failure lands at the moment postage is bought.
    //
    // Sent on the destination too (which spreads this), because Freightcom
    // reports one missing field at a time — the origin failing first says
    // nothing about whether the destination would have failed next.
    //
    // `name` is never empty in practice: the origin falls back to `.` in
    // shipFrom() and the destination to 'Customer' in the admin route. The
    // fallback here is belt-and-braces, because an empty string reproduces
    // exactly the error this line exists to fix.
    //
    // ⚠️ **Since 2026-10-08 the origin's name is a bare `.` by the owner's
    // instruction**, so this field carries it too — deliberately, since a
    // `contact_name` of "Ember Peaks Inc." beside a `name` of "." would put the
    // company back on whichever of the two Freightcom chooses to print. If a
    // booking ever starts failing with `contact-name-required` or a
    // name-validation error, THIS is the first thing to suspect: one character
    // is the shortest value either carrier has ever been given.
    contact_name: a.name || 'Shipping',
    address: {
      address_line_1: a.street1,
      ...(a.street2 ? { address_line_2: a.street2 } : {}),
      city: a.city,
      region: a.province,
      country: a.country,
      postal_code: carrierPostal(a.postal),
    },
    ...(digits ? { phone_number: { number: digits } } : {}),
    email_addresses: clickshipEmails(a),
  };
}

/**
 * An email address for a shipment party — **never an empty list**.
 *
 * 🔴 This is why ClickShip quoted nothing at all. Sent only when the address
 * happened to carry an email, and a quote never does: checkout asks for a rate
 * from a street address, and neither `diagnoseClickship()`'s test destination
 * nor the storefront has an email to give. Freightcom answered every single
 * rate request with a 400:
 *
 *     details.destination.email_addresses:
 *     "at least one email address is required for international shipments"
 *
 * The message is misleading — the shipment was Nanaimo BC to Vancouver BC, as
 * domestic as it gets — so the field reads as one that cannot apply to this
 * store, which is exactly how it stayed unsent. Take the requirement at face
 * value and ignore the reason it gives for it.
 *
 * The fallback is the store's own address. It is a real, monitored mailbox and
 * the store is genuinely a party to the shipment, so it is a truthful value
 * rather than a placeholder to satisfy a validator. At booking the customer's
 * own address is already on the order (`toAddress()` passes it), so the
 * fallback is effectively quote-only — and `buyLabel` records when it wasn't,
 * because a booking that notifies the store instead of the customer should not
 * be silent.
 */
function clickshipEmails(a: ShipAddress): string[] {
  const own = String(a.email || '').trim();
  return [own || storeShippingEmail()];
}

/** The store's shipment contact. Falls back through the one configured address. */
function storeShippingEmail(): string {
  return (process.env.SHIP_FROM_EMAIL || '').trim()
    || (process.env.ADMIN_EMAIL || '').trim()
    || SITE.contactEmail;
}

/**
 * Whether a signature is required on delivery, from `SHIP_SIGNATURE`.
 *
 * Defaults to `not-required`, which is deliberate on two counts. It matches the
 * Shippo path, which sets nothing and so gets the carrier default — and a
 * signature requirement on one provider but not the other makes their quotes
 * incomparable, so "cheapest" would start meaning "the one asked to do less".
 * And `adult-required` is a per-parcel surcharge plus a failed delivery whenever
 * nobody is home, which is a decision about the business, not a shipping detail
 * to switch on quietly. Set the variable to opt in.
 */
function clickshipSignature(): 'not-required' | 'required' | 'adult-required' {
  const v = (process.env.SHIP_SIGNATURE || '').trim().toLowerCase();
  return v === 'required' || v === 'adult-required' ? v : 'not-required';
}

/**
 * The destination, which is an Establishment **plus three required fields** that
 * the pre-spec code did not send at all: `ready_at`, `ready_until` and
 * `signature_requirement`. Missing any one of them is a 400 on every single rate
 * request — i.e. ClickShip would have looked switched off no matter what else
 * was right.
 *
 * `residential` comes from `clickshipResidential()` — see the note there. It was
 * hardcoded `true`, which quoted Purolator and UPS with a surcharge Canada Post
 * was never asked about.
 *
 * The ready window is ordinary business hours. Couriers ignore it; it exists for
 * freight, where it means when the receiver can accept a delivery.
 */
/**
 * Whether to declare the delivery address as residential, from
 * `SHIP_RESIDENTIAL`. **Defaults to FALSE**, and the reason is consistency
 * rather than thrift.
 *
 * 🔴 **It was hardcoded `true`, and Shippo is never asked the question at all.**
 * So every ClickShip quote — Purolator and UPS — carried a residential
 * surcharge that Canada Post's quote did not, and the two providers were not
 * comparable. `bestRateChoices()` then picks by price across them, so
 * "cheapest" quietly meant "the one we asked to do less". That is precisely the
 * reasoning already written down for `SHIP_SIGNATURE` defaulting to
 * `not-required`, one field along, and it was missed here.
 *
 * It is also what the owner has been reporting since 2026-09-15: his own
 * ClickShip quote for an order came to **$33.92** while the customer was charged
 * **$37.67**, a gap of **$3.75** — the size of a Purolator residential
 * surcharge, and an exact match. The parcel size was wrong too and is fixed
 * separately; this is the remainder.
 *
 * ⚠️ **The trade-off is real and is NOT that the money disappears.** The courier
 * bills the residential surcharge whether or not we declare it. Declaring it put
 * the charge inside what the customer pays; not declaring it means the customer
 * pays less and it lands on the store's own carrier invoice instead. That is a
 * business decision, it was put to the owner, and the instruction was to make
 * the quote match the account. Set `SHIP_RESIDENTIAL=true` to put it back —
 * one variable, no deploy needed beyond a redeploy to pick it up.
 *
 * 🔑 **If it is ever switched back on, switch it on for BOTH providers.** The
 * defect here was never the surcharge; it was one provider carrying it alone.
 * Shippo's shipment body has no residential field today, so turning this on
 * without adding one there recreates exactly the imbalance it just fixed.
 */
function clickshipResidential(): boolean {
  return String(process.env.SHIP_RESIDENTIAL || '').trim().toLowerCase() === 'true';
}

function clickshipDestination(a: ShipAddress) {
  return {
    ...clickshipEstablishment(a),
    residential: clickshipResidential(),
    ready_at: { hour: 9, minute: 0 },
    ready_until: { hour: 17, minute: 0 },
    signature_requirement: clickshipSignature(),
  };
}

/**
 * The `details` block, shared verbatim by /rate and /shipment.
 *
 * Freightcom requires the WHOLE shipment again when booking — the rate id alone
 * is not enough, unlike Shippo where it carries the shipment with it. Hence one
 * function for both calls: quoting one thing and shipping another is a class of
 * bug worth making impossible rather than careful.
 */
function clickshipDetails(
  s: Shipment,
  reference?: string,
  /**
   * 🔴 The dispatch date, passed in rather than read from the clock HERE.
   *
   * This is the only field in the body that is not derived from the shipment,
   * and it moves on its own at the 2pm PT cutoff — so a `/shipment` built
   * minutes after its `/rate` could carry a different one and Freightcom
   * answered `rate (not found)`. The rate path mints it once and the buy path
   * replays the quoted one off the rate id; see `clickshipQuotedShipDate`.
   *
   * It still defaults to reading the clock, so the two diagnostics and any
   * future caller are unchanged.
   */
  shipDate: { year: number; month: number; day: number } = clickshipShipDate(),
) {
  return {
    origin: clickshipEstablishment(s.from),
    destination: clickshipDestination(s.to),
    expected_ship_date: shipDate,
    // The one field that differs between quoting and booking, and it carries no
    // price: the order number, so a label in the ClickShip dashboard can be
    // matched back to an order. Absent when quoting, because at that point in
    // checkout there is no order yet.
    ...(reference ? { reference_codes: [reference] } : {}),
    packaging_type: 'package' as const,
    // `packages` lives HERE, not at the top level, and which key is valid depends
    // on packaging_type (pallet | package | courier-pak | envelope).
    packaging_properties: {
      packages: [{
        measurements: {
          weight: { unit: s.parcel.massUnit, value: s.parcel.weight },
          cuboid: { unit: s.parcel.distanceUnit, l: s.parcel.length, w: s.parcel.width, h: s.parcel.height },
        },
        description: CLICKSHIP_PACKAGE_DESCRIPTION,
      }],
    },
  };
}

/**
 * The /rate request body, per the Freightcom Customer API v2.10.0 spec.
 *
 * Five things here were wrong before the spec arrived, and all five would have
 * been rejected rather than merely inaccurate:
 *   1. origin/destination/packaging_type sat at the TOP level; they belong under
 *      `details`.
 *   2. `expected_ship_date` was missing entirely, and it is required.
 *   3. `packages` sat at the top level; it belongs under `packaging_properties`.
 *   4. `phone_number` was a string; it is `{ number, extension }`.
 *   5. `description` on a package was missing, and it is required.
 *
 * `services` is also now OMITTED rather than sent as `[]`. Empty-array-means-all
 * is an assumption, and the opposite reading — quote none of them — returns an
 * empty rate list, which on this store is indistinguishable from the provider
 * being switched off.
 */
function clickshipShipment(s: Shipment, shipDate?: { year: number; month: number; day: number }) {
  return { details: clickshipDetails(s, undefined, shipDate) };
}
/**
 * Somewhere for `clickshipRates()` to record what it saw, for the diagnostic.
 *
 * 🔴 Why a sink rather than a second request. The Shippo check reports the HTTP
 * status, the currencies and the provider's own messages, and the ClickShip one
 * could not — those live inside the rate call. The tempting fix is to let the
 * diagnostic build its own request so it can watch the response, and that is
 * precisely the mistake this file warns about twice: a diagnostic that assembles
 * a near-identical body can pass while checkout fails, which is worse than
 * having no diagnostic. So the real path fills this in and the diagnostic reads
 * it. One request, one code path, nothing to drift.
 */
export interface ClickshipTrace {
  httpStatus: number | null;
  /** Poll rounds spent before it completed or gave up — its own budget is ~12s. */
  polls: number;
  currencies: string[];
  /** Whatever Freightcom said about the request, if it said anything. */
  messages: string[];
  requestId: string | null;
  /**
   * 🔴 **Every field name on a rate Freightcom returned, and any that looks
   * like a weight — because we read four of them and discard the rest.**
   *
   * Kristine, 2026-09-26, asked of the 2 lb dimensional weight: *"is it
   * possible its because of the API?"* It is, and **nothing here could answer
   * that**: `describeParcel()` reports OUR arithmetic on the 139 in³/lb
   * divisor, not the carrier's, so the check can say "1 lb" while Freightcom
   * bills 2 and the two never meet. The only place their figure could be is
   * their own response, and `clickshipRates()` maps `total`, `service_id`,
   * `carrier_name`, `service_name` and `transit_time_days` and throws the
   * whole rest of the object away.
   *
   * 🔑 **This is the third time in this integration that the answer was
   * already in the response.** The 4x6 label size was five labels deep in a
   * field nobody had printed; `SHIP_FROM_PHONE` and the `Walmart`/`Amazon`
   * card nicknames were both read as the vendor's and were ours. The standing
   * lesson is **read what a provider actually returns before theorising about
   * what to send it** — guessing a request field costs a deploy and a booking
   * per attempt, which is what the `customs_invoice` day cost.
   *
   * ⚠️ **It rides the TRACE, not `error_log`.** A row written on every
   * successful quote is exactly what put `shipping.clickship.labelshape` at
   * **125 occurrences** on a screen headed "failures the store recovered from
   * silently" — a log whose loudest row is a success is one nobody reads. This
   * is rendered only when somebody presses Run check, which is the moment the
   * question is being asked.
   */
  rateKeys: string[];
  /** `key=value` for anything weight-shaped, flattened one level. */
  rateWeights: string[];
  /**
   * 🔴 `expected_ship_date` as `YYYYMMDD`, because NO SCREEN COULD SHOW IT.
   *
   * It decides which services Freightcom offers and what transit times come
   * back, it is the one field in the request that is a clock read rather than a
   * fact about the shipment, and it cost five `rate (not found)` bookings
   * before anyone looked at it. The dev check printed the origin, the parcel
   * and the billed tier and not this — the `SHIP_FROM_COUNTRY` shape exactly,
   * where the one screen that could have found a wrong value reported only
   * which fields were empty.
   */
  shipDate: string | null;
}

export function newClickshipTrace(): ClickshipTrace {
  return {
    httpStatus: null, polls: 0, currencies: [], messages: [], requestId: null,
    rateKeys: [], rateWeights: [], shipDate: null,
  };
}

/**
 * Pull the weight-ish fields off one rate, flattened one level.
 *
 * ⚠️ **One level, because Freightcom nests its measurements** — the request
 * sends `weight: { unit, value }`, so a response almost certainly answers in
 * the same shape and a top-level-only read would print `[object Object]` for
 * the one field worth having.
 * ⚠️ **Matched on the NAME, not a known list.** Nothing here has ever seen this
 * response, so guessing `billed_weight` and missing `chargeable_weight` would
 * report "Freightcom sends no weight" — a false negative on the exact question
 * being asked. `rateKeys` is the backstop: it prints every name regardless, so
 * a field this pattern misses is still on the screen.
 */
const WEIGHTISH = /weight|dim|billable|chargeable|measure/i;

export function clickshipRateWeights(rate: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(rate)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        if (WEIGHTISH.test(k) || WEIGHTISH.test(k2)) out.push(`${k}.${k2}=${String(v2).slice(0, 40)}`);
      }
    } else if (WEIGHTISH.test(k)) {
      out.push(`${k}=${String(v).slice(0, 40)}`);
    }
  }
  return out.slice(0, 12);
}

/** Freightcom puts messages in several places depending on the failure. */
function clickshipMessages(body: unknown): string[] {
  const b = (body ?? {}) as Record<string, unknown>;
  const out: string[] = [];
  for (const v of [b.messages, b.message, b.errors, b.error]) {
    if (typeof v === 'string' && v.trim()) out.push(v.trim());
    else if (Array.isArray(v)) out.push(...v.map(x => (typeof x === 'string' ? x : JSON.stringify(x))));
  }
  // The field-error map is the most useful of the lot — see clickshipFieldErrors.
  out.push(...clickshipFieldErrors(b));
  return [...new Set(out)].slice(0, 8);
}

/**
 * How long to wait before each poll of a Freightcom rate request, in order.
 *
 * 🔴 **Short first, long later — the WAIT IS NOT THE SAME AS THE BUDGET.**
 * Freightcom finishes rating whenever the slowest carrier answers, which is
 * often ~1.5–3s and occasionally much longer. A flat 1.5s × 8 meant a request
 * that completed at 1.6s was not noticed until 3.0s, and one that completed at
 * 3.1s not until 4.5s — so the customer waited, on average, three quarters of a
 * second longer than necessary on every single quote, for nothing. That is the
 * cart "acting slow" (Andrew relaying Kyle, 2026-09-22), and it was introduced
 * by the partial-rate fix on 2026-09-20: before it the loop returned on the
 * first poll carrying any rates, which was fast and WRONG.
 *
 * 🔑 The fix is the shape of the schedule, not its total. Checking early costs
 * one extra GET on a slow request and saves up to a second on a fast one, which
 * is the common case; backing off keeps a genuinely slow request from spending
 * the budget on requests instead of on waiting.
 *
 * 🔴 **The SUM is bounded from above by `PROVIDER_QUOTE_TIMEOUT_MS.clickship`
 * and must stay there.** 12s against a 14s cap. Raise it past that and
 * `capProvider` kills the request mid-poll, which turns "we waited and took a
 * partial" into "ClickShip contributed nothing" — the failure that table exists
 * to prevent, and the one this file already shipped once. If more time is
 * genuinely needed, the cap moves first and the route backstop (derived) and
 * `maxDuration` follow it.
 */
const CLICKSHIP_POLL_MS = [400, 400, 500, 700, 900, 1200, 1500, 1800, 2200, 2400];
/** Poll rounds. Derived, so the schedule is the only thing to keep in step. */
const CLICKSHIP_POLLS = CLICKSHIP_POLL_MS.length;

async function clickshipRates(s: Shipment, trace?: ClickshipTrace): Promise<ShipRate[]> {
  // Same guard as the Shippo path. Freightcom's Address has five required
  // fields, so an incomplete origin is a 400 on every request — and the useful
  // version of that news is "SHIP_FROM_STREET is empty", not a rejected request
  // body sitting in error_log for someone to go and read.
  const missing = missingShipFrom();
  if (missing.length) {
    void reportError('shipping.clickship.config', `SHIP_FROM_* incomplete: ${missing.join(', ')}`, { detail: { missing } });
    return [];
  }
  // 🔴 Read ONCE, here, and carried on every rate id this request mints. It is a
  // clock read that moves at the 2pm PT cutoff, so computing it again at book
  // time is how a `/shipment` came to name a day its own `/rate` never asked
  // about — `fields: ["rate (not found)"]`. See `clickshipQuotedShipDate`.
  const shipDate = clickshipShipDate();
  const stamp = `${shipDate.year}${String(shipDate.month).padStart(2, '0')}${String(shipDate.day).padStart(2, '0')}`;
  if (trace) trace.shipDate = stamp;
  try {
    // Freightcom rating is asynchronous: submit a request, then poll for results.
    const submit = await fetch(`${clickshipBase()}/rate`, {
      method: 'POST', headers: clickshipHeaders(), body: JSON.stringify(clickshipShipment(s, shipDate)),
    });
    const sd = await submit.json().catch(() => ({}));
    if (trace) {
      trace.httpStatus = submit.status;
      trace.messages = clickshipMessages(sd);
      trace.requestId = String(sd.request_id || sd.id || '') || null;
    }
    // Report rather than swallow. Every field name below is still marked
    // CLICKSHIP: verify, so the likely first failure is a 401 on the auth header
    // format or a 400 on a renamed field — and `return []` is indistinguishable
    // from "ClickShip is switched off", which is exactly the trap the Shippo path
    // was fixed for. A wrong token or base URL has to be visible.
    if (!submit.ok) {
      void reportError('shipping.clickship.rates', `HTTP ${submit.status}`, {
        detail: { status: submit.status, base: clickshipBase(), body: JSON.stringify(sd).slice(0, 500) },
      });
      return [];
    }
    // The spec calls it `request_id`; `id` is kept as a fallback so a rename
    // degrades to the flat rate rather than throwing.
    const reqId = sd.request_id || sd.id;
    if (!reqId) {
      void reportError('shipping.clickship.shape',
        'rate request accepted but no request id found — check the field name against the docs', {
        detail: { keys: Object.keys(sd || {}).slice(0, 20), body: JSON.stringify(sd).slice(0, 500) },
      });
      return [];
    }
    // The best partial list seen so far, so a poll budget that runs out returns
    // what the carriers did manage to say rather than nothing. See the note on
    // `useRates` below for why the loop cannot simply take the first list.
    let lastRates: Record<string, unknown>[] | null = null;
    for (let i = 0; i < CLICKSHIP_POLLS; i++) {
      await new Promise((r) => setTimeout(r, CLICKSHIP_POLL_MS[i]));
      const poll = await fetch(`${clickshipBase()}/rate/${reqId}`, { headers: clickshipHeaders() });
      const pd = await poll.json().catch(() => ({}));
      if (trace) {
        trace.polls = i + 1;
        const m = clickshipMessages(pd);
        if (m.length) trace.messages = [...new Set([...trace.messages, ...m])].slice(0, 8);
      }
      const rates = pd.rates || pd.data?.rates;
      // 🔴 A PARTIAL rate list is not a finished one, and reading it as one is
      // why a customer was shown UPS at checkout and then charged the flat
      // $25 on the order (Kyle, 2026-09-20: *"still seem to be getting at
      // least one of these default $25 shipping orders daily"*).
      //
      // Freightcom rates ASYNCHRONOUSLY AND INCREMENTALLY: it returns rates as
      // each carrier reports, with `status: {done, total, complete}` saying how
      // many of the carriers it queried have answered so far. The old condition
      // ended `|| Array.isArray(rates)`, so the first poll carrying a single
      // carrier's rate ended the loop and the rest were never collected.
      //
      // 🔑 That makes it a RACE, which is the whole shape of the report. It is
      // intermittent rather than constant; it left NOTHING in `error_log`
      // because every step behaved correctly on its own; and the cart and the
      // order disagreed because they are two separate quotes seconds apart —
      // the cart caught a list with UPS in it, the order's re-quote caught an
      // earlier partial that had not. `validateShipping` then matched nothing
      // and fell to `FLAT_RATE_FALLBACK`.
      //
      // Completion is now only what Freightcom itself says. ⚠️ `complete >=
      // total` is a THIRD signal and not the only one, because `total: 0` is a
      // real response — the request was rejected before any carrier was asked,
      // which `shipping.clickship.norates` already records — and `0 >= 0` would
      // read that as "everyone has answered".
      if (Array.isArray(rates) && rates.length >= (lastRates?.length ?? 0)) {
        lastRates = rates as Record<string, unknown>[];
      }
      const askedOf = Number(pd.status?.total);
      const heardFrom = Number(pd.status?.complete);
      const finished = pd.status?.done === true || pd.complete === true
        || (Number.isFinite(askedOf) && askedOf > 0
            && Number.isFinite(heardFrom) && heardFrom >= askedOf);
      // ⚠️ **The partial is still used on the LAST poll, deliberately.**
      // Deleting that clause outright would mean a renamed completion field
      // turns every quote into "timed out, no rates" — strictly worse than the
      // bug being fixed, and silent in the same way. So the budget is spent
      // first and the best partial is taken at the end: exactly today's
      // behaviour, only after waiting for the carriers instead of before.
      const useRates: Record<string, unknown>[] | null =
        finished && Array.isArray(rates)
          ? (rates as Record<string, unknown>[])
          : (i === CLICKSHIP_POLLS - 1 ? lastRates : null);
      if (useRates) {
        // What Freightcom actually sends per rate, recorded once for the
        // diagnostic — see ClickshipTrace.rateKeys. Taken from the first rate
        // rather than merged across all of them: they are the same shape, and
        // a union would hide which fields a single rate really carries.
        if (trace && useRates[0]) {
          trace.rateKeys = Object.keys(useRates[0]).slice(0, 30);
          trace.rateWeights = clickshipRateWeights(useRates[0]);
        }
        const out: ShipRate[] = [];
        const wrongCurrency = new Set<string>();
        let unbuyable = 0;
        for (const r of useRates) {
          const { amount, currency } = clickshipMoney(r.total);
          // Recorded BEFORE the currency filter, so the diagnostic can say "it
          // quoted in USD" rather than the useless "it returned no rates".
          if (trace && currency && !trace.currencies.includes(currency)) trace.currencies.push(currency);
          // Same rule as the Shippo path, and for the same reason: Freightcom
          // quotes in the ClickShip account's currency, so a USD account hands
          // back a smaller number that we would charge as dollars-Canadian and
          // undercharge on every order. 'unknown' rather than a CAD default —
          // a rate whose currency we can't read is not a rate we can price.
          if (currency !== STORE_CURRENCY) { wrongCurrency.add(currency || 'unknown'); continue; }
          if (!Number.isFinite(amount) || amount <= 0) continue;
          // `service_id` is what /shipment books with, and the rate id below is
          // the only place it survives to the buy call. A rate without one can
          // be shown and paid for and then never turned into a label, which is
          // strictly worse than one fewer option.
          const serviceId = String(r.service_id || '');
          if (!serviceId) { unbuyable++; continue; }
          out.push({
            provider: 'clickship',
            // 🔴 The quoted ship date rides in FRONT of the request id, so
            // `clickshipServiceId`'s lastIndexOf split cannot see it and a rate
            // id minted before this existed still books. See
            // `clickshipQuotedShipDate` for why it has to travel at all.
            id: `${stamp}|${reqId}:${serviceId}`,
            carrier: String(r.carrier_name || ''),
            service: String(r.service_name || ''),
            amount,
            currency,
            // `transit_time_not_available` means ignore transit_time_days
            // "regardless of the value provided" — so a carrier that sends both
            // a flag and a stale number must not have the number believed.
            // bestRateChoices() drops an option beaten on price AND speed, so a
            // bogus 1-day estimate would delete every honest slower option.
            days: r.transit_time_not_available === true || !Number.isFinite(Number(r.transit_time_days))
              ? null
              : Number(r.transit_time_days),
          });
        }
        if (out.length === 0 && wrongCurrency.size) {
          void reportError('shipping.clickship.currency',
            `no ${STORE_CURRENCY} rates; ClickShip quoted ${[...wrongCurrency].join(', ')}`,
            { detail: { quoted: [...wrongCurrency], expected: STORE_CURRENCY } });
        }
        if (unbuyable) {
          void reportError('shipping.clickship.shape',
            `${unbuyable} rate(s) had no service_id and were dropped as unbuyable`,
            { detail: { unbuyable, total: useRates.length }, alert: false });
        }
        // 🔴 Completing with an EMPTY list was the one silent outcome left.
        // Every other path here reports, so "0 rates" sent whoever was looking
        // to Settings → Errors for a row that did not exist — and a request
        // that succeeds with nothing in it is indistinguishable from ClickShip
        // being switched off. Same bug, and same fix, as the Shippo 200-with-no-
        // rates case. Quotes Freightcom's own status/messages when it gives any.
        if (!out.length && !wrongCurrency.size && !unbuyable) {
          void reportError('shipping.clickship.norates',
            'ClickShip completed the rate request and returned no rates at all. The usual cause is that no carrier on the account serves this origin/destination pair, or the parcel is outside their limits.',
            // 🔴 The DESTINATION, which this row did not carry. It fired 52
            // times in four days and every row looked identical, so "no
            // carrier serves this pair" could not be checked against a single
            // real address — is it PO boxes, remote postal codes, or
            // everything? The Shippo equivalent has recorded `to` all along.
            //
            // 🔴 **And then the address alone was not enough either.** The
            // first row it produced read `to: "Vancouver BC V5X0B6",
            // weightKg: 0.23` with `status: {done:true, total:0, complete:0}`
            // and no `messages` — a 0.23 kg parcel from Nanaimo to Vancouver,
            // which every carrier on the account serves. So the message this
            // row prints ("no carrier serves this pair") was **ruled out by
            // its own detail, and nothing was left to look at.**
            //
            // 🔑 `total: 0` is the tell: it is the number of carriers
            // Freightcom queried, so zero means it rejected the request before
            // asking anyone — an origin, ship-date or parcel problem, never a
            // coverage one. All four candidates are recorded here now, because
            // this row is deduped by fingerprint and so only ever keeps the
            // LATEST detail: one occurrence has to answer it on its own.
            //
            // Same lesson this integration has already paid for twice — read
            // what is actually being sent before theorising about what the
            // provider dislikes (the `customs_invoice` day, and the label
            // size that turned out to be in the response all along).
            { detail: {
                status: pd.status, messages: pd.messages, reqId: String(reqId),
                to: `${s.to.city} ${s.to.province} ${s.to.postal}`,
                // The street is here because a carrier rejects an address
                // without one, and the cart's gate only requires it to be
                // non-empty — "1" passes. Without it, an unparseable street
                // and a healthy one produce identical rows.
                street: s.to.street1,
                from: `${s.from.city} ${s.from.province} ${s.from.postal} ${s.from.country}`,
                // The date actually SENT, not one computed again at report
                // time — a row that re-reads the clock can print a different
                // day from the request it is describing, which is the whole
                // fault one function along.
                shipDate: stamp,
                residential: clickshipResidential(),
                parcel: `${s.parcel.length}x${s.parcel.width}x${s.parcel.height}${s.parcel.distanceUnit}`,
                weightKg: s.parcel.weight,
              }, alert: false });
        }
        // 🔴 Pricing an order off a list Freightcom never said was finished
        // means a carrier is silently missing from checkout — which is the
        // whole fault above, now merely rarer. It ALERTS, unlike this file's
        // other ClickShip rows: `.norates` costs a customer nothing while
        // Shippo still quotes, and this one can charge the wrong price.
        if (!finished) {
          void reportError('shipping.clickship.partial',
            `spent the whole ${CLICKSHIP_POLLS}-poll budget and Freightcom never reported the rate request complete; priced from ${useRates.length} partial rate(s)`,
            { detail: {
                status: pd.status, reqId: String(reqId), rates: out.length,
                carriers: [...new Set(out.map(r => r.carrier))],
                to: `${s.to.city} ${s.to.province} ${s.to.postal}`,
              } });
        }
        return out;
      }
      if (finished) {
        // Done, but `rates` was not an array — the same dead end as above, one
        // shape further out. Reported rather than returned bare, or a renamed
        // response field would present as "ClickShip quotes nothing", forever.
        void reportError('shipping.clickship.norates',
          'ClickShip reported the rate request complete but carried no rate list. Check the response shape against the spec.',
          { detail: { keys: Object.keys(pd || {}).slice(0, 20), body: JSON.stringify(pd).slice(0, 500) } });
        return [];
      }
    }
    // Reached only when no poll ever carried a rate list at all — a partial one
    // is taken on the last poll above. The submit was accepted, so auth and the
    // payload are probably right, and the problem is either a slow carrier or a
    // completion signal we are not reading correctly.
    void reportError('shipping.clickship.timeout',
      `rate request never returned any rates within ${(CLICKSHIP_POLLS * 1.5).toFixed(0)}s`,
      { detail: { reqId: String(reqId) } });
    return [];
  } catch (e) {
    void reportError('shipping.clickship.rates', e, { detail: { base: clickshipBase() } });
    return [];
  }
}
/**
 * Recover the `service_id` from a rate id built by clickshipRates().
 *
 * Split on the LAST colon: the id is `…${requestId}:${serviceId}` and Freightcom
 * ids are opaque alphanumeric tokens, so either end works in practice — but if
 * one of them ever did contain a colon, the service id is the half that must
 * come out intact, because booking the wrong service ships the parcel wrong.
 *
 * ⚠️ The `YYYYMMDD|` prefix below is deliberately in front of the request id for
 * exactly this reason: a `lastIndexOf` split cannot see it, so this function is
 * unchanged by it and an older rate id with no prefix still parses.
 */
function clickshipServiceId(rateId: string): string {
  const i = rateId.lastIndexOf(':');
  return i >= 0 ? rateId.slice(i + 1) : '';
}

/**
 * The ship date the rate was QUOTED for, carried on the rate id.
 *
 * 🔴 **`expected_ship_date` is the one field in `clickshipDetails()` that is not
 * derived from the shipment — it is a CLOCK READ**, and quoting and booking are
 * two separate HTTP requests minutes or an hour apart. So a Ship modal left open
 * across the 2pm PT cutoff quoted one date and booked another, and Freightcom
 * answered `fields: ["rate (not found)"]`: there is no rate for that service on
 * the day it was handed. On a Friday the jump is to Monday.
 *
 * 🔑 **The rate id is the only thing that survives the round trip**, so that is
 * what carries it. Nothing else changes — not `buyLabel`'s signature, not the
 * admin route, not the panel — and `clickshipServiceId` above still reads the
 * tail, so a rate id minted before this deploy books exactly as it did.
 *
 * 🔴 **It comes back through the client, so it is CHECKED rather than trusted.**
 * The caller is an authenticated admin spending the store's own money, so there
 * is no privilege to escalate here — what there is, is a stale tab. A day that
 * is already over is refused, and so is one further out than
 * `MAX_QUOTED_SHIP_AHEAD`: `clickshipShipDate()`'s own look-ahead spans at most
 * 9 days, so anything beyond that was not minted by it. Either way the caller
 * falls back to computing the date now, which is precisely today's behaviour.
 */
const MAX_QUOTED_SHIP_AHEAD = 14;

export function clickshipQuotedShipDate(
  rateId: string,
  now = Date.now(),
): { year: number; month: number; day: number } | null {
  const bar = rateId.indexOf('|');
  if (bar < 0) return null;
  const stamp = rateId.slice(0, bar);
  if (!/^\d{8}$/.test(stamp)) return null;
  const year = +stamp.slice(0, 4), month = +stamp.slice(4, 6), day = +stamp.slice(6, 8);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // 🔴 The floor is the CALENDAR DAY in the store's timezone — NOT
  // `clickshipShipDate()`, which is the dispatch day and has already rolled to
  // tomorrow the moment the cutoff passes. Using the dispatch day refuses a
  // quote minted at 13:55 and bought at 14:05, which is precisely the case this
  // whole function exists for: Freightcom rated that service for today, and it
  // is still today. A date is stale only once its day is over.
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: SITE.shipping.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(now));
  const g = (t: string) => Number(f.find(x => x.type === t)?.value);
  const floor = Date.UTC(g('year'), g('month') - 1, g('day'));
  const quoted = Date.UTC(year, month - 1, day);
  if (quoted < floor) return null;
  if (quoted > floor + MAX_QUOTED_SHIP_AHEAD * 86_400_000) return null;
  return { year, month, day };
}

/**
 * The fields Freightcom actually complained about.
 *
 * 🔴 Its rejection body is
 * `{"message":"bad or missing data","data":{"details.origin.contact_name":"contact-name-required"}}`
 * — the only human-readable part is "bad or missing data", and the field name is
 * a KEY inside `data`. So the thrown message named nothing and every failure
 * meant a trip to `error_log` to read the logged body.
 *
 * That has now happened four times in this integration (the destination phone,
 * `contact_name`, the rate-time `email_addresses`, and a booking that refuses
 * for every carrier) — often enough to stop treating it as a one-off. Surfacing
 * the keys puts the cause on the screen of whoever hit the failure, instead of
 * sending them to the SQL editor to read a logged response body.
 *
 * Deliberately forgiving about the envelope: nothing here has ever seen the real
 * API, so a shape we do not recognise must degrade to "no extra detail" rather
 * than throwing inside an error path.
 */
export function clickshipFieldErrors(body: unknown): string[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  return Object.entries(data as Record<string, unknown>)
    .map(([field, why]) => (typeof why === 'string' && why ? `${field} (${why})` : field))
    .slice(0, 6);
}

/**
 * Book a shipment and wait for its label.
 *
 * Freightcom needs the WHOLE shipment again here — the rate id is not a token
 * that carries it, unlike Shippo — so the caller has to hand over the same
 * `Shipment` it quoted, and `details` is built by the same clickshipDetails().
 *
 * ## `unique_id` is the order number, and that is the safety property
 *
 * Booking is asynchronous: POST returns 202 with an id, then the label appears
 * some seconds later. So the dangerous failure is not "the booking failed" but
 * "the booking succeeded and we stopped listening" — postage paid, no tracking
 * on the order, and no way to tell whether retrying buys a second label.
 *
 * Freightcom's answer is `unique_id`: re-posting one that matches a shipment
 * already booking or booked returns *that* shipment instead of creating another.
 * Passing the order number therefore makes retrying safe by construction, which
 * is why an empty reference is refused outright rather than filled in with a
 * random id — a random one would make every retry a second purchase, and the
 * whole point of the field would be lost silently.
 *
 * (An errored or cancelled shipment releases the id, so a genuinely failed
 * booking can be retried and a cancelled order can be re-shipped later.)
 */
export interface ClickshipLabel {
  format?: string;
  url?: string;
  size?: string;
  padded?: boolean;
}

/**
 * Which of the labels ClickShip offers to keep.
 *
 * 🔴 **`a6` IS THE 4x6 THERMAL LABEL, and picking it is the whole fix.**
 * Client, 2026-09-13: *"if we could try to get the label scaling correct for
 * clickship/freightcom for 4x6 label printer for the PDF download on the
 * backend. Shippo labels are the correct scale"*.
 *
 * This was blocked for a day on the belief that Freightcom had to be ASKED for a
 * size, and that guessing the request field costs a deploy and a booking per
 * attempt — the `customs_invoice` trap. It never needed a request field at all.
 * `shipping.clickship.labelshape`, added to find that out, answered it from the
 * first real booking (ORD-MU07HS0L, 2026-09-13):
 *
 *     offered: [ {pdf, letter}, {zpl, a6}, {pdf, letter}, {pdf, a6}, {pdf, a6} ]
 *     chosen:  pdf
 *
 * Five labels, already built, in two sizes. The old rule was
 * `labels.find(l => l.format === 'pdf')` — first match wins, and the first PDF
 * in that list is **letter**. So an 8.5x11 page went to a 4x6 thermal printer,
 * which scaled the whole sheet down and printed the label small and off-centre.
 * Exactly the fault the Shippo path fixed by asking for `PDF_4x6`; here the
 * right page was in the response the entire time.
 *
 * 🔑 **The lesson is about the diagnosis, not the code.** "We do not know how to
 * ask for a size" was the wrong question — the account was offering one. Read
 * what a provider actually returns before theorising about what to send it. Same
 * shape as the `Walmart`/`Amazon` card nicknames and the `SHIP_FROM_PHONE` on the
 * Purolator label: twice before, a value that looked like it must come from the
 * third party turned out to be ours to choose.
 *
 * ⚠️ **ZPL is never picked even at a6.** It is raw printer language — correct
 * for a thermal printer fed directly, and an unreadable text file to the browser
 * print path in `labelPrint.ts`, which renders a PDF in an iframe. A label nobody
 * can open is worse than one that prints small.
 *
 * ⚠️ **`padded` is a tie-break, not a requirement.** The response offers two
 * `pdf`/`a6` entries and the only difference recorded is that key, so unpadded is
 * preferred on the reasoning that padding is added whitespace and a printer
 * scaling to fit would shrink the label by however much was added. That is
 * inference, not evidence — which is why `chosen` now records the size AND the
 * padding, so if the scale is still off the next booking says which one we took
 * rather than costing another round of guessing.
 *
 * Falls back the whole way down: a6 PDF, then any PDF (a letter page prints, it
 * just prints badly), then whatever is there. A provider that stops offering a6
 * must not leave the admin with no label at all.
 */
export function pickClickshipLabel(labels: ClickshipLabel[]): ClickshipLabel | undefined {
  const isPdf = (l: ClickshipLabel) => String(l.format || '').toLowerCase() === 'pdf';
  // `a6` is what this account returns; `4x6` and `4X6` are the same page under
  // the names a carrier is equally likely to use, and matching them costs
  // nothing today while removing a silent regression later.
  const isFourBySix = (l: ClickshipLabel) =>
    /^(a6|4\s*x\s*6)$/i.test(String(l.size || '').trim());

  const pdfs = labels.filter(isPdf);
  const small = pdfs.filter(isFourBySix);

  return small.find(l => l.padded !== true) || small[0] || pdfs[0] || labels[0];
}

async function clickshipBuy(rateId: string, shipment?: Shipment, reference?: string): Promise<LabelResult> {
  if (!clickshipKey()) throw new Error('No CLICKSHIP_API_KEY set.');

  const paymentMethodId = (process.env.CLICKSHIP_PAYMENT_METHOD_ID || '').trim();
  if (!paymentMethodId) {
    throw new Error(
      'CLICKSHIP_PAYMENT_METHOD_ID is not set, so there is no account to charge the ' +
      'postage to. Get the id from ClickShip/Freightcom (GET /finance/payment-methods), ' +
      'set it in Vercel, and redeploy.',
    );
  }
  // Both of these are the caller's mistake, not a ClickShip failure, so they
  // fail before anything is charged rather than sending an incomplete booking.
  if (!shipment) throw new Error('Internal: ClickShip needs the shipment it quoted in order to book it.');
  const uniqueId = String(reference || '').trim();
  if (!uniqueId) throw new Error('Internal: ClickShip needs the order number, so that retrying cannot buy a second label.');

  const serviceId = clickshipServiceId(rateId);
  if (!serviceId) throw new Error('That rate has no ClickShip service id — re-quote and pick a rate again.');

  // 🔴 Book for the day the rate was QUOTED for, not for the day it is now.
  // Freightcom re-rates the service against the details it is handed, so a
  // modal left open across the 2pm PT cutoff asked about one date and booked
  // another — `fields: ["rate (not found)"]`, with the quote minutes old and
  // perfect. A rate id with no stamp, a stale one or an implausible one falls
  // back to computing it now, which is exactly what this did before.
  const quoted = clickshipQuotedShipDate(rateId);
  const today = clickshipShipDate();
  // 🔑 Reported ONLY when the two differ — i.e. only when this replay changed
  // what reaches Freightcom. A row on every successful purchase is what put
  // `shipping.clickship.labelshape` at 125 occurrences on a screen headed
  // "failures the store recovered from silently". `alert: false`: nothing is
  // broken here, the booking is being saved. It is also the only evidence that
  // would ever confirm the cutoff was a real cause rather than a plausible one.
  if (quoted && (quoted.year !== today.year || quoted.month !== today.month || quoted.day !== today.day)) {
    void reportError('shipping.clickship.shipdate',
      'booking replayed the ship date the rate was quoted for', {
      detail: {
        order: uniqueId,
        quoted: `${quoted.year}-${quoted.month}-${quoted.day}`,
        today: `${today.year}-${today.month}-${today.day}`,
      },
      alert: false,
    });
  }

  const submit = await fetch(`${clickshipBase()}/shipment`, {
    method: 'POST',
    headers: clickshipHeaders(),
    body: JSON.stringify({
      unique_id: uniqueId.slice(0, 128), // spec maximum
      payment_method_id: paymentMethodId,
      service_id: serviceId,
      details: clickshipDetails(shipment, uniqueId, quoted ?? today),
    }),
  });
  const sd = await submit.json().catch(() => ({}));
  if (!submit.ok) {
    const msg = typeof sd.message === 'string' ? sd.message : `HTTP ${submit.status}`;
    // Freightcom's rejection names no field — "bad or missing data" is the whole
    // message — and the request body it refers to is only in error_log. A
    // missing recipient phone is the one cause that rating cannot reveal, since
    // quoting doesn't need it and the field is omitted rather than sent blank,
    // so it is worth naming outright rather than making someone go and read the
    // logged body to find an absence.
    const noPhone = !String(shipment.to.phone || '').replace(/\D/g, '');
    // Freightcom names the offending field, so say so. It beats every guess we
    // could make from here, and it is right even when the cause is one nobody
    // has seen before — which in this integration is the usual case.
    const fields = clickshipFieldErrors(sd);
    const hint = fields.length
      ? ` It named: ${fields.join('; ')}.`
      : noPhone
        ? ' This order has no recipient phone number, and couriers require one to book a shipment even though rating works without it — that is the most likely cause.'
        : ' It named no field. The full response is in the error log under shipping.clickship.buy → detail.';
    void reportError('shipping.clickship.buy', msg, {
      detail: {
        status: submit.status, order: uniqueId, serviceId,
        fields,
        destPhone: noPhone ? 'MISSING' : 'present',
        // Substituted with the store's address when the order carries none, so
        // the carrier's delivery notifications would go to us instead of the
        // customer. Not a booking failure, but not something to leave unsaid.
        destEmail: String(shipment.to.email || '').trim() ? 'present' : 'SUBSTITUTED',
        body: JSON.stringify(sd).slice(0, 500),
      },
    });
    throw new Error(`ClickShip refused the booking: ${msg}.${hint}`);
  }
  const shipmentId = String(sd.id || '');
  if (!shipmentId) {
    void reportError('shipping.clickship.shape', 'booking accepted but no shipment id came back', {
      detail: { order: uniqueId, keys: Object.keys(sd || {}).slice(0, 20) },
    });
    throw new Error('ClickShip accepted the booking but returned no shipment id, so the label cannot be fetched. Check ClickShip before retrying — the postage may already be bought.');
  }

  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const poll = await fetch(`${clickshipBase()}/shipment/${encodeURIComponent(shipmentId)}`, { headers: clickshipHeaders() });
    // 202 is "still booking, try again shortly" and has no body.
    if (poll.status === 202) continue;
    const pd = await poll.json().catch(() => ({}));
    if (!poll.ok) {
      // The spec gives GET no error *state* — a booking that failed comes back
      // as a 400 with a message — so this is the one place a failure surfaces.
      const msg = typeof pd.message === 'string' ? pd.message : `HTTP ${poll.status}`;
      // 🔴 The field map and the body, exactly as the SUBMIT path records them.
      // This path had neither, and that is the whole reason ORD-MU4KCAMD's four
      // failures on 2026-09-16 could not be diagnosed: the row read
      // `{shipmentId, order, status: 400}` under the message "bad or missing
      // data", which is Freightcom's generic envelope and names nothing. The
      // field it refused sits in `data`, and this is the path a booking takes
      // once the SUBMIT has been accepted — i.e. the likelier of the two.
      const fields = clickshipFieldErrors(pd);
      void reportError('shipping.clickship.buy', `booking failed: ${msg}`, {
        detail: {
          shipmentId, order: uniqueId, status: poll.status,
          fields,
          body: JSON.stringify(pd).slice(0, 500),
        },
      });
      throw new Error(
        `ClickShip could not complete the booking: ${msg}.`
        + (fields.length
          ? ` It named: ${fields.join('; ')}.`
          : ' It named no field. The full response is in the error log under shipping.clickship.buy → detail.'),
      );
    }
    const sh = (pd.shipment || {}) as Record<string, unknown>;
    const labels = Array.isArray(sh.labels) ? sh.labels as ClickshipLabel[] : [];
    const label = pickClickshipLabel(labels);

    // Still records what the account OFFERS, and still the only way a future
    // wrong scale is diagnosable — but now **only when the scale is actually
    // wrong**, which is the whole change.
    //
    // 🔴 It used to fire on EVERY label purchase, and by 2026-09-17 it was 125
    // occurrences sitting at the top of a screen headed "Failures the store
    // recovered from silently", describing a success. A log whose loudest row
    // is not a failure is one nobody reads — the same rule this repo applies to
    // a permanently-red pipeline and to Shippo's UPS advisories.
    //
    // 🔑 Reporting the EXCEPTION instead loses nothing and gains an alert.
    // `pickClickshipLabel` falls back a6 pdf → any pdf → anything, deliberately,
    // because a label that prints badly beats a thrown purchase with the
    // postage already paid. That fallback is silent by construction, so the one
    // moment worth a row is the moment it is taken: the label WILL print at the
    // wrong scale on the 4x6 thermal printer, exactly as reported on the first
    // real order, and nothing else anywhere would say so. `offered` rides along
    // so the next reader can see what the account had instead of guessing.
    //
    // ⚠️ It alerts, where the always-on version could not. One mail an hour per
    // fingerprint against every label from now on printing wrong is the right
    // trade; the previous `alert: false` was a property of the noise, not of
    // the signal.
    const wantedShape = label?.format === 'pdf' && label?.size === 'a6';
    if (!wantedShape) {
      void reportError('shipping.clickship.labelshape',
        label
          ? `label is ${label.format}/${label.size}, not the 4x6 (a6) PDF — it will print at the wrong scale`
          : 'the booking returned no label file at all',
        {
          detail: {
            order: uniqueId,
            offered: labels.map(l => ({ format: l.format, size: l.size, padded: l.padded })),
            firstKeys: Object.keys(labels[0] || {}),
            chosen: label ? { format: label.format, size: label.size, padded: label.padded } : null,
          },
        });
    }
    const numbers = Array.isArray(sh.tracking_numbers) ? sh.tracking_numbers as string[] : [];
    const tracking = String(sh.primary_tracking_number || numbers[0] || '');

    if (tracking || label?.url) {
      return {
        provider: 'clickship',
        tracking,
        // The carrier NAME from the rate the admin picked, exactly as in the
        // Shippo path — trackingUrl() switches on it. The shipment response has
        // no carrier name field, so it cannot be recovered here.
        carrier: '',
        labelUrl: label?.url,
        trackingUrl: sh.tracking_url ? String(sh.tracking_url) : undefined,
        // The shipment id, NOT transaction_number: cancelling a ClickShip
        // shipment is DELETE /shipment/{id}, so the id is the handle a refund
        // accepts and transaction_number would leave the postage unreclaimable.
        txn: shipmentId,
      };
    }
    if (String(sh.state) === 'cancelled') {
      throw new Error('ClickShip reports that shipment as cancelled, so no label was issued.');
    }
  }

  // 12 polls at 1.5s ≈ 18s. Timing out here means the booking was accepted, so
  // the postage is probably bought — the shipment id has to reach a human.
  void reportError('shipping.clickship.buy', 'booked but no label within 18s', {
    detail: { shipmentId, order: uniqueId, serviceId },
  });
  throw new Error(
    `ClickShip accepted the booking (shipment ${shipmentId}) but the label was not ready within 18 seconds. ` +
    'The postage may already be paid — check ClickShip. Buying again for this same order is safe: it returns ' +
    'the same shipment rather than a second label.',
  );
}

/**
 * Cancel a ClickShip shipment — their equivalent of refunding an unused label.
 *
 * `DELETE /shipment/{id}`, and it is synchronous: a 200 is done, so there is no
 * `queued` state to report here the way Shippo has one.
 *
 * The id is the shipment id stored in `orders.label_txn` by clickshipBuy(), which
 * is why that field holds the shipment id rather than Freightcom's
 * `transaction_number` — the transaction number cannot cancel anything.
 *
 * Cancelling also releases the `unique_id` association, so the same order can be
 * booked again afterwards and will get a genuinely new shipment.
 */
async function clickshipCancel(shipmentId: string): Promise<RefundResult> {
  if (!clickshipKey()) return { state: 'error', message: 'No CLICKSHIP_API_KEY set.' };
  if (!shipmentId) return { state: 'error', message: 'No ClickShip shipment id was stored for that label.' };
  try {
    const res = await fetch(`${clickshipBase()}/shipment/${encodeURIComponent(shipmentId)}`, {
      method: 'DELETE', headers: clickshipHeaders(),
    });
    if (res.ok) return { state: 'success' };
    const d = await res.json().catch(() => ({} as Record<string, unknown>));
    const msg = typeof d.message === 'string' ? d.message : '';
    return {
      state: 'error',
      message: `ClickShip refused the cancellation (HTTP ${res.status})${msg ? `: ${msg}` : ''}. Cancel it in the ClickShip dashboard.`,
    };
  } catch (e) {
    return { state: 'error', message: `Could not reach ClickShip: ${e instanceof Error ? e.message : 'unknown error'}` };
  }
}

export interface TrackResult {
  status: TrackingStatus;
  /** The provider's own word for it, kept so an 'unknown' is diagnosable. */
  detail: string;
  /** Set when the provider could not be asked at all, as opposed to answering "unknown". */
  error: string | null;
}

/**
 * Where a parcel is, according to whoever sold the label.
 *
 * Deliberately distinguishes three outcomes that are easy to collapse into one:
 *   • a status came back → status + the provider's own wording in `detail`
 *   • the provider answered but said nothing useful → 'unknown', no error
 *   • the provider could not be asked → 'unknown' AND an error
 * The middle case is normal for a parcel the carrier has not scanned yet. The
 * last is a fault. Storing them the same way would make a broken integration
 * look like a slow carrier forever.
 */
export async function trackShipment(opts: {
  provider?: string | null;
  carrier?: string | null;
  tracking?: string | null;
  /** ClickShip's shipment id, from orders.label_txn. */
  txn?: string | null;
}): Promise<TrackResult> {
  const none = (error: string | null): TrackResult => ({ status: 'unknown', detail: '', error });
  const tracking = String(opts.tracking || '').trim();
  const provider = String(opts.provider || 'shippo').trim().toLowerCase();

  if (!tracking) return none('This order has no tracking number.');

  if (provider === 'clickship') {
    const txn = String(opts.txn || '').trim();
    if (!clickshipKey()) return none('No CLICKSHIP_API_KEY set.');
    // Freightcom has no tracking endpoint of its own in the spec — the shipment
    // record carries the status — so this needs the shipment id, not the
    // tracking number.
    if (!txn) return none('No ClickShip shipment id stored for this order, so its status cannot be read.');
    try {
      const res = await fetch(`${clickshipBase()}/shipment/${encodeURIComponent(txn)}`, { headers: clickshipHeaders() });
      const body = await res.json().catch(() => ({} as Record<string, unknown>));
      if (!res.ok) {
        void reportError('shipping.clickship.track', `HTTP ${res.status}`, {
          detail: { status: res.status, shipment: txn, body: JSON.stringify(body).slice(0, 500) },
          alert: false,
        });
        return none(`ClickShip returned HTTP ${res.status}.`);
      }
      // 🔴 The record is nested under `shipment` — reading the root is what
      // left every ClickShip parcel at 'unknown' for the life of this
      // integration. See `clickshipTrackStatus`, which owns that and explains
      // why `done: true` is not read as a status.
      const { raw, keys } = clickshipTrackStatus(body);
      const status = normalizeTrackingStatus(raw);

      // 🔑 The one row that can name Freightcom's vocabulary, since nothing
      // here can reach them. It fires ONLY when the record could not be read
      // at all — not on a word we simply do not recognise, and not on a
      // healthy answer — because a row written on every successful check is
      // what put `shipping.clickship.labelshape` at 125 occurrences on a
      // screen headed "failures the store recovered from silently".
      //
      // ⚠️ `alert: false`: with the parse wrong this would be every parcel on
      // every run, and an hourly mail that cannot be acted on until somebody
      // reads `keys` is the permanently-red pipeline. The row IS the signal;
      // `keys` is what makes it actionable.
      if (!raw) {
        void reportError('shipping.clickship.trackshape', 'the shipment record carried no status this could read', {
          detail: { shipment: txn, keys, body: JSON.stringify(body).slice(0, 400) },
          alert: false,
        });
      }
      return { status, detail: raw, error: null };
    } catch (e) {
      return none(`Could not reach ClickShip: ${e instanceof Error ? e.message : 'unknown error'}`);
    }
  }

  // Shippo.
  if (!process.env.SHIPPO_API_KEY) return none('No SHIPPO_API_KEY set.');
  const slug = shippoCarrierSlug(opts.carrier);
  if (!slug) {
    // Better than asking a nonsense URL: Shippo answers an unknown carrier with
    // a 404, which reads identically to "no tracking information yet".
    return none(`Tracking isn't wired up for "${opts.carrier || 'unknown carrier'}" — add it to shippoCarrierSlug().`);
  }
  try {
    const res = await fetch(`${SHIPPO_BASE}/tracks/${slug}/${encodeURIComponent(tracking)}`, { headers: shippoHeaders() });
    const body = await res.json().catch(() => ({} as Record<string, unknown>));
    if (!res.ok) {
      // A 404 here is ordinary, not a fault: the carrier has not scanned the
      // parcel yet. Reporting it would fill error_log with normal operation.
      if (res.status === 404) return { status: 'pre_transit', detail: 'not yet scanned by the carrier', error: null };
      // A 4xx from Shippo for a carrier it has no account for reads as a
      // tracking fault when the real problem is that the wrong provider was
      // asked. `orders.label_provider` is null on every label bought before that
      // column existed — including the first ClickShip one — so this is exactly
      // the case where the default lands on the wrong provider.
      if (res.status < 500 && !opts.provider) {
        return none(
          `Shippo returned HTTP ${res.status} for ${opts.carrier || 'this carrier'}. This order has no label_provider recorded, ` +
          `so Shippo was assumed — if the label came from ClickShip, set orders.label_provider = 'clickship' on it ` +
          `(see 2026_08_order_label_provider_backfill.sql).`,
        );
      }
      void reportError('shipping.shippo.track', `HTTP ${res.status}`, {
        detail: { status: res.status, carrier: slug, body: JSON.stringify(body).slice(0, 400) },
        alert: false,
      });
      return none(`Shippo returned HTTP ${res.status}.`);
    }
    const ts = body.tracking_status as Record<string, unknown> | undefined;
    const raw = String(ts?.status || '');
    const detail = String(ts?.status_details || ts?.status_detail || raw || '');
    return { status: normalizeTrackingStatus(raw), detail, error: null };
  } catch (e) {
    return none(`Could not reach Shippo: ${e instanceof Error ? e.message : 'unknown error'}`);
  }
}

/**
 * How long each provider may take to quote before its rates are dropped.
 *
 * Under the route's own budget (see /api/shipping-rates), so a provider that
 * overruns loses its own rates rather than the whole request.
 *
 * 🔴 **The two differ because the providers do.** Shippo answers one POST in
 * well under a second. ClickShip does not answer at all: it accepts the request
 * and is then POLLED, up to 8 times at 1.5s, so its own ceiling is ~12s and it
 * routinely needs three or four rounds. A cap below that ceiling cuts ClickShip
 * off *while it is still working normally* — every time, not just when it is
 * slow — which silently removes Purolator and UPS from checkout and looks
 * exactly like ClickShip being switched off.
 *
 * So this must stay above `clickshipRates()`'s own poll budget. If that loop's
 * length or interval changes, this changes with it.
 */
/*
 * ⚠️ Shippo's cap was 6000 and is 10000. It cost nothing to raise and it bought
 * back five dropped quotes in a day (`shipping.shippo.slow`, 2026-09-17).
 *
 * 🔑 The reasoning is that the two providers are raced in PARALLEL, so the wall
 * clock is the SLOWEST cap — 14000 either way — not the sum. Anything under
 * ClickShip's number is therefore free, and a cap set for tidiness rather than
 * for a budget was dropping Canada Post out of a quote whenever Shippo had a
 * slow second. Canada Post is the only carrier here that delivers to a PO box,
 * so losing it is not an even trade against 4s of a timeout nobody waits for.
 *
 * It must stay BELOW the route backstop (17000) or the outer race pre-empts it
 * and restores the all-or-nothing behaviour this table exists to prevent.
 */
const PROVIDER_QUOTE_TIMEOUT_MS: Record<ShipProvider, number> = {
  shippo: 10000,
  clickship: 14000,
};

/** A provider's rates, or none if it overruns. Reports the overrun. */
function capProvider(name: ShipProvider, p: Promise<ShipRate[]>): Promise<ShipRate[]> {
  const ms = PROVIDER_QUOTE_TIMEOUT_MS[name];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<ShipRate[]>(resolve => {
    timer = setTimeout(() => {
      // Reported, or this just replaces one silent failure with another: the
      // carrier is missing from checkout and nothing anywhere says why.
      //
      // `.slow` and not `.timeout`: clickshipRates() already reports
      // `shipping.clickship.timeout` when its OWN poll loop runs out. Sharing a
      // scope would fingerprint two different failures into one row — "the
      // carrier never answered" and "we stopped waiting" need opposite fixes.
      void reportError(`shipping.${name}.slow`, `${name} did not quote within ${ms}ms, so its rates were dropped from this quote`, { alert: false });
      resolve([]);
    }, ms);
  });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

// ── Unified entry points ─────────────────────────────────────────────────────
export async function getRates(s: Shipment): Promise<ShipRate[]> {
  const on = providersEnabled();
  // 🔴 EACH provider gets its OWN deadline, and that is the point.
  //
  // These run under Promise.all, and the route wraps the whole thing in a single
  // timeout — so before this, one slow provider did not merely cost you its own
  // rates, it returned NOTHING. ClickShip polls for up to ~18s while Shippo
  // answers in under a second; the combined call blew the route's budget, the
  // outer race resolved to [], and the customer silently paid the flat fallback
  // instead of the real $19.33 Canada Post had already quoted.
  //
  // Capped individually, a slow provider costs only its own carriers.
  //
  // 🔴 A PO BOX destination narrows this to the carriers that can deliver to
  // one, and a provider that cannot field any of them is not asked at all.
  // See `poBox.ts` — Freightcom rejects a PO box before querying a single
  // carrier (`total: 0`), so asking it spends ~12s of the quote's budget for
  // nothing and writes the loudest row in `error_log` while it does.
  const poBox = isPoBox(s.to.street1, s.to.street2);
  const jobs: { provider: ShipProvider; rates: Promise<ShipRate[]> }[] = [];
  // Providers not asked BECAUSE of the PO box, kept so the report below can
  // tell "we asked and filtered everything out" from "there was nobody to
  // ask" — the second is silent by construction and is the one that needs a
  // row most.
  const poBoxSkipped: ShipProvider[] = [];
  if (on.shippo) {
    if (providerServesPoBox('shippo', poBox)) {
      jobs.push({ provider: 'shippo', rates: capProvider('shippo', shippoRates(s).catch(() => [])) });
    } else poBoxSkipped.push('shippo');
  }
  if (on.clickship) {
    if (providerServesPoBox('clickship', poBox)) {
      jobs.push({ provider: 'clickship', rates: capProvider('clickship', clickshipRates(s).catch(() => [])) });
    } else poBoxSkipped.push('clickship');
  }

  // Half-configured is the one state with no symptom: ClickShip is simply never
  // asked, there is no failed request to log, and checkout looks normal because
  // Shippo still quotes. Somebody who set the key and expected rates has nothing
  // to look at. Deduped by fingerprint, so this is one row and one alert however
  // many orders pass through.
  if (!on.clickship && clickshipKey()) {
    void reportError(
      'shipping.clickship.config',
      'CLICKSHIP_API_KEY is set but CLICKSHIP_PAYMENT_METHOD_ID is not, so ClickShip was not asked for rates. Both are required: the payment method id is only read when a label is bought, so quoting without it would sell a rate that cannot be purchased.',
      { alert: false },
    );
  }
  const results = await Promise.all(jobs.map(async j => ({ provider: j.provider, rates: await j.rates })));
  const all = results.flatMap(r => r.rates);

  // Never offer a carrier we can't actually ship with. A quote the customer
  // pays for and we then can't buy a label against is worse than one fewer
  // option: the money is taken, the order can't move, and the only ways out are
  // eating the difference on another carrier or refunding.
  //
  // 🔴 Filtered PER PROVIDER, before the merge, not on the merged list. The
  // merged list has no provider on it — a Purolator rate from ClickShip and one
  // from Shippo are the same string — so filtering there can only ever say
  // "Purolator anywhere" or "Purolator nowhere". Which provider quoted it is
  // exactly what decides whether the label is buyable.
  const allowKept = results.flatMap(({ provider, rates }) => {
    const allow = allowedCarriersFor(provider);
    return rates.filter(r => carrierAllowed(r.carrier, allow));
  });

  // 🔴 Then the PO BOX rule, and it is a POSITIVE filter on the rates rather
  // than an intersection with the allow-lists above. It has to be: an empty
  // allow-list means "allow everything", so intersecting an unset
  // `SHIPPO_CARRIERS` with `PO_BOX_CARRIERS` yields empty — which reads as
  // allow-everything again and would let Purolator straight back through.
  //
  // Skipping the provider above is the optimisation; THIS is the guarantee.
  // A provider whose allow-list is unset is still asked (we cannot know in
  // advance what it will quote), so without this filter its UPS rate would
  // reach a customer with nowhere to receive it.
  const carrierKept = poBox
    ? allowKept.filter(r => carrierAllowed(r.carrier, PO_BOX_CARRIERS))
    : allowKept;

  // 🔴 Every carrier that quoted was dropped for being unable to serve a PO
  // box, so the customer falls to the flat rate with nothing saying why — the
  // one outcome here that is invisible from every screen. Canada Post quoting
  // nothing for a PO box is the real failure this catches: it is the only
  // carrier left, so there is no second chance behind it.
  //
  // ⚠️ Fires on EITHER route to an empty list: rates came back and none could
  // serve the box, or every provider was skipped because none of their allowed
  // carriers can. The second is the quieter fault — nothing is asked, so no
  // provider writes a row of its own — and it is what an allow-list naming
  // only Purolator and UPS produces for every PO box that reaches it.
  //
  // It stays quiet when the carriers were asked and simply quoted nothing:
  // that has its own `.norates` row, and a second one here would add noise
  // rather than the reason.
  if (poBox && carrierKept.length === 0 && (allowKept.length > 0 || poBoxSkipped.length > 0)) {
    void reportError(
      'shipping.pobox',
      `The destination is a PO box and no carrier that delivers to one quoted, so the order falls to the flat rate. Only ${PO_BOX_CARRIERS.join(', ')} can serve a PO box.`,
      {
        detail: {
          to: `${s.to.city} ${s.to.province} ${s.to.postal}`,
          street: s.to.street1,
          quoted: [...new Set(allowKept.map(r => r.carrier))],
          // Named, because "no rates" with nobody asked is a CONFIGURATION
          // answer — these providers' allow-lists contain no carrier that can
          // serve a PO box — and looking for a failed request would find none.
          notAsked: poBoxSkipped,
          canServe: PO_BOX_CARRIERS,
        },
      },
    );
  }

  // Then the SERVICE rules — Canada Post Xpresspost only, Purolator Express
  // only. Applied here rather than in the cart's display code so the same set
  // reaches validateShipping(): a service we don't advertise must not be
  // purchasable either, or a crafted request could still buy Purolator Ground
  // at its own price.
  //
  // 🔴 applyServiceRules NEVER drops a carrier entirely — see its header. A
  // strict filter here would remove Canada Post from any address where it
  // quotes Expedited but not Xpresspost, and Canada Post is the only carrier
  // on this store that delivers to a PO box.
  const { kept: rates, rescued } = applyServiceRules(carrierKept);

  // A rescue is the store selling a service it chose not to sell. Correct in
  // the moment — better than offering that customer nothing from that carrier —
  // and worth knowing about if it stops being rare, which is what a
  // fingerprinted row makes visible. Not an error: nothing is broken.
  //
  // 🔴 **`alert: false`, and its absence was a real defect until 2026-10-28.**
  // This row EMAILED the owner on every rescue, headed like a failure, about a
  // branch whose own comment says nothing is broken — and it reached occurrence
  // 9 on a single Purolator fingerprint before anyone said so. That is the trap
  // this file has already paid for twice: `shipping.clickship.labelshape` sat
  // at 125 occurrences at the top of a screen headed "failures the store
  // recovered from silently" while describing a success, and a log whose
  // loudest row is not a failure is one nobody reads.
  //
  // 🔑 **The omission is provable rather than a judgement call.** The sentence
  // above names the ROW as the mechanism ("which is what a fingerprinted row
  // makes visible"), never the mail; and `shipping.drift` below writes
  // "`alert: false` for the same reason as `shipping.services`" — citing this
  // call as its precedent for a flag this call did not carry. A comment
  // asserting behaviour the code does not have, for the fourth time here.
  //
  // ⚠️ **Nothing is lost.** The occurrence count is the thing worth watching
  // and it is unchanged, on `/admin/dev` → Errors. The house pattern for "has
  // this stopped being rare" is a cron that judges a RATE — `shipping.flat`
  // counts silently and `shipping.flat.spike` is what alerts — never a mail per
  // occurrence, which cannot tell one rescue from forty.
  if (rescued.length) {
    void reportError(
      'shipping.services',
      `No preferred service quoted; fell back to the cheapest for: ${
        [...new Set(rescued.map(r => r.carrier))].join(', ')}`,
      {
        detail: {
          rescued: rescued.map(r => `${r.carrier} · ${r.service} $${r.amount}`),
          quoted: carrierKept.map(r => `${r.carrier} · ${r.service}`),
          rules: SERVICE_RULES.map(r => r.why),
        },
        alert: false,
      },
    );
  }

  // Filtering everything away leaves the flat rate, which looks identical to
  // Shippo being switched off. Same reasoning as the currency filter above.
  //
  // 🔴 Tested on `allowKept`, which is the allow-list's own output — the thing
  // this row actually names. It read `rates.length === 0` while those were the
  // same list; once the PO box filter sat between them that spelling reported
  // an address the postal system constrains as a `SHIP_CARRIERS` misconfigu-
  // ration, sending someone to edit a variable that is not the cause.
  //
  // ⚠️ `rates` is the WRONG list to test either way, and adding a
  // `carrierKept.length > 0` clause to keep it was worse — a guard that can
  // never fire. `applyServiceRules()` never drops a carrier entirely, so a
  // non-empty `carrierKept` always yields a non-empty `rates`, and the two
  // conditions together are unsatisfiable.
  if (all.length > 0 && allowKept.length === 0) {
    const byProvider = results
      // Echoes the raw env value, not the normalised one. Someone reading this
      // is looking for their own typo, and showing them a lowercased version of
      // what they typed makes it harder to spot, not easier.
      .map(({ provider, rates }) => {
        const list = carrierAllowlistFor(provider);
        return `${provider} quoted ${[...new Set(rates.map(r => r.carrier))].join(', ') || 'nothing'} against ${list.source}="${list.raw}"`;
      })
      .join('; ');
    void reportError(
      'shipping.carriers',
      `The carrier allow-list excluded every quoted rate. ${byProvider}`,
      {
        detail: {
          quoted: [...new Set(all.map(r => r.carrier))],
          providers: results.map(({ provider, rates }) => ({
            provider,
            carriers: [...new Set(rates.map(r => r.carrier))],
            ...carrierAllowlistFor(provider),
          })),
        },
        alert: false,
      },
    );
  }

  return rates.sort((a, b) => a.amount - b.amount);
}

/**
 * Pick the options to actually show a customer.
 *
 * Carriers return near-duplicates: Canada Post quoted Expedited (~7 days) and
 * Regular (~8 days) at exactly the same $18.85, so Regular was pure noise —
 * identical money, strictly slower — while occupying one of only three slots and
 * pushing out a genuinely different choice.
 *
 * So: cheapest per carrier+service, then drop any option beaten on BOTH price and
 * speed **by another service from the same carrier**.
 *
 * Comparing across carriers is wrong even though it looks tidier: UPS was cheaper
 * AND faster than every Canada Post option in the quote above, so a global filter
 * removed Canada Post entirely and left one carrier. Carrier identity is worth
 * something independent of price and speed — Canada Post delivers to PO boxes and
 * rural routes and carries no brokerage surprises — so that's a choice to keep,
 * not noise to collapse.
 *
 * A rate with no transit estimate is never dropped: unknown isn't the same as
 * slow, and silently hiding a cheap option is worse than showing an extra one.
 * Exact ties on both axes are both kept, there being no basis to prefer either.
 *
 * Lives here rather than in the API route so it's testable without a carrier
 * account; the route is a thin caller.
 */
export function bestRateChoices(rates: ShipRate[], limit = 3): ShipRate[] {
  const cheapestPerService = new Map<string, ShipRate>();
  for (const r of rates) {
    const key = `${r.carrier}::${r.service}`;
    const existing = cheapestPerService.get(key);
    if (!existing || r.amount < existing.amount) cheapestPerService.set(key, r);
  }
  const all = [...cheapestPerService.values()];

  const kept = all.filter(r => !all.some(o => {
    if (o === r || o.carrier !== r.carrier) return false;
    if (r.days == null || o.days == null) return false;
    const cheaper = o.amount <= r.amount, faster = o.days <= r.days;
    const strictly = o.amount < r.amount || o.days < r.days;
    return cheaper && faster && strictly;
  }));

  const byPrice = kept.sort((a, b) => a.amount - b.amount);

  // 🔴 Every carrier gets a slot before any carrier gets a second one.
  //
  // Straight cheapest-first spent two of three slots on Canada Post (Expedited
  // $19.33 and Xpresspost $23.21) and pushed UPS off the list entirely, even
  // though UPS had quoted and passed the allow-list. Reported as "Purolator
  // shows now but UPS don't" — and from the cart it is indistinguishable from
  // UPS not quoting at all, which is the failure this whole area keeps
  // producing.
  //
  // It also gets more valuable the more providers there are: ClickShip alone
  // returns 23 rates across seven carriers, so without this a single carrier's
  // service list can crowd out every alternative.
  //
  // A SECOND service from a carrier is still worth showing — Expedited (~7d)
  // and Xpresspost (~3d) are a real choice about speed, not noise — so the
  // extras aren't dropped, just queued behind the first round. Which is why the
  // route asks for four: three carriers plus the best runner-up.
  const seen = new Set<string>();
  const firstPerCarrier: ShipRate[] = [];
  const extras: ShipRate[] = [];
  for (const r of byPrice) {
    const carrier = r.carrier.trim().toLowerCase();
    if (seen.has(carrier)) extras.push(r);
    else { seen.add(carrier); firstPerCarrier.push(r); }
  }

  // Re-sorted by price for display: the picker is read top to bottom and the
  // cheapest option belongs first, whatever order the slots were filled in.
  return [...firstPerCarrier, ...extras].slice(0, limit).sort((a, b) => a.amount - b.amount);
}

/**
 * Buy the label for a rate the caller already chose.
 *
 * `carrier` is the display name from that rate. It's passed in rather than
 * derived, because the carrier name is on the rate, not on the purchased
 * transaction — and it has to be exact for tracking links to resolve.
 *
 * `opts` exists for ClickShip, which needs things Shippo does not:
 *  • `shipment` — Freightcom re-sends the whole shipment when booking, so the
 *    rate id alone cannot buy a label.
 *  • `reference` — the order number, used as Freightcom's `unique_id`, which is
 *    what makes a retry return the same shipment instead of buying twice.
 * Both are optional in the signature and required by clickshipBuy(), so the
 * Shippo call site stays a two-argument call and a missing one fails loudly
 * before any money moves rather than being papered over.
 */
export async function buyLabel(
  provider: 'shippo' | 'clickship',
  rateId: string,
  carrier?: string,
  opts?: { shipment?: Shipment; reference?: string },
): Promise<LabelResult> {
  if (provider === 'shippo') return shippoBuy(rateId, carrier);
  const label = await clickshipBuy(rateId, opts?.shipment, opts?.reference);
  return { ...label, carrier: carrier || label.carrier };
}

/**
 * What shipping costs when no live carrier rate is available — which is every
 * order today, since neither SHIPPO_API_KEY nor CLICKSHIP_API_KEY is set.
 *
 * Exported so customer-facing copy can quote it from here rather than typing
 * "$12" into a page that then goes stale. `shippingCopy.test.ts` fails if any
 * page names a flat rate that isn't this number.
 */
// The prices themselves live in `shippingRates.ts`, which has no imports, so the
// client-side cart can read them without pulling this whole module (and
// reportError, and createServiceClient) into the browser bundle. Re-exported
// here so server code keeps importing shipping prices from the shipping module.
// Imported, not just re-exported: validateShipping below uses FLAT_RATE_FALLBACK
// directly, and `export … from` alone would leave it undefined in this scope.
export { FLAT_RATE_FALLBACK };

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

/**
 * How long the ORDER may wait for its re-quote.
 *
 * 🔴 **This was 7000 while ClickShip's own budget is 14000, and that is why
 * orders were landing on the $25 flat rate.** Reported by Kyle 2026-09-17:
 * *"Still seeing quite a few orders coming through with the default $25
 * shipping charge, calculator is still not working properly all the time"*.
 *
 * The cart and the order ask the same question with different clocks. The cart
 * (`/api/shipping-rates`) allows 17s, so the customer is shown a real Purolator
 * or UPS rate and picks it. `validateShipping` then re-quotes to check that
 * claim — and cut ClickShip off at 7s, which is **below the ~12s ClickShip
 * needs when it polls three or four times, i.e. normally**. No rate matched the
 * customer's choice, so the order silently recorded `FLAT_RATE_FALLBACK`.
 *
 * 🔑 That is the same fault this file already records for the cart route, one
 * layer down: *"A single 6s cap for both cut ClickShip off while it was working
 * normally, every time."* It was fixed there on 2026-09-01 and this backstop
 * was never moved with it — so the symptom migrated from "no rates at
 * checkout" to "the wrong price on the order", which is harder to see because
 * the customer's screen looked right the whole time.
 *
 * ⚠️ **Derived, never a literal.** It must sit above the slowest provider cap
 * or it pre-empts the thing it is backing up. If that cap changes, this follows
 * — pinned by a test that reads both out of the source.
 */
const ORDER_QUOTE_BACKSTOP_MS =
  Math.max(...Object.values(PROVIDER_QUOTE_TIMEOUT_MS)) + 3000;

/**
 * How far the order's re-quote may have MOVED from the price the customer was
 * shown and still be accepted — the THIRD cause of the flat-$25 order, and the
 * one left after the 09-17 timeout and the 09-20 partial-rate-list fixes.
 *
 * 🔴 **The match was `< 0.01`, i.e. exact to the cent, and the cart and the
 * order are two SEPARATE calls to the carriers seconds apart.** Carriers
 * re-price continuously, so any movement at all meant nothing matched and the
 * order recorded `FLAT_RATE_FALLBACK`. From the live `error_log`
 * (`shipping.fallback`, 8 occurrences, 2026-09-20): the customer was shown
 * **UPS · Standard $11.53** and the re-quote answered **UPS · Standard
 * $13.07** — same carrier, same service, **$1.54** apart — so they were charged
 * **$25**, which is more than either real figure.
 *
 * 🔑 **$3.00 absolute, NOT a percentage, and the observed case is what decides
 * that.** 10% of $11.53 is $1.15 and would *not* have caught a $1.54 drift;
 * the rates this store quotes run $11–25, so a percentage band is at its
 * narrowest exactly where the drift is proportionally largest. The figure is
 * roughly twice the one drift anyone has measured — wide enough to absorb it,
 * and a bounded, knowable maximum the store can give away per order.
 *
 * 🔴 **It is only half the rule. The CARRIER AND SERVICE must match exactly**,
 * and a claim carrying no label is refused outright. Price alone within $3
 * would let a claim match a cheaper carrier the customer never picked, and the
 * label is what stops a $3 band becoming a $3 discount on anything quoted.
 * The anti-tamper property is unchanged where it matters: a browser claiming $1
 * for a $13.07 service is still nowhere near the band and still falls back.
 *
 * ⚠️ **The CUSTOMER'S price is what is charged, never the re-quote.** They were
 * shown a number and agreed to it; billing the carrier's newer figure is a
 * bait-and-switch for the sake of a dollar. So the store absorbs the movement,
 * which is the accepted trade — and `shipping.drift` records every time it
 * does, because it is right in the moment and wrong if it stops being rare.
 */
const SHIPPING_DRIFT_TOLERANCE = 3.0;

// Shipping cost is chosen by the customer from real carrier quotes (or the
// flat fallback), but the browser is the one telling the server what it
// picked — never trust that number as-is. Re-quote server-side and only
// accept the client's claimed amount if it matches an actual rate; anything
// that doesn't match (tampered or stale) silently falls back to the flat
// rate instead of failing the checkout outright.
export async function validateShipping(
  claimedAmount: number,
  claimedLabel: string | undefined,
  address: { street?: string; unit?: string; city?: string; province?: string; postal?: string; phone?: string },
  itemCount: number,
  /** The order's lines, so the parcel is weighed rather than guessed at. */
  items?: WeighedItem[],
  /**
   * The two strings threaded down from the route.
   *
   * ⚠️ An OBJECT, not two more positional arguments, and that is a safety
   * property rather than tidiness: both are optional strings, so
   * `validateShipping(…, quoteToken, orderNumber)` would typecheck perfectly
   * and fail in silence — the token would never verify (reported as a forged
   * signature) and every row would name a token where the order should be.
   * Named fields cannot be swapped.
   */
  opts?: {
  /**
   * 🔴 The order number, so a `shipping.*` row NAMES the order it belongs to.
   *
   * Kyle reports these by order number — "$25 showed up on two orders,
   * ORD-MUFTDZJ2 and ORD-MUFVN43Z" — and until now not one row carried one, so
   * the only join available was an approximate one on `last_seen` against the
   * order's timestamp. It is generated in `/api/orders` before `priceOrder`
   * runs, purely so it can be threaded down here.
   *
   * ⚠️ It goes in the DETAIL, never in the message. `record_error` fingerprints
   * on the message with digits collapsed, and an order number is base36 — the
   * letters survive, so every order would mint its own fingerprint, its own row
   * and (on an alerting scope) its own email. The dedup is the point.
   *
   * ⚠️ Consequence, and it has to be understood before this is relied on:
   * `error_log.detail` holds the LAST occurrence only. So a row with 8
   * occurrences names the most recent order, not all eight — the same trade
   * already recorded for `shipping.clickship.norates`. What it buys is that the
   * newest complaint is answerable at all, which is the one that gets reported.
   */
    orderNumber?: string;
    /**
     * The signed quote `/api/shipping-rates` issued for this address and this
     * parcel. When it verifies, the customer's price is accepted with NO
     * carrier call — see `quoteToken.ts` for why that deletes a whole class of
     * bug rather than fixing another instance of one.
     */
    quoteToken?: string;
  },
): Promise<{ amount: number; label?: string }> {
  const orderNumber = opts?.orderNumber;
  const fallback = { amount: FLAT_RATE_FALLBACK, label: undefined };
  // 🔴 The LAST silent way to be charged $25, and it is here for the same
  // reason the four below were found one at a time: every silent return of the
  // flat rate has eventually cost days of diagnosis, because from the database
  // it is indistinguishable from an address no carrier serves.
  //
  // The honest cart cannot reach it — it posts `selectedRate.amount` or
  // FLAT_RATE_FALLBACK — so today this is a crafted or malformed body. It is
  // recorded rather than guarded against: refusing the order would be the wrong
  // trade (the flat rate is the designed floor), and a *future* cart that stops
  // sending the field would otherwise reintroduce the whole class in silence.
  //
  // ⚠️ Its own MESSAGE, not just its own detail. `record_error` fingerprints on
  // the message, so sharing the wording below would merge "no amount was
  // claimed" into "the customer was shown $25 and agreed to it" — two different
  // faults under one count, which is the merge this scope exists to avoid.
  if (!(claimedAmount > 0)) {
    void reportError('shipping.flat',
      `no shipping amount was claimed, so the order was charged the flat $${FLAT_RATE_FALLBACK}`,
      { detail: { order: orderNumber || null, claimed: claimedAmount, itemCount }, alert: false });
    return fallback;
  }
  // 🔴 The customer was already shown the flat rate, so it is charged without a
  // re-quote — right, because re-quoting someone who agreed to $25 could only
  // bait-and-switch them.
  //
  // 🔑 But it was SILENT, and that is why the fourth cause of a $25 order was
  // invisible. Every instrumented path below is skipped here, so an order the
  // cart committed to the fallback *while a real quote was still in flight*
  // (see `quotePending` in `cart/page.tsx`) landed in the database looking
  // exactly like an address no carrier serves. Kyle could report "$25 showed up
  // on two orders" and `shipping.fallback` had nothing to show for either.
  //
  // ⚠️ `alert: false` and deliberately worded as a count, not a failure: an
  // address the carriers genuinely cannot price legitimately pays this, and
  // `record_error` dedupes by fingerprint, so this is one row with an
  // occurrence count rather than a mail per order. What it buys is the ability
  // to tell "the flat rate was charged" apart from "the flat rate was charged
  // because nothing matched" — two different faults that until now shared one
  // silence.
  if (Math.abs(claimedAmount - FLAT_RATE_FALLBACK) < 0.01) {
    void reportError('shipping.flat',
      `the order was placed at the flat $${FLAT_RATE_FALLBACK}, so no re-quote was made`,
      {
        detail: {
          order: orderNumber || null,
          to: `${String(address?.city || '')} ${String(address?.province || '')} ${String(address?.postal || '')}`.trim(),
          // A label here means the cart HAD rates and the customer picked one
          // that happened to cost the same as the fallback — unremarkable.
          // `null` means no rate was ever selected, which is the shape worth
          // counting: either the carriers could not price the address, or the
          // order was committed before the quote came back.
          claimedLabel: claimedLabel || null,
          itemCount,
        },
        alert: false,
      });
    return { amount: FLAT_RATE_FALLBACK, label: claimedLabel };
  }

  // Built once, here, because the signed quote is bound to the parcel and the
  // shipment below must be the SAME box — a token verified against one weight
  // and a carrier asked about another would be two quotes again, which is the
  // whole thing being removed.
  const parcel = defaultParcel(itemCount, items);

  // 🔴 THE SIGNED QUOTE. `/api/shipping-rates` already asked the carriers for
  // this address and this parcel and signed what it offered, so the answer is
  // checked rather than fetched a second time.
  //
  // 🔑 Three of the four causes of a silent $25 order were the cart's quote and
  // the order's re-quote disagreeing — a clock that cut ClickShip off, a
  // partial rate list, a $1.54 carrier re-price. All three are fixed, and all
  // three existed only because the question was asked twice. This is what stops
  // a fifth of the same shape.
  //
  // ⚠️ It can only ACCEPT. Every rejection falls through to the re-quote below,
  // so a fault here costs a carrier call and never a customer's $25 — the exact
  // outcome this whole area exists to stop charging by accident.
  const verdict = verifyQuote(opts?.quoteToken, address, parcel.weight, claimedAmount, claimedLabel);
  if (verdict.ok) return { amount: verdict.amount, label: verdict.label };
  // 'absent' is the ordinary state of an older cart or a deployment with no
  // key, and reporting it would put a permanent row at the top of a screen
  // headed "failures the store recovered from" — the trap the ClickShip label
  // row already taught. What is worth a row is a token that WAS issued and did
  // not hold, because that is the fix quietly not working.
  //
  // ⚠️ The reason is in the MESSAGE, deliberately. `record_error` fingerprints
  // on it, so each reason gets its own row and its own count — "the address was
  // edited after quoting" and "the signature did not verify" are different
  // problems and must not share a number.
  if (verdict.reason !== 'absent' && verdict.reason !== 'no-key') {
    void reportError('shipping.quote.token',
      `the signed quote was not honoured (${verdict.reason}), so the order re-quoted the carriers`,
      {
        detail: {
          order: orderNumber || null,
          reason: verdict.reason,
          claimed: claimedAmount,
          claimedLabel: claimedLabel || null,
          weightKg: parcel.weight,
        },
        alert: false,
      });
  }

  const on = providersEnabled();
  // 🔴 NO CARRIER IS CONFIGURED AT ALL, so EVERY order is charged the flat rate
  // — and until 2026-09-25 that happened in total silence.
  //
  // This is the worst of the flat-rate exits and the least likely to be
  // noticed: it is not one address failing, it is the whole store quoting
  // nothing, and the storefront looks completely healthy while it does. Both
  // keys vanish together on exactly the events this project has already had —
  // a fresh environment, an ownership move, an env var edited in Vercel.
  // `getRates()`'s own config rows cannot cover it, because with both providers
  // off this returns before `getRates` is ever called.
  //
  // ⚠️ It ALERTS, alone among the flat-rate rows, and the reasoning is the same
  // as `shipping.delivery.problem`: the others are a count of something
  // legitimate, and this one is the store having silently stopped asking.
  if (!on.shippo && !on.clickship) {
    void reportError('shipping.noproviders',
      `neither carrier is configured, so every order is charged the flat $${FLAT_RATE_FALLBACK}`,
      { detail: { order: orderNumber || null, shippo: on.shippo, clickship: on.clickship } });
    return fallback;
  }
  const postal = String(address?.postal || '').trim();
  const province = String(address?.province || '').trim();
  // Format-checked, not just present: a malformed code is rejected by both
  // carriers, and quoting it here would record a `shipping.shippo.norates` row
  // that reads as a misconfiguration rather than a bad address.
  //
  // ⚠️ Counted, not alerted. The orders route already refuses an incomplete
  // postal code and a province that contradicts it, so reaching here is a
  // genuinely unquotable address rather than a fault — but it still pays $25,
  // and every exit that charges the flat rate now says so.
  if (!province || !isCanadianPostal(postal)) {
    void reportError('shipping.unquotable',
      `the address cannot be quoted, so the order was charged the flat $${FLAT_RATE_FALLBACK}`,
      {
        detail: {
          order: orderNumber || null,
          province: province || null,
          postalOk: isCanadianPostal(postal),
        },
        alert: false,
      });
    return fallback;
  }

  const shipment: Shipment = {
    from: shipFrom(),
    to: {
      name: 'Customer',
      street1: String(address.street || '').slice(0, 100),
      // 🔴 The apartment/unit line. Both providers already carry `street2` —
      // Shippo as `street2`, ClickShip as `address_line_2` — so the only thing
      // ever missing was somebody collecting it. It must be on the QUOTE as
      // well as the booking: this integration has produced five rate-vs-book
      // asymmetries, and the fix for all of them was sending the same shipment
      // shape to both endpoints.
      // 🔴 30, not 80. Owner via Kyle, 2026-09-17: *"must be limited to 30
      // characters max, clickship doesn't allow any more and the label won't
      // print if someone puts more in there"*. So the ceiling is the CARRIER's,
      // not a layout choice — and the failure it prevents happens after the
      // money is taken, at the one moment the address can no longer be edited.
      // `addressUnit.test.ts` asserts this equals the form's `maxLength`, so
      // moving one without the other fails the build.
      street2: String(address.unit || '').slice(0, 30),
      city: String(address.city || '').slice(0, 60),
      province: province.slice(0, 10),
      postal: postal.slice(0, 12),
      country: 'CA',
      // The destination phone. Shippo and ClickShip have always been sent this
      // field and it was always empty, because nothing collected one.
      phone: String(address.phone || '').slice(0, 32),
    },
    parcel,
  };

  try {
    const rates = await withTimeout(getRates(shipment), ORDER_QUOTE_BACKSTOP_MS, [] as ShipRate[]);
    const priced = rates.filter(r => Math.abs(r.amount - claimedAmount) < 0.01);
    // Amount alone can't identify a service: Canada Post quoted Expedited and
    // Regular at exactly the same price, so taking the first match would record
    // the wrong one on the order and tell the customer the wrong delivery
    // estimate. The claimed label breaks the tie — it can only ever select
    // between rates that already matched on price, so it can't affect what's
    // charged.
    const match = priced.find(r => `${r.carrier} · ${r.service}` === claimedLabel) || priced[0];
    if (match) return { amount: match.amount, label: `${match.carrier} · ${match.service}` };

    // 🔴 The carrier re-priced between the cart and the till. See
    // SHIPPING_DRIFT_TOLERANCE — an exact-cent match turned a $1.54 movement on
    // a real UPS quote into a $25 charge, which is more than either figure.
    //
    // Gated on the claimed LABEL, never on price alone: only the carrier and
    // service the customer actually picked is considered, so the band cannot
    // pull in a different carrier that happens to sit within $3. A claim with
    // no label gets no second chance at all — half the guard is missing, and
    // the flat rate is the honest answer.
    //
    // ⚠️ Two providers can quote the SAME carrier and service — Shippo and
    // ClickShip both sell Canada Post — so this takes the closest rather than
    // the first. With a bare `find`, a duplicate listed ahead of the real match
    // could refuse a claim that another rate in the very same list supports.
    const sameServiceRate = (claimedLabel
      ? rates.filter(r => `${r.carrier} · ${r.service}` === claimedLabel)
      : []
    ).reduce<ShipRate | undefined>(
      (best, r) =>
        !best || Math.abs(r.amount - claimedAmount) < Math.abs(best.amount - claimedAmount) ? r : best,
      undefined);
    const drifted =
      sameServiceRate && Math.abs(sameServiceRate.amount - claimedAmount) <= SHIPPING_DRIFT_TOLERANCE
        ? sameServiceRate
        : undefined;
    if (drifted) {
      // Not an error — the order is correct and the customer pays what they
      // were quoted. What it records is the store absorbing the difference, so
      // this stops being invisible if it grows. `alert: false` for the same
      // reason as `shipping.services`: nothing is broken, and a log whose
      // loudest row is not a failure is one nobody reads.
      void reportError('shipping.drift',
        `the carrier re-priced between the cart and checkout; charged the customer the $${claimedAmount} they were shown`,
        {
          detail: {
            order: orderNumber || null,
            to: `${shipment.to.city} ${shipment.to.province} ${shipment.to.postal}`,
            service: claimedLabel,
            shown: claimedAmount,
            requoted: drifted.amount,
            // Signed on purpose: negative means the store absorbed it, positive
            // means the carrier came back cheaper. One of those costs money and
            // the other does not, and a bare magnitude cannot tell them apart.
            absorbed: Math.round((claimedAmount - drifted.amount) * 100) / 100,
            tolerance: SHIPPING_DRIFT_TOLERANCE,
          },
          alert: false,
        });
      // ⚠️ The CLAIMED amount, not `drifted.amount`. The label still comes from
      // the matched rate so the admin panel names a service the carrier really
      // quoted, and the two agree by construction — they matched on it.
      return { amount: claimedAmount, label: `${drifted.carrier} · ${drifted.service}` };
    }

    // 🔴 The order is about to be charged the flat rate, and until now that
    // happened in SILENCE. Kyle could see "quite a few orders coming through
    // with the default $25" and there was nothing in `error_log` to find,
    // because every step had behaved correctly on its own — the cart quoted,
    // the customer chose, the re-quote returned nothing, the fallback applied.
    //
    // Two outcomes share this line and they need opposite fixes, so the report
    // separates them: NO rates back at all (the carriers could not be asked —
    // a timeout, an outage, an address nobody serves) versus rates that came
    // back and none matched what the customer was shown (a stale cart, or a
    // quote that has moved since). Recording the claim and what was actually
    // quoted is what makes the next one diagnosable instead of anecdotal.
    void reportError('shipping.fallback',
      rates.length
        ? `re-quote returned ${rates.length} rate(s) but none matched the customer's choice, so the order was charged the flat $${FLAT_RATE_FALLBACK}`
        : `re-quote returned no rates, so the order was charged the flat $${FLAT_RATE_FALLBACK}`,
      {
        detail: {
          order: orderNumber || null,
          to: `${shipment.to.city} ${shipment.to.province} ${shipment.to.postal}`,
          claimed: claimedAmount, claimedLabel: claimedLabel || null,
          quoted: rates.map(r => `${r.carrier} · ${r.service} $${r.amount}`).slice(0, 12),
          weightKg: shipment.parcel.weight,
          // 🔑 The field that says WHICH fault this row is, and the reason the
          // drift band above could be tuned from evidence rather than guessed
          // at a second time. A number here means the customer's own service
          // was quoted and only its price moved — so `drift` says by how much,
          // and whether the band is simply too narrow. `null` means the service
          // was not quoted at all, which is a different problem entirely (the
          // carrier dropped out, or the two quotes weighed different baskets)
          // and widening the band would do nothing for it.
          sameService: sameServiceRate ? sameServiceRate.amount : null,
          drift: sameServiceRate
            ? Math.round((claimedAmount - sameServiceRate.amount) * 100) / 100
            : null,
          tolerance: SHIPPING_DRIFT_TOLERANCE,
          // The cart and the order are two quotes for what should be one
          // basket. If these ever disagree with what the cart weighed, that is
          // the cause underneath rather than carrier pricing.
          itemCount,
        },
        alert: false,
      });
  } catch (e) {
    void reportError('shipping.fallback', 'the re-quote threw, so the order was charged the flat rate', {
      detail: { order: orderNumber || null, to: `${shipment.to.province} ${shipment.to.postal}`, error: e instanceof Error ? e.message : String(e) },
      alert: false,
    });
  }
  return fallback;
}

// ── Diagnostics ────────────────────────────────────────────────────────────
//
// Turning Shippo on has several independent failure points that all present
// identically to the customer — flat $12 shipping — so working out which one is
// wrong by trial and error is slow. This answers it in one call.

export interface ShippingDiagnosis {
  keyPresent: boolean;
  /** 'live' | 'test' | 'none'. A test key returns fake carriers that look real. */
  keyKind: 'live' | 'test' | 'none';
  storeCurrency: string;
  /** SHIP_FROM_* fields that are empty; Shippo rejects the shipment if any are. */
  missingFrom: string[];
  /** The origin actually being sent, so a wrong city/postal pairing is visible. */
  from: { name: string; street1: string; city: string; province: string; postal: string; country: string; phone: string };
  /**
   * What Shippo says is connected, asked directly rather than inferred from an
   * empty rate list. An account that exists but is `active: false` quotes
   * nothing, and looks identical to having no account at all.
   */
  carrierAccounts: {
    checked: boolean;
    total: number;
    active: number;
    /**
     * One entry per carrier, **grouped**, e.g. ["canada_post (active)",
     * "ups (1 of 5 active)"]. Grouped rather than one row per account because
     * Shippo returns an account per carrier *contract*, so a raw list shows
     * `ups` five times with different states. Reading that list top-to-bottom
     * and stopping at the first `ups (inactive)` gives the wrong answer.
     */
    list: string[];
    error: string | null;
  };
  /**
   * SHIP_CARRIERS, which decides what the customer is actually offered.
   *
   * Absent from this report until 2026-08-14, and its absence is what let the
   * check say "live rates are working" while checkout offered UPS — a carrier
   * whose labels this account cannot buy. Everything else here describes what
   * Shippo returns; this is the only field that describes what we then do with
   * it.
   */
  allowlist: {
    /** Which variable is in force: SHIPPO_CARRIERS if set, otherwise SHIP_CARRIERS. */
    source: string;
    /** The raw env value, so a typo is visible as typed. */
    raw: string;
    entries: string[];
  };
  /** The box being declared. See describeParcel — an oversized one bills as a
   *  heavy one, and until 2026-09-16 no screen said what size we sent. */
  parcel: ParcelReport;
  test: {
    attempted: boolean;
    httpStatus: number | null;
    rateCount: number;
    /** Carriers Shippo offered, e.g. ["Canada Post", "UPS"]. */
    carriers: string[];
    /** Of those, the ones that survive SHIP_CARRIERS — what a customer sees. */
    offered: string[];
    /** Quoted by Shippo but filtered out before checkout. */
    blocked: string[];
    /** Currencies quoted — anything other than storeCurrency gets dropped. */
    currencies: string[];
    /** Shippo's own explanation when it returns no rates. */
    messages: string[];
    error: string | null;
    /**
     * Rates work, but the setup is unsafe — kept separate from `error` so the
     * report can say "working, and here is the problem" rather than having to
     * choose between the two. A misconfiguration that still returns rates is
     * the dangerous case: nothing looks broken until a label purchase fails.
     */
    warning: string | null;
  };
}

/**
 * Check the Shippo setup and make one real rate request.
 *
 * Uses shippoShipmentBody(), the same request the storefront sends, so this can't
 * report success while checkout fails.
 */
export async function diagnoseShipping(): Promise<ShippingDiagnosis> {
  const key = process.env.SHIPPO_API_KEY || '';
  const a = shipFrom();

  const diagnosis: ShippingDiagnosis = {
    keyPresent: !!key,
    keyKind: shippoKeyKind(),
    storeCurrency: STORE_CURRENCY,
    missingFrom: missingShipFrom(),
    from: {
      name: a.name, street1: a.street1, city: a.city, province: a.province,
      postal: a.postal, country: a.country, phone: a.phone || '',
    },
    carrierAccounts: { checked: false, total: 0, active: 0, list: [], error: null },
    allowlist: carrierAllowlistFor('shippo'),
    parcel: describeParcel(1),
    test: {
      attempted: false, httpStatus: null, rateCount: 0, carriers: [],
      offered: [], blocked: [], currencies: [], messages: [], error: null, warning: null,
    },
  };

  // Ask Shippo what's connected before quoting anything. A live key on its own
  // connects no carriers, which is the most common reason for an empty rate list
  // — and the rate call alone can't distinguish that from a rejected address.
  // This needs only the key, so it runs even when the origin is incomplete.
  if (key) {
    try {
      const res = await fetch(`${SHIPPO_BASE}/carrier_accounts/?results=100`, { headers: shippoHeaders() });
      const d = await res.json().catch(() => ({} as Record<string, unknown>));
      if (!res.ok) {
        diagnosis.carrierAccounts.error = res.status === 401
          ? 'Shippo rejected the API key (401).'
          : `Shippo returned HTTP ${res.status} for carrier accounts.`;
      } else {
        const rows = Array.isArray(d.results) ? d.results as Record<string, unknown>[] : [];
        diagnosis.carrierAccounts.checked = true;
        diagnosis.carrierAccounts.total = rows.length;
        diagnosis.carrierAccounts.active = rows.filter(r => r.active === true).length;
        // Group by carrier. Shippo returns one account per carrier *contract*,
        // so a real account has `ups` five times — four inactive, one active.
        // Listed flat, that reads as "UPS is inactive" while UPS is quoting,
        // which is exactly the contradiction this line used to produce.
        const byCarrier = new Map<string, { total: number; active: number }>();
        for (const r of rows) {
          const name = String(r.carrier || 'unknown');
          const g = byCarrier.get(name) || { total: 0, active: 0 };
          g.total++;
          if (r.active === true) g.active++;
          byCarrier.set(name, g);
        }
        diagnosis.carrierAccounts.list = [...byCarrier.entries()]
          // Active first: the carriers that actually quote are the ones being
          // looked for, and on this account they're outnumbered 9 to 1.
          .sort((a, b) => (b[1].active > 0 ? 1 : 0) - (a[1].active > 0 ? 1 : 0) || a[0].localeCompare(b[0]))
          .map(([name, g]) => g.total === 1
            ? `${name} (${g.active ? 'active' : 'inactive'})`
            : `${name} (${g.active} of ${g.total} active)`);
      }
    } catch (e) {
      diagnosis.carrierAccounts.error = `Could not reach Shippo: ${e instanceof Error ? e.message : 'unknown error'}`;
    }
  }

  // No point calling Shippo if it would certainly be rejected.
  if (!key || diagnosis.missingFrom.length) return diagnosis;

  // A real BC destination, one item — representative of an ordinary order.
  const shipment: Shipment = {
    from: a,
    to: { name: 'Test Recipient', street1: '1055 W Georgia St', city: 'Vancouver', province: 'BC', postal: 'V6E 3P3', country: 'CA' },
    parcel: defaultParcel(1),
  };

  try {
    diagnosis.test.attempted = true;
    const res = await fetch(`${SHIPPO_BASE}/shipments/`, {
      method: 'POST', headers: shippoHeaders(),
      body: JSON.stringify(shippoShipmentBody(shipment)),
    });
    diagnosis.test.httpStatus = res.status;
    const d = await res.json().catch(() => ({} as Record<string, unknown>));

    if (Array.isArray(d.messages)) {
      diagnosis.test.messages = (d.messages as { text?: string; source?: string }[])
        .map(m => [m.source, m.text].filter(Boolean).join(': ')).filter(Boolean);
    }

    if (!res.ok) {
      diagnosis.test.error = res.status === 401
        ? 'Shippo rejected the API key (401). Check SHIPPO_API_KEY.'
        : `Shippo returned HTTP ${res.status}. ${JSON.stringify(d).slice(0, 300)}`;
      return diagnosis;
    }

    const rates = Array.isArray(d.rates) ? d.rates as Record<string, unknown>[] : [];
    diagnosis.test.rateCount = rates.length;
    diagnosis.test.carriers = [...new Set(rates.map(r => String(r.provider || '')).filter(Boolean))];
    diagnosis.test.currencies = [...new Set(rates.map(r => String(r.currency || '').toUpperCase()).filter(Boolean))];

    // Run the quoted carriers through the same filter getRates() applies, so
    // this reports what the CUSTOMER is offered rather than what Shippo said.
    // Reporting only the latter is how the check passed while checkout was
    // offering an unbuyable carrier.
    const allow = diagnosis.allowlist.entries;
    diagnosis.test.offered = diagnosis.test.carriers.filter(c => carrierAllowed(c, allow));
    diagnosis.test.blocked = diagnosis.test.carriers.filter(c => !carrierAllowed(c, allow));

    if (!rates.length) {
      // Prefer the carrier-account fact over the generic guess: if Shippo told us
      // there are none (or none active), that IS the answer, not a hypothesis.
      const ca = diagnosis.carrierAccounts;
      diagnosis.test.error =
        ca.checked && ca.total === 0
          ? 'No rates, because this Shippo account has no carriers connected at all. Add one in Shippo → Carriers; a live API key on its own connects nothing.'
        : ca.checked && ca.active === 0
          ? `No rates, because none of the ${ca.total} connected carrier account(s) is active: ${ca.list.join(', ')}. Enable one in Shippo → Carriers.`
        : diagnosis.test.messages.length
          ? 'Shippo accepted the request but returned no rates. See the messages below.'
          : 'Shippo accepted the request but returned no rates, and gave no reason. Carriers are connected, so the likely cause is that none of them serves this origin/destination pair, or the parcel exceeds their limits.';
    } else if (diagnosis.keyKind === 'test') {
      // Rates came back, but on a test token they're simulated — and the
      // checkout path discards them. Saying "rates are working" here while the
      // customer silently gets the flat rate is the exact disagreement this
      // diagnostic exists to prevent.
      diagnosis.test.error =
        `Shippo returned ${diagnosis.test.rateCount} rate(s), but SHIPPO_API_KEY is a ` +
        `TEST token so these amounts are simulated, not real postage. Checkout ` +
        `discards them and charges the flat rate, and buying a label is refused ` +
        `outright. Switch to a live token (Shippo → Settings → API), set it in ` +
        `Vercel, and redeploy. Note carrier accounts are per-mode: Canada Post ` +
        `connected in test mode does not carry over to live.`;
    } else if (!diagnosis.test.currencies.includes(STORE_CURRENCY)) {
      diagnosis.test.error = `Shippo quoted in ${diagnosis.test.currencies.join(', ')} but the store charges ${STORE_CURRENCY}, so every rate is discarded. The Shippo account needs to be set up in ${STORE_CURRENCY}.`;
    }

    // A warning, not an error: the rates are real and checkout works. What's
    // wrong is which carriers reach the customer. Separate branch rather than
    // an `else if` — an empty allow-list is worth saying even alongside another
    // problem, and it is the one that silently takes money for a label that
    // can't be bought.
    if (countryNeedsFixing(process.env.SHIP_FROM_COUNTRY || '')) {
      diagnosis.test.warning =
        `SHIP_FROM_COUNTRY is set to "${(process.env.SHIP_FROM_COUNTRY || '').trim()}" instead of a ` +
        `two-letter code. Shippo tolerates it, which is why rates still work — Freightcom does not, ` +
        `and refuses every ClickShip booking as an international shipment. Set it to ` +
        `"${normalizeCountry(process.env.SHIP_FROM_COUNTRY || '')}" and redeploy.`;
    }
    if (rates.length && !diagnosis.allowlist.entries.length && diagnosis.keyKind === 'live') {
      diagnosis.test.warning =
        `${diagnosis.allowlist.source} is not set, so all ${diagnosis.test.carriers.length} quoted ` +
        `carrier(s) are offered at checkout: ${diagnosis.test.carriers.join(', ')}. ` +
        `Quoting and label-buying are separate permissions in Shippo — a carrier ` +
        `can quote a price the customer pays and then refuse the label ` +
        `("the UPS account is not yet registered"), leaving the order stuck with ` +
        `the money taken. Set SHIPPO_CARRIERS to the carriers you have actually ` +
        `bought a label from, then redeploy.`;
    }
  } catch (e) {
    diagnosis.test.error = `Could not reach Shippo: ${e instanceof Error ? e.message : 'unknown error'}`;
  }

  return diagnosis;
}
