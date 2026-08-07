'use client';

import { useEffect } from 'react';
import { useCart } from '@/lib/cart';
import { fetchWithTimeout } from '@/lib/fetchTimeout';

// Mounted once in the root layout. The cart store needs real product prices
// to compute totals (header badge, cart page) even on pages that don't
// otherwise fetch the catalog themselves — this is what keeps it from
// falling back to the static price list for that.
export default function CatalogSync() {
  const setCatalog = useCart(s => s.setCatalog);
  useEffect(() => {
    fetchWithTimeout('/api/products')
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => { if (d.products?.length) setCatalog(d.products); })
      .catch(() => {});
  }, [setCatalog]);
  return null;
}
