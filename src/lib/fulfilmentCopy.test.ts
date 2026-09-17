import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  FULFILLED_LABEL, UNFULFILLED_LABEL, FULFILLED_NOTE, FULFILLED_NOTE_NO_TRACKING, fulfilledVia,
} from './fulfilmentCopy';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
/** Comments first — these files describe the old wording in prose beside it. */
const strip = (s: string) =>
  s.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const LIST = () => strip(read('src/app/account/page.tsx'));
const DETAIL = () => strip(read('src/app/account/orders/[id]/page.tsx'));

// 🔴 `fulfillment_status = 'fulfilled'` means A LABEL WAS BOUGHT and nothing
// more. The parcel sits in Nanaimo until it is handed over — the next business
// day, or Tuesday over a long weekend. Telling the customer "Shipped" and then
// showing a tracking number that reports nothing for two days is how a healthy
// order becomes a support email about a lost parcel.
//
// Owner via Kyle, 2026-09-17: "orders do not show as shipped on peoples
// accounts on the site when labels have been printed".

describe('the customer is told PROCESSED, never shipped', () => {
  it('the labels say what the store actually knows', () => {
    expect(FULFILLED_LABEL).toBe('Processed');
    expect(UNFULFILLED_LABEL).toBe('Processing');
    expect(FULFILLED_LABEL.toLowerCase()).not.toContain('ship');
  });

  it('🔴 neither account page claims the parcel has shipped', () => {
    // The exact strings that were there: 'Shipped', `Shipped via ${carrier}`
    // and "Your order has shipped." A claim in any of the three is the bug.
    for (const src of [LIST(), DETAIL()]) {
      expect(src).not.toMatch(/'Shipped'/);
      expect(src).not.toMatch(/Shipped via/);
      expect(src).not.toMatch(/order has shipped/i);
    }
  });

  it('both pages read the SHARED copy rather than their own literals', () => {
    // Four surfaces across two files. Five copies of one sentence is the shape
    // that produced the trackingUrl() bug and the five-way qty/pack receipt
    // bug in this same codebase.
    expect(LIST()).toMatch(/FULFILLED_LABEL/);
    expect(LIST()).toMatch(/UNFULFILLED_LABEL/);
    expect(DETAIL()).toMatch(/fulfilledVia\(/);
    expect(DETAIL()).toMatch(/FULFILLED_NOTE_NO_TRACKING/);
    expect(DETAIL()).toMatch(/FULFILLED_NOTE[^_]/);
  });

  it('tells them to watch their tracking, which is the whole point', () => {
    // The action that saves the support email, not just the status.
    expect(FULFILLED_NOTE).toMatch(/processed/i);
    expect(FULFILLED_NOTE).toMatch(/will ship soon/i);
    expect(FULFILLED_NOTE).toMatch(/tracking/i);
  });

  it('🔴 the note appears on an order that HAS a tracking number', () => {
    // That customer is precisely the one who checks on day one, sees no scan
    // and writes in. Putting the line only on the no-tracking branch would
    // miss everyone it is for.
    const d = DETAIL();
    const at = d.indexOf('FULFILLED_NOTE}');
    expect(at).toBeGreaterThan(-1);
    expect(d.slice(Math.max(0, at - 260), at)).toMatch(/!!order\.tracking_number/);
  });

  it('⚠️ does NOT promise tracking that may never come', () => {
    // It said "Tracking info will appear here once available". A local
    // drop-off has no tracking number and never will — hand-fulfilling with an
    // empty box is a supported workflow (fulfilGuard.test.ts). Promising a
    // number that is not coming is worse than saying nothing.
    // 🔑 "once available" is the tell: it says WHEN, not IF. The replacement
    // has to name the case where no number is coming, not merely hedge the
    // verb — the first draft of this copy said "if a tracking number is
    // available, it will appear here" and this assertion caught it, which is
    // the whole reason it is written against the promise rather than the word.
    expect(FULFILLED_NOTE_NO_TRACKING).not.toMatch(/once available/i);
    expect(FULFILLED_NOTE_NO_TRACKING).toMatch(/no tracking number/i);
    expect(FULFILLED_NOTE_NO_TRACKING).toMatch(/if yours/i);
  });

  it('names the carrier as the label’s, not the parcel’s', () => {
    expect(fulfilledVia('Canada Post')).toBe('Processed · label created with Canada Post');
    expect(fulfilledVia('')).toBe('Processed');
    expect(fulfilledVia(null)).toBe('Processed');
    expect(fulfilledVia(undefined)).toBe('Processed');
    expect(fulfilledVia('  ')).toBe('Processed');
  });

  it('⚠️ stays import-free — both readers are client components', () => {
    const src = strip(read('src/lib/fulfilmentCopy.ts'));
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/\brequire\s*\(/);
  });

  it('the shipped EMAIL says the same thing', () => {
    // The email and the account page describe one parcel. They drifted once
    // already — the email was corrected on 2026-09-14 and the account pages
    // went on saying "Shipped" for three more days, which is the gap Kyle
    // reported.
    const t = strip(read('src/lib/emailTemplates.ts'));
    expect(t).toMatch(/has been processed/i);
    expect(t).not.toMatch(/your order has shipped/i);
  });
});
