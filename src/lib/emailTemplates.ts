import { createServiceClient } from './supabase';
import { emailWrapper } from './email';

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
  | 'abandoned_cart';

export interface TemplateMeta {
  label: string;
  description: string;
  placeholders: { key: string; desc: string }[];
  subject: string;
  body: string;
}

export const DEFAULT_TEMPLATES: Record<TemplateKey, TemplateMeta> = {
  welcome: {
    label: 'Welcome',
    description: 'Sent right after a customer creates an account.',
    placeholders: [
      { key: 'firstName', desc: "Customer's first name" },
      { key: 'shopUrl', desc: 'Link to the shop' },
    ],
    subject: 'Welcome to 7OHYEA',
    body: `
      <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#a4122b;font-weight:700">Welcome aboard</p>
      <h1 style="margin:0 0 12px;font-size:23px;color:#111">Welcome, {{firstName}}</h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#374151">
        Your 7OHYEA account is ready. Thanks for joining — here's what you can do from your account:
      </p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 22px">
        <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">📦 &nbsp;Track your orders and shipping</td></tr>
        <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">🔁 &nbsp;Reorder your favourites in one tap</td></tr>
        <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">📍 &nbsp;Save addresses for faster checkout</td></tr>
        <tr><td style="padding:7px 0;font-size:14.5px;color:#374151">✉️ &nbsp;Get new-batch alerts and member-only offers</td></tr>
      </table>
      <div style="text-align:center;margin:6px 0 4px">
        <a href="{{shopUrl}}" style="display:inline-block;background:#a4122b;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:999px">Browse the catalog →</a>
      </div>
      <p style="margin:22px 0 0;font-size:12px;color:#9ca3af;line-height:1.5">
        Research-grade, lab-tested 7-hydroxymitragynine, shipped from beautiful BC. Products are for laboratory and research use only — not for human consumption. Questions? Just reply to this email.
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
    ],
    subject: 'Order received — {{orderNumber}}',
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
        <p style="margin:0;font-size:14px;color:#b45309;font-weight:600">Action required — send your e-Transfer</p>
        <table style="width:100%;border-collapse:collapse;margin-top:10px">
          <tr><td style="padding:3px 0;font-size:13px;color:#374151;width:90px">Send to</td><td style="padding:3px 0;font-size:13px;font-weight:600">{{etransferEmail}}</td></tr>
          <tr><td style="padding:3px 0;font-size:13px;color:#374151">Amount</td><td style="padding:3px 0;font-size:13px;font-weight:600">$\{{total}} CAD</td></tr>
          <tr><td style="padding:3px 0;font-size:13px;color:#374151">Message</td><td style="padding:3px 0;font-size:13px;font-weight:600;font-family:monospace">{{orderNumber}}</td></tr>
        </table>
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
    subject: 'Payment received — order {{orderNumber}}',
    body: `
      <h1 style="margin:0 0 12px;font-size:22px;color:#111">Payment received ✓</h1>
      <p style="margin:0 0 10px;color:#374151;line-height:1.6">We've received payment for order <strong>{{orderNumber}}</strong>. It's now being prepared for shipment — you'll get another email with tracking once it ships.</p>
      <p style="margin:0;color:#374151">Total: <strong>$\{{total}} CAD</strong></p>`,
  },

  shipped: {
    label: 'Order shipped',
    description: 'Sent when you mark an order fulfilled in the admin.',
    placeholders: [
      { key: 'orderNumber', desc: 'Order number' },
      { key: 'carrierText', desc: '" via Canada Post" (auto, may be blank)' },
      { key: 'trackingBlock', desc: 'Tracking number + track button (auto-generated)' },
    ],
    subject: 'Your order has shipped — {{orderNumber}}',
    body: `
      <h1 style="margin:0 0 12px;font-size:22px;color:#111">Your order is on its way 📦</h1>
      <p style="margin:0 0 14px;color:#374151;line-height:1.6">Order <strong>{{orderNumber}}</strong> has shipped{{carrierText}}.</p>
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
    subject: "You left something in your cart — here's $5 off",
    body: `
      <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#a4122b;font-weight:700">Still thinking it over?</p>
      <h1 style="margin:0 0 12px;font-size:23px;color:#111">You left something in your cart</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151">
        Your cart is still saved. To help you finish up, here's <strong>$5 off</strong> your order.
      </p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:8px">{{itemsTable}}</table>
      <div style="margin:22px 0;padding:18px 20px;background:#fdf1f2;border:1px dashed #a4122b;border-radius:10px;text-align:center">
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin-bottom:4px">Your discount code</div>
        <div style="font-size:24px;font-weight:800;letter-spacing:0.04em;color:#a4122b;font-family:ui-monospace,monospace">{{code}}</div>
        <div style="font-size:12px;color:#9ca3af;margin-top:4px">$5 off orders over $\{{min}} · apply at checkout</div>
      </div>
      <div style="text-align:center;margin:8px 0 4px">
        <a href="{{cartUrl}}" style="display:inline-block;background:#a4122b;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:999px">Complete your order →</a>
      </div>
      <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;line-height:1.5">
        If you've already ordered, please ignore this email. Products are for laboratory and research use only.
      </p>`,
  },
};

function fill(str: string, vars: Record<string, string>): string {
  return str.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => (k in vars ? vars[k] : ''));
}

/**
 * Render a customer email: pulls the admin-saved subject/body if present,
 * otherwise the default above, fills placeholders, and wraps the body in the
 * branded shell. Never throws — falls back to defaults on any error.
 */
export async function renderEmail(
  key: TemplateKey,
  vars: Record<string, string>,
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
