import { createServiceClient } from './supabase';
import { RED } from '@/config/brand';
import { emailWrapper, escapeHtml } from './email';

// ── Editable customer emails ────────────────────────────────────────────────
// Every customer-facing email is defined here as a default (subject + body).
// The admin "Emails" section can override any of these in the email_templates
// table; renderEmail() uses the saved version when present and otherwise falls
// back to the default below — so emails keep working even before the table
// exists or is customized. {{placeholders}} are filled in at send time.

export type TemplateKey =
  | 'welcome'
  | 'order_confirmation'
  | 'payment_received'
  | 'shipped'
  | 'abandoned_cart'
  | 'password_reset'
  | 'member_invite'
  | 'reorder_reminder';

export interface TemplateMeta {
  label: string;
  description: string;
  placeholders: { key: string; desc: string }[];
  subject: string;
  body: string;
}

export const DEFAULT_TEMPLATES: Record<TemplateKey, TemplateMeta> = {
  // 🔴 Owner-approved 2026-11-28 brief: an account is not sold with an offer.
  // This row promised "member-only offers" (and a newsletter the customer never
  // opted into — creating an account is not CASL consent to marketing), so it
  // now names an account feature instead. The footer's wording is unchanged
  // (owner, 2026-11-25: do not change the testing wording). ⚠️ A copy saved in /admin →
  // Emails overrides this default and must be checked by hand.
  welcome: {
    label: 'Welcome',
    description: 'Sent right after a customer creates an account.',
    placeholders: [
      { key: 'firstName', desc: "Customer's first name" },
      { key: 'shopUrl', desc: 'Link to the shop' },
    ],
    subject: 'Welcome to 7OHYEA',
    body: `
      <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#df413f;font-weight:700">Welcome aboard</p>
      <h1 style="margin:0 0 12px;font-size:23px;color:#111">Welcome, {{firstName}}</h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#374151">
        Your 7OHYEA account is ready. Thanks for joining. Here's what you can do from your account:
      </p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 22px">
        <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">📦 &nbsp;Track your orders and shipping</td></tr>
        <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">🔁 &nbsp;Reorder your favourites in one tap</td></tr>
        <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">📍 &nbsp;Save addresses for faster checkout</td></tr>
        <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">❤️ &nbsp;Save products to come back to</td></tr>
      </table>
      <div style="text-align:center;margin:6px 0 4px">
        <a href="{{shopUrl}}" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:999px">Browse the catalog →</a>
      </div>
      <p style="margin:22px 0 0;font-size:12px;color:#9ca3af;line-height:1.5">
        Research-grade, lab-tested 7-hydroxymitragynine, shipped from beautiful BC. Products are for laboratory and research use only, not for human consumption. Questions? Just reply to this email.
      </p>`,
  },

  order_confirmation: {
    label: 'Order received (e-Transfer)',
    description: 'Sent to the customer when they place an e-Transfer order.',
    placeholders: [
      { key: 'name', desc: "Customer's name" },
      { key: 'orderNumber', desc: 'Order number' },
      { key: 'itemsTable', desc: 'The list of items (auto-generated)' },
      { key: 'subtotal', desc: 'Items subtotal (before tax/shipping), e.g. 30.00' },
      { key: 'shippingAmt', desc: 'Shipping charge, e.g. 12.00' },
      { key: 'taxAmt', desc: 'Sales tax for their province, e.g. 5.04' },
      { key: 'total', desc: 'Order total, e.g. 42.00' },
      { key: 'addressLine', desc: 'Shipping address' },
      { key: 'etransferEmail', desc: 'e-Transfer recipient email' },
      { key: 'etransferContactName', desc: 'What to save the payee as in their banking app' },
      { key: 'etransferQuestion', desc: 'Security question the customer must set' },
      { key: 'etransferAnswer', desc: 'Answer to that security question' },
    ],
    subject: 'Order received: {{orderNumber}}',
    body: `
      <h2 style="margin:0 0 6px;font-size:22px;color:#111">We received your order</h2>
      <p style="margin:0 0 24px;color:#6b7280">Hi {{name}}, your order is placed. Complete your e-Transfer to confirm it.</p>

      <table style="width:100%;border-collapse:collapse;margin-bottom:20px">{{itemsTable}}</table>

      <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
        <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order number</td><td style="padding:4px 0;text-align:right;font-weight:600;font-family:monospace">{{orderNumber}}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Subtotal</td><td style="padding:4px 0;text-align:right">$\{{subtotal}}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Shipping</td><td style="padding:4px 0;text-align:right">$\{{shippingAmt}}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Tax</td><td style="padding:4px 0;text-align:right">$\{{taxAmt}}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Total</td><td style="padding:4px 0;text-align:right;font-weight:700;font-size:16px">$\{{total}} CAD</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td><td style="padding:4px 0;text-align:right;color:#374151">{{addressLine}}</td></tr>
      </table>

      <div style="background:#fef3c7;border-radius:8px;padding:16px 18px;margin-bottom:24px">
        <p style="margin:0;font-size:14px;color:#b45309;font-weight:600">Action required: send your e-Transfer</p>
        <table style="width:100%;border-collapse:collapse;margin-top:10px">
          <tr><td style="padding:3px 0;font-size:13px;color:#374151;width:90px">Send to</td><td style="padding:3px 0;font-size:13px;font-weight:600">{{etransferEmail}}</td></tr>
          <tr><td style="padding:3px 0;font-size:13px;color:#374151">Contact name</td><td style="padding:3px 0;font-size:13px;font-weight:600">{{etransferContactName}}</td></tr>
          <tr><td style="padding:3px 0;font-size:13px;color:#374151">Amount</td><td style="padding:3px 0;font-size:13px;font-weight:600">$\{{total}} CAD</td></tr>
          <tr><td style="padding:3px 0;font-size:13px;color:#374151">Message</td><td style="padding:3px 0;font-size:13px;font-weight:600;font-family:monospace">{{orderNumber}}</td></tr>
          <tr><td style="padding:3px 0;font-size:13px;color:#374151">Security question</td><td style="padding:3px 0;font-size:13px;font-weight:600">{{etransferQuestion}} <span style="background:#ffe9a8;color:#3d2c00;border:1px solid #e8c766;border-radius:999px;padding:1px 6px;font-size:10px;font-weight:800;letter-spacing:.08em">NEW</span></td></tr>
          <tr><td style="padding:3px 0;font-size:13px;color:#374151">Answer</td><td style="padding:3px 0;font-size:13px;font-weight:600">{{etransferAnswer}} <span style="background:#ffe9a8;color:#3d2c00;border:1px solid #e8c766;border-radius:999px;padding:1px 6px;font-size:10px;font-weight:800;letter-spacing:.08em">NEW</span></td></tr>
        </table>
        <p style="margin:10px 0 0;font-size:13px;color:#b45309;line-height:1.5"><strong>Save the payee in your banking app as {{etransferContactName}}.</strong> Your bank may show a different registered name instead — that is fine.</p>
        <p style="margin:6px 0 0;font-size:13px;color:#b45309;line-height:1.5"><strong>Your bank will ask you to set a security question.</strong> Use exactly the two above — we cannot accept the transfer otherwise.</p>
      </div>

      <p style="margin:0;font-size:13px;color:#9ca3af">Order will be fulfilled within 1–2 business days of payment. Questions? Reply to this email.</p>`,
  },

  payment_received: {
    label: 'Payment received',
    description: "Sent when you mark an order paid in the admin.",
    placeholders: [
      { key: 'orderNumber', desc: 'Order number' },
      { key: 'total', desc: 'Order total, e.g. 42.00' },
    ],
    subject: 'Payment received: order {{orderNumber}}',
    body: `
      <h1 style="margin:0 0 12px;font-size:22px;color:#111">Payment received ✓</h1>
      <p style="margin:0 0 10px;color:#374151;line-height:1.6">We've received payment for order <strong>{{orderNumber}}</strong>. It's now being prepared for shipment. You'll get another email with tracking once it ships.</p>
      <p style="margin:0;color:#374151">Total: <strong>$\{{total}} CAD</strong></p>`,
  },

  shipped: {
    label: 'Order processed',
    description: 'Sent when you buy a label or mark an order fulfilled. It fires when the LABEL exists, which is before the carrier has the parcel — the copy must not promise a scan that has not happened.',
    placeholders: [
      { key: 'orderNumber', desc: 'Order number' },
      { key: 'carrierText', desc: '" via Canada Post" (auto, may be blank)' },
      { key: 'trackingBlock', desc: 'Tracking number + track button (auto-generated)' },
    ],
    // 🔴 Kyle's own words, asked for twice (2026-09-14 and again, marked URGENT,
    // 2026-09-15): *"needs to say something like 'your order has been processed
    // and will ship soon'"*. The first pass wrote "packed and on its way", which
    // is closer than "has shipped" and still says the parcel is MOVING — which
    // is the exact claim he is objecting to, because this email fires when the
    // label is printed and the carrier has not collected anything yet. A
    // customer who reads "on its way", clicks tracking and sees nothing writes
    // in; that is the support reply this copy exists to prevent.
    //
    // ⚠️ Do not put "shipped", "on its way" or "dispatched" back. The state
    // being described is: label bought, parcel not yet handed over.
    subject: 'Your order has been processed: {{orderNumber}}',
    body: `
      <h1 style="margin:0 0 12px;font-size:22px;color:#111">Your order has been processed 📦</h1>
      <p style="margin:0 0 14px;color:#374151;line-height:1.6">Order <strong>{{orderNumber}}</strong> has been processed and will ship soon{{carrierText}}.</p>
      {{trackingBlock}}`,
  },

  abandoned_cart: {
    label: 'Abandoned-cart reminder',
    description: 'Sent by the daily cron to customers who left checkout without ordering.',
    placeholders: [
      { key: 'itemsTable', desc: 'The items they left (auto-generated)' },
      { key: 'code', desc: 'Discount code, e.g. COMEBACK5' },
      { key: 'min', desc: 'Minimum order for the code, e.g. 25' },
      { key: 'cartUrl', desc: 'Link back to the cart' },
    ],
    subject: "You left something in your cart. Here's $5 off",
    body: `
      <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#df413f;font-weight:700">Still thinking it over?</p>
      <h1 style="margin:0 0 12px;font-size:23px;color:#111">You left something in your cart</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151">
        Your cart is still saved. To help you finish up, here's <strong>$5 off</strong> your order.
      </p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:8px">{{itemsTable}}</table>
      <div style="margin:22px 0;padding:18px 20px;background:#fdf1f2;border:1px dashed #df413f;border-radius:10px;text-align:center">
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin-bottom:4px">Your discount code</div>
        <div style="font-size:24px;font-weight:800;letter-spacing:0.04em;color:#df413f;font-family:ui-monospace,monospace">{{code}}</div>
        <div style="font-size:12px;color:#9ca3af;margin-top:4px">$5 off orders over $\{{min}} · apply at checkout</div>
      </div>
      <div style="text-align:center;margin:8px 0 4px">
        <a href="{{cartUrl}}" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:999px">Complete your order →</a>
      </div>
      <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;line-height:1.5">
        If you've already ordered, please ignore this email. Products are for laboratory and research use only.
      </p>`,
  },
  // 🔴 THE TWO BELOW ARE AUTH EMAILS, and they carry a risk the others do not:
  // if `{{link}}` is edited out of one, password reset silently stops working
  // for every customer and nothing anywhere reports it. `/api/admin/email-templates`
  // refuses to save either without it, for that reason.

  password_reset: {
    label: 'Password reset',
    description: 'Sent when a customer uses "Forgot password". Must contain {{link}}.',
    placeholders: [
      { key: 'link', desc: 'The set-password link (required — include it at least twice)' },
      { key: 'expiry', desc: 'How long the link lasts, e.g. 24 hours (auto)' },
    ],
    subject: 'Reset your 7OHYEA password',
    body: `
      <p style="margin:0 0 16px;font-size:15px;color:#111">Hi,</p>
      <p style="margin:0 0 20px;font-size:15px;color:#374151;line-height:1.6">Someone asked to reset the password on your 7OHYEA account. Tap the button below to choose a new one.</p>
      <p style="margin:0 0 22px"><a href="{{link}}" style="display:inline-block;background:${RED};color:#fff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:8px;font-size:15px">Choose a new password</a></p>
      <p style="margin:0 0 8px;font-size:13px;color:#6b7280">If the button does not work, copy this address into your browser:</p>
      <p style="margin:0 0 24px;font-size:12px;color:#374151;word-break:break-all;font-family:ui-monospace,Menlo,Consolas,monospace">{{link}}</p>
      <p style="margin:0;font-size:13px;color:#6b7280;line-height:1.6">This link expires in {{expiry}} and can be used once. <strong style="color:#374151">If you didn't ask for this, you can ignore this email</strong> — your password stays as it is.</p>`,
  },

  member_invite: {
    label: 'Old site member — account moved',
    description: 'Sent by Customers → Migrate old site members. Must contain {{link}}.',
    placeholders: [
      { key: 'link', desc: 'The set-password link (required — include it at least twice)' },
      { key: 'expiry', desc: 'How long the link lasts, e.g. 24 hours (auto)' },
    ],
    subject: 'Your 7OHYEA account has moved — set a password',
    body: `
      <p style="margin:0 0 16px;font-size:15px;color:#111">Hi,</p>
      <p style="margin:0 0 18px;font-size:15px;color:#374151;line-height:1.6">We have rebuilt the 7OHYEA store, and your account has moved across with it. The one thing that could not come with it is your password — those are stored scrambled and cannot be transferred — so you will need to set a new one before you can sign in.</p>
      <p style="margin:0 0 22px"><a href="{{link}}" style="display:inline-block;background:${RED};color:#fff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:8px;font-size:15px">Set your password</a></p>
      <p style="margin:0 0 8px;font-size:13px;color:#6b7280">If the button does not work, copy this address into your browser:</p>
      <p style="margin:0 0 22px;font-size:12px;color:#374151;word-break:break-all;font-family:ui-monospace,Menlo,Consolas,monospace">{{link}}</p>
      <p style="margin:0;font-size:13px;color:#6b7280;line-height:1.6"><strong style="color:#374151">This link expires after {{expiry}}.</strong> If it has, use <a href="https://7ohyea.ca/account/forgot-password" style="color:${RED}">Forgot password</a> on the site and we will send a fresh one — your account is there waiting either way.</p>`,
  },

  // ── Reorder reminder (item 7c, owner-approved 2026-11-28 brief) ───────────
  // Sent by /api/cron/reorder-reminder REORDER_REMINDER_DAYS after the last
  // order arrived, ONLY to addresses on the subscriber list and not suppressed
  // — it is a commercial message, so CASL express consent applies.
  // 🔴 No discount, no code, no usage / dose / effect wording: the brief rules
  // all of it out, and a "restock" email is exactly where it would creep in.
  // 🔴 `{{unsubscribeUrl}}` is the signed one-click link. The cron re-adds it if
  // an /admin edit removes it (`ensureUnsubscribe`), but keep it in the body.
  reorder_reminder: {
    label: 'Reorder reminder',
    description: 'Sent by the daily cron a few weeks after a subscribed customer\'s last order arrived.',
    placeholders: [
      { key: 'accountUrl', desc: 'Link to their account, where past orders can be reordered' },
      { key: 'unsubscribeUrl', desc: 'Signed one-click unsubscribe link (required)' },
    ],
    subject: 'Time to restock?',
    body: `
      <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#df413f;font-weight:700">Time to restock?</p>
      <h1 style="margin:0 0 12px;font-size:23px;color:#111">Ready when you are</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151">
        It's been a few weeks since your last order. Same recipe, same lot testing.
      </p>
      <div style="text-align:center;margin:6px 0 4px">
        <a href="{{accountUrl}}" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:999px">Reorder from your account →</a>
      </div>
      <p style="margin:22px 0 0;font-size:12px;color:#9ca3af;line-height:1.5">
        You're getting this because you subscribed to 7OHYEA emails. <a href="{{unsubscribeUrl}}" style="color:#9ca3af;text-decoration:underline">Unsubscribe</a>. Products are for laboratory and research use only, not for human consumption.
      </p>`,
  },
};

/**
 * A value that is ALREADY HTML and must not be escaped again.
 *
 * 🔴 **The type is the guard.** `fill()` escapes every plain string, so the
 * only way to get raw markup into an email is to say so here, in the one
 * place a reader is looking at the markup anyway. Forgetting to wrap a
 * genuinely-HTML value renders it as visible tags — ugly, obvious, and
 * SAFE. Forgetting the opposite way is impossible, which is the whole point:
 * an allow-list of placeholder NAMES would be a hand-written list standing
 * next to the code it checks, and adding a name to it silently widens trust.
 */
export interface RawHtml { __html: string }
export const rawHtml = (html: string): RawHtml => ({ __html: html });

/** What a template placeholder may be given. Plain strings are escaped. */
export type EmailVar = string | RawHtml;

/**
 * Substitute `{{placeholders}}`, ESCAPING every plain string value.
 *
 * 🔴 **This did no escaping at all, and that was a live HTML-injection hole.**
 * Every value here comes from somewhere a person types: the customer's own
 * name and shipping address at checkout, a carrier string and tracking number
 * entered by hand in `/admin`. They were interpolated raw into an email the
 * customer then opens. An address line carrying `<` broke the markup of the
 * receipt at best; at worst it is script in a message sent from the store's
 * own DKIM-signed domain, which is precisely the trust an email client extends
 * to us and not to a stranger.
 *
 * ⚠️ **Escaping `&` is correct here, including inside an `href`.** A browser
 * decodes `&amp;` back to `&` when it follows the link, and `emailText.ts`
 * decodes entities for the plain-text part (hrefs included), so a URL with
 * query parameters survives both halves of the message intact.
 */
export function fill(str: string, vars: Record<string, EmailVar>): string {
  return str.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => {
    if (!(k in vars)) return '';
    const v = vars[k];
    return typeof v === 'string' ? escapeHtml(v) : v.__html;
  });
}

/**
 * Render a customer email: pulls the admin-saved subject/body if present,
 * otherwise the default above, fills placeholders, and wraps the body in the
 * branded shell. Never throws — falls back to defaults on any error.
 */
export async function renderEmail(
  key: TemplateKey,
  vars: Record<string, EmailVar>,
): Promise<{ subject: string; html: string }> {
  let subject = DEFAULT_TEMPLATES[key].subject;
  let body = DEFAULT_TEMPLATES[key].body;
  try {
    const sb = createServiceClient();
    const { data } = await sb.from('email_templates').select('subject,body').eq('key', key).maybeSingle();
    if (data?.subject) subject = data.subject;
    if (data?.body) body = data.body;
  } catch {
    /* table missing / not customized → defaults */
  }
  return { subject: fill(subject, vars), html: emailWrapper(fill(body, vars)) };
}
