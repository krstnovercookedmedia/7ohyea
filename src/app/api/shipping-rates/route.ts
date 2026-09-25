import { NextRequest, NextResponse } from 'next/server';
import { getRates, shipFrom, defaultParcel, providersEnabled, bestRateChoices, type Shipment, type ShipRate } from '@/lib/shipping';
import type { WeighedItem } from '@/lib/parcelWeight';
import { getProducts } from '@/lib/productsServer';
import type { Product } from '@/lib/products';
import { isCanadianPostal } from '@/lib/postal';
import { signQuote } from '@/lib/quoteToken';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { shippingRatesSchema } from '@/lib/schemas';

// The platform default is 10s, which is UNDER this route's own backstop — so a
// slow quote was killed by the platform before the route could answer with
// whatever it had. ClickShip polls rather than replying synchronously, which is
// what pushed a normal quote close to that ceiling in the first place.
export const maxDuration = 25;

// Never let a slow/hung carrier API stall checkout — race against a timeout
// and fall back to an empty result (the cart page then uses the flat rate).
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

// Public (no admin auth) — this only returns shipping quotes, never touches
// pricing, orders, or anything sensitive. Safe for the checkout page to call
// directly. Returns { rates: [] } whenever nothing can be quoted (no keys set,
// incomplete address, or a provider error/timeout) so the cart page's flat
// $12 fallback always keeps working.
export async function POST(req: NextRequest) {
  // Throttled before anything else. This is the only public endpoint that costs
  // money per call — each quote hits a live carrier account through Shippo — so
  // it is the one worth spending a rate-limit check on even when the request
  // turns out to be a no-op.
  const limited = await enforce(req, LIMITS.shipping);
  if (limited) return limited;

  const on = providersEnabled();
  if (!on.shippo && !on.clickship) {
    return NextResponse.json({ rates: [] });
  }

  // safeParse rather than parseBody: this endpoint must never 400. The cart
  // reads an empty rate list as "fall back to the flat rate", so a malformed
  // body degrades to the same safe outcome as an unquotable address. Returning
  // a 400 would surface an error to a shopper mid-checkout about a field they
  // cannot see.
  const parsed = shippingRatesSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ rates: [] });
  const body = parsed.data;
  const addr = body.address || {};
  const postal = String(addr.postal || '').trim();
  const province = String(addr.province || '').trim();
  // Not enough address yet to quote. The postal FORMAT is checked here too, not
  // just in the browser: a half-typed code reaches the carriers, gets rejected by
  // both, and records a `shipping.shippo.norates` row that reads like a
  // misconfiguration. Cheaper and quieter to refuse it before the API call.
  if (!province || !isCanadianPostal(postal)) {
    return NextResponse.json({ rates: [] });
  }

  const itemCount = Array.isArray(body.items)
    ? body.items.reduce((s: number, i: { qty?: number }) => s + (Number(i.qty) || 1), 0)
    : 1;

  // 🔴 The catalogue is read HERE so the parcel weighs the same as it will at
  // checkout. `unit` is what turns a powder's `pack: 500` into 50 g rather than
  // 500 g, and only the catalogue carries it — the client sends ids. Quote the
  // cart against a different parcel from the one `priceOrder` re-quotes and the
  // two prices disagree, `validateShipping` matches nothing, and the customer
  // silently drops to the flat rate having been shown a carrier rate.
  //
  // It is a read per quote, on an endpoint that already spends a live carrier
  // call per request, and it falls back to the bundled catalogue on an outage.
  const catalog = await getProducts().catch(() => [] as Product[]);
  const weighed: WeighedItem[] = (body.items ?? []).map(i => ({
    qty: i.qty,
    pack: i.pack,
    // Never from the request. An unknown id weighs as an item, which is the
    // conservative reading — a powder misread as tablets over-declares.
    unit: catalog.find(p => p.id === i.id)?.unit,
  }));

  const shipment: Shipment = {
    from: shipFrom(),
    to: {
      name: 'Customer',
      street1: String(addr.street || '').slice(0, 100),
      city: String(addr.city || '').slice(0, 60),
      province: province.slice(0, 10),
      postal: postal.slice(0, 12),
      country: 'CA',
    },
    parcel: defaultParcel(itemCount, weighed),
  };

  try {
    // A BACKSTOP now, not the real deadline. getRates caps each provider
    // individually, so this only fires if something goes wrong beneath that —
    // and it has to sit above the per-provider cap, or it would pre-empt it and
    // reinstate the all-or-nothing behaviour it exists to prevent.
    const rates = await withTimeout(getRates(shipment), 17000, [] as ShipRate[]);
    if (rates.length === 0) return NextResponse.json({ rates: [] });

    // Cheapest per carrier+service, minus any option beaten on both price and
    // speed, every carrier before any carrier's second service. See
    // bestRateChoices().
    //
    // Four, not three: three carriers are allowed (Canada Post, Purolator, UPS)
    // and at three slots the runner-up service could only appear by displacing
    // a whole carrier. Four fits all three plus the best second option.
    const choices = bestRateChoices(rates, 4);
    // 🔴 The quote is SIGNED, so the order does not have to ask the carriers a
    // second time. Three of the four causes of a silent flat-$25 order were the
    // cart's quote and the order's re-quote disagreeing — a clock, a partial
    // rate list, a re-price — and none of them can exist when there is only one
    // quote. See `quoteToken.ts`.
    //
    // ⚠️ Signed AFTER the filtering, never before: the token attests to what
    // the customer can actually pick, and signing the raw list would honour a
    // service the store does not sell (`shipServices.ts`) or a carrier the
    // allow-list excluded because its labels cannot be bought.
    //
    // `undefined` rather than null when there is no key — the field simply does
    // not appear, and the cart posts nothing, and the order re-quotes exactly
    // as it did before this existed.
    //
    // 🔴 Signed over the ADDRESS AS POSTED, not over `shipment.to`. The
    // shipment renames `street` to `street1` and slices it — so fingerprinting
    // it would hash an empty street here and the real one at checkout, and
    // every token would be refused for a reason nothing on screen could show.
    // Both ends must fingerprint the same field from the same source.
    const quoteToken = signQuote(
      choices,
      { street: addr.street, city: addr.city, province, postal },
      shipment.parcel.weight,
    ) ?? undefined;
    return NextResponse.json({ rates: choices, quoteToken });
  } catch {
    return NextResponse.json({ rates: [] });
  }
}
