import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  selectReorderReminders, latestOrderByEmail, deliveryAnchor, ensureUnsubscribe, readSince,
  REORDER_REMINDER_DAYS, REORDER_REMINDER_MAX_AGE_DAYS, REORDER_MAX_PER_RUN, type ReorderOrderRow,
} from './reorderReminder';
import { DEFAULT_TEMPLATES } from './emailTemplates';
import { EMAIL_KIND_LABELS } from './emailLog';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-28T12:00:00Z');
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();

function order(p: Partial<ReorderOrderRow> & { id: string }): ReorderOrderRow {
  return {
    order_number: `ORD-${p.id}`, email: 'a@example.com', created_at: ago(25),
    fulfillment_status: 'fulfilled', payment_status: 'paid',
    delivery_status: null, delivery_checked_at: null, reorder_reminded_at: null, ...p,
  };
}
const SUBS = new Set(['a@example.com', 'b@example.com']);
const pick = (orders: ReorderOrderRow[], o: { subscribed?: Set<string>; suppressed?: Set<string>; reminded?: Set<string> } = {}) =>
  selectReorderReminders(orders, { subscribed: o.subscribed ?? SUBS, suppressed: o.suppressed ?? new Set(), reminded: o.reminded ?? new Set(), now: NOW });

describe('the 21-day boundary and the window', () => {
  it('is 21 days, as briefed', () => expect(REORDER_REMINDER_DAYS).toBe(21));

  it('sends at exactly 21 days, not a minute before', () => {
    expect(pick([order({ id: '1', created_at: ago(21) })])).toHaveLength(1);
    expect(pick([order({ id: '1', created_at: new Date(NOW - 21 * DAY + 60_000).toISOString() })])).toHaveLength(0);
  });

  it('never reaches back past the window, so a first deploy does not mail last year', () => {
    expect(pick([order({ id: '1', created_at: ago(REORDER_REMINDER_MAX_AGE_DAYS) })])).toHaveLength(1);
    expect(pick([order({ id: '1', created_at: ago(REORDER_REMINDER_MAX_AGE_DAYS + 1) })])).toHaveLength(0);
    expect(pick([order({ id: '1', created_at: ago(300) })])).toHaveLength(0);
  });

  it('a delivered order is anchored on when delivery was observed, not when it was placed', () => {
    const o = order({ id: '1', created_at: ago(30), delivery_status: 'delivered', delivery_checked_at: ago(15) });
    expect(deliveryAnchor(o)).toBe(Date.parse(ago(15)));
    expect(pick([o])).toHaveLength(0);
    expect(pick([{ ...o, delivery_checked_at: ago(22) }])).toHaveLength(1);
  });

  it('reads far enough back to see every order newer than any candidate', () => {
    expect(Date.parse(readSince(NOW))).toBeLessThan(NOW - REORDER_REMINDER_MAX_AGE_DAYS * DAY);
  });
});

describe('who is eligible', () => {
  it('not subscribed → no reminder (CASL express consent)', () => {
    expect(pick([order({ id: '1', email: 'c@example.com' })])).toHaveLength(0);
  });

  it('suppressed → no reminder, even if a subscriber row exists', () => {
    expect(pick([order({ id: '1' })], { suppressed: new Set(['a@example.com']) })).toHaveLength(0);
  });

  it('already reminded for that order (per the email log) → no second one', () => {
    expect(pick([order({ id: '1' })], { reminded: new Set(['ORD-1']) })).toHaveLength(0);
    // A reminder logged for a DIFFERENT order does not block this one.
    expect(pick([order({ id: '1' })], { reminded: new Set(['ORD-2']) })).toHaveLength(1);
    // The optional column still counts if it is ever populated.
    expect(pick([order({ id: '1', reorder_reminded_at: ago(1) })])).toHaveLength(0);
  });

  it('an order with no order number is skipped — nothing to dedup on', () => {
    expect(pick([order({ id: '1', order_number: null })])).toHaveLength(0);
  });

  it('only the MOST RECENT order counts — a newer order means they already came back', () => {
    const old = order({ id: '1', created_at: ago(30) });
    expect(pick([old, order({ id: '2', created_at: ago(3), fulfillment_status: 'unfulfilled', payment_status: 'pending' })])).toHaveLength(0);
    // …and a reminded older order does not block a newer eligible one.
    const r = pick([order({ id: '1', created_at: ago(40) }), order({ id: '2', created_at: ago(22) })], { reminded: new Set(['ORD-1']) });
    expect(r.map(c => c.orderId)).toEqual(['2']);
  });

  it('compares emails case-insensitively, across orders and against the subscriber set', () => {
    const r = pick([order({ id: '1', email: 'A@Example.com', created_at: ago(30) }), order({ id: '2', email: 'a@example.COM', created_at: ago(4), fulfillment_status: 'unfulfilled' })]);
    expect(r).toHaveLength(0);
    expect(latestOrderByEmail([order({ id: '9', email: ' A@EXAMPLE.com' })]).has('a@example.com')).toBe(true);
    expect(pick([order({ id: '3', email: 'B@EXAMPLE.COM' })])).toHaveLength(1);
  });

  it('an unshipped, cancelled or refunded order is not reminded', () => {
    expect(pick([order({ id: '1', fulfillment_status: 'unfulfilled' })])).toHaveLength(0);
    expect(pick([order({ id: '1', payment_status: 'refunded' })])).toHaveLength(0);
    // A cancelled newer order does not count as "came back".
    expect(pick([order({ id: '1', created_at: ago(30) }), order({ id: '2', created_at: ago(2), fulfillment_status: 'cancelled' })])).toHaveLength(1);
  });

  it('honours the per-run cap', () => {
    const many = Array.from({ length: REORDER_MAX_PER_RUN + 5 }, (_, i) => order({ id: String(i), email: `u${i}@example.com` }));
    const subs = new Set(many.map(o => o.email as string));
    expect(selectReorderReminders(many, { subscribed: subs, suppressed: new Set(), reminded: new Set(), now: NOW, limit: REORDER_MAX_PER_RUN })).toHaveLength(REORDER_MAX_PER_RUN);
  });
});

describe('the email', () => {
  const t = DEFAULT_TEMPLATES.reorder_reminder;
  const text = `${t.subject} ${t.body}`;

  it('is registered in the template set and the email log', () => {
    expect(t.label).toBe('Reorder reminder');
    expect(EMAIL_KIND_LABELS.reorder_reminder).toBe('Reorder reminder');
  });

  it('carries the unsubscribe link, the account link and a research-use line', () => {
    expect(t.body).toContain('{{unsubscribeUrl}}');
    expect(t.body).toContain('{{accountUrl}}');
    expect(t.body).toMatch(/research use only/i);
  });

  it('offers nothing and claims nothing about use, dose or effect', () => {
    expect(text).not.toMatch(/%\s*off|\$\s*\d+\s*off|discount|\bcode\b|coupon|free shipping|offer/i);
    expect(text).not.toMatch(/\bdos(e|age|ing)\b|\bmg\b|\bpain\b|relief|\bmood\b|\bsleep|relax|calm|opioid|sedat|analges|effect|feel/i);
  });

  it('ensureUnsubscribe re-adds the link if an /admin edit removed it, and leaves it alone otherwise', () => {
    const u = 'https://7ohyea.ca/api/unsubscribe?e=a%40example.com&t=x';
    expect(ensureUnsubscribe('<body><p>hi</p></body>', u)).toContain(u);
    const ok = `<body><a href="${u}">Unsubscribe</a></body>`;
    expect(ensureUnsubscribe(ok, u)).toBe(ok);
  });
});

describe('the cron', () => {
  const src = readFileSync(join(process.cwd(), 'src/app/api/cron/reorder-reminder/route.ts'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  it('is scheduled daily in vercel.json, off the hour', () => {
    const v = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')) as { crons: { path: string; schedule: string }[] };
    const e = v.crons.find(c => c.path === '/api/cron/reorder-reminder');
    expect(e).toBeTruthy();
    expect(e!.schedule).toMatch(/^([1-5]?\d) \d{1,2} \* \* \*$/);
    expect(e!.schedule.startsWith('0 ')).toBe(false);
  });

  // 🔴 Rewritten 2026-11-28 in the change that moved dedup off
  // `orders.reorder_reminded_at` (a migration the owner could not run) onto the
  // `email_log` rows sendEmail already writes. The property is unchanged:
  // nobody is reminded twice for one order.
  it('needs NO migration: never names reorder_reminded_at in a select or an update', () => {
    expect(src).not.toMatch(/reorder_reminded_at/);
  });

  it('reads paged, dedups from the email log, checks suppression', () => {
    expect(src).toContain('cronAuthorized(req, { requireSecret: true })');
    expect(src).toMatch(/fetchAllRows<ReorderOrderRow>/);
    const log = src.indexOf("sb.from('email_log')");
    expect(log).toBeGreaterThan(-1);
    const logBlock = src.slice(log, src.indexOf('.range(from, to)', log));
    expect(logBlock).toMatch(/\.eq\('kind', 'reorder_reminder'\)/);
    expect(logBlock).toMatch(/\.eq\('status', 'sent'\)/);
    expect(logBlock).toMatch(/\.gte\('created_at', readSince\(started\)\)/);
    // Both selection passes are given the reminded set.
    expect((src.match(/selectReorderReminders\([^;]*reminded/g) || []).length).toBe(2);
    expect(src).toContain('suppressedAmong(');
    expect(src).toContain("kind: 'reorder_reminder'");
    expect(src).toContain('ensureUnsubscribe(html, unsubscribeUrl)');
  });

  it('reads the log row back after every send and STOPS the run if it is missing', () => {
    const send = src.indexOf('await sendEmail(');
    const check = src.indexOf("sb.from('email_log')", send);
    expect(send).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(send);
    const after = src.slice(check, src.indexOf('} else {', check));
    expect(after).toMatch(/\.eq\('order_number', c\.orderNumber/);
    expect(after).toMatch(/if \(logErr \|\| !count\)[\s\S]*?break;/);
  });

  it('REFUSES (500) on a failed or truncated read instead of sending', () => {
    expect(src).toMatch(/ordersRead\.error[\s\S]{0,400}status: 500/);
    expect(src).toMatch(/ordersRead\.truncated[\s\S]{0,300}status: 500/);
    expect(src).toMatch(/logRead\.error \|\| logRead\.truncated[\s\S]{0,400}status: 500/);
    expect(src).toMatch(/supp\.error[\s\S]{0,300}status: 500/);
  });
});
