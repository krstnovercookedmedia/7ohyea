import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { FLAT_RATE_FALLBACK } from './shipping';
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

  it('promises no free-shipping threshold, because the checkout applies none', () => {
    // priceOrder charges the quoted rate on every order regardless of size. If
    // that ever changes — a real threshold in the pricing pipeline — this test
    // is the thing to update, deliberately, alongside it.
    const rule = readFileSync(path.join(SRC, 'lib', 'checkout.ts'), 'utf8');
    const hasThreshold = /free[_ ]?ship/i.test(stripComments(rule));
    const claims = hits(/(?:free shipping|ships? free|free on orders)[^.!?\n]{0,90}?\b(?:over|above|of|at|threshold)\s*\$\d/gi);

    if (hasThreshold) {
      // Someone implemented it. Then the copy is allowed to say so — but it has
      // to say so somewhere, or the feature is invisible.
      expect(claims.length, 'a free-shipping rule exists but no page advertises it').toBeGreaterThan(0);
    } else {
      expect(claims, `advertises free shipping the checkout will not honour:\n${claims.join('\n')}`).toEqual([]);
    }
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

  it('quotes the flat rate the code actually charges', () => {
    // Copy naming a shipping price has to name this one. Typing "$12" into a
    // page is how it goes stale the day FLAT_RATE_FALLBACK changes.
    const wrong: string[] = [];
    for (const { rel, src } of FILES) {
      for (const m of src.matchAll(/(?:flat(?: rate)?[^.!?\n]{0,25}?\$(\d+)|\$(\d+)[^.!?\n]{0,12}?\bflat\b)/gi)) {
        const amount = Number(m[1] ?? m[2]);
        if (amount !== FLAT_RATE_FALLBACK) wrong.push(`${rel}: "${m[0].trim()}"`);
      }
    }
    expect(wrong, `quotes a flat rate that isn't FLAT_RATE_FALLBACK:\n${wrong.join('\n')}`).toEqual([]);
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
