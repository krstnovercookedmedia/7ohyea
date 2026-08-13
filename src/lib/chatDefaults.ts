// Default chat FAQ + canned replies. Used as fallbacks when the admin hasn't
// customised them in site_content (keys: chat_faqs, chat_canned).

export interface ChatFaq { q: string; a: string; }
export interface ChatCanned { label: string; text: string; }

export const DEFAULT_FAQS: ChatFaq[] = [
  { q: 'Shipping times?', a: 'We ship from within Canada (BC). Standard is 2–4 business days, Express 1–2. Orders placed before 2:00 PM PT on a business day are usually processed the same or next business day, and tracking is emailed once it ships.' },
  { q: 'Shipping cost?', a: "Shipping is calculated at checkout from live carrier rates. Everything ships tracked from within Canada." },
  { q: 'Payment methods?', a: 'We accept Interac e-Transfer, credit or debit card (Visa, Mastercard, Amex) and crypto (USDC). You choose at checkout, and the payment details appear on the screen after you place your order — for e-Transfer, add your order number (ORD-…) as the reference.' },
  { q: 'Returns & damaged orders', a: "Because these are research materials, opened items can't be returned. Unopened items in original packaging can be returned within 30 days (less shipping). If an order arrives damaged or incorrect, contact us within 7 days and we'll replace it." },
  { q: 'Who can order?', a: 'Products are sold for laboratory and research use only, not for human or animal consumption. By ordering you confirm you are of legal age in your province and that the material is legal to possess where you are.' },
  { q: 'Track my order', a: "You'll get a tracking number by email once your order ships. Send us your order number (ORD-…) here and we can check the status for you." },
];

export const DEFAULT_CANNED: ChatCanned[] = [
  { label: 'Shipping', text: 'We ship from within Canada (BC). Standard 2–4 business days, Express 1–2. Orders placed before 2:00 PM PT on a business day usually process the same or next business day, and tracking is emailed once it ships.' },
  { label: 'Shipping cost', text: 'Shipping is calculated at checkout from live carrier rates, and shown before you pay.' },
  { label: 'Payment', text: 'We accept Interac e-Transfer, card (Visa, Mastercard, Amex) and crypto (USDC) — you pick at checkout and the details show on the payment screen after you order. For e-Transfer, please add your order number (ORD-…) as the reference/message.' },
  { label: 'Returns', text: "Opened research materials can't be returned. Unopened items in original packaging can be returned within 30 days (less shipping). Damaged or incorrect orders are replaced. Just contact us within 7 days." },
  { label: 'Who can order', text: 'Products are sold for laboratory and research use only, not for human or animal consumption. You confirm the material is legal to possess where you are and that you are of legal age in your province.' },
];

// Tolerant parse of a JSON array stored in site_content; falls back on error.
export function parseFaqs(raw?: string): ChatFaq[] {
  if (!raw) return DEFAULT_FAQS;
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v) && v.length) return v.filter(x => x && x.q && x.a);
  } catch {}
  return DEFAULT_FAQS;
}
export function parseCanned(raw?: string): ChatCanned[] {
  if (!raw) return DEFAULT_CANNED;
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v) && v.length) return v.filter(x => x && x.label && x.text);
  } catch {}
  return DEFAULT_CANNED;
}
