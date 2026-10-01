import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareTotals, driftMessage, DRIFT_FIELDS } from './quoteDrift';

// 🔴 THE INVARIANT: what the cart SHOWED is what the store CHARGED.
//
// Kyle, 2026-09-28: *"totals are wrong in the cart… come up several times
// now"*. The cause (two catalogues) is fixed and pinned in cartCatalog.test.ts.
// This file pins the thing that makes the NEXT one cheap: the two figures are
// compared on every order, so a cart showing a price the server does not charge
// leaves a row naming the order instead of waiting for a customer to complain.

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const noComments = (s: string) =>
  s.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// ⚠️ Comment-stripped. Both files' prose quotes the figures, the scope name and
// the old bug, so a raw-source check reports the explanation as the fault. The
// `noComments()` rule, for the ninth time in this repo.
const ROUTE = noComments(read('src/app/api/orders/route.ts'));
const SOURCE = noComments(read('src/lib/quoteDrift.ts'));
const SYNC = noComments(read('src/components/CatalogSync.tsx'));

/** A healthy order: every figure agrees. */
const charged = { subtotal: 178.5, shipping: 12, tax: 22.86, total: 213.36 };
const agreeing = { subtotal: 178.5, shipping: 12, tax: 22.86, total: 213.36 };

describe('a healthy order reports nothing', () => {
  it('finds no drift when every figure agrees', () => {
    const r = compareTotals(agreeing, charged);
    expect(r.drifts).toEqual([]);
    expect(r.claimed).toBe(true);
    expect(r.skipped).toEqual([]);
  });

  it('tolerates a float epsilon, and nothing above it', () => {
    // Both sides round to cents, so the only legitimate difference is the last
    // bit of a float. Half a cent in is silence; a whole cent is a finding.
    expect(compareTotals({ ...agreeing, total: 213.36000000000002 }, charged).drifts).toEqual([]);
    expect(compareTotals({ ...agreeing, total: 213.37 }, charged).drifts).toHaveLength(1);
  });
});

describe('🔴 it reproduces the reported fault', () => {
  it('catches a subtotal priced from the wrong catalogue', () => {
    // Kyle's exact numbers: the row said $178.50, the subtotal said $300.00,
    // and the tax and total were both computed off the $300.
    const shown = { subtotal: 300, shipping: 12, tax: 37.44, total: 349.44 };
    const r = compareTotals(shown, charged);
    const fields = r.drifts.map(d => d.field);
    expect(fields).toContain('subtotal');
    expect(fields).toContain('total');
    const sub = r.drifts.find(d => d.field === 'subtotal')!;
    expect(sub.shown).toBe(300);
    expect(sub.charged).toBe(178.5);
    expect(sub.diff).toBeCloseTo(121.5, 2);
  });

  it('🔴 keeps the sign, because overstating and understating are different faults', () => {
    // A cart that overstates loses the sale at the moment of decision; one that
    // understates is a customer who agreed to less than they were charged,
    // which is a refund and an apology. A bare magnitude cannot tell them
    // apart — the `shipping.drift` reasoning for its signed `absorbed`.
    expect(compareTotals({ ...agreeing, subtotal: 200 }, charged).drifts[0].diff).toBeGreaterThan(0);
    expect(compareTotals({ ...agreeing, subtotal: 100 }, charged).drifts[0].diff).toBeLessThan(0);
  });
});

describe('🔴 shipping is the one figure that may legitimately move', () => {
  it('skips tax and total when shipping drifted, rather than reporting it', () => {
    // The carriers re-price between the cart's quote and the order's, which
    // `shipping.drift` already records and which the store has decided to
    // absorb. Tax is charged on shipping too, so both downstream figures move
    // with it — comparing them anyway would report a known, accepted condition
    // as a cart bug on every order it happened on.
    const shown = { subtotal: 178.5, shipping: 13.54, tax: 23.04, total: 215.08 };
    const r = compareTotals(shown, charged);
    expect(r.drifts.map(d => d.field)).toEqual([]);
    expect(r.skipped).toEqual(['tax', 'total']);
    expect(r.shippingDelta).toBeCloseTo(1.54, 2);
  });

  it('🔴 still compares the SUBTOTAL while shipping is drifting', () => {
    // The load-bearing half. A shipping re-price must not switch off the one
    // check that catches the catalogue class — otherwise any order with a
    // carrier drift is a blind spot, and those are routine.
    const shown = { subtotal: 300, shipping: 13.54, tax: 23.04, total: 215.08 };
    expect(compareTotals(shown, charged).drifts.map(d => d.field)).toEqual(['subtotal']);
  });

  it('⚠️ never reports shipping itself as a drift', () => {
    // `shipping.drift` owns it, deliberately as alert:false. A second row for
    // it under an alerting scope is the ClickShip label-shape trap: a known
    // success sitting at the top of a screen headed "failures the store
    // recovered from silently".
    expect(DRIFT_FIELDS).not.toContain('shipping');
    const r = compareTotals({ ...agreeing, shipping: 99 }, charged);
    expect(r.drifts.map(d => d.field)).toEqual([]);
  });

  it('skips the downstream figures when shipping was never claimed', () => {
    // We cannot tell whether it drifted, so comparing would be a guess. The
    // conservative direction: the subtotal check still runs.
    const r = compareTotals({ subtotal: 300, tax: 37.44, total: 349.44 }, charged);
    expect(r.drifts.map(d => d.field)).toEqual(['subtotal']);
    expect(r.skipped).toEqual(['tax', 'total']);
    expect(r.shippingDelta).toBeNull();
  });
});

describe('an absent or malformed figure is evidence of nothing', () => {
  it('reports no drift for a body carrying no figures at all', () => {
    const r = compareTotals({}, charged);
    expect(r.drifts).toEqual([]);
    expect(r.claimed).toBe(false);
  });

  it('⚠️ refuses the literals JavaScript honours and a person never types', () => {
    // `Number('0x10')` is 16 and `Number('1e1')` is 10, both finite. Here that
    // would not cost money — it would manufacture a FALSE mismatch, and a
    // detector that cries wolf is one whose next row nobody reads.
    for (const bad of ['0x10', '1e1', 'abc', '', '  ', '12abc', null, undefined, {}, [], NaN, Infinity]) {
      const r = compareTotals({ subtotal: bad, shipping: 12 }, charged);
      expect(r.drifts, JSON.stringify(bad)).toEqual([]);
    }
  });

  it('reads a numeric string, since JSON round-trips are not guaranteed', () => {
    expect(compareTotals({ subtotal: '300', shipping: '12' }, charged).drifts.map(d => d.field))
      .toEqual(['subtotal']);
  });
});

describe('the reported message', () => {
  it('🔴 never carries the order number', () => {
    // `record_error` fingerprints on the message with digits collapsed to `#`,
    // and an order number is base36 — the LETTERS survive, so every order would
    // mint its own row, its own count and its own alert email. The dedup is
    // what makes this log readable.
    for (const f of DRIFT_FIELDS) {
      expect(driftMessage(f)).not.toMatch(/ORD-/);
      expect(driftMessage(f)).toMatch(new RegExp(f));
    }
  });

  it('🔑 gives each figure its own fingerprint', () => {
    const msgs = DRIFT_FIELDS.map(driftMessage);
    expect(new Set(msgs).size).toBe(DRIFT_FIELDS.length);
  });
});

describe('the orders route wires it in', () => {
  it('compares the posted body against what priceOrder charged', () => {
    expect(ROUTE).toMatch(/compareTotals\(body,\s*\{\s*subtotal,\s*shipping,\s*tax:\s*taxAmount,\s*total\s*\}\)/);
  });

  it('🔴 reports AFTER the insert succeeded, never before', () => {
    // The detail names an order number. Reporting one for an order that was
    // never created — a stock 409, a rejected insert — puts an id in error_log
    // that is in no table, reads exactly like a real one, and gets looked for.
    const insert = ROUTE.indexOf(".from('orders').insert");
    const compare = ROUTE.indexOf('compareTotals(');
    expect(insert).toBeGreaterThan(-1);
    expect(compare).toBeGreaterThan(insert);
  });

  it('🔴 ALERTS, and names the order in the detail', () => {
    const idx = ROUTE.indexOf("reportError('order.total_mismatch'");
    expect(idx).toBeGreaterThan(-1);
    const end = ROUTE.indexOf('});', idx);
    expect(end).toBeGreaterThan(idx);
    const call = ROUTE.slice(idx, end);
    expect(call.length).toBeLessThan(700);
    expect(call).toMatch(/alert:\s*true/);
    expect(call).toMatch(/order:\s*orderNumber/);
  });

  it('🔴 can never fail the order', () => {
    // The money and the stock are committed by this point. A 500 raised by a
    // DIAGNOSTIC would tell the customer their order did not go through.
    const idx = ROUTE.indexOf('const totals = compareTotals(');
    const end = ROUTE.indexOf('markCartConverted', idx);
    expect(end).toBeGreaterThan(idx);
    const block = ROUTE.slice(idx, end);
    expect(block.length).toBeLessThan(1200);
    expect(block).toMatch(/void reportError\(/);
    // No awaited report, and nothing that can throw out of the loop.
    expect(block).not.toMatch(/await reportError\(/);
    expect(block).not.toMatch(/\bthrow\b/);
    expect(block).not.toMatch(/return NextResponse/);
  });

  it('⚠️ never prices from the body', () => {
    // The figures are read ONLY to be compared. The moment one of them reaches
    // the insert, the client decides what it pays — which is the hole
    // `priceOrder` exists to close.
    expect(ROUTE).not.toMatch(/subtotal:\s*body\./);
    expect(ROUTE).not.toMatch(/total:\s*body\./);
  });
});

describe('🔴 the detector cannot go dark unnoticed', () => {
  it('the cart still posts every figure it compares', () => {
    // If the cart stops sending these, `compareTotals` compares nothing, finds
    // nothing, and reports nothing — the fix switching itself off with no
    // failure anywhere, which is the exact silence this whole area exists to
    // end (the `quote_token` cleared-everywhere lesson). A static pin is
    // better than a runtime row: the BUILD fails instead.
    const cart = noComments(read('src/app/cart/page.tsx'));
    const idx = cart.indexOf("fetch('/api/orders'");
    expect(idx).toBeGreaterThan(-1);
    const end = cart.indexOf('});', idx);
    expect(end).toBeGreaterThan(idx);
    const body = cart.slice(idx, end);
    expect(body.length).toBeLessThan(2000);
    for (const field of ['subtotal', 'shipping', 'tax', 'total']) {
      expect(body, `the cart no longer posts ${field}`).toMatch(new RegExp(`^\\s*${field},`, 'm'));
    }
  });
});

describe('quoteDrift.ts stays import-free', () => {
  it('pulls nothing in behind it', () => {
    // Same rule as shippingRates.ts / fx.ts / shipServices.ts. It is read by
    // a route and by this test; an import here is how a comparison helper ends
    // up dragging the checkout pipeline into places that only wanted to
    // subtract two numbers.
    expect(SOURCE).not.toMatch(/^\s*import\s/m);
  });
});

describe('🔴 CatalogSync retries, so one timeout cannot poison a session', () => {
  it('tries again rather than giving up on the first failure', () => {
    // The second half of the fix. This effect runs ONCE per session and
    // fetchWithTimeout gives up after 4s, so a single slow cold start left the
    // store on the bundled catalogue for the rest of the visit — which is why
    // the report was "several times now" rather than constant.
    expect(SYNC).toMatch(/RETRY_MS\s*=\s*\[/);
    expect(SYNC).toMatch(/attempt <= RETRY_MS\.length/);
    // The old shape: a single fetch with a swallowing catch and no retry.
    expect(SYNC).not.toMatch(/\.catch\(\(\)\s*=>\s*\{\}\)/);
  });

  it('⚠️ derives the attempt count from the schedule', () => {
    // The CLICKSHIP_POLLS trap: pinned to a literal, the tail of the schedule
    // is either never used or slept as `undefined`, i.e. zero — and both are
    // silent.
    expect(SYNC).not.toMatch(/RETRY_ATTEMPTS\s*=\s*\d/);
    expect(SYNC).toMatch(/RETRY_MS\[attempt\]/);
  });

  it('🔴 treats an OK response with an empty list as a failure', () => {
    // An empty catalogue means the database could not be read, not that the
    // shop sold out — the dbFallback.ts rule. Scored as a success, the retry
    // would stop and the store would keep the bundled prices.
    expect(SYNC).toMatch(/d\.products\?\.length/);
  });

  it('⚠️ cancels on unmount', () => {
    // Strict mode runs effects twice and a visitor can navigate away
    // mid-backoff; without this a timer fires against an unmounted component
    // and a second chain runs alongside the first.
    expect(SYNC).toMatch(/cancelled/);
    expect(SYNC).toMatch(/return \(\) => \{ cancelled = true; \}/);
  });

  it('⚠️ stays bounded', () => {
    // A background correction, not a blocking load: a dead endpoint costs
    // three requests and then stops.
    const m = SYNC.match(/RETRY_MS\s*=\s*\[([^\]]*)\]/);
    expect(m).toBeTruthy();
    const waits = m![1].split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n));
    expect(waits.length).toBeGreaterThan(0);
    expect(waits.length).toBeLessThanOrEqual(4);
    expect(waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(15000);
    // Backs off rather than hammering.
    for (let i = 1; i < waits.length; i++) expect(waits[i]).toBeGreaterThan(waits[i - 1]);
  });
});
