// The yellow "NEW e-Transfer details" banner (owner's request, 2026-10-25).
//
// 🔴 ONE SWITCH. `ETRANSFER_BANNER_ENABLED = false` removes the site-wide bar
// AND both boxes on the checkout step. Nothing else needs touching.
//
// 🔴 The site-wide bar carries NO EMAIL ADDRESS (owner's call, same day). It
// shows on every crawlable page, and Kyle asked that search engines never
// associate the deposit address with the site; customers see it on the payment
// screen once they order. The checkout boxes DO carry it — `/cart` is noindex
// and robots-disallowed, and the address is built there from
// `SITE.etransferEmail`, which `billingName.test.ts` allow-lists to that route.
//
// 🔴 The question and answer come from the admin "Payment instructions"
// setting via `useEtransferPayment()`, never from the compiled-in constants, so
// there is one place to edit them. The bar renders only on `fromServer`.
//
// ⚠️ Import-free: a client component reads it on every page.

export const ETRANSFER_BANNER_ENABLED = true;

/** Where the bar links. */
export const ETRANSFER_BANNER_HREF = '/cart';

export const ETRANSFER_BANNER_LEAD = 'NEW e-Transfer details:';

/** The sentence after the lead. `email` is only passed on the checkout step. */
export function etransferBannerText(p: { question: string; answer: string }, email?: string): string {
  const send = email ? `send to ${email}. ` : '';
  return `${send}Autodeposit is OFF. Security question: ${p.question}. Answer: ${p.answer}.`;
}
