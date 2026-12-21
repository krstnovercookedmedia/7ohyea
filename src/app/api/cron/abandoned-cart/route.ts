import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, orderItemsHtml } from '@/lib/email';
import { renderEmail, rawHtml } from '@/lib/emailTemplates';
import { orderLines } from '@/lib/orderLine';
import { getProducts } from '@/lib/productsServer';
import { reportError } from '@/lib/report';
import { ABANDONED_CART_EMAIL_KEY, abandonedCartEnabledFrom } from '@/lib/abandonedCartSetting';

const RECOVERY_CODE = 'COMEBACK5';
const RECOVERY_MIN = 25;
const GRACE_MS = 60 * 60 * 1000;            // wait 1h after abandonment before emailing
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;  // don't email carts older than 7 days

interface CartItem { id: string; qty: number; pack?: number }

// Vercel Cron hits this daily (see vercel.json). Emails everyone who started
// checkout 1h–7d ago, hasn't ordered, and hasn't already been reminded.
export async function GET(req: NextRequest) {
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.abandoned-cart');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();

  // The owner's on/off switch (/admin → Emails). Checked before anything is
  // queried or sent. A failed read SENDS NOTHING: it may be switched off, and
  // emailing customers against that is worse than one skipped day.
  const { data: setting, error: settingError } = await sb
    .from('site_content')
    .select('value')
    .eq('key', ABANDONED_CART_EMAIL_KEY)
    .maybeSingle();
  if (settingError) {
    await reportError('cron.abandoned-cart.setting', settingError);
    return NextResponse.json({ error: 'Could not read the on/off setting; nothing sent.' }, { status: 500 });
  }
  if (!abandonedCartEnabledFrom(setting?.value)) {
    // Carts are NOT marked reminded, so switching it back on resumes with the
    // carts still inside the 7-day window rather than skipping them for ever.
    return NextResponse.json({ ok: true, disabled: true, sent: 0 });
  }

  const now = Date.now();
  const recentCutoff = new Date(now - GRACE_MS).toISOString();
  const oldCutoff = new Date(now - WINDOW_MS).toISOString();

  const { data: carts, error } = await sb
    .from('abandoned_carts')
    .select('*')
    .is('converted_at', null)
    .is('reminded_at', null)
    .lt('updated_at', recentCutoff)
    .gt('updated_at', oldCutoff)
    .limit(200);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const catalog = await getProducts();
  let sent = 0;

  for (const cart of carts || []) {
    // Same builder as the order confirmation. This route already priced by the
    // pack correctly and still labelled every line `× qty`, so a 100-pack read
    // "× 1" beside its full price — half of the receipt bug, and exactly why
    // there is now one implementation rather than four.
    const items = orderLines(cart.items as CartItem[], catalog)
      .filter((l) => l.amount != null);

    if (items.length === 0) continue;

    const { subject, html } = await renderEmail('abandoned_cart', {
      // `rawHtml`: markup by design, with each product label escaped inside.
      itemsTable: rawHtml(orderItemsHtml(items)),
      code: RECOVERY_CODE,
      min: String(RECOVERY_MIN),
      cartUrl: `${siteUrl}/cart`,
    });
    await sendEmail(cart.email, subject, html, undefined, { kind: 'abandoned_cart' });
    await sb.from('abandoned_carts').update({ reminded_at: new Date().toISOString() }).eq('id', cart.id);
    sent++;
  }

  return NextResponse.json({ ok: true, candidates: carts?.length ?? 0, sent });
}
