import { reportError } from './report';
import { isCanadianPostal } from './postal';
// ── Shipping labels: Shippo + ClickShip ──────────────────────────────────────
// One place that talks to the shipping services. Both are OFF until their API
// keys are set as environment variables, so this never affects a live store
// until you turn it on:
//   SHIPPO_API_KEY       – from Shippo → Settings → API
//   CLICKSHIP_API_KEY    – from ClickShip (their API/Developer settings)
//   CLICKSHIP_API_BASE   – (optional) override the ClickShip API base URL
//   SHIP_FROM_*          – where your parcels ship from (see shipFrom())
//
// Shippo's API is public and well documented, so that half is built to spec.
// ClickShip runs on the Freightcom API, which is less open — the request shape
// below is a best-effort against Freightcom's documented format and may need
// small field-name tweaks once you have ClickShip's own API docs + key. Every
// spot that needs confirming is marked  // CLICKSHIP: verify.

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
export function shipFrom(): ShipAddress {
  return {
    name: process.env.SHIP_FROM_NAME || '7OHYEA',
    street1: process.env.SHIP_FROM_STREET || '',
    city: process.env.SHIP_FROM_CITY || 'Vancouver',
    province: process.env.SHIP_FROM_PROVINCE || 'BC',
    postal: process.env.SHIP_FROM_POSTAL || '',
    country: process.env.SHIP_FROM_COUNTRY || 'CA',
    phone: process.env.SHIP_FROM_PHONE || '',
    email: process.env.SHIP_FROM_EMAIL || process.env.ADMIN_EMAIL || '',
  };
}

// A sensible default box for tablet/powder orders; scales weight by item count.
//
// The estimate matters in one direction only: under-declaring weight gets you a
// quote the carrier won't honour, and you eat the difference at the counter. The
// old cap of 2 kg silently flattened every large order (100 tablets estimated to
// 5.2 kg, quoted as 2 kg), so the ceiling is now the carrier's practical limit
// rather than a number small enough to be wrong on a real order.
// Override any of these per-store; set SHIP_PARCEL_MAX_KG if you use a courier
// with a lower cap.
export function defaultParcel(itemCount = 1): Parcel {
  const perItem = Number(process.env.SHIP_PARCEL_PER_ITEM_KG || 0.05);
  const base    = Number(process.env.SHIP_PARCEL_BASE_KG || 0.2);
  const maxKg   = Number(process.env.SHIP_PARCEL_MAX_KG || 30);
  return {
    length: Number(process.env.SHIP_PARCEL_L || 20),
    width: Number(process.env.SHIP_PARCEL_W || 15),
    height: Number(process.env.SHIP_PARCEL_H || 8),
    distanceUnit: 'cm',
    // Rounded to whole grams. Unrounded this is binary floating point: with the
    // default 0.2 base and 0.05 per item, two items give 0.30000000000000004 and
    // three give 0.35000000000000003. shippoShipmentBody() does String(weight),
    // so all 17 digits went to the carriers, and both Canada Post and UPS reject
    // a weight like that — the shipment came back with zero rates and the
    // customer silently got the flat $12. One item (0.25) and four (0.4) happen
    // to land on exact binaries, which is why it looked like an intermittent
    // fault rather than an arithmetic one.
    weight: Math.round(Math.min(maxKg, base + itemCount * perItem) * 1000) / 1000,
    massUnit: 'kg',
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

export function providersEnabled() {
  return { shippo: !!process.env.SHIPPO_API_KEY, clickship: !!process.env.CLICKSHIP_API_KEY };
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
  return (process.env.SHIP_CARRIERS || '')
    .split(',')
    .map(c => c.trim().toLowerCase())
    .filter(Boolean);
}

/** Case- and spacing-insensitive, so "canada post" matches "Canada Post". */
function carrierAllowed(carrier: string, allow: string[]): boolean {
  if (!allow.length) return true;
  const norm = carrier.trim().toLowerCase().replace(/[\s_-]+/g, '');
  return allow.some(a => a.replace(/[\s_-]+/g, '') === norm);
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
function toShippoAddr(a: ShipAddress) {
  return {
    name: a.name, street1: a.street1, street2: a.street2 || '',
    city: a.city, state: a.province, zip: a.postal, country: a.country,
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
    const failed = (d.messages as { text?: string; source?: string }[])
      .filter(m => m.source && !quoted.has(key(m.source)))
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
  const res = await fetch(`${SHIPPO_BASE}/transactions/`, {
    method: 'POST', headers: shippoHeaders(),
    body: JSON.stringify({ rate: rateId, label_file_type: 'PDF', async: false }),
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
 */
export async function refundLabel(provider: string, txn: string): Promise<RefundResult> {
  if (provider !== 'shippo') {
    // ClickShip's refund endpoint is unconfirmed (see the CLICKSHIP notes), and
    // guessing at it would report success while the postage stays paid.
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
// ⚠️ SET CLICKSHIP_API_BASE — do not rely on this default.
// The test environment ClickShip issues is
//   https://customer-external-api.ssd-test.freightcom.com
// which differs from this default by more than the hostname's `ssd-test` part:
// note the `customer-` prefix. Production is therefore most likely
// `https://customer-external-api.freightcom.com`, but that is an inference from
// one sample, not something confirmed against the docs — which is why the default
// is left alone rather than quietly changed to a guess. Set the variable
// explicitly for both environments and nothing depends on this line.
function clickshipBase() { return process.env.CLICKSHIP_API_BASE || 'https://external-api.freightcom.com'; }
function clickshipHeaders() {
  return { Authorization: process.env.CLICKSHIP_API_KEY || '', 'Content-Type': 'application/json' };
}
// CLICKSHIP: verify — this payload shape follows Freightcom's documented rate
// request; confirm field names against the docs ClickShip sends with your key.
function clickshipShipment(s: Shipment) {
  return {
    services: [],
    origin: {
      name: s.from.name, address: { city: s.from.city, region: s.from.province, country: s.from.country, postal_code: s.from.postal, address_line_1: s.from.street1 },
      phone_number: s.from.phone,
    },
    destination: {
      name: s.to.name, address: { city: s.to.city, region: s.to.province, country: s.to.country, postal_code: s.to.postal, address_line_1: s.to.street1 },
      phone_number: s.to.phone,
    },
    packaging_type: 'package',
    packages: [{
      measurements: {
        weight: { unit: s.parcel.massUnit, value: s.parcel.weight },
        cuboid: { unit: s.parcel.distanceUnit, l: s.parcel.length, w: s.parcel.width, h: s.parcel.height },
      },
    }],
  };
}
async function clickshipRates(s: Shipment): Promise<ShipRate[]> {
  try {
    // Freightcom rating is asynchronous: submit a request, then poll for results.
    const submit = await fetch(`${clickshipBase()}/rate`, {
      method: 'POST', headers: clickshipHeaders(), body: JSON.stringify(clickshipShipment(s)),
    });
    const sd = await submit.json().catch(() => ({}));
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
    const reqId = sd.request_id || sd.id; // CLICKSHIP: verify field name
    if (!reqId) {
      void reportError('shipping.clickship.shape',
        'rate request accepted but no request id found — check the field name against the docs', {
        detail: { keys: Object.keys(sd || {}).slice(0, 20), body: JSON.stringify(sd).slice(0, 500) },
      });
      return [];
    }
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const poll = await fetch(`${clickshipBase()}/rate/${reqId}`, { headers: clickshipHeaders() });
      const pd = await poll.json().catch(() => ({}));
      const rates = pd.rates || pd.data?.rates;
      const done = pd.status?.done === true || pd.complete === true || Array.isArray(rates);
      if (done && Array.isArray(rates)) {
        return rates.map((r: Record<string, unknown>) => ({
          provider: 'clickship' as const,
          id: `${reqId}:${r.service_id || r.id}`, // CLICKSHIP: verify — buy uses this
          carrier: String(r.carrier_name || r.carrier || ''),
          service: String(r.service_name || r.service || ''),
          amount: Number((r.total as { value?: number })?.value ?? r.total ?? 0),
          currency: String((r.total as { currency?: string })?.currency || 'CAD'),
          days: (r.transit_time_days as number) ?? null,
        }));
      }
      if (done) return [];
    }
    // Eight polls at 1.5s is 12s. Timing out is worth a row of its own: it means
    // the submit was accepted, so auth and the payload are probably right, and
    // the problem is either a slow carrier or a completion signal we are not
    // reading correctly.
    void reportError('shipping.clickship.timeout',
      'rate request never completed within 12s', { detail: { reqId: String(reqId) } });
    return [];
  } catch (e) {
    void reportError('shipping.clickship.rates', e, { detail: { base: clickshipBase() } });
    return [];
  }
}
async function clickshipBuy(rateId: string): Promise<LabelResult> {
  // CLICKSHIP: verify — the "create shipment from a chosen rate" call. Left as a
  // clear stub until we have ClickShip's docs; the framework around it is ready.
  throw new Error('ClickShip label purchase needs the exact API details from ClickShip — send me your key and their API docs and I\'ll finish this.');
  void rateId;
}

// ── Unified entry points ─────────────────────────────────────────────────────
export async function getRates(s: Shipment): Promise<ShipRate[]> {
  const on = providersEnabled();
  const jobs: Promise<ShipRate[]>[] = [];
  if (on.shippo) jobs.push(shippoRates(s).catch(() => []));
  if (on.clickship) jobs.push(clickshipRates(s).catch(() => []));
  const results = await Promise.all(jobs);
  const all = results.flat();

  // Never offer a carrier we can't actually ship with. A quote the customer
  // pays for and we then can't buy a label against is worse than one fewer
  // option: the money is taken, the order can't move, and the only ways out are
  // eating the difference on another carrier or refunding.
  const allow = allowedCarriers();
  const rates = all.filter(r => carrierAllowed(r.carrier, allow));

  // Filtering everything away leaves the flat rate, which looks identical to
  // Shippo being switched off. Same reasoning as the currency filter above.
  if (all.length > 0 && rates.length === 0) {
    void reportError(
      'shipping.carriers',
      // Echoes the raw env value, not the normalised one. Someone reading this
      // is looking for their own typo, and showing them a lowercased version of
      // what they typed makes it harder to spot, not easier.
      `SHIP_CARRIERS excluded every quoted carrier: got ${[...new Set(all.map(r => r.carrier))].join(', ')}, allow-list is "${process.env.SHIP_CARRIERS || ''}"`,
      { detail: { quoted: [...new Set(all.map(r => r.carrier))], allow }, alert: false },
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

  return kept.sort((a, b) => a.amount - b.amount).slice(0, limit);
}

// `carrier` is the display name from the rate the caller picked. It's passed in
// rather than derived, because the carrier name is on the rate, not on the
// purchased transaction — and it has to be exact for tracking links to resolve.
export async function buyLabel(
  provider: 'shippo' | 'clickship', rateId: string, carrier?: string,
): Promise<LabelResult> {
  if (provider === 'shippo') return shippoBuy(rateId, carrier);
  return clickshipBuy(rateId);
}

const FLAT_RATE_FALLBACK = 12;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

// Shipping cost is chosen by the customer from real carrier quotes (or the
// flat fallback), but the browser is the one telling the server what it
// picked — never trust that number as-is. Re-quote server-side and only
// accept the client's claimed amount if it matches an actual rate; anything
// that doesn't match (tampered or stale) silently falls back to the flat
// rate instead of failing the checkout outright.
export async function validateShipping(
  claimedAmount: number,
  claimedLabel: string | undefined,
  address: { street?: string; city?: string; province?: string; postal?: string; phone?: string },
  itemCount: number,
): Promise<{ amount: number; label?: string }> {
  const fallback = { amount: FLAT_RATE_FALLBACK, label: undefined };
  if (!(claimedAmount > 0)) return fallback;
  if (Math.abs(claimedAmount - FLAT_RATE_FALLBACK) < 0.01) return { amount: FLAT_RATE_FALLBACK, label: claimedLabel };

  const on = providersEnabled();
  if (!on.shippo && !on.clickship) return fallback;
  const postal = String(address?.postal || '').trim();
  const province = String(address?.province || '').trim();
  // Format-checked, not just present: a malformed code is rejected by both
  // carriers, and quoting it here would record a `shipping.shippo.norates` row
  // that reads as a misconfiguration rather than a bad address.
  if (!province || !isCanadianPostal(postal)) return fallback;

  const shipment: Shipment = {
    from: shipFrom(),
    to: {
      name: 'Customer',
      street1: String(address.street || '').slice(0, 100),
      city: String(address.city || '').slice(0, 60),
      province: province.slice(0, 10),
      postal: postal.slice(0, 12),
      country: 'CA',
      // The destination phone. Shippo and ClickShip have always been sent this
      // field and it was always empty, because nothing collected one.
      phone: String(address.phone || '').slice(0, 32),
    },
    parcel: defaultParcel(itemCount),
  };

  try {
    const rates = await withTimeout(getRates(shipment), 7000, [] as ShipRate[]);
    const priced = rates.filter(r => Math.abs(r.amount - claimedAmount) < 0.01);
    // Amount alone can't identify a service: Canada Post quoted Expedited and
    // Regular at exactly the same price, so taking the first match would record
    // the wrong one on the order and tell the customer the wrong delivery
    // estimate. The claimed label breaks the tie — it can only ever select
    // between rates that already matched on price, so it can't affect what's
    // charged.
    const match = priced.find(r => `${r.carrier} · ${r.service}` === claimedLabel) || priced[0];
    if (match) return { amount: match.amount, label: `${match.carrier} · ${match.service}` };
  } catch {}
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
    /** The raw env value, so a typo is visible as typed. */
    raw: string;
    entries: string[];
  };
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
    allowlist: { raw: process.env.SHIP_CARRIERS || '', entries: allowedCarriers() },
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
    if (rates.length && !diagnosis.allowlist.entries.length && diagnosis.keyKind === 'live') {
      diagnosis.test.warning =
        `SHIP_CARRIERS is not set, so all ${diagnosis.test.carriers.length} quoted ` +
        `carrier(s) are offered at checkout: ${diagnosis.test.carriers.join(', ')}. ` +
        `Quoting and label-buying are separate permissions in Shippo — a carrier ` +
        `can quote a price the customer pays and then refuse the label ` +
        `("the UPS account is not yet registered"), leaving the order stuck with ` +
        `the money taken. Set SHIP_CARRIERS to the carriers you have actually ` +
        `bought a label from, then redeploy.`;
    }
  } catch (e) {
    diagnosis.test.error = `Could not reach Shippo: ${e instanceof Error ? e.message : 'unknown error'}`;
  }

  return diagnosis;
}
