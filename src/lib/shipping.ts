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

// A sensible default box for tablet/powder orders; scales weight a little by
// item count. Tune later or make it per-product.
export function defaultParcel(itemCount = 1): Parcel {
  return {
    length: Number(process.env.SHIP_PARCEL_L || 20),
    width: Number(process.env.SHIP_PARCEL_W || 15),
    height: Number(process.env.SHIP_PARCEL_H || 8),
    distanceUnit: 'cm',
    weight: Math.min(2, 0.2 + itemCount * 0.05),
    massUnit: 'kg',
  };
}

export function providersEnabled() {
  return { shippo: !!process.env.SHIPPO_API_KEY, clickship: !!process.env.CLICKSHIP_API_KEY };
}

// ── Shippo ───────────────────────────────────────────────────────────────────
const SHIPPO_BASE = 'https://api.goshippo.com';
function shippoHeaders() {
  return { Authorization: `ShippoToken ${process.env.SHIPPO_API_KEY}`, 'Content-Type': 'application/json' };
}
function toShippoAddr(a: ShipAddress) {
  return {
    name: a.name, street1: a.street1, street2: a.street2 || '',
    city: a.city, state: a.province, zip: a.postal, country: a.country,
    phone: a.phone || '', email: a.email || '',
  };
}
async function shippoRates(s: Shipment): Promise<ShipRate[]> {
  const res = await fetch(`${SHIPPO_BASE}/shipments/`, {
    method: 'POST', headers: shippoHeaders(),
    body: JSON.stringify({
      address_from: toShippoAddr(s.from),
      address_to: toShippoAddr(s.to),
      parcels: [{
        length: String(s.parcel.length), width: String(s.parcel.width), height: String(s.parcel.height),
        distance_unit: s.parcel.distanceUnit, weight: String(s.parcel.weight), mass_unit: s.parcel.massUnit,
      }],
      async: false,
    }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(d.rates)) return [];
  return d.rates.map((r: Record<string, unknown>) => ({
    provider: 'shippo' as const,
    id: String(r.object_id),
    carrier: String(r.provider || ''),
    service: String((r.servicelevel as { name?: string })?.name || ''),
    amount: Number(r.amount),
    currency: String(r.currency || 'CAD'),
    days: (r.estimated_days as number) ?? null,
  }));
}
async function shippoBuy(rateId: string): Promise<LabelResult> {
  const res = await fetch(`${SHIPPO_BASE}/transactions/`, {
    method: 'POST', headers: shippoHeaders(),
    body: JSON.stringify({ rate: rateId, label_file_type: 'PDF', async: false }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.status !== 'SUCCESS') {
    throw new Error((d.messages?.[0]?.text as string) || 'Shippo could not buy that label.');
  }
  return { provider: 'shippo', tracking: String(d.tracking_number || ''), carrier: String(d.tracking_url_provider || ''), labelUrl: d.label_url };
}

// ── ClickShip (Freightcom API) ───────────────────────────────────────────────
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
    const reqId = sd.request_id || sd.id; // CLICKSHIP: verify field name
    if (!reqId) return [];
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
    return [];
  } catch { return []; }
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
  return results.flat().sort((a, b) => a.amount - b.amount);
}

export async function buyLabel(provider: 'shippo' | 'clickship', rateId: string): Promise<LabelResult> {
  if (provider === 'shippo') return shippoBuy(rateId);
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
  address: { street?: string; city?: string; province?: string; postal?: string },
  itemCount: number,
): Promise<{ amount: number; label?: string }> {
  const fallback = { amount: FLAT_RATE_FALLBACK, label: undefined };
  if (!(claimedAmount > 0)) return fallback;
  if (Math.abs(claimedAmount - FLAT_RATE_FALLBACK) < 0.01) return { amount: FLAT_RATE_FALLBACK, label: claimedLabel };

  const on = providersEnabled();
  if (!on.shippo && !on.clickship) return fallback;
  const postal = String(address?.postal || '').trim();
  const province = String(address?.province || '').trim();
  if (!postal || !province) return fallback;

  const shipment: Shipment = {
    from: shipFrom(),
    to: {
      name: 'Customer',
      street1: String(address.street || '').slice(0, 100),
      city: String(address.city || '').slice(0, 60),
      province: province.slice(0, 10),
      postal: postal.slice(0, 12),
      country: 'CA',
    },
    parcel: defaultParcel(itemCount),
  };

  try {
    const rates = await withTimeout(getRates(shipment), 7000, [] as ShipRate[]);
    const match = rates.find(r => Math.abs(r.amount - claimedAmount) < 0.01);
    if (match) return { amount: match.amount, label: `${match.carrier} · ${match.service}` };
  } catch {}
  return fallback;
}
