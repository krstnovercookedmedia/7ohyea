import { NextRequest, NextResponse } from 'next/server';
import { reportError } from '@/lib/report';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { getProducts } from '@/lib/productsServer';
import { findRedirectDrift, hasDrift } from '@/lib/redirectWatch';

// Daily: does the redirect map still agree with the catalogue?
//
// Three times in a month a product has been switched on or off in /admin while
// `redirects.ts` went on pointing the other way, and every one was found by a
// person happening to load the URL. The cost is quiet and real: a Wix URL that
// Google ranks 308s into "This product isn't available", which spends the
// ranking on nothing.
//
// 🔴 It reads `getProducts()` — the catalogue the storefront is actually
// serving — never the hand-maintained list the drift lives in. A check built
// from the same list could only confirm the list agrees with itself, which is
// precisely the gap `redirects.test.ts` leaves and cannot close.

export const dynamic = 'force-dynamic';

/** One select. Stated rather than left on the platform default. */
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.redirect-watch');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let ids: string[];
  try {
    ids = (await getProducts()).map(p => p.id);
  } catch (err) {
    await reportError('cron.redirect-watch.read', err);
    return NextResponse.json({ ok: false, error: 'catalogue read failed' }, { status: 500 });
  }

  let drift;
  try {
    drift = findRedirectDrift(ids);
  } catch (err) {
    // 🔴 The empty-catalogue refusal, and it is a FAILURE rather than a clean
    // run. `getProducts()` falls back to the bundled list on an outage, so an
    // empty answer means the database replied with nothing — and judged against
    // that, every product redirect would be reported dead at once. Answering
    // "0 problems" instead would be a clean bill of health nobody earned, the
    // same wrong answer `/api/cron/shipping-watch` refuses to give.
    await reportError('cron.redirect-watch.empty', err);
    return NextResponse.json({ ok: false, error: 'empty catalogue' }, { status: 500 });
  }

  if (hasDrift(drift)) {
    // ⚠️ The COUNTS are in the message and the ids are in the detail.
    // `record_error` fingerprints on the message with digits collapsed to `#`,
    // so a drift that persists for a week is one row and one mail an hour
    // rather than a new alert every morning — while the mail still says how
    // much has drifted, which is what tells you whether to look now or later.
    //
    // ⚠️ Deliberately NOT on `SHOP_ALERT_SCOPES`. That list is short on purpose
    // and means "the fix is a shop action nobody else will find". Here the
    // decision is the owner's (should this product be on sale?) but the repair
    // is usually a code change to the map, so it belongs with the developer
    // mail. Adding it would dilute a list whose value is that it is small.
    await reportError(
      'seo.redirect.drift',
      `${drift.dead.length} redirects point at products the catalogue no longer serves; ${drift.retiredButLive.length} retired ids are live`,
      {
        detail: {
          dead: drift.dead,
          retiredButLive: drift.retiredButLive,
          checked: drift.checked,
          next: 'each dead entry is either a product to switch back on in /admin, or an id to add to RETIRED_PRODUCT_IDS with its redirect repointed at /shop — redirects.test.ts fails if you do one and forget the other',
        },
      },
    );
  }

  // Returned whatever the verdict, so running this by hand with the secret
  // answers "is the map in step?" without waiting for a mail.
  return NextResponse.json({ ok: true, ...drift });
}
