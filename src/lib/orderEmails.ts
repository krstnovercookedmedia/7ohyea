import { orderItemsHtml, emailWrapper, escapeHtml } from './email';
import { renderEmail, rawHtml } from './emailTemplates';
import { orderLines, type OrderLineItem } from './orderLine';
import { absoluteUrl } from './seo';
import { SITE } from '@/config/site';
import { getEtransferPayment } from './etransferPaymentServer';
import { createServiceClient } from './supabase';
import type { Product } from './products';

// The email a customer gets when an order is PLACED — one implementation, for
// the checkout route and for the admin's Resend button.
//
// 🔴 **Why it was extracted.** It lived inline in `/api/orders`, built from the
// request body. The Resend button has no request body — it rebuilds from the
// stored row — so leaving it there meant a second copy, and a second copy of an
// order email is the `trackingUrl()` failure this codebase has already paid for
// twice: one of them gets a carrier added, or a total corrected, and the two
// quietly disagree about the same parcel. Here, a resent receipt is the same
// receipt.
//
// 🔑 **It is built from the stored ORDER, never from a request.** That is what
// makes the admin route safe: the only thing an admin sends is an order number
// and which email to re-send, so nothing about the content is attacker- or
// typo-supplied. Same rule as the subtotal and the parcel weight.

// 🔴 **What the customer saves the payee as in their banking app** (owner,
// 2026-12-27: *"make sure the confirmation email says you make the contact name
// in your banking app 'ember peaks'"*).
//
// 🔴 **It lives HERE and is passed to the template as a variable, because it
// CANNOT be written in `emailTemplates.ts`.** `billingName.test.ts` allows the
// ⚠️ Written `app/cart` and not with a trailing star: a star after the slash
// opens a block comment to every `noComments()` reader in the suite, and it
// swallows the declaration below it. That cost a failing test on the first
// run of this file's own guard — the unterminated-comment trap `css.test.ts`
// already records, in a .ts file.
// billing entity in exactly two places — `app/cart` and this file — so a
// literal in the template file fails the build. That constraint produced the
// right shape anyway: the same split `etransferQuestion` / `etransferAnswer`
// already use, so the admin editor can offer it as a placeholder.
//
// 🔴 **It must stay byte-equal to `ET_CONTACT_NAME` in `app/cart/page.tsx`.**
// The cart's red box and this email are the only two surfaces that tell a
// customer what to type, and a customer who orders on the site and pays from
// the inbox reads both. Two spellings is the `trackingUrl()` failure on the one
// field a bank matches literally — pinned by a test that reads both files,
// because nothing else connects them.
const ETRANSFER_CONTACT_NAME = 'EMBER PEAKS';

/** The order fields this email needs — a subset of the stored row. */
export interface PlacedOrder {
  order_number?: string | null;
  name?: string | null;
  items?: OrderLineItem[] | null;
  subtotal?: number | string | null;
  shipping?: number | string | null;
  tax?: number | string | null;
  total?: number | string | null;
  address?: {
    street?: string | null; unit?: string | null; city?: string | null;
    province?: string | null; postal?: string | null;
  } | null;
  payment_method?: string | null;
  payment_status?: string | null;
  /**
   * The card is being charged on our own checkout page, so this email must
   * NOT ask for payment.
   *
   * 🔴 **This existed as a live double-payment hazard.** The order is created
   * before the charge is attempted, so this email went out seconds ahead of
   * the money moving — carrying a "Pay $X by card →" button to Square's
   * hosted invoice page. A customer who had ALREADY been charged could open
   * it, tap through and pay the same order a second time, with the right
   * amount sitting in front of them and nothing anywhere stopping it.
   * Reported from a real test order (ORD-MX43GYR5, 2026-12-01), which landed
   * both this and "Payment received" within seconds of each other.
   *
   * ⚠️ **Scoped to CARD, and e-Transfer and crypto must never adopt it.**
   * There the two emails are genuinely sequential — instructions first, then
   * confirmation hours or days later — and the first is still true when the
   * second arrives. Only the card path sends an instruction that is false on
   * arrival.
   *
   * ⚠️ **False is the SAFE default.** Unset, a card order gets the pay-by-link
   * block exactly as before, which is what a store with no card charging — or
   * one whose charge failed — still needs.
   */
  card_on_page?: boolean | null;
  notes?: string | null;
}

const money = (v: unknown) => Number(v ?? 0).toFixed(2);

/**
 * Subject + html for "your order is placed".
 *
 * ⚠️ The branch is on `payment_method`, and it is the whole difference between
 * the two emails: e-Transfer gets the editable `order_confirmation` template,
 * while card and crypto get an order-RECEIVED email carrying the next step they
 * each need. Sending the wrong one tells a customer their order is confirmed
 * when no money has moved, or asks an e-Transfer customer to visit a card page.
 */
export async function orderPlacedEmail(
  o: PlacedOrder,
  catalog: Product[],
): Promise<{ subject: string; html: string }> {
  const orderNumber = String(o.order_number || '');
  const total = money(o.total);
  const notes = String(o.notes || '').trim();

  // 🔴 Through `orderLines`, never by hand. This used to read
  // `price: product?.price` — the PER-UNIT figure — and `orderItemsHtml` then
  // multiplied it by `qty`, which counts PACKS. So a customer who bought one
  // 100-pack was sent a receipt reading "× 1 · $2.65" under a $238.13 total,
  // and three of them in a row looked like the store had charged for
  // something it had not sent. Reported by a real customer 2026-09-14.
  const itemsTable = orderItemsHtml(orderLines((o.items || []) as OrderLineItem[], catalog));

  // 🔴 **Held as PLAIN TEXT and escaped where it enters HTML, never escaped
  // here.** Every component is typed by the customer at checkout, and this
  // value leaves by two different doors: the hand-built blocks below, which
  // escape it at the interpolation, and `renderEmail`, whose `fill()` escapes
  // every plain string for them. Escaping at construction would double-escape
  // the template path — an address reading `Côte-d&amp;#39;Azur` in the one
  // email a customer checks their own address on.
  const addressLine = [o.address?.street, o.address?.unit, o.address?.city, o.address?.province, o.address?.postal]
    .filter(Boolean).join(', ');
  const addressHtml = escapeHtml(addressLine);

  // 🔴 A PAID ORDER IS NEVER ASKED TO PAY, and this runs BEFORE the method
  // branch because once the money has arrived the method no longer decides a
  // next step — there isn't one.
  //
  // This was live and wrong. `/api/admin/order-email` rebuilds this email from
  // the order row and already selects `payment_status` for a different check,
  // but nothing here read it — so pressing Resend on an order that was ALREADY
  // PAID sent the customer a "Pay $X by card →" button, or an e-Transfer
  // address and security question, for money the store had received. The one
  // moment somebody presses Resend is usually when a customer is confused, so
  // it answered confusion by asking them to pay twice.
  //
  // ⚠️ Hand-built rather than a new admin-editable template key. A template
  // needs a `email_templates` row, every migration here is applied by hand, and
  // a receipt that stays inert until somebody remembers one gets reported as
  // broken. The unpaid paths below are untouched.
  //
  // 🔑 This is also the receipt a charged-at-checkout card order will need —
  // the one Kyle asked for, and portable to whichever processor is settled on,
  // since it says nothing about how the money arrived.
  if (String(o.payment_status || '').toLowerCase() === 'paid') {
    return {
      subject: `Payment received: ${orderNumber}`,
      html: emailWrapper(`
        <h2 style="margin:0 0 6px;font-size:22px;color:#111">Payment received</h2>
        <p style="margin:0 0 24px;color:#6b7280">Thanks ${escapeHtml(String(o.name || ''))} — your payment has landed and your order is confirmed. Nothing further is needed from you.</p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px">${itemsTable}</table>
        <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order number</td><td style="padding:4px 0;text-align:right;font-weight:600;font-family:monospace">${orderNumber}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Paid</td><td style="padding:4px 0;text-align:right;font-weight:700;font-size:16px">$${total} CAD</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td><td style="padding:4px 0;text-align:right;color:#374151">${addressHtml}</td></tr>
          ${notes ? `<tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Your note</td><td style="padding:4px 0;text-align:right;color:#374151">${escapeHtml(notes)}</td></tr>` : ''}
        </table>
        <p style="margin:0;font-size:13px;color:#9ca3af">We'll email tracking as soon as it ships, usually within 1–2 business days. Questions? Reply to this email.</p>
      `),
    };
  }

  if (o.payment_method === 'etransfer') {
    // 🔴 Read HERE rather than taken as an argument, so no call site can forget
    // it. This email is built from two places — checkout and the admin's Resend
    // button — and a parameter one of them omits is silent: the receipt simply
    // carries the compiled-in default, which is the stale password this whole
    // setting exists to stop. Same reasoning as `defaultParcel`'s lines.
    // ⚠️ Inside the branch, so a card or crypto order costs no extra read.
    const pay = await getEtransferPayment(createServiceClient());
    return renderEmail('order_confirmation', {
      name: o.name ?? '',
      orderNumber,
      // `rawHtml`, because this one IS markup — built by `orderItemsHtml`,
      // which escapes each product label itself.
      itemsTable: rawHtml(itemsTable),
      subtotal: money(o.subtotal),
      shippingAmt: money(o.shipping),
      taxAmt: money(o.tax),
      total,
      addressLine,
      etransferEmail: SITE.etransferEmail,
      // 🔴 Supplied unconditionally, like the two below: an unfilled `{{…}}`
      // renders as literal braces in a customer's inbox, and the template is
      // admin-editable, so the stored row and the code can disagree about
      // which placeholders exist.
      etransferContactName: ETRANSFER_CONTACT_NAME,
      // 🔴 The account came off autodeposit on 2026-10-25, so Interac requires
      // the sender to set a security question. Supplied even while autodeposit
      // is ON: an unfilled `{{…}}` placeholder renders as literal braces in a
      // customer's inbox, and the template is admin-editable, so the row and
      // the code can disagree about which placeholders exist.
      // 🔑 This is the ONE surface that is never stale — it is rendered on the
      // server from whatever is stored at send time, with no fallback path to
      // go wrong. See `etransferPaymentServer.ts`.
      etransferQuestion: pay.question,
      etransferAnswer: pay.answer,
    });
  }

  // Card / crypto: an order-received email with the matching next step.
  // 🔴 `absoluteUrl()`, never a hand-rolled env read with its own fallback.
  // This line used to be `process.env.NEXT_PUBLIC_SITE_URL ||
  // 'https://7ohyea.vercel.app'`, so with the variable unset the "Pay by
  // card" button in the order email pointed at the preview origin — which
  // carries Vercel Authentication, so the customer clicking Pay reached a
  // Vercel LOGIN PAGE and could not pay at all. Found on launch day, live.
  // Every other fallback in the codebase names the real domain; this one
  // was the outlier, and the whole point of SITE_URL being a constant in
  // seo.ts is that no call site gets to invent its own answer.
  const payUrl = absoluteUrl('/pay');

  // 🔴 A CARD CHARGED ON OUR OWN PAGE IS NEVER SENT A PAY BUTTON. See
  // `card_on_page` above: this email leaves before the charge is attempted, so
  // a link here is an invitation to pay an order that is about to be — or has
  // already been — paid, on a hosted page that would happily take the money a
  // second time.
  //
  // ⚠️ It promises a receipt rather than claiming the payment succeeded,
  // because at the moment this is written NOBODY KNOWS. The charge is still
  // in flight; saying "payment confirmed" here would be the same class of
  // false statement in the other direction, and a declined card would then
  // have been told its order was paid for.
  const cardOnPage = o.payment_method === 'card' && o.card_on_page === true;
  const payBlock = cardOnPage
    ? `<div style="background:#eaf4ef;border-radius:8px;padding:16px 18px;margin-bottom:24px">
             <p style="margin:0 0 8px;font-size:14px;color:#0f6e47;font-weight:600">Your card payment is being confirmed</p>
             <p style="margin:0;font-size:13px;color:#374151;line-height:1.55">You entered your card at checkout, so there is nothing further to do. We'll email your receipt in a moment. Your statement will show <strong>&ldquo;Ember Peaks Inc.&rdquo;</strong></p>
           </div>`
    : o.payment_method === 'card'
    ? `<div style="background:#eaf4ef;border-radius:8px;padding:16px 18px;margin-bottom:24px">
             <p style="margin:0 0 8px;font-size:14px;color:#0f6e47;font-weight:600">Complete your card payment</p>
             <p style="margin:0 0 12px;font-size:13px;color:#374151;line-height:1.55">Pay <strong>$${total} CAD</strong> on our secure card page, entering your order total as the amount. Your statement will show <strong>&ldquo;Ember Peaks Inc.&rdquo;</strong></p>
             <a href="${payUrl}" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px">Pay $${total} by card →</a>
           </div>`
    : `<div style="background:#eaf4ef;border-radius:8px;padding:16px 18px;margin-bottom:24px">
             <p style="margin:0 0 8px;font-size:14px;color:#0f6e47;font-weight:600">Complete your crypto payment</p>
             <p style="margin:0;font-size:13px;color:#374151;line-height:1.55">Convert <strong>$${total} CAD</strong> to USD and send it to the wallet shown on your order screen, then email <strong>${SITE.contactEmail}</strong> with your order number <strong>${orderNumber}</strong> so we can confirm it.</p>
           </div>`;

  return {
    subject: `Order received: ${orderNumber}`,
    html: emailWrapper(`
        <h2 style="margin:0 0 6px;font-size:22px;color:#111">We received your order</h2>
        <p style="margin:0 0 24px;color:#6b7280">Hi ${escapeHtml(String(o.name || ''))}, your order is placed.${cardOnPage ? '' : ' Complete your payment to confirm it.'}</p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px">${itemsTable}</table>
        <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order number</td><td style="padding:4px 0;text-align:right;font-weight:600;font-family:monospace">${orderNumber}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Total</td><td style="padding:4px 0;text-align:right;font-weight:700;font-size:16px">$${total} CAD</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td><td style="padding:4px 0;text-align:right;color:#374151">${addressHtml}</td></tr>
          ${notes ? `<tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Your note</td><td style="padding:4px 0;text-align:right;color:#374151">${escapeHtml(notes)}</td></tr>` : ''}
        </table>
        ${payBlock}
        <p style="margin:0;font-size:13px;color:#9ca3af">Order will be fulfilled within 1–2 business days of payment. Questions? Reply to this email.</p>
      `),
  };
}
