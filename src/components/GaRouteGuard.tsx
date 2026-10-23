'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { GA_EXCLUDED_PATH } from '@/lib/analytics';

/**
 * Switches GA4 off while the visitor is on `/admin` (or `/api`), and back on
 * when they leave.
 *
 * The bootstrap snippet already refuses to configure GA on a page LOADED at
 * /admin. This covers the other route in: a client-side navigation from the
 * storefront, which does not re-run the snippet — and GA4's enhanced
 * measurement would otherwise count the admin panel as a page view off the
 * History API. `ga-disable-<id>` is gtag's own documented kill switch.
 */
export default function GaRouteGuard({ id }: { id: string }) {
  const pathname = usePathname() || '';
  useEffect(() => {
    try {
      (window as unknown as Record<string, boolean>)[`ga-disable-${id}`] = GA_EXCLUDED_PATH.test(pathname);
    } catch { /* never let analytics break navigation */ }
  }, [id, pathname]);
  return null;
}
