import { reportError } from './report';
// Never throws, so a Resend outage can't turn a successful order into a 500.
// Returns whether the send actually succeeded: callers that record "we notified
// this customer" (the loyalty crons) must not persist that marker on a failure,
// or the customer silently never gets the mail. Callers that treat email as
// best-effort can keep ignoring the result.
export async function sendEmail(
  to: string | string[],
  subject: string,
  html: string,
  attachments?: { filename: string; content: string }[],
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  // ⚠️ `RESEND_REPLY_TO || ADMIN_EMAIL` — and ADMIN_EMAIL may now be a LIST, so
  // it has to be reduced to one address here. A comma-separated string in a
  // Reply-To header is legal but renders badly in most clients, and replying to
  // a customer's order confirmation should reach one inbox, not fan out to the
  // whole admin team. First entry wins.
  const replyTo = (process.env.RESEND_REPLY_TO || '').trim() || splitAddresses(process.env.ADMIN_EMAIL)[0] || '';
  const recipients = Array.isArray(to) ? to.filter(Boolean) : splitAddresses(to);
  if (!apiKey) {
    console.error(`[email] RESEND_API_KEY is not set — skipped sending "${subject}" to ${recipients.join(', ')}`);
    return false;
  }
  if (!recipients.length) {
    console.error(`[email] no recipient for "${subject}"`);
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
        // 🔴 An ARRAY, always — never a comma-separated string. Resend's API
        // takes `to` as a string or an array, and it does NOT split a string on
        // commas: two addresses joined by a comma are read as one malformed
        // recipient and the whole send is rejected. That failure is invisible
        // from the store's side, because sendEmail returns false rather than
        // throwing and every caller treats email as best-effort.
        to: recipients,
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

/**
 * Split a configured address value into real addresses.
 *
 * `ADMIN_EMAIL` accepts a comma- (or semicolon-) separated list, because the
 * owner and the agency both want the store's admin mail — order alerts, form
 * inquiries, carrier problems, error alerts. One variable holding several
 * addresses is the shape somebody will actually maintain; a second variable per
 * notification class is a routing table nobody updates.
 *
 * Blank entries are dropped rather than passed through: a trailing comma is the
 * obvious typo here, and an empty string in the array would make Resend reject
 * the entire send — so one stray character would silently stop ALL admin mail.
 */
export function splitAddresses(v: string | null | undefined): string[] {
  return String(v ?? '')
    .split(/[,;]/)
    .map(s => s.trim())
    .filter(Boolean);
}

/**
 * Every admin-facing recipient. Empty when unset — callers must handle that.
 */
export function adminEmails(): string[] {
  const list = splitAddresses(process.env.ADMIN_EMAIL);
  if (!list.length) {
    void reportError('config.adminEmail', 'ADMIN_EMAIL is not set — admin notification not sent', { alert: false });
  }
  return list;
}

// Where admin-facing notifications go. Deliberately has no fallback address:
// two call sites used to default to a personal Gmail, which meant an environment
// with ADMIN_EMAIL unset would quietly mail the original developer instead of the
// store owner — invisible, and it follows the codebase to any future owner.
// Returning null and reporting makes that misconfiguration loud instead.
// ⚠️ Returns the FIRST address only, and exists for the one caller that needs a
// single identity rather than an audience: the admin password reset, where the
// link must go to whoever asked for it. Everything that notifies should use
// `adminEmails()` instead — a notification sent to one of two configured admins
// is a notification the other one silently never sees.
export function adminEmail(): string | null {
  return adminEmails()[0] ?? null;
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

/**
 * Render already-computed order lines as the email's item table.
 *
 * 🔴 **It takes `OrderLine`s and does NO arithmetic of its own.** It used to
 * take `{name, qty, price}` and multiply, and the two callers disagreed about
 * what `price` meant — the abandoned-cart route passed a pack price, the orders
 * route a per-unit one — so the receipt for a 100-pack read "× 1 · $2.65"
 * beside a $238.13 total. There is nothing left here to multiply wrongly;
 * `orderLines()` is the single place that knows what a line costs.
 *
 * ⚠️ The label is **escaped**. Product names are admin-editable, and an
 * unescaped `<` in one breaks the markup of every order confirmation.
 */
export function orderItemsHtml(lines: { label: string; amount?: number | null }[]) {
  return lines.map(l => {
    const price = l.amount != null ? ` · $${l.amount.toFixed(2)}` : '';
    return `<tr>
      <td style="padding:8px 0;border-bottom:1px solid #eee;color:#374151">${escapeHtml(l.label)}</td>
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

/**
 * Where the logo in the email header is fetched from.
 *
 * 🔴 It must be an ABSOLUTE url on a host that is publicly reachable — an email
 * is read outside the site, so a relative path resolves against nothing and a
 * host behind auth is a broken image in every order confirmation.
 *
 * ⚠️ `NEXT_PUBLIC_SITE_URL` is the storefront domain, which during a DNS
 * cutover is still answered by the OLD host — so the logo 404s in every email
 * sent in that window even though the deployment is perfectly healthy. That is
 * what `EMAIL_LOGO_URL` is for: set it to a reachable absolute url until the
 * domain moves, then remove it. It is not a permanent knob, and the fallback is
 * the right answer afterwards.
 *
 * 🔴 **The `.vercel.app` origin CANNOT serve it.** This comment used to say it
 * would do, and it was tried on 2026-09-12 and failed: the project has Vercel
 * Authentication on with `all_except_custom_domains`, so every preview URL
 * answers a login page to anything not signed into the Vercel account — and an
 * email client fetches images through its own proxy, which is not. What makes
 * it confusing is that the owner's own browser loads the file perfectly. Use a
 * genuinely public host (the Supabase `product-images` bucket serves it) or
 * wait for the cutover.
 *
 * ⚠️ The five **Supabase Auth** emails — password reset, signup confirmation,
 * invite, magic link, email change — do not come through here at all and have
 * no override. They hardcode the same logo url from templates pasted into the
 * Supabase dashboard; see `supabase/email-templates/`. **Change this URL and
 * you must re-paste all five**, or a customer's password reset carries
 * different branding from their order confirmation.
 *
 * ⚠️ **It is the LOCKUP, not the mark** (owner's instruction 2026-09-12), so it
 * serves `logo-lockup-light.png` — 1093×256, ~28 KB. That is larger than a
 * dedicated email asset would be (`logo-email-mark.png` exists at 104px for
 * exactly this reason), and it is fetched on every order email. Accepted: it is
 * a fetch rather than payload, and one URL across every email surface is worth
 * more than the bytes. If it ever matters, render a 342×80 crop in
 * `scripts/render-logo.mjs` and point here — same artwork, ~⅓ the size.
 */
export function emailLogoUrl(): string {
  const override = (process.env.EMAIL_LOGO_URL || '').trim();
  if (override) return override;
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.ca').trim().replace(/\/+$/, '');
  return `${base}/logo-lockup-light.png`;
}

export function emailWrapper(content: string) {
  // The header is the full LOCKUP — red disc, cross and wordmark — at the
  // owner's request (2026-09-12). It was the mark alone for a few hours earlier
  // that day; the lockup replaced it once the vector sources arrived.
  //
  // 🔴 The ground is WHITE, and with the lockup it is no longer merely
  // preferable. `logo-lockup-light.png` is the LIGHT colourway: its wordmark is
  // **black**, which on a brand-red band is 1.9:1 and unreadable. (The mark
  // alone had a softer version of the same problem — the disc is one step off
  // the band's red, so it vanished into it and left a white cross floating in a
  // rectangle.) The 1px rule underneath is what keeps the header reading as a
  // header now that the band carries no colour of its own.
  // ⚠️ `logo-lockup-dark.png` is the white-wordmark pair and would be the one
  // to use if this ever moves back onto a dark ground. Swapping the ground
  // without swapping the file is the failure.
  //
  // 🔑 It still DEGRADES to text. Most clients block remote images by default
  // and render the alt text using the <img>'s own inline styles, so the bold
  // 20px brand red below is what a reader with images off sees — a legible
  // "7OHYEA" rather than an empty box. Red on white is 4.23:1, under the AA
  // floor for body text but comfortably over the 3:1 that covers large bold
  // type, which is what this is.
  //
  // 🔴 Which is why the tag carries NO WIDTH — only a height. A blocked image
  // renders its alt text inside the box the width declares, so `width="52"`
  // clipped the brand's own name to **"7OHY"**. Reported off a live email
  // 2026-09-12; it had been wrong in every order confirmation since the header
  // was built, and it is invisible to anyone whose client loads images.
  // Height alone sizes the picture by its own aspect (4.27:1, so 40px tall is
  // 171px wide) while the alt text stays free to take the width it needs.
  // ⚠️ The cost is a client that ignores `height` drawing the 1093px source at
  // full size. A logo too large is a worse-looking email; a clipped brand name
  // is a wrong one, and it happened by default rather than in an edge case.
  //
  // ⚠️ 40px, not the mark's 52. A 4.27:1 lockup at 52 tall is 222px wide —
  // nearly half the 496px content column — and reads as a banner rather than a
  // header. 171×40 is the size the admin login already uses.
  const logo = emailLogoUrl();
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f4f6f8;font-family:system-ui,sans-serif">
  <div style="max-width:560px;margin:40px auto;background:#fff;border-radius:10px;border:1px solid #e5e7eb;overflow:hidden">
    <div style="background:#ffffff;padding:22px 32px;border-bottom:1px solid #e5e7eb">
      <img src="${logo}" alt="7OHYEA" height="40" style="display:block;border:0;outline:none;text-decoration:none;height:40px;font-size:20px;font-weight:700;color:#df413f;letter-spacing:-0.02em" />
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
