import { parseBody, subscribeSchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper, signUnsubscribeToken } from '@/lib/email';
import { absoluteUrl } from '@/lib/seo';
import { reportError } from '@/lib/report';
import { SUBSCRIBE_SUBJECT, subscribeWelcomeHtml } from '@/lib/subscribeEmail';
import { clearSuppression } from '@/lib/emailSuppression';
import { BF_SUBJECT, BF_WELCOME, bfWelcomeWindowOpen, codeRowLive, withBfBlock } from '@/lib/bfWelcome';

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.subscribe);
  if (limited) return limited;

  const parsed = await parseBody(req, subscribeSchema);
  if (!parsed.ok) return parsed.response;
  const email = parsed.data.email;   // schema already trims and lowercases
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Valid email required' }, { status: 400 });
  }

  // 🔴 The row is the subscription, so a failed write must NOT answer ok.
  // This was `try { await upsert } catch {}` followed by an unconditional
  // `{ok:true}` — which swallowed two different failures. A thrown error was
  // caught and ignored, and a PostgREST error was never even looked at, since
  // supabase-js returns `{ error }` rather than throwing. Either way the
  // visitor saw the tick and the list never gained them. Same shape and the
  // same fix as /api/contact.
  let stored = false;
  try {
    const sb = createServiceClient();
    // 🔴 A SUPPRESSED address that subscribes AGAIN is giving FRESH EXPRESS
    // CONSENT — the person typed their own address into the form, which is the
    // one act CASL treats as consent — so the suppression is cleared and they
    // are subscribed. (This form and the post-order "Yes, add me", which posts
    // here, are the same rule; so is the checkout box in /api/orders.) An admin
    // import is NOT consent from that person and skips them instead.
    // ⚠️ Anyone could already type a stranger's address here; that is
    // unchanged, and the welcome mail it triggers carries the one-click
    // unsubscribe that puts the suppression straight back.
    await clearSuppression(email, sb);
    const { error } = await sb
      .from('subscribers')
      .upsert({ email, subscribed_at: new Date().toISOString() }, { onConflict: 'email' });
    if (error) void reportError('subscribe.insert', error.message, { detail: { email } });
    else stored = true;
  } catch (e) {
    void reportError('subscribe.insert', e, { detail: { email } });
  }
  if (!stored) {
    return NextResponse.json(
      { error: "We couldn't save that just now. Please try again in a moment." },
      { status: 500 },
    );
  }

  // The confirmation. Best-effort by design — they ARE subscribed, and failing
  // the request over a Resend outage would tell them to try again and produce a
  // second identical upsert.
  //
  // ⚠️ Awaited, not floating. A promise left running when the response returns
  // can be killed mid-flight in a serverless function, which is how a send
  // silently never happens — the trap the shipped email was fixed for.
  try {
    const unsub = `${absoluteUrl('/api/unsubscribe')}?e=${encodeURIComponent(email)}&t=${signUnsubscribeToken(email)}`;
    // Black Friday 2026 (owner's one-time exception, see bfWelcome.ts): inside
    // the window, and only if BF15 is actually redeemable, the welcome carries
    // the code. Anything else sends the normal welcome.
    let subject: string = SUBSCRIBE_SUBJECT;
    let body = subscribeWelcomeHtml(unsub);
    const now = Date.now();
    if (bfWelcomeWindowOpen(now)) {
      const { data: code, error: codeErr } = await createServiceClient()
        .from('discount_codes').select('active, starts_at, expires_at, max_uses, uses_count')
        .eq('code', BF_WELCOME.code).maybeSingle();
      if (!codeErr && codeRowLive(code, now)) {
        subject = BF_SUBJECT;
        body = withBfBlock(body);
      } else {
        // Alerts: a missing or switched-off BF15 means every signup this week
        // misses the promised code, and only the owner can create it.
        void reportError('subscribe.bf15.unavailable',
          codeErr ? codeErr.message : `${BF_WELCOME.code} is not live in /admin → Promotions; welcome sent without it`);
      }
    }
    const ok = await sendEmail(email, subject, emailWrapper(body), undefined, { kind: 'subscribe_welcome' });
    // sendEmail returns false, it does not throw. `alert: false` because
    // sendEmail already records its own `email.rejected` row and alerting twice
    // on one outage is noise — what this row adds is WHICH flow is affected,
    // since that fingerprint is shared by every email the store sends.
    if (!ok) void reportError('subscribe.welcome', 'welcome email not sent', { detail: { email }, alert: false });
  } catch (e) {
    void reportError('subscribe.welcome', e, { detail: { email }, alert: false });
  }

  // ⚠️ Deliberately no admin notification. At the size of this list it would be
  // a mail per signup for something the Subscribers tab already shows, and a
  // notification nobody reads is worse than none. The signal worth having is a
  // failure, and that is what error_log now carries.
  return NextResponse.json({ ok: true });
}
