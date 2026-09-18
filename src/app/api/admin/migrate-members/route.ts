import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { sendEmail } from '@/lib/email';
import { reportError } from '@/lib/report';
import { MIGRATE_SEND_GAP_MS } from '@/lib/memberInvite';
import { renderEmail } from '@/lib/emailTemplates';
import { resetRedirectTo, RESET_EXPIRY_TEXT } from '@/lib/passwordReset';

// 🔴 Both calls per address are slow (an Auth write, then a link mint, then a
// Resend POST) and they are deliberately SEQUENTIAL, so the chunk has to fit
// inside a real time budget. The platform default is 10s, which would kill a
// run mid-address and leave an account created and unmailed — the one outcome
// this whole feature is arranged to avoid.
export const maxDuration = 60;

/**
 * Migrate the old Wix site's members: create the account, then mail them a link
 * on which they set a password.
 *
 * 🔴 **THIS IS THE IRREVERSIBLE ONE.** A Supabase Auth user cannot be cleanly
 * un-created, and a pre-created account **blocks the ordinary "Create account"
 * route** until its password is set. So an address that is created and then not
 * successfully mailed is worse off than one never touched: told the address is
 * taken, holding no link, with no reason to suspect why. Everything below
 * exists to keep those two steps together.
 *
 * ⚠️ **It is a sibling of `scripts/send-wix-invites.mjs`, not a replacement.**
 * The script is the same three steps for someone with a terminal and the
 * service-role key. This route exists because the person who actually has to
 * run this does so from a phone, and the service key should never leave the
 * server. Keep the two in step if either changes.
 */
export async function POST(req: NextRequest) {
  // `customers` — this creates customer accounts, and it is the permission that
  // already governs the screen the panel lives on.
  if (!requirePerm(req, 'customers')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const raw = Array.isArray((body as { emails?: unknown }).emails) ? (body as { emails: unknown[] }).emails : null;
  if (!raw) return NextResponse.json({ error: 'emails must be an array' }, { status: 400 });

  // 🔴 Refuse anything this route cannot finish inside `maxDuration`. Accepting
  // 344 in one request is how it dies halfway with 200 accounts created and no
  // record of which were mailed — the panel chunks, and this is the backstop
  // for a caller that does not.
  if (raw.length > 25) {
    return NextResponse.json({ error: 'Send at most 25 addresses per request.' }, { status: 400 });
  }

  // ⚠️ Checked BEFORE a single account is created. Without it the run creates
  // every account and then fails on the first send, which is precisely the
  // half-migrated state above.
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return NextResponse.json({ error: 'Email is not configured — no accounts were created.' }, { status: 500 });
  }

  const emails = raw
    .map(e => String(e ?? '').trim().toLowerCase())
    .filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254);

  const sb = createServiceClient();
  const redirectTo = resetRedirectTo();
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

  const results: { email: string; outcome: 'created' | 'existed' | 'failed'; why?: string }[] = [];

  for (const [i, email] of emails.entries()) {
    // 1 · The account. `email_confirm: true` because these people proved the
    //     address by ordering on the old store; leaving it unconfirmed would
    //     put a second "confirm your email" step in front of the password they
    //     came to set.
    const { error: createErr } = await sb.auth.admin.createUser({ email, email_confirm: true });
    const already = createErr && /already (been )?registered|already exists|duplicate/i.test(createErr.message);

    if (createErr && !already) {
      results.push({ email, outcome: 'failed', why: createErr.message });
      void reportError('members.migrate.create', createErr.message);
      continue;
    }

    // 2 · The link. `generateLink` mints it WITHOUT sending anything, which is
    //     the whole reason this does not go through Supabase's mailer — that
    //     one is testing-only and drops most of a batch silently.
    const { data, error: linkErr } = await sb.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: { redirectTo },
    });
    const link = data?.properties?.action_link;
    if (linkErr || !link) {
      results.push({ email, outcome: 'failed', why: linkErr?.message || 'no link' });
      void reportError('members.migrate.link', linkErr?.message || 'no action_link');
      continue;
    }

    // 3 · Send it. ⚠️ `sendEmail` returns false rather than throwing.
    // Admin-editable, like every other customer email: /admin → Emails →
    // "Old site member — account moved".
    const mail = await renderEmail('member_invite', { link, expiry: RESET_EXPIRY_TEXT });
    const sent = await sendEmail(email, mail.subject, mail.html, undefined, { kind: 'member_invite' });
    if (!sent) {
      results.push({ email, outcome: 'failed', why: 'email refused' });
      void reportError('members.migrate.send', 'Resend refused a member invite');
      continue;
    }

    // ⚠️ An address that already had an account is NOT a failure — it is the
    // expected result for anyone who registered on the new store since the
    // export, and for anyone a previous run created but could not mail. Both
    // still want the link; counting it as an error would bury the real ones.
    results.push({ email, outcome: already ? 'existed' : 'created' });

    // Resend's default is 2 requests a second. Over it, sends are refused and
    // the failure count stops meaning anything.
    if (i < emails.length - 1) await sleep(MIGRATE_SEND_GAP_MS);
  }

  return NextResponse.json({
    ok: true,
    created: results.filter(r => r.outcome === 'created').length,
    existed: results.filter(r => r.outcome === 'existed').length,
    // 🔴 Returned in full, not just counted. A failed address must be
    // retryable, and the operator cannot pick 3 out of 344 from a number.
    failed: results.filter(r => r.outcome === 'failed'),
  });
}
