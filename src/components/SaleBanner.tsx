'use client';

import { useEffect, useState } from 'react';
import {
  SALE_BANNER, SALE_BANNER_DISMISS_KEY, SALE_BANNER_OFF_KEY,
} from '@/lib/saleBanner';

/**
 * The Black Friday signup bar, directly under the red notice (see
 * `saleBanner.ts` for the two switches and why the bar is server-rendered).
 *
 * "Subscribe" scrolls to the footer's signup form — it is on every page, so
 * the button works everywhere without a second form to keep in step.
 */
export default function SaleBanner() {
  const [gone, setGone] = useState(false);

  // The /admin switch. Read after hydration; a failed read keeps the bar
  // (the code default) rather than guessing it off.
  useEffect(() => {
    let live = true;
    fetch('/api/site-banner')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!live || !d || typeof d.enabled !== 'boolean') return;
        try {
          if (d.enabled) localStorage.removeItem(SALE_BANNER_OFF_KEY);
          else localStorage.setItem(SALE_BANNER_OFF_KEY, '1');
        } catch { /* storage blocked: the fetch still decides this page */ }
        if (!d.enabled) {
          document.documentElement.setAttribute('data-sale-done', '1');
          setGone(true);
        }
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  if (!SALE_BANNER.enabled || gone) return null;

  const dismiss = () => {
    document.documentElement.setAttribute('data-sale-done', '1');
    setGone(true);
    try { localStorage.setItem(SALE_BANNER_DISMISS_KEY, '1'); } catch { /* see SiteNotice */ }
  };

  const subscribe = (e: React.MouseEvent) => {
    const form = document.getElementById('subscribe');
    if (!form) return; // fall through to the plain #subscribe anchor
    e.preventDefault();
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const input = form.querySelector('input[type="email"]') as HTMLInputElement | null;
    // preventScroll: the smooth scroll above is already under way.
    setTimeout(() => input?.focus({ preventScroll: true }), 400);
  };

  return (
    <div className="sale-banner" role="region" aria-label="Black Friday">
      <p className="sale-banner-text">
        {SALE_BANNER.text}{' '}
        <a href="#subscribe" className="sale-banner-cta" onClick={subscribe}>{SALE_BANNER.cta}</a>
      </p>
      <button type="button" className="sale-banner-x" onClick={dismiss} aria-label="Dismiss the Black Friday banner">
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
