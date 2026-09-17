// Default chat FAQ + canned replies. Used as fallbacks when the admin hasn't
// customised them in site_content (keys: chat_faqs, chat_canned).

import { SITE } from '../config/site';

/**
 * The widget's automatic first reply.
 *
 * 🔴 **It was written out in TWO files and had already drifted** — the admin
 * editor's copy said "as soon as possible — usually within a few hours" and the
 * chat route's said "as soon as possible, usually within a few hours". So the
 * text the owner previewed in /admin was not the text a customer received.
 * Same shape as every other duplicated string in this codebase.
 *
 * 🔴 **The address is `SITE.contactEmail` and must never be a literal.**
 * `contactEmail.test.ts` sweeps every `.ts`/`.tsx` for email literals for
 * exactly this reason: an address hardcoded here is one nobody finds when it
 * changes, and a customer writes to a dead mailbox.
 *
 * ⚠️ **A STORED `site_content` row overrides this**, and that is how an old
 * `marketing…` address survived on the live widget while every file in `src/`
 * pointed at the right one (reported 2026-09-17). No code search reaches the
 * database. `2026_09_chat_autoreply_address.sql` repairs the stored row —
 * and this is the THIRD time a retired value has outlived the code in these
 * same rows, after free shipping and the Standard/Express service menu.
 * **When anything customer-facing changes, read `site_content` in the same
 * pass.**
 */
export const DEFAULT_AUTOREPLY =
  `Thanks for reaching out! 🌿 A team member will get back to you as soon as possible, usually within a few hours. For anything urgent, email ${SITE.contactEmail}.`;

export interface ChatFaq { q: string; a: string; }
export interface ChatCanned { label: string; text: string; }

export const DEFAULT_FAQS: ChatFaq[] = [
  // "Standard 2–4 business days, Express 1–2" described a service menu checkout
  // has never offered — there is one flat rate and nothing to choose. Same
  // correction as the /shipping page and cities.ts.
  //
  // ⚠️ It says HOLIDAY as well as weekend, because ShippingCountdown steps over
  // statutory holidays and names the one it skipped. Without this clause the
  // widget promised Monday dispatch on the Friday before Labour Day while the
  // countdown on the same screen said "closed Labour Day" — the site
  // contradicting itself, which is worse than either answer alone.
  { q: 'Shipping times?', a: 'We ship from within Canada (BC). Orders placed before 2:00 PM PT on a business day are dispatched the same day. There is no weekend or statutory-holiday dispatch, so a Friday-afternoon, weekend or holiday order goes out on the next business day. Most addresses get the parcel within 2–4 business days after that, often faster in BC. Tracking is emailed once it ships.' },
  { q: 'Shipping cost?', a: 'Shipping is calculated from your delivery address at checkout, and the exact amount is shown in your order summary before you pay. Everything ships tracked from within Canada.' },
  { q: 'Payment methods?', a: 'We accept Interac e-Transfer, credit or debit card (Visa, Mastercard, Amex) and crypto (USDC). You choose at checkout, and the payment details appear on the screen after you place your order — for e-Transfer, add your order number (ORD-…) as the reference.' },
  { q: 'Returns & damaged orders', a: "Because these are research materials, opened items can't be returned. Unopened items in original packaging can be returned within 30 days (less shipping). If an order arrives damaged or incorrect, contact us within 7 days and we'll replace it." },
  { q: 'Who can order?', a: 'Products are sold for laboratory and research use only, not for human or animal consumption. By ordering you confirm you are of legal age in your province and that the material is legal to possess where you are.' },
  { q: 'Track my order', a: "You'll get a tracking number by email once your order ships. Send us your order number (ORD-…) here and we can check the status for you." },
];

export const DEFAULT_CANNED: ChatCanned[] = [
  { label: 'Shipping', text: 'We ship from within Canada (BC). Orders placed before 2:00 PM PT on a business day are dispatched the same day; weekend and statutory-holiday orders go out on the next business day. Most addresses get the parcel within 2–4 business days after that. Tracking is emailed once it ships.' },
  { label: 'Shipping cost', text: 'Shipping is worked out from your delivery address at checkout, and the exact amount is shown in your order summary before you pay.' },
  { label: 'Payment', text: 'We accept Interac e-Transfer, card (Visa, Mastercard, Amex) and crypto (USDC) — you pick at checkout and the details show on the payment screen after you order. For e-Transfer, please add your order number (ORD-…) as the reference/message.' },
  { label: 'Returns', text: "Opened research materials can't be returned. Unopened items in original packaging can be returned within 30 days (less shipping). Damaged or incorrect orders are replaced. Just contact us within 7 days." },
  { label: 'Who can order', text: 'Products are sold for laboratory and research use only, not for human or animal consumption. You confirm the material is legal to possess where you are and that you are of legal age in your province.' },
];

// Tolerant parse of a JSON array stored in site_content.
//
// "Unset" and "deliberately empty" are different answers, and these used to give
// the same one. An admin who removed every FAQ and saved got `[]` stored, and
// `[]` fell back to the six defaults — so the rows came back on the next load
// and there was no way to turn the FAQ list off at all. A stored empty array is
// now honoured; only a missing key or unparseable JSON falls back.
export function parseFaqs(raw?: string): ChatFaq[] {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_FAQS;
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v)) return v.filter(x => x && x.q && x.a);
  } catch {}
  return DEFAULT_FAQS;
}
export function parseCanned(raw?: string): ChatCanned[] {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_CANNED;
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v)) return v.filter(x => x && x.label && x.text);
  } catch {}
  return DEFAULT_CANNED;
}
