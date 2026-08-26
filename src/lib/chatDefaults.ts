// Default chat FAQ + canned replies. Used as fallbacks when the admin hasn't
// customised them in site_content (keys: chat_faqs, chat_canned).

export interface ChatFaq { q: string; a: string; }
export interface ChatCanned { label: string; text: string; }

export const DEFAULT_FAQS: ChatFaq[] = [
  // "Standard 2–4 business days, Express 1–2" described a service menu checkout
  // has never offered — there is one flat rate and nothing to choose. Same
  // correction as the /shipping page and cities.ts.
  { q: 'Shipping times?', a: 'We ship from within Canada (BC). Orders placed before 2:00 PM PT on a business day are dispatched the same day, and there is no weekend dispatch, so Friday-afternoon and weekend orders go out Monday. Most addresses get the parcel within 2–4 business days after that, often faster in BC. Tracking is emailed once it ships.' },
  { q: 'Shipping cost?', a: "Shipping is a flat $12 to any Canadian address, and free on orders of $300 or more before tax. The amount is shown in your order summary before you pay, and everything ships tracked from within Canada." },
  { q: 'Payment methods?', a: 'We accept Interac e-Transfer, credit or debit card (Visa, Mastercard, Amex) and crypto (USDC). You choose at checkout, and the payment details appear on the screen after you place your order — for e-Transfer, add your order number (ORD-…) as the reference.' },
  { q: 'Returns & damaged orders', a: "Because these are research materials, opened items can't be returned. Unopened items in original packaging can be returned within 30 days (less shipping). If an order arrives damaged or incorrect, contact us within 7 days and we'll replace it." },
  { q: 'Who can order?', a: 'Products are sold for laboratory and research use only, not for human or animal consumption. By ordering you confirm you are of legal age in your province and that the material is legal to possess where you are.' },
  { q: 'Track my order', a: "You'll get a tracking number by email once your order ships. Send us your order number (ORD-…) here and we can check the status for you." },
];

export const DEFAULT_CANNED: ChatCanned[] = [
  { label: 'Shipping', text: 'We ship from within Canada (BC). Orders placed before 2:00 PM PT on a business day are dispatched the same day; Friday-afternoon and weekend orders go out Monday. Most addresses get the parcel within 2–4 business days after that. Tracking is emailed once it ships.' },
  { label: 'Shipping cost', text: 'Shipping is a flat $12 to any Canadian address, and free on orders of $300 or more. The amount is shown in your order summary before you pay.' },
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
