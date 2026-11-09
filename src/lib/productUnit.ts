/**
 * Selling a product BY WEIGHT instead of by the item — the arithmetic behind
 * /admin → Products → "Sold by".
 *
 * 🔴 **`products.unit` is the only thing that makes a product a powder**, and
 * until 2026-10-28 there was no input for it anywhere. The column existed, the
 * storefront read it, eight powders carried it — it arrived by migration and
 * could only ever be set by SQL. Reported as *"I'm trying to add some MGM
 * powder to the site but I can't make it powder instead of tablets"*, which is
 * exactly what it was: the Category dropdown offered "7OH powder" and the
 * Strength dropdown offered "Powder", so the product looked like a powder in
 * both filters and still sold in packs at a per-tablet price. Same shape as
 * `sort_order` and `featured` before them — a column the shop already honoured
 * with no control in the panel.
 *
 * 🔴 **QUANTITIES ARE STORED IN TENTHS OF A GRAM, and the owner must never
 * have to know that.** `pack_prices` is keyed `5` for 0.5 g and `500` for 50 g,
 * because `pack` is not only a label: it feeds `unitsFor()` and the stock
 * reservation RPC, where a fraction corrupts the arithmetic, and
 * `cleanPackPrices()` refuses a non-integer for that reason. So the quantity
 * stays an integer in a scaled base unit and only the DISPLAY divides. This
 * module is the boundary: grams on screen, tenths in the database.
 *
 * ⚠️ **Import-free**, like `shippingRates.ts` / `fx.ts` / `packStock.ts` /
 * `etransferPayment.ts` — `/admin` is a client component and reads it.
 */

/** The weight scale every powder in this catalogue uses. */
export const GRAM_UNIT = { label: 'g', per: 10 } as const;

export type ProductUnit = { label: string; per: number } | null;

/** How a product is sold, as the editor's radio pair expresses it. */
export type SoldBy = 'each' | 'weight';

/**
 * The ceiling `cleanPackPrices()` and the order schema both enforce on a pack
 * quantity. Restated here rather than imported so this module stays
 * import-free; `productUnit.test.ts` asserts the two agree, because a size the
 * editor accepts and the catalogue reader drops is a tier that saves and then
 * silently is not for sale.
 */
export const MAX_PACK_QTY = 1000;

/**
 * Pack sizes offered first when adding a row to a weight product's ladder —
 * 0.5 g, 1 g, 2 g, 5 g, 10 g, 20 g, 50 g, in tenths.
 *
 * ⚠️ NOT the tablet ladder. `[1, 3, 5, 10, 20, 30, 50, 100, 200]` on a powder
 * starts at 0.1 g and offers 0.3 g — a tenth of a gram is below what anybody
 * sells and is not a size any existing powder carries. These are the sizes the
 * eight imported powders actually use.
 */
export const WEIGHT_PACK_STEPS = [5, 10, 20, 50, 100, 200, 500];

/** Pack sizes offered first for a product sold by the item. Unchanged. */
export const EACH_PACK_STEPS = [1, 3, 5, 10, 20, 30, 50, 100, 200];

/** Which of the two a stored `unit` means. */
export function soldByOf(unit: ProductUnit | undefined): SoldBy {
  return usableUnit(unit) ? 'weight' : 'each';
}

/**
 * The `unit` value to store for a choice.
 *
 * 🔴 **`null`, never `undefined`.** `JSON.stringify` omits undefined keys, so a
 * PATCH built from `{ unit: undefined }` carries no `unit` at all and the row
 * keeps whatever it had — switching a powder back to tablets would appear to
 * save and change nothing. That is the clearable-field rule this panel has
 * already paid for on `badge`, `compare_at`, `stock` and `cost`.
 */
export function unitForSoldBy(soldBy: SoldBy): ProductUnit {
  return soldBy === 'weight' ? { ...GRAM_UNIT } : null;
}

/**
 * The unit if it can actually be divided by, else null.
 *
 * Mirrors `cleanUnit()`'s test rather than trusting the shape: this value comes
 * back from a database row, and a `per` of 0 or NaN yields Infinity on every
 * label and every conversion below.
 */
function usableUnit(unit: ProductUnit | undefined): { label: string; per: number } | null {
  if (!unit || typeof unit !== 'object') return null;
  const per = Number(unit.per);
  if (!Number.isFinite(per) || per <= 0) return null;
  if (typeof unit.label !== 'string' || !unit.label.trim()) return null;
  return { label: unit.label.trim(), per };
}

/**
 * A stored quantity as the owner should see and type it: grams for a weight
 * product, the bare count for anything else.
 *
 * Returned as a STRING because it is an input's value — `0.5` and `"0.5"` are
 * the same number and a controlled numeric input bound to the number reformats
 * what is being typed.
 */
export function amountFromQty(qty: number, unit: ProductUnit | undefined): string {
  const u = usableUnit(unit);
  if (!u) return String(qty);
  const amount = qty / u.per;
  // Trim a trailing .0 so 1 g is "1", not "1.0", and keep 0.5. Two decimals is
  // past what any scale here uses and is what `packTierLabel` already does, so
  // the editor and the storefront round a size the same way.
  return Number.isInteger(amount) ? String(amount) : String(Number(amount.toFixed(2)));
}

/**
 * A typed amount converted to the stored quantity, or null when it cannot be.
 *
 * 🔴 **`Math.round` would accept 0.55 g and silently sell 0.6** — or 0.5, which
 * is worse: less than was priced, on a value nothing downstream re-checks. So a
 * weight between steps is REFUSED here rather than rounded into one.
 *
 * ⚠️ **The rounding to six decimals is insurance against a different `per`, and
 * it cannot fire at `per: 10`** — measured, not assumed: over every 1-, 2- and
 * 3-decimal amount up to 100 g, multiplying by ten is exact, so `0.3 * 10` is
 * exactly `3`. It bites at `per: 100`, where `0.07 * 100` is
 * `7.000000000000001` and a bare `Number.isInteger` refuses a size the ladder
 * holds perfectly well. `cleanUnit()` accepts any positive `per`, so the guard
 * stays and `productUnit.test.ts` exercises it on a synthetic hundredths scale
 * — the `billedTierLb()` precedent, where a branch unreachable through the real
 * constants is still pinned on values that reach it. Same class of fault as
 * `defaultParcel`'s `0.30000000000000004` kg, which got zero rates back from
 * the carriers; it simply does not happen to bite at this scale.
 */
export function qtyFromAmount(raw: string, unit: ProductUnit | undefined): number | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  // Not `Number()` alone: `Number('0x10')` is 16 and `Number('1e1')` is 10,
  // both finite and in range, both a pack size nobody typed. Same reason
  // `validateSalePercent` carries a strict pattern beside its numeric check.
  if (!/^\d*\.?\d+$/.test(text)) return null;
  const amount = Number(text);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const u = usableUnit(unit);
  const scaled = u ? Math.round(amount * u.per * 1e6) / 1e6 : amount;
  if (!Number.isInteger(scaled)) return null;
  if (scaled < 1 || scaled > MAX_PACK_QTY) return null;
  return scaled;
}

/**
 * Why a typed pack size was refused, or null when it is fine.
 *
 * The messages name the unit, because "must be a whole number" is wrong advice
 * on a powder — 0.5 is exactly what should be typed there.
 */
export function packSizeError(raw: string, unit: ProductUnit | undefined): string | null {
  const text = String(raw ?? '').trim();
  const u = usableUnit(unit);
  if (!text) return 'Enter a size.';
  if (!/^\d*\.?\d+$/.test(text)) {
    return u ? `"${text}" is not a weight in ${u.label}.` : `"${text}" is not a number.`;
  }
  if (qtyFromAmount(text, unit) !== null) return null;

  const amount = Number(text);
  if (!Number.isFinite(amount) || amount <= 0) return 'A pack size has to be more than zero.';
  if (u) {
    const step = amountFromQty(1, unit);
    const max = amountFromQty(MAX_PACK_QTY, unit);
    const scaled = Math.round(amount * u.per * 1e6) / 1e6;
    if (!Number.isInteger(scaled)) return `Sizes go in steps of ${step} ${u.label}.`;
    return `The largest size is ${max} ${u.label}.`;
  }
  if (!Number.isInteger(amount)) return 'A pack size has to be a whole number of items.';
  return `The largest pack is ${MAX_PACK_QTY}.`;
}

/**
 * The next size to offer when the owner adds a row, skipping any already used.
 *
 * Falls through to one step above the largest existing size so the button
 * always does something — a ladder that already holds every suggested size
 * would otherwise appear to ignore the click.
 */
export function nextPackQty(existing: number[], unit: ProductUnit | undefined): number {
  const used = new Set(existing);
  const steps = soldByOf(unit) === 'weight' ? WEIGHT_PACK_STEPS : EACH_PACK_STEPS;
  const free = steps.find(q => !used.has(q));
  if (free !== undefined) return free;
  return Math.min(MAX_PACK_QTY, Math.max(0, ...existing) + 1);
}

/** Column headings for the pack grid, which say tablets or grams. */
export function packGridLabels(unit: ProductUnit | undefined): { size: string; per: string } {
  const u = usableUnit(unit);
  return u
    ? { size: `Size (${u.label})`, per: `Per ${u.label}` }
    : { size: 'Tablets', per: 'Per tablet' };
}

/**
 * How much ONE stored unit is, as the owner reads it — `0.1 g` at `per: 10`.
 * Null when the product is sold by the item, where "one unit" needs no gloss.
 *
 * 🔴 **This is the scale `price`, `cost`, `compare_at` and `stock` are all
 * counted in, and NOTHING on the admin screen said so.** `powder-7oh-93` is
 * `price: 13` with a 0.5 g tier at $65 — thirteen dollars per *tenth* of a
 * gram. An owner adding a powder at $130/g types `130`, and that figure is the
 * shop tile, the JSON-LD offer price Google holds, and what `packPrice()`
 * charges for any size the ladder does not cover. Same tenfold misreading that
 * printed "10-pack · 10 units" on the packing screen and declared half a kilo
 * for a pouch.
 */
export function baseUnitLabel(unit: ProductUnit | undefined): string | null {
  const u = usableUnit(unit);
  if (!u) return null;
  return `${amountFromQty(1, u)} ${u.label}`;
}

/**
 * The size the three MONEY fields are labelled by: the smallest size this
 * product is actually sold in, falling back to the base unit when it sells no
 * ladder at all.
 *
 * 🔴 **The label said `0.1 g` and every powder's `price` holds its 0.5 g
 * figure** (owner, 2026-11-09: *"its still 0.1, it should be 0.5"*). Measured
 * against the live catalogue rather than assumed — all four active powders
 * have `price` equal to their own 0.5 g ladder rung: MGM-15 58/58, 7OH-81
 * 45/45, SR17018 45/45, Mit-FS-43 5.40/5.40. So the field is *filled in* per
 * smallest-size everywhere, the shop tile and the JSON-LD offer are right
 * because of it, and the base-unit label was the one thing out of step.
 *
 * ⚠️ **This is a LABEL, and no stored value moves with it.** `price` is still
 * written and read exactly as before; `packPrice()` still falls back to
 * `qty × price` for a size the ladder does not cover, which is the one place
 * the two readings differ — and it is unreachable from an honest cart, because
 * every tile `packTiersFor()` renders is a ladder row. It also errs upward,
 * which is the direction that rule already chose.
 *
 * 🔴 **`stock` is deliberately NOT labelled this way** and keeps the base
 * unit. It is the one of the four that is genuinely counted in tenths —
 * `unitsFor()` reserves `qty × pack` against it — so moving it would be wrong
 * by a factor of five in the direction that OVERSELLS.
 *
 * ⚠️ A powder whose ladder starts at `1` correctly reads `0.1 g` again, and an
 * empty ladder falls back to the base unit — which is exactly what
 * `packPrice()` then charges against.
 */
export function priceUnitLabel(unit: ProductUnit | undefined, packQtys?: number[]): string | null {
  const u = usableUnit(unit);
  if (!u) return null;
  return `${amountFromQty(smallestPackQty(packQtys), u)} ${u.label}`;
}

/** The smallest usable ladder quantity, or 1 (the base unit) when there is none. */
function smallestPackQty(packQtys?: number[]): number {
  const usable = (packQtys ?? [])
    .map(Number)
    .filter(q => Number.isInteger(q) && q >= 1 && q <= MAX_PACK_QTY);
  return usable.length ? Math.min(...usable) : 1;
}

/**
 * A money value restated per whole unit — 13 per 0.1 g is 130 per gram, and 58
 * per 0.5 g is 116 per gram. Null when sold by the item, or when the value is
 * not a usable number, so a half-typed box renders no gloss rather than
 * `$NaN per g`.
 *
 * 🔴 **`packQtys` has to be the SAME basis the label names.** The gloss sits
 * directly under the box, so a figure computed on a different size than the
 * label states is arithmetic the reader can see is wrong — `58` under
 * *"per 0.5 g"* glossed as `$580.00 per g` is the contradiction this argument
 * exists to prevent.
 */
export function perWholeUnit(value: unknown, unit: ProductUnit | undefined, packQtys?: number[]): number | null {
  const u = usableUnit(unit);
  if (!u) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  // Rounded to the cent: the gloss is a sanity check, not a stored figure, and
  // `13 * 10` style arithmetic on a typed decimal can land a fraction out.
  return Math.round((n * u.per * 100) / smallestPackQty(packQtys)) / 100;
}

/**
 * A stock count restated in the product's own unit — 1000 at `per: 10` is
 * "100 g". Zero is a real answer (out of stock) and is kept.
 *
 * ⚠️ **`stock` is in BASE UNITS because `unitsFor()` reserves `qty × pack`**,
 * and `pack` is tenths. So a powder stocked by typing grams holds a tenth of
 * what was meant — it refuses real orders rather than overselling, which is
 * the safer direction and still wrong.
 */
export function stockLabel(qty: unknown, unit: ProductUnit | undefined): string | null {
  const u = usableUnit(unit);
  if (!u) return null;
  // 🔴 `Number(null)` is 0 and `Number('')` is 0, and on THIS field zero is a
  // meaningful value that means the opposite of what they are: an empty stock
  // box means UNLIMITED, so glossing it as "0 g in stock" reads as sold out on
  // every untracked powder. Same trap `csvMoney` records for an unset tax.
  if (qty === null || qty === undefined || qty === '') return null;
  const n = Number(qty);
  if (!Number.isFinite(n) || n < 0) return null;
  return `${amountFromQty(n, u)} ${u.label}`;
}
