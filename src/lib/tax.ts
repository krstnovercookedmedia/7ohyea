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

export function taxFor(province?: string) {
  const p = (province || '').trim().toUpperCase();
  return PROVINCE_TAX[p] || PROVINCE_TAX.BC; // default to BC (home province) if unrecognized
}

export function calcTax(taxableAmount: number, province?: string) {
  const { label, rate } = taxFor(province);
  const amount = Math.round(Math.max(0, taxableAmount) * rate * 100) / 100;
  return { label, rate, amount };
}
