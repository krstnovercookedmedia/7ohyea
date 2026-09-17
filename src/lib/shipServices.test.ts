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

  it('offers PLAIN Purolator Express, and not Ground or the timed tiers', () => {
    // 🔴 Rewritten 2026-09-17 in the same change that narrowed the rule. It
    // used to assert the timed variants STAYED offered, on the reasoning that
    // "they are all Express service" — so it encoded the decision it was meant
    // to check, which is how this file's UPS rule shipped inverted for two days.
    // Read off the live account that day, Nanaimo → Vancouver: plain Express
    // $16.33, Express 10:30 AM $34.06, Express 9 AM $47.12.
    expect(serviceAllowed('Purolator', 'Express')).toBe(true);
    // ⚠️ Both spellings. Some responses name the service "Purolator Express"
    // rather than "Express", and a bare `^express$` would drop the carrier
    // entirely there — which `applyServiceRules` answers by RESCUING its
    // cheapest quote, i.e. Ground, the one service this rule exists to block.
    expect(serviceAllowed('Purolator', 'Purolator Express')).toBe(true);
    for (const timed of ['Express 9AM', 'Express 9 AM', 'Express 10:30AM',
                         'Express 10:30 AM', 'Express Evening',
                         'Purolator Express 9 AM']) {
      expect(serviceAllowed('Purolator', timed), timed).toBe(false);
    }
    expect(serviceAllowed('Purolator', 'Ground')).toBe(false);
    expect(serviceAllowed('Purolator', 'Purolator Ground')).toBe(false);
  });

  it('🔴 narrowing Purolator must not make GROUND the rescued service', () => {
    // The trap the prefix spelling above opens. If the rule stops matching
    // anything Purolator quotes, applyServiceRules falls back to that carrier's
    // CHEAPEST quoted service so a carrier is never dropped entirely — and
    // Purolator's cheapest is Ground. A rule tightened past its own carrier
    // therefore starts selling exactly what it was tightened to prevent.
    const rates = [
      { carrier: 'Purolator', service: 'Purolator Express', amount: 16.33 },
      { carrier: 'Purolator', service: 'Purolator Express 9 AM', amount: 47.12 },
      { carrier: 'Purolator', service: 'Purolator Ground', amount: 12.84 },
    ];
    const { kept, rescued } = applyServiceRules(rates);
    expect(rescued).toHaveLength(0);
    expect(kept.map(r => r.service)).toEqual(['Purolator Express']);
  });

  it('leaves a carrier with no rule completely unrestricted', () => {
    // FedEx has no rule. If an absent rule defaulted to "deny", adding a carrier
    // would silently offer nothing and read as the carrier not quoting — the
    // failure this area has produced repeatedly.
    expect(serviceAllowed('FedEx', 'Ground')).toBe(true);
    expect(serviceAllowed('FedEx', 'Priority Overnight')).toBe(true);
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

describe('UPS: Standard only', () => {
  // 🔴 Owner, 2026-09-11: "UPS is wrong again, it has to be UPS Standard not
  // express." The word "again" is the point — this block previously asserted
  // the OPPOSITE, and passed.
  //
  // History, because the failure was in the reading rather than the code. UPS
  // had no rule until 2026-09-09 (and serviceAllowed() returns true for a
  // carrier without one, so every UPS service was offered unvetted). The client
  // reported "UPS Express Saver is showing at checkout, that shouldn't be
  // there", which was implemented as *keep Express, drop Express Saver* — so
  // the store sold an expensive air tier and explicitly blocked Standard, the
  // service the owner had asked for on 2026-09-01. These tests were written
  // from the same misreading, which is why nothing caught it.
  //
  // 🔑 A report of "X shouldn't be there" names what to remove and says nothing
  // about what to keep. Here the kept service was already decided in writing.
  it('keeps Standard, UPS ground service', () => {
    expect(serviceAllowed('UPS', 'Standard')).toBe(true);
    expect(serviceAllowed('UPS', 'UPS Standard')).toBe(true);
    // As the providers actually name it — CLAUDE.md records checkout showing
    // "UPS · Standard® $15.35", the quote that justified adding the carrier.
    expect(serviceAllowed('UPS', 'Standard®')).toBe(true);
  });

  it('🔴 drops every express tier, including plain Express', () => {
    // The inverted rule kept these three. They are air services and cost
    // multiples of Standard; Express Saver was additionally winning the
    // pre-selected slot, which is what got it reported.
    expect(serviceAllowed('UPS', 'Express')).toBe(false);
    expect(serviceAllowed('UPS', 'Express Saver')).toBe(false);
    expect(serviceAllowed('UPS', 'UPS Express Saver')).toBe(false);
    expect(serviceAllowed('UPS', 'Express Early')).toBe(false);
    // Expedited is UPS's slower air tier — not Standard, so not sold.
    expect(serviceAllowed('UPS', 'Expedited')).toBe(false);
    expect(serviceAllowed('UPS', 'Ground')).toBe(false);
  });

  it('🔴 is NOT rescued — it disappears rather than falling back', () => {
    // The rescue clause exists for one reason: Canada Post is the only carrier
    // here that delivers to a PO box, so it must never vanish. UPS does not
    // deliver to PO boxes at all, so rescuing it buys nothing — and at an
    // address quoting no Standard the cheapest UPS rate is an Express tier,
    // i.e. the expensive half of what was just removed.
    const r = (carrier: string, service: string, amount: number) => ({ carrier, service, amount });
    const { kept, rescued } = applyServiceRules([
      r('UPS', 'Express Saver', 15.35),
      r('UPS', 'Express', 22.80),
      r('Canada Post', 'Xpresspost', 21.40),
    ]);
    expect(kept.map(k => `${k.carrier} ${k.service}`)).toEqual(['Canada Post Xpresspost']);
    expect(rescued).toEqual([]);
  });

  it('keeps Canada Post rescuable while UPS is not', () => {
    // The two rules must not drift into one behaviour. This is the case that
    // proves `rescue: false` is scoped to the carrier that opted out.
    const r = (carrier: string, service: string, amount: number) => ({ carrier, service, amount });
    const { kept, rescued } = applyServiceRules([
      r('Canada Post', 'Expedited Parcel', 18.85),
      r('UPS', 'Express', 22.80),
    ]);
    expect(kept.map(k => k.carrier)).toEqual(['Canada Post']);
    expect(rescued.map(x => x.carrier)).toEqual(['Canada Post']);
  });

  it('leaves nothing at all when UPS quotes no Standard, so the flat rate applies', () => {
    // The safe floor by design: getRates() falling back to FLAT_RATE_FALLBACK is
    // an outcome the checkout handles, and it is better than selling a service
    // the store has decided not to sell.
    const r = (carrier: string, service: string, amount: number) => ({ carrier, service, amount });
    expect(applyServiceRules([r('UPS', 'Express Saver', 15.35)]).kept).toEqual([]);
  });

  it('the real quote from CLAUDE.md survives the rules intact', () => {
    // The two-carrier quote this whole area was tuned against: UPS Standard
    // $15.35 vs Canada Post $18.85. UPS must still be offered on it — a rule
    // that drops the carrier the owner asked for is the bug being fixed.
    const r = (carrier: string, service: string, amount: number) => ({ carrier, service, amount });
    const { kept } = applyServiceRules([
      r('UPS', 'Standard', 15.35),
      r('Canada Post', 'Xpresspost', 18.85),
      r('Canada Post', 'Expedited Parcel', 18.85),
    ]);
    expect(kept.map(k => `${k.carrier} ${k.service}`))
      .toEqual(['UPS Standard', 'Canada Post Xpresspost']);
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
      r('FedEx', 'Ground', 15.35),
    ]);
    expect(kept.map(k => `${k.carrier} ${k.service}`).sort()).toEqual([
      'Canada Post Expedited Parcel',   // rescued — no Xpresspost quoted
      'FedEx Ground',                   // no rule
      'Purolator Express',              // Ground dropped, Express kept
    ]);
    expect(rescued.map(x => x.carrier)).toEqual(['Canada Post']);
  });

  it('reports nothing and changes nothing when every carrier is unrestricted', () => {
    const input = [r('FedEx', 'Ground', 15.35), r('DHL', 'Express Worldwide', 12)];
    const { kept, rescued } = applyServiceRules(input);
    expect(kept).toEqual(input);
    expect(rescued).toEqual([]);
  });

  it('handles an empty quote without inventing a rate', () => {
    expect(applyServiceRules([])).toEqual({ kept: [], rescued: [] });
  });
});
