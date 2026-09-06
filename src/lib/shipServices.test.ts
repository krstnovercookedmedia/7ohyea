import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serviceAllowed, carrierNote, applyServiceRules, SERVICE_RULES } from './shipServices';

describe('service allow-list', () => {
  it('offers Canada Post Xpresspost and nothing else', () => {
    expect(serviceAllowed('Canada Post', 'Xpresspost')).toBe(true);
    // The three that were asked to go. Expedited matters most: it was usually
    // the cheapest Canada Post rate and therefore the pre-selected default.
    expect(serviceAllowed('Canada Post', 'Expedited Parcel')).toBe(false);
    expect(serviceAllowed('Canada Post', 'Regular Parcel')).toBe(false);
    expect(serviceAllowed('Canada Post', 'Priority')).toBe(false);
  });

  it('offers Purolator Express and not Ground', () => {
    expect(serviceAllowed('Purolator', 'Express')).toBe(true);
    expect(serviceAllowed('Purolator', 'Purolator Express')).toBe(true);
    // The timed variants are all Express service and stay offered.
    expect(serviceAllowed('Purolator', 'Express 9AM')).toBe(true);
    expect(serviceAllowed('Purolator', 'Express 10:30AM')).toBe(true);
    expect(serviceAllowed('Purolator', 'Express Evening')).toBe(true);
    expect(serviceAllowed('Purolator', 'Ground')).toBe(false);
    expect(serviceAllowed('Purolator', 'Purolator Ground')).toBe(false);
  });

  it('leaves a carrier with no rule completely unrestricted', () => {
    // UPS has no rule. If an absent rule defaulted to "deny", adding a carrier
    // would silently offer nothing and read as the carrier not quoting — the
    // failure this area has produced repeatedly.
    expect(serviceAllowed('UPS', 'Standard')).toBe(true);
    expect(serviceAllowed('UPS', 'Express Saver')).toBe(true);
    expect(serviceAllowed('FedEx', 'anything at all')).toBe(true);
  });

  it('matches the carrier names people actually type', () => {
    // carrierAllowed() in shipping.ts normalises spacing, case and underscores;
    // these rules have to survive the same variety or a rule silently stops
    // applying and the dropped services come back.
    for (const name of ['canada post', 'Canada Post', 'CANADA_POST', 'canada  post', 'CanadaPost']) {
      expect(serviceAllowed(name, 'Expedited Parcel')).toBe(false);
      expect(serviceAllowed(name, 'Xpresspost')).toBe(true);
    }
    for (const name of ['purolator', 'Purolator', 'PUROLATOR']) {
      expect(serviceAllowed(name, 'Ground')).toBe(false);
    }
  });

  it('fails closed on an unrecognised service from a restricted carrier', () => {
    // If Canada Post renames Xpresspost, it vanishes from checkout rather than
    // appearing unvetted. getRates() reports that, so it is visible rather than
    // silent — see shipping.services.
    expect(serviceAllowed('Canada Post', 'Some New Parcel Product')).toBe(false);
  });
});

describe('carrier notes', () => {
  it('flags Canada Post as the PO box option', () => {
    expect(carrierNote('Canada Post')).toBe('Must use for PO Boxes');
    expect(carrierNote('canada post')).toBe('Must use for PO Boxes');
  });

  it('says nothing about carriers that cannot deliver to a PO box', () => {
    // A note on Purolator or UPS would be worse than none — it would imply
    // they are an option for a PO box address, which they are not.
    expect(carrierNote('Purolator')).toBeNull();
    expect(carrierNote('UPS')).toBeNull();
  });
});

describe('module hygiene', () => {
  const src = readFileSync(join(process.cwd(), 'src/lib/shipServices.ts'), 'utf8');

  it('imports nothing', () => {
    // 🔴 The cart is a client component and reads carrierNote() from here.
    // A single import of shipping.ts would pull 2000 lines of carrier
    // integration plus reportError → createServiceClient into the browser
    // bundle for one string. Same rule as shippingRates.ts and uploadKey.ts.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/^\s*import\s/m);
    expect(code).not.toMatch(/require\(/);
    expect(code).not.toMatch(/process\.env/);
  });

  it('keeps the rules in code rather than in an env var', () => {
    // An unset env var means "allow everything", which is right for the carrier
    // allow-lists and wrong here: a fresh deployment would quietly start selling
    // Canada Post Expedited and Purolator Ground again.
    expect(SERVICE_RULES.length).toBeGreaterThanOrEqual(2);
    expect(SERVICE_RULES.every(r => r.allow.length > 0)).toBe(true);
  });
});

describe('the rate path applies the rules', () => {
  const shipping = readFileSync(join(process.cwd(), 'src/lib/shipping.ts'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('filters inside getRates, not in the cart', () => {
    // Filtering only in the display would leave the service purchasable:
    // validateShipping() matches against what getRates() returns, so a crafted
    // request could still buy Purolator Ground at its own price.
    expect(shipping).toMatch(/applyServiceRules\(carrierKept\)/);
  });

  it('goes through applyServiceRules rather than filtering directly', () => {
    // 🔴 A bare `.filter(serviceAllowed)` here is the bug this exists to
    // prevent: it removes Canada Post entirely from any address where Xpresspost
    // is not quoted, and Canada Post is the only carrier on this store that
    // delivers to a PO box. applyServiceRules keeps the carrier by falling back
    // to its cheapest service instead.
    expect(shipping).not.toMatch(/\.filter\(\s*r\s*=>\s*serviceAllowed/);
  });

  it('reports a carrier that loses every service', () => {
    // Otherwise it is indistinguishable from the carrier not quoting — the
    // failure mode this file has produced four separate times.
    expect(shipping).toMatch(/shipping\.services/);
  });
});

describe('a service rule never removes a carrier', () => {
  const r = (carrier: string, service: string, amount: number) => ({ carrier, service, amount });

  it('keeps only the allowed service when the carrier quotes one', () => {
    const { kept, rescued } = applyServiceRules([
      r('Canada Post', 'Expedited Parcel', 18.85),
      r('Canada Post', 'Xpresspost', 23.21),
    ]);
    expect(kept.map(k => k.service)).toEqual(['Xpresspost']);
    expect(rescued).toEqual([]);
  });

  it('🔴 falls back to the cheapest rather than dropping a carrier that quotes no allowed service', () => {
    // The case that matters: Canada Post is the ONLY carrier here that delivers
    // to a PO box, and it carries the "Must use for PO Boxes" note. Dropping it
    // would leave a PO-box customer choosing between Purolator and UPS, neither
    // of which can deliver to them — they pay, and find out days later.
    const { kept, rescued } = applyServiceRules([
      r('Canada Post', 'Expedited Parcel', 18.85),
      r('Canada Post', 'Regular Parcel', 16.40),
    ]);
    expect(kept).toHaveLength(1);
    // Cheapest, not first: the arrival order is the provider's, and charging
    // more because of our own service preference is the wrong way to round off.
    expect(kept[0].service).toBe('Regular Parcel');
    expect(rescued).toHaveLength(1);
  });

  it('rescues one carrier without disturbing another', () => {
    const { kept, rescued } = applyServiceRules([
      r('Canada Post', 'Expedited Parcel', 18.85),
      r('Purolator', 'Ground', 23.13),
      r('Purolator', 'Express', 29.40),
      r('UPS', 'Standard', 15.35),
    ]);
    expect(kept.map(k => `${k.carrier} ${k.service}`).sort()).toEqual([
      'Canada Post Expedited Parcel',   // rescued — no Xpresspost quoted
      'Purolator Express',              // Ground dropped, Express kept
      'UPS Standard',                   // no rule
    ]);
    expect(rescued.map(x => x.carrier)).toEqual(['Canada Post']);
  });

  it('reports nothing and changes nothing when every carrier is unrestricted', () => {
    const input = [r('UPS', 'Standard', 15.35), r('FedEx', 'Ground', 12)];
    const { kept, rescued } = applyServiceRules(input);
    expect(kept).toEqual(input);
    expect(rescued).toEqual([]);
  });

  it('handles an empty quote without inventing a rate', () => {
    expect(applyServiceRules([])).toEqual({ kept: [], rescued: [] });
  });
});
