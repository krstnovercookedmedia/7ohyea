import { reportError } from './report';
import { splitAddresses } from './adminAddresses';
import { htmlToText } from './emailText';
import type { EmailKind } from './emailLog';

/**
 * What this send was FOR, and which order it belongs to.
 *
 * 🔴 Optional in the type and required in practice — `emailLog.test.ts` sweeps
 * every `sendEmail(` call site and fails on one that passes no `kind`. It has
 * to be optional here or the 21 existing call sites would not compile in one
 * step, and it has to be swept or the feature quietly rots: a row logged as
 * `other` cannot answer "did this customer get their receipt?", which is the
 * only question the table exists for. Same shape as the `defaultParcel` call
 * sites, where a caller that forgets its lines still returns a plausible answer.
 */
export interface EmailMeta {
  kind: EmailKind;
  /** The order this is about, when there is one. Drives the admin's Resend row. */
  orderNumber?: string | null;
}

/**
 * Record one send in `email_log`, whatever the outcome.
 *
 * ⚠️ **Never throws and never blocks the send.** It is the same contract as
 * `reportError`: the last line of defence cannot be the thing that breaks the
 * feature it is watching. A lost row costs a gap in the audit trail; a thrown
 * error here would cost the customer their email.
 *
 * ⚠️ It is AWAITED by the caller rather than left floating. A promise still
 * running when a serverless function returns its response can be killed — the
 * trap the shipped email was fixed for — and a log that silently drops rows
 * under load is worse than no log, because it reads as "no email was sent".
 *
 * 🔴 It refuses to run without real Supabase credentials, which is not just a
 * sandbox convenience: `createServiceClient()` falls back to a PLACEHOLDER url,
 * so without this guard every send in CI would make a real network call to a
 * domain nobody owns, and tests that stub `fetch` would see it.
 */
async function logEmail(row: {
  kind: EmailKind;
  orderNumber?: string | null;
  to: string[];
  subject: string;
  status: 'sent' | 'failed';
  providerId?: string | null;
  error?: string | null;
}): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { createServiceClient } = await import('./supabase');
    await createServiceClient().from('email_log').insert(
      // One row per RECIPIENT, not per send. An admin alert goes to a list, and
      // "did this address get it?" is the question — a single row naming three
      // people cannot answer it for any one of them.
      row.to.map(addr => ({
        kind: row.kind,
        to_email: addr,
        subject: row.subject.slice(0, 300),
        status: row.status,
        provider_id: row.providerId || null,
        error: row.error ? row.error.slice(0, 500) : null,
        order_number: row.orderNumber || null,
      })),
    );
  } catch {
    /* The audit trail is best-effort. Never let it break a send. */
  }
}

/**
 * How many times one message is offered to Resend, and how long it waits
 * between tries. Read the note on `sendEmail` before changing either.
 *
 * ⚠️ `SEND_BACKOFF_MS` must carry `SEND_ATTEMPTS - 1` entries: the loop reads
 * `SEND_BACKOFF_MS[attempt]` and a missing one sleeps `undefined`, i.e. zero,
 * which hammers the rate limit the retry exists to ride out. Same trap as
 * `CLICKSHIP_POLLS` being derived from its own schedule.
 *
 * 🔴 The total added wait (2.0s) must stay well inside the orders route's
 * `maxDuration = 30`, whose shipping re-quote already spends up to ~17s.
 */
const SEND_ATTEMPTS = 3;
const SEND_BACKOFF_MS = [600, 1400];
const MAX_RETRY_WAIT_MS = 2000;

/**
 * Is this worth offering again?
 *
 * 429 is the one that matters — Resend's default allowance is 2 requests a
 * second and one checkout fires two sends — but a 5xx is Resend's own fault
 * and equally temporary. Everything else (422 malformed, 403 unverified
 * domain, a bad recipient) fails identically for ever, so a retry only wastes
 * the request budget and adds to the rate-limit pressure.
 */
function isTransientStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * `Retry-After`, in milliseconds. Returns null when absent or unparseable so
 * the caller falls back to its own backoff.
 *
 * ⚠️ The header has TWO legal forms — a count of seconds, and an HTTP-date —
 * and reading only the first silently returns NaN for the second.
 */
function parseRetryAfter(value: string | null): number | null {
  const v = (value || '').trim();
  if (!v) return null;
  const secs = Number(v);
  if (Number.isFinite(secs) && secs >= 0) return Math.round(secs * 1000);
  const at = Date.parse(v);
  if (!Number.isNaN(at)) return Math.max(0, at - Date.now());
  return null;
}

/**
 * A fresh key per DELIBERATE send, stable across that send's retries.
 *
 * 🔴 It must NOT be derived from the order number and kind. That spelling
 * looks tidier and would break the admin's Resend button: the same order and
 * the same template produce the same key, so Resend would dedupe the second
 * request and the button would appear to work while sending nothing.
 */
function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}

/**
 * 🔴 **One refusal used to lose a customer's receipt for ever.** Resend was
 * offered each message exactly once: a `429 Too Many Requests` — or any
 * transient 5xx, or a dropped connection — meant the order confirmation was
 * simply never sent, the customer saw the success screen anyway, and nothing
 * ever tried again. That is the shape of "the email never arrived and it is
 * not in junk": a message Resend refused never reaches Resend's own log, so
 * looking there finds nothing and the search moves on to spam folders.
 *
 * 🔑 **429 is not a hypothetical here.** Resend's default is **2 requests per
 * second**, and placing one order fires two sends back to back with no gap
 * (the customer's receipt, then the admin alert) — `campaign.ts` already paces
 * itself at `CAMPAIGN_SEND_GAP_MS` for exactly this reason while the
 * transactional path had no pacing and no retry at all. Two checkouts landing
 * in the same second is four requests.
 *
 * ⚠️ **Only transient statuses are retried.** A 422 for a malformed body, a
 * 403 for an unverified domain, a bad address — those fail identically for
 * ever, so retrying wastes the request budget and triples the pressure on the
 * very rate limit that is the usual cause.
 *
 * 🔴 **`Idempotency-Key` is what makes the ambiguous retries safe.** A 429 is
 * refused before the message is processed, so re-sending cannot duplicate it —
 * but a 5xx or a dropped connection may mean Resend accepted it and we never
 * saw the answer. The key is minted ONCE per call and reused by every attempt,
 * so a retry of the same message is deduplicated while a deliberate second
 * send (the admin's Resend button) mints a new one and goes through. Were the
 * header ever ignored, the worst case is a duplicate receipt, which is
 * strictly better than a missing one.
 *
 * ⚠️ **The waits are bounded because this runs inside a request.** The orders
 * route has `maxDuration = 30` and its shipping re-quote can spend ~17s of it,
 * so the backoff adds at most ~2s. A `Retry-After` longer than that is honoured
 * by giving up rather than by waiting: sitting out a 60s limit would kill the
 * checkout response, and the logged row is more use than a hung request.
 *
 * Never throws, so a Resend outage can't turn a successful order into a 500.
 * Returns whether the send actually succeeded: callers that record "we notified
 * this customer" (the loyalty crons) must not persist that marker on a failure,
 * or the customer silently never gets the mail. Callers that treat email as
 * best-effort can keep ignoring the result.
 */
export async function sendEmail(
  to: string | string[],
  subject: string,
  html: string,
  attachments?: { filename: string; content: string }[],
  meta?: EmailMeta,
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  // ⚠️ `RESEND_REPLY_TO || ADMIN_EMAIL` — and ADMIN_EMAIL may now be a LIST, so
  // it has to be reduced to one address here. A comma-separated string in a
  // Reply-To header is legal but renders badly in most clients, and replying to
  // a customer's order confirmation should reach one inbox, not fan out to the
  // whole admin team. First entry wins.
  const replyTo = (process.env.RESEND_REPLY_TO || '').trim() || splitAddresses(process.env.ADMIN_EMAIL)[0] || '';
  const recipients = Array.isArray(to) ? to.filter(Boolean) : splitAddresses(to);
  const kind: EmailKind = meta?.kind ?? 'admin_error';
  const log = (status: 'sent' | 'failed', extra: { providerId?: string | null; error?: string | null } = {}) =>
    logEmail({ kind, orderNumber: meta?.orderNumber, to: recipients, subject, status, ...extra });

  if (!apiKey) {
    console.error(`[email] RESEND_API_KEY is not set — skipped sending "${subject}" to ${recipients.join(', ')}`);
    // 🔴 Logged as a failure, not skipped silently. "Email is switched off
    // entirely" is exactly the state that produces "nobody is getting their
    // confirmations", and it is invisible everywhere else: sendEmail returns
    // false rather than throwing and every caller treats mail as best-effort.
    await log('failed', { error: 'RESEND_API_KEY is not set' });
    return false;
  }
  if (!recipients.length) {
    console.error(`[email] no recipient for "${subject}"`);
    // Nothing to key a row on — a row with an empty `to_email` answers no
    // question and would break the "one row per recipient" shape above.
    return false;
  }
  // Outside the try so a conversion fault cannot be mistaken for a send
  // failure; `htmlToText` already returns '' rather than throwing.
  const plainText = htmlToText(html);

  // Minted once, reused by every retry of THIS message — see the note above.
  const idempotencyKey = newIdempotencyKey();

  const payload = JSON.stringify({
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
        // 🔴 A plain-text alternative on EVERY send. HTML-only is a spam signal
        // in its own right — see `emailText.ts` — and it is the one thing in
        // this codebase that affects where an *accepted* message lands.
        // Derived from the HTML rather than written per call site, so it can
        // never drift from what the customer is actually sent.
        ...(plainText ? { text: plainText } : {}),
        // Replies go to a real inbox someone reads, not to the sending domain.
        // The "from" address has to sit on a domain we can DKIM-sign (you can't
        // send as @gmail.com — Google's DMARC policy makes receivers reject it),
        // but Reply-To has no such constraint, so the owner's existing address
        // keeps working for customers who just hit reply.
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(attachments?.length ? { attachments } : {}),
  });

  // What went wrong on the most recent attempt. `lastErr` keeps the thrown
  // object where there was one, so `reportError` still records its stack.
  let lastErr: unknown = null;
  let lastMessage = '';
  let lastScope: 'email.rejected' | 'email.failed' = 'email.failed';

  for (let attempt = 0; attempt < SEND_ATTEMPTS; attempt++) {
    let retryAfterMs: number | null = null;
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: payload,
      });
      if (res.ok) {
        // 🔑 Resend answers an accepted send with `{"id":"..."}`, and this code
        // used to discard it. That id is the ONLY handle that looks the message
        // up in Resend's dashboard, which is where delivered / bounced /
        // complained is decided — so without it a row reading `sent` means no
        // more than "Resend took it" and the trail ends at our own door. Parsed
        // defensively: a body that does not come back as expected must not turn
        // a successful send into a failure.
        const providerId = await res.json()
          .then((d: unknown) => String((d as { id?: unknown } | null)?.id ?? '') || null)
          .catch(() => null);
        if (attempt > 0) {
          // 🔑 A send that only succeeded on the second offer is the evidence
          // that the store is AT Resend's limit rather than past it — the row
          // that turns "are we being throttled?" from a guess into a number.
          // Its own scope, because a retried success is not a failure and must
          // not share a fingerprint with one.
          void reportError('email.throttled', `succeeded on attempt ${attempt + 1}: ${lastMessage}`.slice(0, 300), {
            detail: { subject, kind, attempts: attempt + 1 }, alert: false,
          });
        }
        await log('sent', { providerId });
        return true;
      }
      const body = await res.text().catch(() => '');
      lastErr = null;
      lastScope = 'email.rejected';
      lastMessage = `${res.status} ${body}`;
      if (!isTransientStatus(res.status)) break;
      retryAfterMs = parseRetryAfter(res.headers.get('retry-after'));
    } catch (err) {
      lastErr = err;
      lastScope = 'email.failed';
      lastMessage = err instanceof Error ? err.message : String(err);
    }
    if (attempt === SEND_ATTEMPTS - 1) break;
    // A wait longer than the budget is honoured by giving up, not by sleeping
    // through it — see the note on this function.
    const wait = retryAfterMs ?? SEND_BACKOFF_MS[attempt];
    if (wait > MAX_RETRY_WAIT_MS) break;
    await new Promise(r => setTimeout(r, wait));
  }

  // 🔴 Reported ONCE, on the final outcome, never per attempt. `record_error`
  // counts occurrences by fingerprint, so reporting each try would treble the
  // number against a scope people read as "how many customers this hit".
  // alert:false — notifying by email that email is broken can't work.
  void reportError(lastScope, lastErr ?? lastMessage.slice(0, 300), {
    detail: { subject, kind, attempts: SEND_ATTEMPTS }, alert: false,
  });
  await log('failed', { error: lastMessage.slice(0, 500) });
  return false;
}

// `splitAddresses` lives in `adminAddresses.ts` — import-free, so `report.ts`
// can read the alert routing without importing this file and closing the cycle
// (email.ts reports its own failures through report.ts). Re-exported here
// because two dozen call sites already import it from `@/lib/email`, and moving
// a pure helper is not a reason to touch any of them.
export { splitAddresses };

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
