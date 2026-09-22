import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { isPoBox, PO_BOX_CARRIERS } from './poBox';

// ── PO box detection ────────────────────────────────────────────────────────
// 🔴 Canada Post is the only carrier this store sells that delivers to a PO
// box. Purolator and UPS cannot, so offering them is selling a parcel that
// will not arrive — and Freightcom rejects the address outright
// (`status: {done:true, total:0, complete:0}`), which is the 68-occurrence
// `shipping.clickship.norates` row this was found in.

describe('isPoBox', () => {
  it('🔴 catches the address from the live error log', () => {
    // Verbatim from `shipping.clickship.norates`, Sechelt BC V0N 0B7. Anything
    // that does not catch this has not fixed the reported fault.
    expect(isPoBox('PO BOX 99900 YS 124 995')).toBe(true);
  });

  it('catches the spellings a person actually types', () => {
    for (const s of [
      'PO Box 45',
      'P.O. Box 45',
      'P O BOX 45',
      'POBOX 45',
      'po box 45',
      'Post Office Box 45',
      'Postal Office Box 45',
      '  PO Box 45  ',
      'Unit 3 - PO Box 45',
    ]) {
      expect(isPoBox(s), s).toBe(true);
    }
  });

  it('catches the Quebec forms', () => {
    // C.P. / B.P. are standard on a French address and are what a Montreal
    // customer writes. Periods are stripped before matching, so one pattern
    // covers both spellings rather than one pattern missing the third.
    for (const s of ['Case postale 6000', 'C.P. 6000', 'CP 6000', 'Boite postale 12', 'B.P. 12']) {
      expect(isPoBox(s), s).toBe(true);
    }
  });

  it('catches General Delivery, which carries the same constraint', () => {
    // Not a PO box, but held at a postal outlet for collection — a courier has
    // nowhere to leave it and nobody to hand it to, which is the same problem.
    expect(isPoBox('General Delivery')).toBe(true);
    expect(isPoBox('Poste restante')).toBe(true);
  });

  it('🔴 catches a bare BOX at the START of the line, and only there', () => {
    // "Box 45" opening the line is a postal box essentially every time here.
    expect(isPoBox('Box 45')).toBe(true);
    expect(isPoBox('BOX 1240')).toBe(true);
    // ⚠️ Mid-line it is far more likely a unit or a mail slot at a business,
    // and dropping two carriers for that would be wrong.
    expect(isPoBox('123 Main St, Box 5')).toBe(false);
  });

  it('🔴 does not fire on an ordinary street address', () => {
    // The cost of a false positive is a customer losing two carrier choices
    // they could have used, so these have to stay clean.
    for (const s of [
      '3206 Arrowsmith Rd',
      '123 Boxwood Avenue',
      'Box Hill Road',
      '77 Boxgrove Lane',
      '1 Postal Way',
      'Unit 4, 88 Delivery Crescent',
      '500 Case Street',
      '12 Bp Smith Road',
      // ⚠️ CP and BP with NO number after them. Two letters that appear in
      // real names, and the digit is the whole reason the Quebec abbreviations
      // are safe to match at all — without it "CP Rail Road" is a PO box.
      // These are here because the first version of this list contained no
      // bare CP or BP at all, so dropping the digit survived mutation.
      '45 CP Robertson Way',
      'CP Rail Road',
      '3 BP Lane',
      '',
    ]) {
      expect(isPoBox(s), s).toBe(false);
    }
  });

  it('⚠️ reads the UNIT line too', () => {
    // `address.unit` is sent to both carriers as address line 2, so a PO box
    // typed there would be labelled for a box by a carrier that cannot serve
    // one. Reading only `street` misses it entirely.
    expect(isPoBox('123 Main St', 'PO Box 45')).toBe(true);
    expect(isPoBox('123 Main St', 'Apt 4')).toBe(false);
  });

  it('tolerates null and undefined rather than throwing', () => {
    // Both fields are optional on the order and on the quote.
    expect(isPoBox(undefined, undefined)).toBe(false);
    expect(isPoBox(null, null)).toBe(false);
  });
});

describe('the PO box rule inside getRates', () => {
  const lib = () => readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');

  it('🔴 filters the RATES positively, not by intersecting the allow-lists', () => {
    // An empty allow-list means "allow everything" (`carrierAllowed` returns
    // true for one), so intersecting an unset SHIPPO_CARRIERS with
    // PO_BOX_CARRIERS yields empty — which reads as allow-everything again and
    // lets Purolator straight back through. The filter has to be positive.
    const src = lib();
    expect(src).toMatch(/carrierAllowed\(r\.carrier,\s*PO_BOX_CARRIERS\)/);
  });

  it('🔴 skipping a provider can never be the only guard', () => {
    // The skip is the latency win; the filter is the guarantee. A provider
    // with no allow-list is still asked, because nothing can say in advance
    // what it will quote — so its rates must still be filtered on the way out.
    const src = lib();
    const at = src.indexOf('function providerServesPoBox');
    expect(at).toBeGreaterThan(-1);
    const fn = src.slice(at, at + 400);
    // An unconstrained provider answers true rather than being skipped.
    expect(fn).toMatch(/if \(!allow\.length\) return true;/);
  });

  it('🔴 the skip is DERIVED from the allow-list, never a named provider', () => {
    // Hardcoding "skip ClickShip" bakes in today's CLICKSHIP_CARRIERS. If a
    // Canada Post contract were added there, the derived form starts asking it
    // again with nothing to update; the hardcoded one silently would not.
    const src = lib();
    const at = src.indexOf('function providerServesPoBox');
    const fn = src.slice(at, at + 400);
    expect(fn).not.toMatch(/'clickship'|"clickship"/);
    expect(fn).toMatch(/allowedCarriersFor\(provider\)/);
  });

  it('reports when the rule empties the rate list', () => {
    // Canada Post quoting nothing for a PO box is the real failure: it is the
    // only carrier left, so there is no second chance behind it, and the
    // customer drops to the flat rate with nothing on any screen saying why.
    expect(lib()).toMatch(/reportError\(\s*'shipping\.pobox'/);
  });

  it("🔴 the allow-list row tests the ALLOW-LIST's own output", () => {
    // It read `rates.length === 0` while `carrierKept` and `allowKept` were the
    // same list. With the PO box filter between them that spelling reports a
    // postal constraint as a SHIP_CARRIERS misconfiguration — and the obvious
    // patch (`&& carrierKept.length > 0`) is a guard that can NEVER fire,
    // because applyServiceRules never empties a non-empty list.
    const src = lib();
    const at = src.indexOf("reportError(\n      'shipping.carriers'");
    expect(at).toBeGreaterThan(-1);
    const before = src.slice(Math.max(0, at - 700), at);
    expect(before).toMatch(/if \(all\.length > 0 && allowKept\.length === 0\)/);
  });

  it('⚠️ poBox.ts stays import-free', () => {
    // The cart is a client component and may need to say why the carrier list
    // is short. Same rule as shippingRates.ts / fx.ts / shipServices.ts.
    const src = readFileSync(new URL('./poBox.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/require\(/);
  });

  it('names Canada Post as the carrier that serves a PO box', () => {
    expect(PO_BOX_CARRIERS).toEqual(['Canada Post']);
  });

  it('⚠️ the admin flags a PO box, derived from the address', () => {
    // getRates refuses to OFFER the other carriers, but the Ship modal
    // re-quotes at fulfilment and "enter tracking by hand" bypasses the quote
    // entirely — so the person packing the parcel has to be able to see it.
    const admin = readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8');
    expect(admin).toMatch(/isPoBox\(a\.street,\s*a\.unit\)/);
  });
});
