import { parseBody, contactSchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, escapeHtml, adminEmails, emailWrapper } from '@/lib/email';
import { reportError } from '@/lib/report';

// The single intake for all three public forms — /contact, /wholesale and
// /partner — which differ only in the `type` they post.
//
// Two records are made of every submission and they back each other up: a row in
// `inquiries` (read in /admin → Messages → Form inquiries) and a notification
// email to ADMIN_EMAIL. This route only reports success if at least one of them
// landed. It used to return `{ ok: true }` unconditionally — including from a
// bare `catch` — so a customer got "Thanks, we'll be in touch" for a wholesale
// enquiry that had been dropped on the floor, and the only trace was a
// console.error in a log nobody reads.

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.contact);
  if (limited) return limited;

  try {
    const parsed = await parseBody(req, contactSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const supabase = createServiceClient();

    const { error } = await supabase.from('inquiries').insert({
      type: body.type || 'contact',
      name: body.name,
      email: body.email,
      subject: body.subject,
      message: body.message,
    });

    // Not fatal on its own — the email below may still get through — but it is
    // now reported rather than logged, because this is the record the admin
    // panel reads. `detail` carries the type and address so a repeated failure
    // (a `type` outside the table's CHECK, say, or the NOT NULL on email) is
    // diagnosable from error_log without needing the original request.
    if (error) {
      await reportError('contact.insert', error.message, {
        detail: { type: body.type || 'contact', email: body.email || '(none)' },
      });
    }
    const stored = !error;

    const type = escapeHtml(body.type || 'contact');
    const name = escapeHtml(body.name || '');
    const email = escapeHtml(body.email || '');
    const subject = escapeHtml(body.subject || '—');
    const message = escapeHtml(body.message || '');

    // sendEmail RETURNS false on failure, it does not throw — so this has to be
    // read, not wrapped in a try. It reports its own failures to error_log.
    const adminTo = adminEmails();
    const emailed = adminTo.length ? await sendEmail(
      adminTo,
      `New ${type} inquiry from ${name}`,
      `<h2>New ${type} inquiry</h2><p><strong>From:</strong> ${name} (${email})</p><p><strong>Subject:</strong> ${subject}</p><p><strong>Message:</strong></p><p>${message}</p>`,
      undefined, { kind: 'admin_inquiry' }) : false;

    // Both records failed, so the message does not exist anywhere. Say so: the
    // three forms all show their error state on a non-2xx, which tells the
    // customer to try again or email directly instead of leaving them believing
    // a quote request is on its way. A missing ADMIN_EMAIL is not itself a
    // failure — the stored row is the durable record and is enough.
    if (!stored && !emailed) {
      return NextResponse.json({ error: "That didn't send." }, { status: 500 });
    }

    // ── Acknowledgement to the customer ──────────────────────────────────────
    //
    // Until now the only confirmation was a line on the screen, which is gone
    // the moment they close the tab — so someone who sent a wholesale enquiry
    // had nothing in their inbox proving it happened, and no copy of what they
    // wrote. The reply can take a business day, which is long enough to wonder.
    //
    // 🔴 Sent LAST and its result deliberately IGNORED. The message is already
    // recorded by this point; failing the request because the courtesy copy
    // bounced would tell the customer their enquiry did not send when it did,
    // and they would send it again. An undeliverable address is the normal case
    // here, not an exceptional one — people mistype their own email.
    //
    // ⚠️ It quotes their message back escaped, through the same escapeHtml the
    // admin copy uses. This is attacker-controlled text going into an HTML mail;
    // that it is being mailed back to its own author is not a reason to trust it,
    // because the address it goes to is also their choice.
    if (body.email) {
      await sendEmail(
        String(body.email),
        'We got your message — 7OHYEA',
        emailWrapper(`
          <h2 style="margin:0 0 12px;font-size:19px;color:#111">Thanks, ${name || 'there'} — we've got it.</h2>
          <p style="margin:0 0 14px;color:#374151;line-height:1.6">
            We reply to every message, usually within one business day. This is just a
            confirmation, so there's nothing you need to do.
          </p>
          <p style="margin:0 0 6px;color:#6b7280;font-size:13px"><strong>Subject:</strong> ${subject}</p>
          <p style="margin:0 0 4px;color:#6b7280;font-size:13px"><strong>What you sent:</strong></p>
          <p style="margin:0;padding:12px;background:#f4f2f3;border-radius:6px;color:#374151;line-height:1.6;white-space:pre-wrap">${message}</p>
        `),
      undefined, { kind: 'contact_ack' });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    // Same reasoning: an unexpected throw here means nothing was recorded.
    await reportError('contact.route', e);
    return NextResponse.json({ error: "That didn't send." }, { status: 500 });
  }
}
