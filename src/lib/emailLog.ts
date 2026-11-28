// Which emails the store has actually sent, and what the provider said about
// each one.
//
// 🔴 **Why this exists.** Kyle, 2026-09-18: *"still getting too many people not
// getting their confirmation/tracking emails, can we look at using a different
// company for sending out these emails"*. Nothing in the store recorded which
// email went to which customer, so "too many people" could not be turned into a
// list of who — and with no list there is no way to tell the two possible
// causes apart:
//
//   • the provider REFUSED the mail (quota, rate limit, unverified domain) —
//     changing provider or tier fixes it;
//   • the provider ACCEPTED it and it was filtered into a spam folder —
//     changing provider makes it WORSE, because a fresh sending domain starts
//     with no reputation and is filtered harder for weeks.
//
// Those need opposite decisions, and the store was unable to say which it was.
// `error_log` carries the refusals, but only as a deduplicated count with no
// recipient on it, so it cannot answer "did THIS customer's receipt go out?".
//
// 🔑 **`provider_id` is the field that earns this table.** Resend returns a
// message id on every accepted send and the code used to throw it away. It is
// the handle that looks a message up in Resend's own dashboard, where the
// delivered / bounced / complained verdict lives — the one thing neither this
// database nor a session here can see. Without it, a row saying `sent` means
// only "Resend took it", and the trail stops.
//
// ⚠️ **Import-free**, because `/admin` is a client component and renders these
// labels. Same rule as `shippingRates.ts` / `fx.ts` / `packStock.ts` /
// `fulfilmentCopy.ts`.

/**
 * Every kind of mail the store sends.
 *
 * ⚠️ The first three deliberately match `TemplateKey` in `emailTemplates.ts`,
 * because those are the three an admin can RESEND for an order and the resend
 * route looks the template up by this value. Renaming one of them silently
 * breaks that lookup — `ORDER_EMAIL_KINDS` below is what the route iterates, so
 * keep the two in step.
 */
export type EmailKind =
  // Customer, about one order — the resendable three.
  | 'order_confirmation'
  | 'payment_received'
  | 'shipped'
  // Customer, not about an order.
  | 'welcome'
  | 'abandoned_cart'
  | 'password_reset'
  | 'member_invite'
  | 'subscribe_welcome'
  | 'welcome_offer'
  | 'restock_alert'
  | 'reorder_reminder'
  | 'loyalty_expiring'
  | 'loyalty_expired'
  | 'loyalty_winback'
  | 'campaign'
  | 'campaign_test'
  | 'contact_ack'
  // Internal: to the store, never to a customer.
  | 'admin_order'
  | 'admin_inquiry'
  | 'admin_chat'
  | 'admin_review'
  | 'admin_digest'
  | 'admin_error'
  | 'template_test';

/**
 * The kinds an admin may resend from an order's row.
 *
 * 🔴 Only these three, and the reason is that each is rebuilt from the ORDER as
 * it stands now. A campaign or a password reset has no order behind it to
 * rebuild from, and re-sending a password reset from an admin screen would mint
 * a fresh credential-bearing link on someone else's behalf.
 */
export const ORDER_EMAIL_KINDS = ['order_confirmation', 'payment_received', 'shipped'] as const;
export type OrderEmailKind = typeof ORDER_EMAIL_KINDS[number];

export function isOrderEmailKind(v: unknown): v is OrderEmailKind {
  return typeof v === 'string' && (ORDER_EMAIL_KINDS as readonly string[]).includes(v);
}

/** Human labels for the admin screen. */
export const EMAIL_KIND_LABELS: Record<EmailKind, string> = {
  order_confirmation: 'Order confirmation',
  payment_received: 'Payment received',
  shipped: 'Shipped / tracking',
  welcome: 'Account welcome',
  abandoned_cart: 'Abandoned cart',
  password_reset: 'Password reset',
  member_invite: 'Member invite',
  subscribe_welcome: 'Newsletter signup',
  welcome_offer: 'First-order code',
  restock_alert: 'Back in stock',
  reorder_reminder: 'Reorder reminder',
  loyalty_expiring: 'Points expiring soon',
  loyalty_expired: 'Points expired',
  loyalty_winback: 'Points waiting',
  campaign: 'Campaign',
  campaign_test: 'Campaign test',
  contact_ack: 'Contact acknowledgement',
  admin_order: 'Admin: new order',
  admin_inquiry: 'Admin: form inquiry',
  admin_chat: 'Admin: chat message',
  admin_review: 'Admin: review to approve',
  admin_digest: 'Admin: subscriber digest',
  admin_error: 'Admin: error alert',
  template_test: 'Template test',
};

export function emailKindLabel(kind: string): string {
  return EMAIL_KIND_LABELS[kind as EmailKind] ?? kind;
}

export interface EmailLogRow {
  id: number;
  created_at: string;
  kind: string;
  to_email: string;
  subject: string;
  status: 'sent' | 'failed';
  provider_id: string | null;
  error: string | null;
  order_number: string | null;
}
