// ── Canadian sales tax ───────────────────────────────────────────────────────
// Rates below are the standard federal/provincial sales tax on taxable goods,
// applied to (subtotal - discount + shipping). Confirm these periodically —
// provinces do change rates (e.g. Nova Scotia dropped HST from 15% to 14% in
// April 2025) — and confirm with an accountant whether 7OH/research-material
// sales qualify for any different tax treatment in your jurisdiction.
export const PROVINCE_TAX: Record<string, { label: string; rate: number }> = {
  AB: { label: 'GST', rate: 0.05 },
  BC: { label: 'GST + PST', rate: 0.12 },
  MB: { label: 'GST + PST', rate: 0.12 },
  NB: { label: 'HST', rate: 0.15 },
  NL: { label: 'HST', rate: 0.15 },
  NS: { label: 'HST', rate: 0.14 },
  NT: { label: 'GST', rate: 0.05 },
  NU: { label: 'GST', rate: 0.05 },
  ON: { label: 'HST', rate: 0.13 },
  PE: { label: 'HST', rate: 0.15 },
  QC: { label: 'GST + QST', rate: 0.14975 },
  SK: { label: 'GST + PST', rate: 0.11 },
  YT: { label: 'GST', rate: 0.05 },
};

/**
 * What every customer-facing surface says about tax. ONE string, used
 * everywhere, because the alternative is what happened with free shipping.
 *
 * The client asked for "tax included" on the banner and near prices, in the
 * same list as "add GST 5% and PST 7% at checkout" — which are opposite
 * claims. He picked this one (2026-09-06), so prices on the site are
 * pre-tax and tax is added at checkout, which is what the code has always
 * done.
 *
 * 🔴 If that decision is ever reversed, this is not a copy change. "Tax
 * included" means the sticker price is the final price, so every price in the
 * catalogue has to be rebased upward or the store absorbs 12% of its own
 * revenue — and it can only be true for one province, since the rate differs
 * across Canada. Rebase the prices first, then change this string.
 *
 * ⚠️ Keep it out of `PROVINCE_TAX`'s way: this is a promise about WHEN tax is
 * charged, never about how much. It must not name a rate — the rate depends on
 * the customer's province, and a figure here would be wrong for ten of them.
 * `taxCopy.test.ts` fails the build if one appears.
 */
export const TAX_NOTE = 'Tax calculated at checkout';

export function taxFor(province?: string) {
  const p = (province || '').trim().toUpperCase();
  return PROVINCE_TAX[p] || PROVINCE_TAX.BC; // default to BC (home province) if unrecognized
}

export function calcTax(taxableAmount: number, province?: string) {
  const { label, rate } = taxFor(province);
  const amount = Math.round(Math.max(0, taxableAmount) * rate * 100) / 100;
  return { label, rate, amount };
}
