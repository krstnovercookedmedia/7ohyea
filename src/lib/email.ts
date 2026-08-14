import { reportError } from './report';
// Never throws, so a Resend outage can't turn a successful order into a 500.
// Returns whether the send actually succeeded: callers that record "we notified
// this customer" (the loyalty crons) must not persist that marker on a failure,
// or the customer silently never gets the mail. Callers that treat email as
// best-effort can keep ignoring the result.
export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  attachments?: { filename: string; content: string }[],
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const replyTo = process.env.RESEND_REPLY_TO || process.env.ADMIN_EMAIL || '';
  if (!apiKey) {
    console.error(`[email] RESEND_API_KEY is not set — skipped sending "${subject}" to ${to}`);
    return false;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
        to,
        subject,
        html,
        // Replies go to a real inbox someone reads, not to the sending domain.
        // The "from" address has to sit on a domain we can DKIM-sign (you can't
        // send as @gmail.com — Google's DMARC policy makes receivers reject it),
        // but Reply-To has no such constraint, so the owner's existing address
        // keeps working for customers who just hit reply.
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(attachments?.length ? { attachments } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      // alert:false — notifying by email that email is broken can't work.
      void reportError('email.rejected', `${res.status} ${body}`.slice(0, 300), {
        detail: { subject }, alert: false,
      });
      return false;
    }
    return true;
  } catch (err) {
    void reportError('email.failed', err, { detail: { subject }, alert: false });
    return false;
  }
}

// Where admin-facing notifications go. Deliberately has no fallback address:
// two call sites used to default to a personal Gmail, which meant an environment
// with ADMIN_EMAIL unset would quietly mail the original developer instead of the
// store owner — invisible, and it follows the codebase to any future owner.
// Returning null and reporting makes that misconfiguration loud instead.
export function adminEmail(): string | null {
  const to = (process.env.ADMIN_EMAIL || '').trim();
  if (to) return to;
  void reportError('config.adminEmail', 'ADMIN_EMAIL is not set — admin notification not sent', { alert: false });
  return null;
}

// Escape user-supplied text before it goes into an HTML email — without
// this, a contact-form message like "<img src=x onerror=...>" renders as
// live markup in whoever's inbox reads it.
export function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function orderItemsHtml(items: { id: string; qty: number; name?: string; price?: number }[]) {
  return items.map(i => {
    const label = i.name ? `${i.name} × ${i.qty}` : `${i.id} × ${i.qty}`;
    const price = i.price != null ? ` · $${(i.price * i.qty).toFixed(2)}` : '';
    return `<tr>
      <td style="padding:8px 0;border-bottom:1px solid #eee;color:#374151">${label}</td>
      <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600;color:#111">${price}</td>
    </tr>`;
  }).join('');
}

// One-click unsubscribe links carry a signed token so the link can only
// unsubscribe the exact address it was generated for — otherwise anyone who
// knows/guesses an email could remove it from the list with a plain GET.
// Keyed on the service-role key: it's already required for the app to run
// and never reaches the browser, so this doesn't add a new secret to manage.
import { createHmac, timingSafeEqual } from 'crypto';

function unsubscribeSecret(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

export function signUnsubscribeToken(email: string): string {
  return createHmac('sha256', unsubscribeSecret()).update(email.trim().toLowerCase()).digest('base64url');
}

export function verifyUnsubscribeToken(email: string, token: string): boolean {
  const expected = signUnsubscribeToken(email);
  const a = Buffer.from(expected);
  const b = Buffer.from(token || '');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The physical mailing address for the email footer.
 *
 * CASL requires a real mailing address in every commercial electronic message,
 * alongside a working unsubscribe. The footer carried only "British Columbia,
 * Canada", which is a region, not an address.
 *
 * **`BUSINESS_ADDRESS` is the only source, deliberately.** This briefly fell
 * back to the `SHIP_FROM_*` origin, which needed no configuration and was
 * therefore the problem: the warehouse address is Nanaimo, Nanaimo was
 * deliberately removed from the public site, and the fallback would have put it
 * in front of the entire customer list in one send. A convenience default that
 * publishes an address nobody chose is worse than no default — the address that
 * goes out has to be one somebody decided on.
 *
 * Returns '' when unset, and the footer falls back to the region line. That
 * means **commercial email carries no mailing address until this is set**, which
 * is why `/api/admin/campaigns` refuses to send without it.
 */
export function businessAddress(): string {
  return (process.env.BUSINESS_ADDRESS || '').trim();
}

export function emailWrapper(content: string) {
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f4f6f8;font-family:system-ui,sans-serif">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:10px;border:1px solid #e5e7eb;overflow:hidden">
    <div style="background:#da2a29;padding:24px 32px">
      <span style="font-size:20px;font-weight:700;color:#fff;letter-spacing:-0.02em">7OH<span style="opacity:.7">YEA</span></span>
    </div>
    <div style="padding:32px">
      ${content}
    </div>
    <div style="padding:16px 32px;background:#f4f6f8;border-top:1px solid #e5e7eb">
      <p style="margin:0;font-size:12px;color:#9ca3af">7OHYEA · For laboratory and research use only · ${businessAddress() || 'British Columbia, Canada'}</p>
    </div>
  </div>
</body></html>`;
}
