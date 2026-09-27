// Correcting a delivery address in /admin before the label is bought.
//
// Client, 2026-09-27: *"is there a way you can allow me to edit the address to
// add a note on the shipping label in the backend before it gets printed? In
// case someone forgets the unit number etc."*
//
// 🔑 Two things make this worth a test file of its own rather than a form.
//
// The UNIT is the case that prompted it and the one that fails in silence:
// `address.unit` reaches both carriers as address line 2, so without it the
// label prints, the courier reaches the building and the parcel stops in the
// lobby. Nothing errors and nothing logs.
//
// And the PROVINCE is the one field that must not move. It is the tax basis —
// `calcTax` charged from it and the money is already taken — so an edit that
// changed it would leave the order's own arithmetic wrong with nothing
// reconciling the two. Fixing the province alone is not enough: correcting the
// postal code to another province's does the same thing by the back door, which
// is why the two are one rule here.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateAddressEdit, UNIT_MAX } from './shipAddressEdit';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const ROUTE = 'src/app/api/admin/shipping/route.ts';
const PANEL = 'src/app/admin/page.tsx';

const stored = {
  street: '3206 Arrowsmith Rd', city: 'Nanaimo', province: 'BC',
  postal: 'V9T 5V3', phone: '2507133371', country: 'CA',
};
const good = { street: '3206 Arrowsmith Rd', unit: '', city: 'Nanaimo', postal: 'V9T 5V3', phone: '250 713 3371' };
const ok = (r: ReturnType<typeof validateAddressEdit>) => {
  expect(r.ok, r.ok ? '' : `refused: ${r.error}`).toBe(true);
  if (!r.ok) throw new Error('unreachable');
  return r.address;
};

describe('the unit line — the case this was built for', () => {
  it('adds a unit to an address that had none', () => {
    const a = ok(validateAddressEdit({ ...good, unit: 'Unit 204 — buzz 204' }, stored));
    expect(a.unit).toBe('Unit 204 — buzz 204');
  });

  it('🔴 is capped at ClickShip’s limit, the same one the checkout field uses', () => {
    // Owner via Kyle, 2026-09-17: "clickship doesn't allow any more and the
    // label won't print if someone puts more in there". Uncapped, a long
    // instruction is accepted, stored in full and shown in full — and silently
    // cut on the parcel, which is the only copy that matters.
    const a = ok(validateAddressEdit({ ...good, unit: 'x'.repeat(200) }, stored));
    expect(a.unit).toHaveLength(UNIT_MAX);
  });

  it('🔴 that cap is the SAME NUMBER shipping.ts slices street2 to', () => {
    // Two constants agreeing by coincidence is what this codebase already paid
    // for once: the checkout cap and the slice agreed at 80, and 80 was wrong.
    const slice = Number(/street2: String\(address\.unit \|\| ''\)\.slice\(0, (\d+)\)/
      .exec(read('src/lib/shipping.ts'))?.[1]);
    expect(Number.isFinite(slice)).toBe(true);
    expect(UNIT_MAX).toBe(slice);
    expect(UNIT_MAX).toBeLessThanOrEqual(30);
  });

  it('clears a unit that was entered by mistake', () => {
    const a = ok(validateAddressEdit({ ...good, unit: '   ' }, { ...stored, unit: 'Apt 9' }));
    expect(a.unit).toBe('');
  });
});

describe('🔴 the province cannot move', () => {
  it('is taken from the stored order, never from the input', () => {
    // Typed as not-editable, so this is about a crafted body rather than the
    // form — and the form is not the thing charging tax.
    const a = ok(validateAddressEdit(
      { ...good, ...({ province: 'AB' } as object) },
      stored,
    ));
    expect(a.province).toBe('BC');
  });

  it('🔴 refuses a postal code belonging to another province', () => {
    // The back door. With the field alone fixed, correcting V9T 5V3 to T5G 2L7
    // moves the parcel to Alberta while the order goes on saying BC and having
    // charged BC's 12%.
    const r = validateAddressEdit({ ...good, postal: 'T5G 2L7' }, stored);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.field).toBe('postal');
    expect(r.error).toMatch(/AB/);
    expect(r.error).toMatch(/BC/);
    // And it says WHY, because a refusal with no reason gets worked around.
    expect(r.error).toMatch(/tax/i);
  });

  it('allows a correction inside the same province', () => {
    const a = ok(validateAddressEdit({ ...good, postal: 'V6E 3P3', city: 'Vancouver' }, stored));
    expect(a.postal).toBe('V6E 3P3');
    expect(a.city).toBe('Vancouver');
  });

  it('⚠️ does not refuse when the code cannot name a province', () => {
    // X covers NT and NU, so it contradicts neither. Refusing there would block
    // a real address for a rule that cannot apply to it.
    const r = validateAddressEdit({ ...good, postal: 'X0A 0H0' }, { ...stored, province: 'NT' });
    expect(r.ok).toBe(true);
  });
});

describe('the fields a carrier refuses without', () => {
  it('refuses an empty street', () => {
    const r = validateAddressEdit({ ...good, street: '  ' }, stored);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.field).toBe('street');
  });

  it('refuses an empty city', () => {
    const r = validateAddressEdit({ ...good, city: '' }, stored);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.field).toBe('city');
  });

  it('🔴 refuses an INCOMPLETE postal code, with a different message from an empty one', () => {
    // Three characters is the forward sortation area — a district of thousands
    // of addresses — and autofill fills exactly that. "Please enter it" reads
    // as the page failing to see a box that looks filled, so the same three
    // characters get retyped.
    const partial = validateAddressEdit({ ...good, postal: 'V9T' }, stored);
    const empty = validateAddressEdit({ ...good, postal: '' }, stored);
    expect(partial.ok).toBe(false);
    expect(empty.ok).toBe(false);
    if (partial.ok || empty.ok) return;
    expect(partial.error).not.toBe(empty.error);
    // The incomplete one names the shape, so there is something to act on.
    expect(partial.error).toMatch(/V9R 1A1|complete/i);
  });

  it('🔴 refuses a missing phone', () => {
    // `toAddress()` once dropped this and EVERY ClickShip booking failed with
    // "bad or missing data" while the quote succeeded — couriers need a
    // consignee phone to BOOK, and Freightcom omits the field rather than
    // sending a blank, so nothing names it.
    const r = validateAddressEdit({ ...good, phone: '' }, stored);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.field).toBe('phone');
  });

  it('refuses something that is not a phone number', () => {
    const r = validateAddressEdit({ ...good, phone: '123' }, stored);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.field).toBe('phone');
  });
});

describe('what it stores', () => {
  it('stores the postal code in the DISPLAY form', () => {
    // `A1A 1A1` is what an order stores — it is read by people on the admin
    // screen, the order email and the label. `normalizePostal` is the other
    // job, done per carrier request.
    for (const typed of ['v9t5v3', 'V9T-5V3', ' v9t 5v3 ']) {
      expect(ok(validateAddressEdit({ ...good, postal: typed }, stored)).postal, typed).toBe('V9T 5V3');
    }
  });

  it('normalises the phone the way checkout does', () => {
    for (const typed of ['(250) 713-3371', '+1 250 713 3371', '250-713-3371']) {
      expect(ok(validateAddressEdit({ ...good, phone: typed }, stored)).phone, typed).toBe('2507133371');
    }
  });

  it('⚠️ keeps fields the form does not show', () => {
    // An address carries `country`, and older orders may carry more. A form
    // that rebuilds the object from its own inputs drops whatever it never
    // knew about — which is how `toAddress()` lost the phone.
    const a = ok(validateAddressEdit(good, { ...stored, ...({ buzzer: '204' } as object) }));
    expect(a.country).toBe('CA');
    expect((a as unknown as { buzzer?: string }).buzzer).toBe('204');
  });

  it('trims', () => {
    const a = ok(validateAddressEdit({ ...good, street: '  1 Main St  ', city: ' Nanaimo ' }, stored));
    expect(a.street).toBe('1 Main St');
    expect(a.city).toBe('Nanaimo');
  });
});

describe('the route', () => {
  /** The `action === 'address'` branch. */
  function branch(): string {
    const src = read(ROUTE);
    const i = src.indexOf("if (action === 'address')");
    expect(i, "the address action moved — re-anchor this").toBeGreaterThan(-1);
    const j = src.indexOf('const on = providersEnabled()', i);
    expect(j, 'the provider gate no longer follows it — re-anchor this').toBeGreaterThan(i);
    return src.slice(i, j);
  }

  it('🔴 needs the `orders` permission, not `shipping`', () => {
    // `shipping` is a DEV section and is not grantable — gating this on it
    // would put a spelling correction behind the developer password, so the
    // person packing the parcel could not fix the address on it.
    const src = read(ROUTE);
    const devs = /const DEV_ACTIONS = new Set\(\[([^\]]*)\]\)/.exec(src)?.[1] || '';
    expect(devs).not.toMatch(/address/);
    expect(src).toMatch(/requirePerm\(req, needed\)/);
  });

  it('🔴 runs ABOVE the provider gate', () => {
    // An order shipped by hand still needs its address right, and a store with
    // no carrier keys would otherwise be told to add a SHIPPO_API_KEY when all
    // it wanted was to add a unit number.
    const src = read(ROUTE);
    expect(src.indexOf("if (action === 'address')"))
      .toBeLessThan(src.indexOf('const on = providersEnabled()'));
  });

  it('🔴 validates server-side and writes the CHECKED address', () => {
    // The body is arbitrary. Writing `body.address` straight through would make
    // every rule above advisory — including the province.
    const b = branch();
    expect(b).toMatch(/validateAddressEdit\(/);
    expect(b).toMatch(/address: checked\.address/);
    expect(b).not.toMatch(/address: body\.address/);
  });

  it('🔴 checks the update error', () => {
    // supabase-js RETURNS `{ error }` rather than throwing. Unchecked, the
    // admin is told the address was corrected, buys a label against the old
    // one, and the parcel goes where it was always going.
    expect(branch()).toMatch(/if \(upErr\)[\s\S]{0,300}status: 500/);
  });

  it('⚠️ tells "no such order" apart from "the database is unreachable"', () => {
    const b = branch();
    expect(b).toMatch(/maybeSingle\(\)/);
    expect(b).toMatch(/status: 404/);
    expect(b).toMatch(/readErr/);
  });

  it('🔴 tells the caller the quote is now stale', () => {
    expect(branch()).toMatch(/requote: true/);
  });
});

describe('the ship modal', () => {
  it('🔴 THROWS THE RATE LIST AWAY after a save', () => {
    // Not tidiness. A Shippo rate id is a token bound to the shipment Shippo
    // already rated, so buying one quoted BEFORE the edit prints a label for
    // the OLD address — postage paid, parcel routed exactly where the
    // correction was meant to stop it going, and nothing failing anywhere.
    const src = read(PANEL);
    const i = src.indexOf('const saveAddress = async');
    expect(i, 'saveAddress moved — re-anchor this').toBeGreaterThan(-1);
    const body = src.slice(i, src.indexOf('\n  };', i));
    expect(body).toMatch(/setShipRates\(\[\]\)/);
    expect(body).toMatch(/setRatesLoaded\(false\)/);
  });

  it('🔴 checks res.ok', () => {
    // `aFetch` does not throw on a 4xx, so the refusals this route exists for
    // would close the form looking saved.
    const src = read(PANEL);
    const i = src.indexOf('const saveAddress = async');
    const body = src.slice(i, src.indexOf('\n  };', i));
    expect(body).toMatch(/if \(!res\.ok\)/);
  });

  it('🔴 the province is never in what the form sends', () => {
    // The strongest form of the rule, and the one that is about the DATA
    // rather than the widget: whatever the input is doing, a province must not
    // leave this component. The server ignores one anyway; this is what stops
    // the two disagreeing about who decides.
    const src = read(PANEL);
    const i = src.indexOf('function AddressEditor(');
    expect(i, 'AddressEditor moved — re-anchor this').toBeGreaterThan(-1);
    const editor = src.slice(i, src.indexOf('\nfunction ', i + 1));
    const call = editor.slice(editor.indexOf('await onSave({'), editor.indexOf('});', editor.indexOf('await onSave({')));
    expect(call, 'the save payload moved — re-anchor this').toMatch(/street:/);
    expect(call).not.toMatch(/province/);
    // And it is not in the draft state either, so it cannot be added by a
    // spread later.
    const seed = editor.slice(editor.indexOf('const [f, setF]'), editor.indexOf('});', editor.indexOf('const [f, setF]')));
    expect(seed).not.toMatch(/province/);
  });

  it('🔴 the province field cannot be typed into, and says why', () => {
    const src = read(PANEL);
    const i = src.indexOf('function AddressEditor(');
    const editor = src.slice(i, src.indexOf('\nfunction ', i + 1));
    const p = editor.indexOf('Province');
    expect(p, 'no province field').toBeGreaterThan(-1);
    const field = editor.slice(p, editor.indexOf('</label>', p));
    // Either mechanism is fine — the property is that it is not editable, not
    // which attribute achieves it.
    expect(field, 'the province input must not be editable').toMatch(/readOnly|disabled/);
    // A silent read-only field reads as a bug and gets worked around — by
    // editing the postal code, which is refused by the same rule. The reason
    // on screen is what stops the attempt.
    expect(field).toMatch(/tax/i);
  });

  it('⚠️ the unit input carries the cap and names the number', () => {
    // A maxLength that stops the typing with nothing on screen saying why reads
    // as a broken field.
    const src = read(PANEL);
    const i = src.indexOf('function AddressEditor(');
    const editor = src.slice(i, src.indexOf('\nfunction ', i + 1));
    const unit = editor.slice(editor.indexOf("field('unit'"), editor.indexOf("field('city'"));
    expect(unit).toMatch(new RegExp(`${UNIT_MAX}`));
    expect(unit).toMatch(/prints on the label/i);
  });

  it('🔴 the modal stays reachable once the editor makes it tall', () => {
    // With the editor open the card is 1042px — measured. A centred,
    // non-scrolling overlay then puts the header ~120px above the top of an
    // 800px laptop and "Mark as shipped" ~90px below the bottom, with nothing
    // able to scroll to either: the whole modal becomes unusable, including
    // Cancel.
    // ⚠️ `align-items: center` plus `overflow: auto` is NOT the fix — a centred
    // flex item that overflows has its START clipped and cannot be scrolled
    // back to. Auto margins take precedence over `align-items` and centre a
    // short card without ever clipping a tall one.
    // Asserted statically as well as in the browser because the browser check
    // does not run in CI.
    const src = read(PANEL);
    const i = src.indexOf('{fulfillModal && (');
    expect(i, 'the ship modal moved — re-anchor this').toBeGreaterThan(-1);
    const overlay = src.slice(i, src.indexOf('<h3', i));
    expect(overlay).toMatch(/overflowY: 'auto'/);
    expect(overlay).toMatch(/margin: 'auto'/);
    expect(overlay).not.toMatch(/alignItems: 'center'/);
  });

  it('⚠️ it remounts per order', () => {
    // The editor seeds its draft from the address once. Without a key React
    // reuses the instance when the modal opens on a different order, and an
    // open form would still hold the previous customer's address — ready to be
    // saved onto this one.
    const src = read(PANEL);
    const i = src.indexOf('<AddressEditor');
    expect(i, 'AddressEditor is not rendered').toBeGreaterThan(-1);
    expect(src.slice(i, src.indexOf('/>', i))).toMatch(/key=\{o\.id\}/);
  });
});
