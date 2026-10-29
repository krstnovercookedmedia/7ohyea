/**
 * What a numeric admin field should store for a given keystroke.
 *
 * 🔴 **`Number(v)` on a free-text input returns NaN, and NaN in this panel is
 * worse than it looks.** Found 2026-10-29 from a photograph of `/admin` →
 * Products with **`NaN`** sitting in the Stock box on a phone. Two of these
 * fields were written `onChange={v => set('stock', v === '' ? null :
 * Number(v))}` — so one stray character (a space, a `g`, a dropped digit on a
 * phone keyboard) put NaN straight into the form's state.
 *
 * 🔑 **THE SERVER CANNOT CATCH THIS, which is why the guard has to be here.**
 * `JSON.stringify({ stock: NaN })` is `{"stock":null}` — JSON has no NaN — so
 * by the time the body reaches `/api/admin/products` the evidence is gone and
 * it reads as a perfectly legitimate `null`. And `null` on these two columns is
 * not "unchanged", it is a **meaning**: on `stock` it is *unlimited*, on `cost`
 * it is *no cost recorded*. So the owner typed a stock figure, saw something
 * odd in the box, pressed Save, and the product went **untracked** — which
 * oversells rather than refusing, the dangerous direction. Nothing fails, and
 * no screen afterwards says the number was dropped.
 *
 * ⚠️ So this is the mirror of the clearable-field rule the panel already
 * carries (`badge`, `compare_at`, `stock`, `cost` all send `null` rather than
 * `undefined`, because `JSON.stringify` omits undefined keys). Same function,
 * same serializer, opposite failure: there the value would not clear, here it
 * clears when nothing asked it to.
 *
 * The rule: an empty box means `null` (deliberately cleared), a value that
 * parses is stored, and anything else **keeps what was there**. Refusing the
 * keystroke is what `<input type="number">` does natively; what must never
 * happen is a third state that renders as the literal text `NaN` and saves as
 * `null`.
 *
 * ⚠️ **Import-free**, same rule as `shippingRates.ts` / `fx.ts` /
 * `productUnit.ts` — `/admin` is a client component and reads it.
 */

/**
 * @param raw     the input's text, exactly as typed
 * @param current what the field holds now, returned when `raw` is unusable
 */
export function numericFieldValue(raw: string, current: number | null | undefined): number | null {
  const text = String(raw ?? '').trim();

  // An empty box is a real answer and the only way to clear one of these, so it
  // must reach the row as null. `v === ''` was already the old code's first
  // test; trimming is what extends it to a box holding only spaces, which looks
  // empty and used to parse as `Number(' ')` → 0 — a product silently marked
  // OUT of stock rather than untracked.
  if (!text) return null;

  const n = Number(text);
  // `Number.isFinite`, never a bare `!isNaN`: `Number('Infinity')` is a real
  // number to isNaN and is not a stock count, and it serialises to null through
  // JSON.stringify exactly as NaN does.
  if (!Number.isFinite(n)) return current ?? null;
  return n;
}
