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
// 🔴 The site-wide bar carries NO password either (owner's call, same day):
// it says only that autodeposit is off and points to checkout, where the
// question and answer are shown. That keeps the 25 Oct decision — the details
// appear only once someone is checking out. The checkout boxes read the
// question and answer from the admin "Payment instructions" setting via
// `useEtransferPayment()`, so there is one place to edit them.
//
// ⚠️ Import-free: a client component reads it on every page.

export const ETRANSFER_BANNER_ENABLED = true;

/** Where the bar links. */
export const ETRANSFER_BANNER_HREF = '/cart';

export const ETRANSFER_BANNER_LEAD = 'NEW e-Transfer details:';

/** The whole site-wide bar. No address, no question, no answer. */
export const ETRANSFER_BANNER_SITEWIDE = 'NEW e-Transfer details — new email address and autodeposit is now OFF, see checkout';

/**
 * The sentence after the lead. `email` is only passed on the checkout step.
 *
 * 🔴 It says the TRUE state of the switch (owner, 2026-12-16: the box must say
 * auto-deposit is ON). With it ON the bank never asks for a security question,
 * so the question and answer are offered only as a fallback — showing them is
 * harmless, hiding them is the silent failure `etransferPayment.ts` describes
 * if the switch is ever wrong.
 */
export function etransferBannerText(
  p: { question: string; answer: string },
  email?: string,
  autodeposit = false,
): string {
  const send = email ? `send to ${email}. ` : '';
  if (autodeposit) {
    return `${send}Autodeposit is ON. If your bank still asks for a security question: ${p.question}. Answer: ${p.answer}.`;
  }
  return `${send}Autodeposit is OFF. Security question: ${p.question}. Answer: ${p.answer}.`;
}
