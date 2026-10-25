'use client';

import Link from 'next/link';
import { useEtransferPayment } from '@/lib/useEtransferPayment';
import {
  ETRANSFER_BANNER_ENABLED,
  ETRANSFER_BANNER_HREF,
  ETRANSFER_BANNER_LEAD,
  etransferBannerText,
} from '@/lib/etransferBanner';

/**
 * The site-wide yellow bar under the red notice. Not dismissible, by request.
 *
 * 🔴 It renders ONLY when the settings came back from `/api/payment-info`
 * (`fromServer`). That route is disallowed in robots.txt, so a search engine
 * rendering the page cannot fetch it and never sees the password. The
 * server-rendered HTML carries an empty placeholder of the same height, so
 * the bar does not shove the page down when the text lands.
 *
 * ⚠️ Hidden when the admin setting says auto-deposit is ON — the sentence
 * would then be false on every page.
 */
export default function EtransferBanner() {
  const { pay, ready, fromServer } = useEtransferPayment();

  if (!ETRANSFER_BANNER_ENABLED) return null;
  if (!ready) return <div className="et-banner et-banner-ph" aria-hidden="true" />;
  if (!fromServer || pay.autodeposit) return null;

  return (
    <Link href={ETRANSFER_BANNER_HREF} className="et-banner">
      <span className="et-banner-text">
        <strong>{ETRANSFER_BANNER_LEAD}</strong> {etransferBannerText(pay)}
      </span>
    </Link>
  );
}
