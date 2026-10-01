'use client';

import { useEffect } from 'react';
import { useCart } from '@/lib/cart';
import { fetchWithTimeout } from '@/lib/fetchTimeout';

// Mounted once in the root layout. The cart store needs real product prices
// to compute totals (header badge, cart page) even on pages that don't
// otherwise fetch the catalog themselves — this is what keeps it from
// falling back to the static price list for that.
//
// 🔴 **IT RETRIES, and that is the second half of the cart-total fix.**
// This effect runs ONCE for the life of the session and `fetchWithTimeout`
// gives up after 4s, so before this a single slow cold start — on whatever
// page the customer happened to land on — left the store holding the bundled
// fallback catalogue **for the rest of the visit**, with nothing anywhere that
// would ever correct it.
//
// 🔑 That is why Kyle's report was *"several times now"* rather than constant:
// it is not a tight race, it is "nothing ever tries again". The bundled
// catalogue carries no pack ladder for tablets (deliberately — it is an outage
// stand-in), so `packListPrice` falls through to `price × qty` and a 100-pack
// of a $3.00 tablet prices at exactly $300.00. Every page that shows a total
// was then quoting from it.
//
// The `/cart` page fetches into this same store as well, so on the one page
// where a stale price costs money there are two independent chances to get a
// real catalogue. This is the other.
const RETRY_MS = [1500, 4000];

export default function CatalogSync() {
  const setCatalog = useCart(s => s.setCatalog);
  useEffect(() => {
    // ⚠️ React runs effects twice in development's strict mode, and a visitor
    // can navigate away mid-backoff. Without this the timer fires against an
    // unmounted component and a second chain runs alongside the first.
    let cancelled = false;

    (async () => {
      // RETRY_MS.length + 1 attempts: the first is immediate, then one per
      // entry. ⚠️ Derived from the array, never a separate count — the
      // `CLICKSHIP_POLLS` trap, where a literal leaves the tail of a schedule
      // either unused or sleeping `undefined`, i.e. zero.
      for (let attempt = 0; attempt <= RETRY_MS.length; attempt++) {
        if (cancelled) return;
        try {
          const r = await fetchWithTimeout('/api/products');
          if (cancelled) return;
          if (r.ok) {
            const d = await r.json();
            if (cancelled) return;
            // 🔴 An OK response carrying an EMPTY list counts as a failure and
            // is retried. It does not mean the shop sold out — it means the
            // database could not be read, the `dbFallback.ts` rule. `setCatalog`
            // refuses an empty list anyway, so without this the attempt would
            // be scored a success and the store would keep the bundled prices.
            if (d.products?.length) { setCatalog(d.products); return; }
          }
        } catch { /* fall through to the backoff */ }

        const wait = RETRY_MS[attempt];
        if (wait === undefined) return;
        // ⚠️ Bounded, and short. This is a background correction, not a
        // blocking load: a genuinely dead endpoint must cost three requests
        // and then stop, rather than hammering it for as long as the tab is
        // open. The page is fully usable throughout — the bundled catalogue
        // is what it falls back to, which is the outage behaviour by design.
        await new Promise(res => setTimeout(res, wait));
      }
    })();

    return () => { cancelled = true; };
  }, [setCatalog]);
  return null;
}
