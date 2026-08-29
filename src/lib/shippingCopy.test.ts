import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { FLAT_RATE_FALLBACK } from './shippingRates';
import { SITE } from '../config/site';

// Marketing copy makes promises; only code keeps them. This file is the join.
//
// The SEO content package that seeded the city pages promised "free shipping on
// orders over $300" in thirteen places, a "2 PM EST" cutoff in ten, and Saturday
// dispatch in seven. None of it was true — there is no free-shipping rule in the
// pricing code, dispatch is from British Columbia so the cutoff is Pacific, and
// nothing ships on a weekend. All of it was corrected by hand, and cities.ts
// carries a comment saying "don't paste the original copy back in".
//
// A comment can't enforce that. These tests can. Each one names a promise the
// code does not implement, and fails if any page starts making it again.

const SRC = path.join(process.cwd(), 'src');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

/**
 * Source with comments stripped. The explanations of these rules live in
 * comments — including, in cities.ts, a summary quoting the original false copy
 * verbatim — and prose describing a bug is not the bug.
 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const FILES = walk(SRC).map(f => ({
  rel: path.relative(SRC, f),
  src: stripComments(readFileSync(f, 'utf8')),
}));

function hits(re: RegExp): string[] {
  const out: string[] = [];
  for (const { rel, src } of FILES) {
    for (const m of src.matchAll(re)) out.push(`${rel}: "${m[0].trim().replace(/\s+/g, ' ')}"`);
  }
  return out;
}

describe('storefront shipping copy matches the code', () => {
  it('finds the pages at all', () => {
    // Guards every assertion below: a moved src/ would make them all pass by
    // scanning nothing.
    expect(FILES.length).toBeGreaterThan(50);
    expect(FILES.some(f => f.rel === 'lib/cities.ts')).toBe(true);
  });

  // A free-shipping claim in any phrasing the copy has used, with or without a
  // figure after it. Looser than the version this replaces, which required a
  // dollar amount — "free shipping on all orders" has to fail too now.
  const CLAIM = /(?:free shipping|ships? free|free on orders|free over|shipping is free|no shipping (?:cost|charge|fee))/gi;

  it('never promises free shipping, because the checkout never gives it', () => {
    // The rule is gone from the pricing code (owner's instruction, 2026-08-29),
    // so any surviving claim is the exact failure the city pages shipped with
    // for months: thirteen pages promising free shipping over $300 while
    // priceOrder charged for every order. Both halves are asserted — the rule
    // must be absent AND nothing may advertise it — so re-adding one without
    // the other fails here rather than in a customer's cart.
    const rule = stripComments(readFileSync(path.join(SRC, 'lib', 'checkout.ts'), 'utf8'));
    expect(/qualifiesForFreeShipping|FREE_SHIPPING_MIN/.test(rule),
      'checkout.ts applies a free-shipping rule again — update this test deliberately if that is intended').toBe(false);

    const claims: string[] = [];
    for (const { rel, src } of FILES) {
      for (const m of src.matchAll(CLAIM)) {
        claims.push(`${rel}: "${m[0].trim()}"`);
      }
    }
    expect(claims, `promises free shipping the checkout will not honour:\n${claims.join('\n')}`).toEqual([]);
  });

  it('quotes the dispatch cutoff in Pacific time', () => {
    // Orders leave from British Columbia. "2 PM EST" is three hours out, which
    // means a customer who ordered at 1:30 PM Eastern believing they had made
    // the cutoff had in fact missed it by two and a half hours.
    const wrong = hits(/\b\d{1,2}(?::\d{2})?\s*(?:AM|PM)\s*(?:EST|EDT|ET|CST|CDT|MST|MDT)\b/gi);
    expect(wrong, `dispatch cutoff quoted outside Pacific time:\n${wrong.join('\n')}`).toEqual([]);
  });

  it('states the cutoff the config actually counts down to', () => {
    // ShippingCountdown ticks to SITE.shipping.cutoffHour in SITE.shipping
    // .timeZone. A page naming a different time would disagree with the clock
    // running next to it.
    const stated = FILES.filter(f => f.src.includes(SITE.shipping.cutoffLabel));
    expect(stated.length, `no page states the cutoff (${SITE.shipping.cutoffLabel})`).toBeGreaterThanOrEqual(2);
  });

  it('promises no weekend dispatch', () => {
    // Seven city entries claimed "Monday through Saturday", contradicting the
    // no-weekend rule stated at checkout and on /shipping — and the countdown,
    // which skips the weekend entirely.
    const wrong = hits(/(?:ship|dispatch|process)[a-z]*\s+(?:orders\s+)?(?:Monday|Mon)\s*(?:through|to|–|-)\s*(?:Saturday|Sat|Sunday|Sun)\b/gi);
    expect(wrong, `claims weekend dispatch:\n${wrong.join('\n')}`).toEqual([]);
  });

  it('names no shipping price on any customer-facing page', () => {
    // Shippo is live, so most orders pay a real carrier rate ($15.35 to Niagara
    // Falls, $15–20 typical) while FLAT_RATE_FALLBACK still applies when the
    // address is incomplete or the carrier call fails. No page can know which,
    // so any figure is a coin flip — and quoting the flat rate is what left the
    // site advertising a $12 nobody was paying.
    //
    // One exemption: the admin panel, which is not customer-facing and explains
    // the fallback to the operator.
    //
    // The cart is NOT exempt. Its "we couldn't get live rates" notice is the one
    // customer-facing place allowed to name a price — but only by interpolating
    // the constant, which the test below requires. Exempting the whole file was
    // the earlier approach and it hid a literal "$12" that had already gone
    // stale, so the exemption is now on the shape of the mention, not the file.
    const EXEMPT = new Set(['app/admin/page.tsx']);
    const wrong: string[] = [];
    for (const { rel, src } of FILES) {
      if (EXEMPT.has(rel)) continue;
      for (const m of src.matchAll(/(?:flat(?: rate)?[^.!?\n]{0,25}?\$(\d+)|\$(\d+)[^.!?\n]{0,20}?\b(?:flat|shipping)\b|shipping[^.!?\n]{0,20}?\$(\d+))/gi)) {
        wrong.push(`${rel}: "${m[0].trim().replace(/\s+/g, ' ')}"`);
      }
    }
    expect(wrong, `names a shipping price, which no page can know:\n${wrong.join('\n')}`).toEqual([]);
  });

  it("interpolates the cart's fallback notice instead of typing the figure", () => {
    // The one place a customer sees a shipping price, and it read "flat $12"
    // as literal text while the constant said 12 — so the two would have
    // disagreed the moment either moved. They have now moved.
    const cart = FILES.find(f => f.rel === 'app/cart/page.tsx');
    expect(cart, 'cart page not scanned').toBeTruthy();
    expect(cart!.src).toContain('flat ${FLAT_RATE_FALLBACK} shipping rate applies');
    expect(cart!.src, 'cart names a literal shipping price').not.toMatch(/flat \$\d/);
  });

  it('sets the fallback at or above the rates actually observed', () => {
    // It applies when the carrier could not be asked, which is when the true
    // cost is least knowable — so it belongs at the top of the observed range,
    // not below it. UPS Standard quoted $15.35 to Niagara Falls; the owner
    // reports $15–20 typical. At 12 every fallback order lost margin silently.
    expect(FLAT_RATE_FALLBACK).toBeGreaterThanOrEqual(15.35);
  });

  it('offers no delivery service the checkout cannot sell', () => {
    // The killer was subtler than a wrong number: /shipping advertised Standard,
    // Express and a BC local rate as three pickable tiers, each "calculated at
    // checkout", and the chat widget repeated the first two. Checkout has one
    // flat rate and no chooser at all; when carriers are connected the options
    // are the carrier's own names, never these. A named tier with a promised
    // transit time is the shape to catch.
    // The budget between the tier name and its transit claim has to be generous:
    // in the copy this replaced, "Express" and "1–2 business days" sat 20
    // characters apart, right on a tighter limit, so the check passed against a
    // deliberate re-introduction of the exact line it exists to catch.
    const wrong = hits(/\b(?:Standard|Express)\b[^.!?\n]{0,60}?\d\s*[–-]\s*\d\s*business days/gi);
    expect(wrong, `advertises a delivery tier that cannot be selected:\n${wrong.join('\n')}`).toEqual([]);
  });
});
