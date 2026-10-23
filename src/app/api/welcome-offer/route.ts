import { NextRequest, NextResponse } from 'next/server';
import { parseBody, welcomeOfferSchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper, signUnsubscribeToken } from '@/lib/email';
import { absoluteUrl } from '@/lib/seo';
import { reportError } from '@/lib/report';
import { normalizeEmail } from '@/lib/coupons';
import {
  hasPriorOrders, mintWelcomeCode, welcomeDiscountRow, welcomeOfferEmailHtml, WELCOME_OFFER_SUBJECT,
} from '@/lib/welcomeOffer';

type Result = 'sent' | 'existing' | 'used';

const SAVE_ERROR = "We couldn't save that just now. Please try again in a moment.";

/**
 * The popup: join the list, and get a first-order code BY EMAIL.
 *
 * 🔴 THE CODE IS NEVER IN THE RESPONSE. It is emailed to the address given, so
 * one inbox gets one code; returning it here would let anyone type any address
 * — or a thousand made-up ones — and harvest discounts on screen. The response
 * says only which of three things happened.
 *
 * 🔴 A REPEAT REQUEST RE-SENDS THE SAME CODE, never mints another. The pairing
 * row is keyed on the normalised address, so a Gmail address with dots or a
 * `+tag` added and the same address without them are one inbox and one code. A customer who lost the email
 * and asks again gets it again; that is the whole cost.
 *
 * ⚠️ They are subscribed FIRST, before any code logic, because joining the
 * list is what they asked for and it must not depend on the offer half
 * working. `source: 'popup'`, retried without the column if
 * `2026_09_subscriber_source.sql` is absent (the same fallback the checkout
 * opt-in uses).
 */
export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.welcomeOffer);
  if (limited) return limited;

  const parsed = await parseBody(req, welcomeOfferSchema);
  if (!parsed.ok) return parsed.response;
  const email = parsed.data.email;               // schema trims and lowercases
  const norm = normalizeEmail(email);
  const sb = createServiceClient();
  const now = new Date().toISOString();

  // 1. The list. A fresh, deliberate act of consent, so the date is refreshed
  //    like /api/subscribe does.
  let sub = await sb.from('subscribers').upsert({ email, subscribed_at: now, source: 'popup' }, { onConflict: 'email' });
  if (sub.error?.code === '42703') {
    sub = await sb.from('subscribers').upsert({ email, subscribed_at: now }, { onConflict: 'email' });
  }
  if (sub.error) {
    void reportError('welcome.offer.subscribe', sub.error.message, { detail: { email } });
    return NextResponse.json({ error: SAVE_ERROR }, { status: 500 });
  }

  const unsub = `${absoluteUrl('/api/unsubscribe')}?e=${encodeURIComponent(email)}&t=${signUnsubscribeToken(email)}`;

  // 2. A returning customer gets the list, not the code — it is a FIRST-order
  //    offer. A failed check (null) is not "no": checkout re-checks anyway,
  //    so issuing here costs nothing that the order route cannot refuse.
  if (await hasPriorOrders(sb, email) === true) {
    return NextResponse.json({ ok: true, result: 'existing' satisfies Result });
  }

  // 3. The existing pairing, if any.
  const found = await sb.from('welcome_offers').select('code').eq('norm_email', norm).maybeSingle();
  if (found.error) {
    const migration = found.error.code === '42P01' ? ' — apply 2026_10_welcome_offers.sql' : '';
    void reportError('welcome.offer.read', `${found.error.message}${migration}`);
    return NextResponse.json({ error: SAVE_ERROR }, { status: 500 });
  }

  let code = found.data?.code as string | undefined;
  let expires: Date;

  if (code) {
    const row = await sb.from('discount_codes').select('uses_count, max_uses, expires_at, active').eq('code', code).maybeSingle();
    if (row.data && (row.data.uses_count >= (row.data.max_uses ?? 1) || row.data.active === false)) {
      return NextResponse.json({ ok: true, result: 'used' satisfies Result });
    }
    expires = row.data?.expires_at ? new Date(row.data.expires_at) : new Date();
  } else {
    // 4. Mint. Discount row FIRST: a pairing that points at no discount is a
    //    code we emailed that checkout then calls invalid.
    code = mintWelcomeCode();
    const discount = welcomeDiscountRow(code);
    const ins = await sb.from('discount_codes').insert(discount);
    if (ins.error) {
      void reportError('welcome.offer.discount', ins.error.message);
      return NextResponse.json({ error: SAVE_ERROR }, { status: 500 });
    }
    const pair = await sb.from('welcome_offers').insert({ norm_email: norm, email, code });
    if (pair.error) {
      // Our code is now orphaned: nobody knows it, but remove it anyway so the
      // Promotions list does not accumulate dead rows.
      await sb.from('discount_codes').delete().eq('code', code);
      if (pair.error.code === '23505') {
        // Two requests raced; the other one won. Ask again and it re-sends theirs.
        return NextResponse.json({ error: 'Please try that once more.' }, { status: 409 });
      }
      const migration = pair.error.code === '42P01' ? ' — apply 2026_10_welcome_offers.sql' : '';
      void reportError('welcome.offer.pair', `${pair.error.message}${migration}`);
      return NextResponse.json({ error: SAVE_ERROR }, { status: 500 });
    }
    expires = new Date(discount.expires_at);
  }

  // 5. Send it. `sendEmail` returns false rather than throwing.
  const ok = await sendEmail(
    email,
    WELCOME_OFFER_SUBJECT,
    emailWrapper(welcomeOfferEmailHtml(code, expires, absoluteUrl('/shop'), unsub)),
    undefined,
    { kind: 'welcome_offer' },
  );
  if (!ok) {
    void reportError('welcome.offer.email', 'first-order code email not sent', { detail: { email } });
    return NextResponse.json({ error: "You're on the list, but we couldn't send the email just now. Please try again in a few minutes." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, result: 'sent' satisfies Result });
}
