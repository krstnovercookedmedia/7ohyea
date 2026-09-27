// Correcting a delivery address in /admin BEFORE the label is bought.
//
// Client, 2026-09-27: *"is there a way you can allow me to edit the address to
// add a note on the shipping label in the backend before it gets printed? In
// case someone forgets the unit number etc."*
//
// 🔑 The unit line is the case that prompted it and the one that fails most
// quietly. `address.unit` goes to both carriers as address line 2 — Shippo's
// `street2`, ClickShip's `address_line_2` — so without it the label prints, the
// courier reaches the building, and the parcel stops in the lobby. Nothing
// errors and nothing logs. `addressUnit.test.ts` already said as much and ended
// on "at the point the address can no longer be edited"; this is that point
// becoming editable.
//
// Pure and import-free beyond `postal.ts` / `phone.ts`, both of which are
// themselves dependency-free — the admin panel is a client component and
// renders this, so the rule is the same one `shippingRates.ts`, `fx.ts`,
// `shipServices.ts` and `packStock.ts` follow.
import { isCanadianPostal, formatPostal, provinceMismatch } from './postal';
import { isValidPhone, normalizePhone } from './phone';

/**
 * 🔴 **ClickShip's ceiling, not a layout choice** (owner via Kyle, 2026-09-17:
 * "clickship doesn't allow any more and the label won't print if someone puts
 * more in there"). `shipping.ts` slices `street2` to the same number, and
 * `addressUnit.test.ts` ties every call site to it — including this one, so the
 * admin cannot type an instruction that is silently cut on the parcel.
 */
export const UNIT_MAX = 30;

export interface EditableAddress {
  street?: string;
  unit?: string;
  city?: string;
  postal?: string;
  phone?: string;
}

/** What is already on the order. `province` and `country` are read from here. */
export interface StoredAddress extends EditableAddress {
  province?: string;
  country?: string;
}

export type AddressEdit =
  | { ok: true; address: StoredAddress }
  | { ok: false; field: 'street' | 'city' | 'postal' | 'phone'; error: string };

/**
 * Check and normalise an admin's correction to a delivery address.
 *
 * 🔴 **The PROVINCE is not editable and is taken from `stored`.** It is the tax
 * basis: `calcTax` charged from it when the order was placed and that money is
 * already taken, so changing it here would silently make the order's own
 * arithmetic wrong — an Alberta address on a row that collected BC's 12%, with
 * nothing on any screen reconciling the two. A genuinely wrong province is a
 * refund-and-reorder conversation, not a label edit.
 *
 * 🔴 **So a postal code from a DIFFERENT province is refused**, through the same
 * `provinceMismatch()` the checkout route uses. Without that rule the province
 * is only nominally fixed: correcting `V9T 5V3` to `T5G 2L7` moves the parcel to
 * Alberta while the order goes on saying BC. The two halves are one rule and
 * neither works alone.
 *
 * Everything else is refused the way checkout refuses it, and for the same
 * reasons rather than for symmetry:
 * - **street and city** must be non-empty, because a carrier rejects an address
 *   without them and an empty rate list is indistinguishable from "the provider
 *   is off";
 * - **the postal code** must be COMPLETE. Three characters is the forward
 *   sortation area — a district of thousands of addresses — and `autofill` fills
 *   exactly that. Empty and incomplete get different messages, because a box the
 *   browser filled with "V9T" looks filled, so "please enter it" reads as the
 *   page failing to see it and the same three characters get retyped;
 * - **the phone** must be there. `toAddress()` once dropped it and every
 *   ClickShip booking failed with `bad or missing data` while the quote
 *   succeeded — couriers need a consignee phone to BOOK, and Freightcom omits
 *   the field rather than sending a blank, so nothing names it.
 */
export function validateAddressEdit(input: EditableAddress, stored: StoredAddress): AddressEdit {
  const street = String(input.street ?? '').trim();
  if (!street) return { ok: false, field: 'street', error: 'Enter a street address — a carrier will not quote without one.' };

  const city = String(input.city ?? '').trim();
  if (!city) return { ok: false, field: 'city', error: 'Enter a city.' };

  const postalRaw = String(input.postal ?? '').trim();
  if (!postalRaw) return { ok: false, field: 'postal', error: 'Enter a postal code.' };
  if (!isCanadianPostal(postalRaw)) {
    return { ok: false, field: 'postal', error: `“${postalRaw}” is not a complete postal code — it should look like V9R 1A1.` };
  }

  // Checked AFTER completeness, never before: a code that cannot be read cannot
  // name a province, and reporting a mismatch first sends the reader to the
  // field they got right.
  const mismatch = provinceMismatch(stored.province, postalRaw);
  if (mismatch) {
    const has = String(stored.province || '').trim().toUpperCase() || '—';
    return {
      ok: false,
      field: 'postal',
      error: `That is a ${mismatch} postal code and this order was placed in ${has}. `
        + `The province decides the tax already charged, so it cannot be changed here — `
        + `cancel the order and have it placed again if the address is in another province.`,
    };
  }

  const phoneRaw = String(input.phone ?? '').trim();
  if (!phoneRaw) return { ok: false, field: 'phone', error: 'Enter a phone number — carriers refuse to book without one.' };
  if (!isValidPhone(phoneRaw)) {
    return { ok: false, field: 'phone', error: `“${phoneRaw}” does not look like a phone number a carrier can call.` };
  }

  return {
    ok: true,
    address: {
      // Spread FIRST, so anything already on the address that this form does not
      // show — a field added later, or one an older order carries — survives the
      // edit instead of being dropped by a form that never knew about it.
      ...stored,
      street,
      // Sliced rather than refused: the input carries the same `maxLength`, so
      // anything longer arriving here was not typed into the form.
      unit: String(input.unit ?? '').trim().slice(0, UNIT_MAX),
      city,
      // The DISPLAY form (`A1A 1A1`), which is what an order stores — it is read
      // by people on the admin screen, the order email and the label.
      // `normalizePostal` is the other job, done per carrier request.
      postal: formatPostal(postalRaw),
      phone: normalizePhone(phoneRaw),
      // Explicitly carried rather than left to the spread, so a future reshuffle
      // of this object cannot quietly drop the one field that is NOT editable.
      province: stored.province,
    },
  };
}
