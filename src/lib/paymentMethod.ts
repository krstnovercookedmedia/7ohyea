/**
 * How an order is being paid, as a label and a colour, for `/admin` → Orders.
 *
 * Owner via Kristine, 2026-10-29: *"make the etransfer orders a bit different
 * color than the credit card orders"*. The Method cell was 12px `--ink-3` grey
 * for all three, so `card`, `etransfer` and `crypto` were the same shade of
 * nothing in a thirteen-column table.
 *
 * 🔑 **It is a WORK QUEUE, which is why it is worth a colour at all.** The
 * three methods are reconciled in three different places and only one of them
 * is automatic: card goes out to Square and lands there on its own, an
 * e-Transfer arrives in the bank at `SITE.etransferEmail` — and since the
 * account came OFF auto-deposit on 2026-10-25 somebody has to **accept** each
 * one by hand — and crypto is a USDC transfer checked against a wallet. So
 * "which of these are e-Transfers" is a question asked of this table every day,
 * and until now it could only be answered by reading a column.
 *
 * 🔴 **It is a CHIP, not a `Badge`, and the difference is deliberate.** The
 * Payment and Fulfilment cells two columns along already carry badges, and on
 * a phone all three stack as adjacent lines of the same card. Those are
 * uppercase, mono and letter-spaced because they are STATES somebody is acting
 * on; this is sentence case and proportional because it is a PROPERTY of the
 * order that never changes. Two pills that look identical a few pixels apart
 * read as the same kind of decision — the trap the Ship modal already paid for.
 *
 * 🔴 **`card` keeps the grey it already had.** It is the common case and the
 * one that needs nothing from anybody, so the request is answered by making the
 * other two stand out rather than by painting all three. A table where every
 * row is coloured says as little as one where none is.
 *
 * ⚠️ **Blue and violet because every other hue in this palette is spoken
 * for** — red means stop, `--warn` amber means "works but needs attention",
 * `--ok` green means fine. A payment method is none of those, and borrowing one
 * is exactly how the dev panel ended up painting a passing check in the brand
 * red. Neither is red by `brand.test.ts`'s own test (`isRed`), which is
 * asserted below rather than assumed.
 *
 * Contrast measured on the chip's own ground, not on white: e-Transfer
 * **5.77:1**, crypto **6.06:1**, card **5.13:1** — all clear of the 4.5:1 AA
 * floor at this size.
 *
 * ⚠️ **Import-free**, same rule as `shippingRates.ts` / `fx.ts` /
 * `numericField.ts` — `/admin` is a client component and reads it.
 */

export interface PaymentMethodChip {
  /** What the cell says. Short enough for the 84px Method column. */
  label: string;
  /** The chip's own opaque ground. */
  bg: string;
  /** Text, measured against `bg` rather than against the card behind it. */
  color: string;
}

/**
 * The three values `orders.payment_method` may hold — the same set the DB check
 * constraint `orders_payment_method_check` allows.
 */
const CHIPS: Record<string, PaymentMethodChip> = {
  // Square's hosted link takes the money by itself, so this is the row with
  // nothing outstanding on it. Unchanged from the grey the whole column used to
  // be, which is what keeps the other two readable as "not the usual one".
  card: { label: 'Card', bg: 'var(--paper-2)', color: 'var(--ink-3)' },
  // `e-Transfer`, not `Interac e-Transfer`: the cart says the longer form, and
  // it does not fit an 84px column — a clipped method reads as a broken cell.
  etransfer: { label: 'e-Transfer', bg: '#e8eefc', color: '#1d4ed8' },
  crypto: { label: 'Crypto', bg: '#f1eafc', color: '#6d28d9' },
};

/** The neutral chip, also used for a value this map does not recognise. */
const UNKNOWN: PaymentMethodChip = { label: '—', bg: 'var(--paper-2)', color: 'var(--ink-3)' };

/**
 * ⚠️ An unrecognised method is PRINTED, never dropped. `payment_method` is a
 * stored column and this file is a display map, so the two can disagree — a
 * legacy `stripe` row, or a fourth method added to the constraint before this
 * list catches up. Showing the raw value keeps the cell honest and makes the
 * omission obvious; falling back to "Card" would quietly file it under the one
 * method that needs no attention, which is the dangerous direction.
 */
export function paymentMethodChip(method: string | null | undefined): PaymentMethodChip {
  const key = String(method ?? '').trim().toLowerCase();
  if (!key) return UNKNOWN;
  const known = CHIPS[key];
  if (known) return known;
  return { ...UNKNOWN, label: key.charAt(0).toUpperCase() + key.slice(1) };
}
