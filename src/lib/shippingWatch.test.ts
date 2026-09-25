import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  judgeFlatRate, sharePct, MAX_FLAT_SHARE, MIN_FLAT_TO_ALERT, WATCH_WINDOW_HOURS,
} from './shippingWatch';
import { FLAT_RATE_FALLBACK } from './shippingRates';

// The detector for the FIFTH cause of a flat-rate order. Four have been found
// and fixed; each was reported by a customer days after it started. Every
// assertion here is about the two ways a tripwire fails: never firing, and
// firing so often nobody reads it.

const route = () =>
  readFileSync(new URL('../app/api/cron/shipping-watch/route.ts', import.meta.url), 'utf8');

/** Comments quote the very things these checks forbid — strip them first. */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('judgeFlatRate', () => {
  it('🔴 fires on the shape that was actually reported', () => {
    // Kyle: "still seem to be getting at least one of these default $25
    // shipping orders daily", and the live error_log row that turned out to be
    // the third cause carried 8 occurrences. A run like that must alert.
    const v = judgeFlatRate({ orders: 22, flat: 8 });
    expect(v.alert).toBe(true);
    expect(v.reason).toBe('spike');
    expect(sharePct(v.share)).toBe(36);
  });

  it('🔴 does NOT fire on a quiet day whose few orders are genuine', () => {
    // Two orders, both PO boxes no carrier would price — 100%, and completely
    // healthy. Alerting here is how a tripwire teaches people to ignore it.
    const v = judgeFlatRate({ orders: 2, flat: 2 });
    expect(v.alert).toBe(false);
    expect(v.reason).toBe('too-few-flat');
  });

  it('🔴 does NOT fire as the store grows', () => {
    // 200 orders and five unquotable addresses is 2.5%. A bare count would
    // alert every single day at this volume.
    const v = judgeFlatRate({ orders: 200, flat: 5 });
    expect(v.alert).toBe(false);
    expect(v.reason).toBe('within-range');
  });

  it('both conditions are required, neither alone', () => {
    // Over the share, under the count.
    expect(judgeFlatRate({ orders: 6, flat: 3 }).alert).toBe(false);
    // Over the count, under the share.
    expect(judgeFlatRate({ orders: 100, flat: 10 }).alert).toBe(false);
    // Both.
    expect(judgeFlatRate({ orders: 16, flat: 8 }).alert).toBe(true);
  });

  it('⚠️ never returns NaN on an empty window', () => {
    // `0 / 0` is NaN and every comparison against NaN is false, so this bug
    // would present as the check silently never firing — indistinguishable
    // from a healthy shop, which is the failure this whole file exists to end.
    const v = judgeFlatRate({ orders: 0, flat: 0 });
    expect(Number.isNaN(v.share)).toBe(false);
    expect(v.share).toBe(0);
    expect(v.alert).toBe(false);
    expect(v.reason).toBe('quiet');
  });

  it('a quiet day is reported as quiet, not as healthy', () => {
    // Kept apart on purpose: "no orders" is a fact about the shop, and calling
    // it "within range" is a clean bill of health nobody earned.
    expect(judgeFlatRate({ orders: 0, flat: 0 }).reason).not.toBe('within-range');
  });

  it('is exactly at the boundary, inclusive', () => {
    // 4 of 16 is 25% — the threshold itself. A tripwire that needs to be
    // exceeded rather than met is off by one silently.
    expect(judgeFlatRate({ orders: 16, flat: MIN_FLAT_TO_ALERT }).alert).toBe(true);
    expect(judgeFlatRate({ orders: 17, flat: MIN_FLAT_TO_ALERT }).alert).toBe(false);
  });

  it('the thresholds are set where a human can read them', () => {
    // Not a style rule: the first firing is what calibrates these, so they have
    // to be findable. A share over half would never catch the reported 36%.
    expect(MAX_FLAT_SHARE).toBeGreaterThan(0);
    expect(MAX_FLAT_SHARE).toBeLessThan(0.5);
    expect(MIN_FLAT_TO_ALERT).toBeGreaterThan(1);
  });
});

describe('the watch route', () => {
  it('🔴 counts the AMOUNT, never a missing shipping_method', () => {
    // The fourth cause returns the customer's own label with the fallback
    // amount, so a flat-rate order CAN carry a `shipping_method`. Keying on the
    // label being null would miss precisely the cause this was built after.
    const code = noComments(route());
    expect(code).toMatch(/\.eq\('shipping', FLAT_RATE_FALLBACK\)/);
    expect(code).not.toMatch(/shipping_method/);
  });

  it('🔴 reads the ORDERS table, not error_log', () => {
    // error_log only holds causes somebody already instrumented; three of the
    // four wrote nothing until the report that found them. The orders table
    // holds the outcome, so it sees a cause nobody has imagined.
    const code = noComments(route());
    expect(code).toMatch(/from\('orders'\)/);
    expect(code).not.toMatch(/from\('error_log'\)/);
  });

  it('🔴 a failed read is a 500, never a healthy zero', () => {
    // "0 of 0, all fine" from a broken query would hide the spike for as long
    // as the query stayed broken.
    const code = noComments(route());
    const catchAt = code.indexOf('} catch (err) {');
    expect(catchAt).toBeGreaterThan(-1);
    const handler = code.slice(catchAt, code.indexOf('const verdict'));
    expect(handler).toMatch(/reportError\('cron\.shipping-watch\.read'/);
    expect(handler).toMatch(/status: 500/);
    // It must not fall through to the judgement with zeroes.
    expect(handler).toMatch(/return/);
  });

  it('⚠️ the counts are in the message, so one row still states them', () => {
    // record_error collapses digits, so every firing shares one fingerprint and
    // one alert an hour — but the mail has to carry the numbers or it cannot
    // say whether the threshold is wrong or the store is.
    const code = noComments(route());
    const at = code.indexOf("reportError(\n      'shipping.flat.spike'");
    expect(at).toBeGreaterThan(-1);
    const call = code.slice(at);
    expect(call).toMatch(/\$\{flat\} of \$\{orders\}/);
  });

  it('🔴 alerts — it is the one row here that must reach a person', () => {
    // Every other flat-rate row is alert:false on purpose, because a single
    // flat order is legitimate. This one is the rate, and a rate that climbs is
    // the thing nobody finds on their own.
    const code = noComments(route());
    const call = code.slice(code.indexOf("'shipping.flat.spike'"));
    expect(call.slice(0, call.indexOf('}\n\n'))).not.toMatch(/alert:\s*false/);
  });

  it('its scope is its own, not shared with the per-order rows', () => {
    // shipping.flat counts orders that legitimately paid the fallback and must
    // stay silent; sharing its fingerprint would bury this one inside it.
    const code = noComments(route());
    expect(code).toMatch(/'shipping\.flat\.spike'/);
    expect(code).not.toMatch(/reportError\('shipping\.flat'/);
    expect(code).not.toMatch(/reportError\('shipping\.fallback'/);
  });

  it('fails closed like every other cron', () => {
    // Enforced separately by cron.test.ts's sweep; asserted here too because
    // this one reads the whole orders table.
    const code = noComments(route());
    expect(code).toMatch(/cronAuthorized\(req, \{ requireSecret: true \}\)/);
    expect(code).toMatch(/status: 401/);
  });

  it('is scheduled, or it never runs at all', () => {
    // A route nothing calls is the same as no route, and nothing else in the
    // repo would notice. This is the assertion that ties the two together.
    const cfg = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
    const paths = (cfg.crons as { path: string }[]).map(c => c.path);
    expect(paths).toContain('/api/cron/shipping-watch');
  });

  it('⚠️ the window and the schedule agree', () => {
    // A 24h window on a weekly schedule reports six days of nothing; a 1h
    // window on a daily one misses 23 hours of orders. Both are silent.
    const cfg = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
    const job = (cfg.crons as { path: string; schedule: string }[])
      .find(c => c.path === '/api/cron/shipping-watch');
    expect(job?.schedule).toMatch(/^\d+ \d+ \* \* \*$/);   // every day
    expect(WATCH_WINDOW_HOURS).toBe(24);
  });

  it('names the flat rate from the constant, never a literal 25', () => {
    // The figure has already moved once ($12 → $25) and left stale copies
    // behind across the storefront; this file must not become another.
    const code = noComments(route());
    expect(code).toMatch(/FLAT_RATE_FALLBACK/);
    expect(code).not.toMatch(/\b25\b/);
    expect(FLAT_RATE_FALLBACK).toBeGreaterThan(0);
  });
});
