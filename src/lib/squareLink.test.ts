// Per-order Square payment links, the sweep that reconciles them, and the
// order-aware `/pay` that stops a paid customer being shown a payment form.
//
// Three faults are being closed here and the tests are grouped by them:
//   1. the shared hosted link takes a CUSTOMER-ENTERED amount with no order
//      reference, so a wrong figure is an underpayment nobody can trace;
//   2. nothing told the store a hosted payment had happened, so every such
//      order stayed `pending` for ever — no receipt, no points, no GA4;
//   3. the confirmation email's pay button therefore kept inviting a customer
//      who had already paid to pay again, at the right amount, with nothing
//      anywhere checking.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  createOrderPaymentLink, linkIdempotencyKey, linkItemName,
} from './squarePaymentLink';
import {
  isSettled, noteOrderNumber, paymentMatchesOrder, summarisePayment,
  listRecentPayments, findSettledPaymentForOrder, matchPaymentsToOrders,
  MAX_PAYMENT_PAGES, type SquarePaymentSummary,
} from './squarePaymentLookup';

/**
 * ⚠️ Comments stripped before every source check — the TWELFTH time in this
 * repo. Every file below carries more prose about these rules than code, and
 * each pattern appears in a paragraph explaining it, so a raw-source match
 * passes happily against a mutant that deleted the line and left the comment.
 */
function noComments(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const read = (p: string) => noComments(readFileSync(new URL(p, import.meta.url), 'utf8'));

const linkSrc = read('./squarePaymentLink.ts');
const lookupSrc = read('./squarePaymentLookup.ts');
const settleSrc = read('./squareSettle.ts');
const paySrc = read('../app/pay/route.ts');
const paidPageSrc = read('../app/pay/paid/page.tsx');
const cronSrc = read('../app/api/cron/square-payments/route.ts');
const emailSrc = read('./orderEmails.ts');
const vercelJson = readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8');

/** A slice between two anchors, with the anchors asserted so it cannot run away. */
function slice(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  expect(a, `anchor not found: ${from}`).toBeGreaterThan(-1);
  const b = src.indexOf(to, a + from.length);
  expect(b, `end anchor not found: ${to}`).toBeGreaterThan(a);
  return src.slice(a, b);
}

// ── Square credentials, for the functional half ───────────────────────────────
const ENV = { ...process.env };
function configure() {
  process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID = 'sq0idp-test';
  process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID = 'LOC123';
  process.env.SQUARE_ACCESS_TOKEN = 'EAAA-test';
  process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = 'sandbox';
}
function unconfigure() {
  delete process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID;
  delete process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID;
  delete process.env.SQUARE_ACCESS_TOKEN;
}

beforeEach(() => { configure(); });
afterEach(() => {
  process.env = { ...ENV };
  vi.restoreAllMocks();
});

function stubFetch(handler: (url: string, init: RequestInit) => unknown) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, init: unknown) => {
    const u = String(url);
    const i = (init || {}) as RequestInit;
    calls.push({ url: u, init: i });
    const out = handler(u, i) as { status?: number; body?: unknown };
    return {
      ok: (out.status ?? 200) < 400,
      status: out.status ?? 200,
      json: async () => out.body ?? {},
    } as unknown as Response;
  }));
  return calls;
}

const okLink = { payment_link: { id: 'PL1', url: 'https://square.link/u/abc' } };

// ─────────────────────────────────────────────────────────────────────────────
describe('the per-order payment link', () => {
  it('🔴 fixes the amount and carries the order number as the payment note', async () => {
    // Both halves of fault 1. `payment_note` is the field Square's own type
    // says is added "to the resulting Payment", which is what makes the
    // payment matchable back to its order later without guessing at names.
    const calls = stubFetch(() => ({ body: okLink }));
    const res = await createOrderPaymentLink({ orderNumber: 'ORD-ABC123', amountCents: 5276, currency: 'CAD' });

    expect(res).toEqual({ ok: true, url: 'https://square.link/u/abc', linkId: 'PL1' });
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.quick_pay.price_money).toEqual({ amount: 5276, currency: 'CAD' });
    expect(body.payment_note).toBe('ORD-ABC123');
    expect(calls[0].url).toContain('/v2/online-checkout/payment-links');
  });

  it('🔴 names NEITHER the storefront NOR what is in the box', async () => {
    // Deliberate, and the one assertion most likely to be "tidied" by someone
    // adding a redirect so the customer lands back on our confirmation page.
    // `redirect_url` is the single field that would write `7ohyea.ca` into
    // Square's records on every order; product names would hand them a
    // catalogue. Neither is needed — the shared link already shows Square's
    // own confirmation page today, so nothing is lost.
    const calls = stubFetch(() => ({ body: okLink }));
    await createOrderPaymentLink({ orderNumber: 'ORD-ABC123', amountCents: 5276, currency: 'CAD' });

    const raw = String(calls[0].init.body);
    expect(raw).not.toMatch(/redirect_url/);
    expect(raw).not.toMatch(/7ohyea/i);
    expect(raw).not.toMatch(/checkout_options/);
    // The only description anywhere is the order number.
    expect(JSON.parse(raw).quick_pay.name).toBe('Order ORD-ABC123');
    expect(linkItemName('ORD-X')).toBe('Order ORD-X');
  });

  it('🔴 the idempotency key is DERIVED from the order — the opposite of a charge', () => {
    // `squarePayment.ts` refuses an order-derived key because it would
    // silently deduplicate a deliberate second CHARGE. Here the dedup is the
    // feature: one order, one link, for ever — so reloading `/pay`, retrying
    // after a dropped connection, or re-opening the email all land on the same
    // page instead of minting links Square then stores by the dozen.
    expect(linkIdempotencyKey('ORD-ABC')).toBe('link-ORD-ABC');
    expect(linkIdempotencyKey('ORD-ABC')).toBe(linkIdempotencyKey('ORD-ABC'));
    expect(linkIdempotencyKey('ORD-ABC')).not.toBe(linkIdempotencyKey('ORD-ABD'));
    expect(linkSrc).toMatch(/idempotency_key:\s*linkIdempotencyKey\(input\.orderNumber\)/);
  });

  it('🔴 returns a VALUE on every failure and never throws', async () => {
    // The caller is a customer with a card in their hand. Anything that throws
    // here puts an error page between them and paying; `/pay` can only fall
    // through to the shared link if this hands back a value.
    stubFetch(() => { throw new Error('socket hang up'); });
    await expect(createOrderPaymentLink({ orderNumber: 'ORD-A', amountCents: 100, currency: 'CAD' }))
      .resolves.toMatchObject({ ok: false, reason: 'network' });

    stubFetch(() => ({ status: 401, body: { errors: [{ code: 'UNAUTHORIZED' }] } }));
    await expect(createOrderPaymentLink({ orderNumber: 'ORD-A', amountCents: 100, currency: 'CAD' }))
      .resolves.toMatchObject({ ok: false, reason: 'http-401' });

    // A 200 carrying no link is the one outcome that would otherwise look like
    // success and redirect the customer to `undefined`.
    stubFetch(() => ({ body: { payment_link: {} } }));
    await expect(createOrderPaymentLink({ orderNumber: 'ORD-A', amountCents: 100, currency: 'CAD' }))
      .resolves.toMatchObject({ ok: false, reason: 'no-url' });
  });

  it('refuses a nonsense amount before it reaches Square', async () => {
    const calls = stubFetch(() => ({ body: okLink }));
    for (const amountCents of [0, -1, 12.5, NaN]) {
      await expect(createOrderPaymentLink({ orderNumber: 'ORD-A', amountCents, currency: 'CAD' }))
        .resolves.toMatchObject({ ok: false, reason: 'bad-amount' });
    }
    await expect(createOrderPaymentLink({ orderNumber: '', amountCents: 100, currency: 'CAD' }))
      .resolves.toMatchObject({ ok: false, reason: 'no-order-number' });
    expect(calls.length).toBe(0);
  });

  it('is inert with no credentials, and asks Square nothing', async () => {
    unconfigure();
    const calls = stubFetch(() => ({ body: okLink }));
    await expect(createOrderPaymentLink({ orderNumber: 'ORD-A', amountCents: 100, currency: 'CAD' }))
      .resolves.toMatchObject({ ok: false, reason: 'not-configured' });
    expect(calls.length).toBe(0);
  });

  it('⚠️ is SERVER-ONLY and must never be imported by a client component', () => {
    // All three read the access token, so all three are server-only. Same rule
    // and the same failure as `squarePayment.ts`: the cart is a client
    // component, and a stray import ships the token's read path to every
    // visitor.
    //
    // 🔑 The guard is the INVARIANT, not a named list. Checking the cart alone
    // covers the one file somebody remembered; the file that eventually
    // imports one of these is by definition the one nobody thought of. So it
    // sweeps every `'use client'` file in the tree — the shape
    // `squareClient.test.ts` already uses for `squarePayment.ts`.
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        const code = readFileSync(p, 'utf8');
        if (!/squarePaymentLink|squarePaymentLookup|squareSettle/.test(code)) continue;
        if (/^\s*['"]use client['"]/m.test(code)) offenders.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    expect(offenders).toEqual([]);

    // ⚠️ And each reaches the token through `squareConfig()` rather than
    // reading the variable itself — one place that trims it, one place that
    // decides which API host it belongs to. A second raw read is how the
    // sandbox/production split gets half-applied.
    for (const [name, src] of [['link', linkSrc], ['lookup', lookupSrc], ['settle', settleSrc]] as const) {
      expect(src, name).not.toMatch(/process\.env\.SQUARE_ACCESS_TOKEN/);
    }
    expect(linkSrc).toMatch(/squareConfig/);
    expect(lookupSrc).toMatch(/squareConfig/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('reading payments back out of Square', () => {
  it('🔴 only COMPLETED is money', () => {
    // `APPROVED` is an authorisation that has not been captured — real-looking,
    // and not funds. Treating it as paid marks an order shippable against money
    // that may never arrive, which is the one direction this must not get wrong.
    expect(isSettled({ status: 'COMPLETED' })).toBe(true);
    expect(isSettled({ status: 'completed' })).toBe(true);
    for (const status of ['APPROVED', 'PENDING', 'CANCELED', 'FAILED', '', undefined]) {
      expect(isSettled({ status }), `status ${status}`).toBe(false);
    }
  });

  it('🔴 matches the order number EXACTLY, not by prefix', () => {
    // A "contains" or "starts with" test would match ORD-ABC against
    // ORD-ABC12, and being exact is the entire advantage of this over the
    // name-and-amount guesswork it replaces.
    const p = summarisePayment({ id: 'P1', status: 'COMPLETED', note: ' ord-abc ' });
    expect(p.note).toBe('ORD-ABC');
    expect(paymentMatchesOrder(p, 'ORD-ABC')).toBe(true);
    expect(paymentMatchesOrder(p, 'ord-abc')).toBe(true);
    expect(paymentMatchesOrder(p, 'ORD-ABC12')).toBe(false);
    expect(paymentMatchesOrder(p, 'ORD-AB')).toBe(false);
    // An order number of '' must never match a note of ''.
    expect(paymentMatchesOrder(summarisePayment({ note: '' }), '')).toBe(false);
    expect(noteOrderNumber(null)).toBe('');
  });

  it('reads the amount out of Square’s own shape', () => {
    const p = summarisePayment({
      id: 'P1', status: 'COMPLETED', note: 'ORD-A', created_at: '2026-12-01T00:00:00Z',
      receipt_url: 'https://squareup.com/receipt/x',
      amount_money: { amount: 5276, currency: 'CAD' },
    });
    expect(p).toEqual({
      id: 'P1', status: 'COMPLETED', note: 'ORD-A', amountCents: 5276, currency: 'CAD',
      createdAt: '2026-12-01T00:00:00Z', receiptUrl: 'https://squareup.com/receipt/x',
    });
    expect(summarisePayment({}).receiptUrl).toBeNull();
  });

  it('🔴 FOLLOWS the cursor, and says so when it runs out of pages', async () => {
    // Taking the first page and stopping is the Supabase 1000-row cap in a new
    // place: it looks exactly like "there were no more payments", and the ones
    // it drops are real customers whose orders then stay unpaid for ever.
    let page = 0;
    stubFetch(() => {
      page++;
      return { body: { payments: [{ id: `P${page}`, status: 'COMPLETED', note: `ORD-${page}` }], cursor: 'more' } };
    });
    const out = await listRecentPayments('2026-12-01T00:00:00Z');
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(page).toBe(MAX_PAYMENT_PAGES);
    expect(out.payments.length).toBe(MAX_PAYMENT_PAGES);
    expect(out.truncated).toBe(true);
  });

  it('stops at the last page and does not report truncation', async () => {
    let page = 0;
    stubFetch(() => {
      page++;
      return { body: { payments: [{ id: `P${page}`, status: 'COMPLETED' }], cursor: page < 3 ? 'more' : '' } };
    });
    const out = await listRecentPayments('2026-12-01T00:00:00Z');
    expect(out).toMatchObject({ ok: true, truncated: false });
    if (out.ok) expect(out.payments.length).toBe(3);
  });

  it('⚠️ an absent payments array is an empty page, not a fault', async () => {
    // Square omits the key entirely when nothing matches the window.
    stubFetch(() => ({ body: {} }));
    await expect(listRecentPayments('2026-12-01T00:00:00Z'))
      .resolves.toEqual({ ok: true, payments: [], truncated: false });
  });

  it('reports a refusal rather than an empty list', async () => {
    // An empty list means "nobody has paid"; a 401 means "we could not ask".
    // Collapsing the two leaves every paid order unsettled and silent.
    stubFetch(() => ({ status: 401, body: { errors: [] } }));
    await expect(listRecentPayments('2026-12-01T00:00:00Z'))
      .resolves.toMatchObject({ ok: false, reason: 'http-401' });

    stubFetch(() => { throw new Error('boom'); });
    await expect(listRecentPayments('2026-12-01T00:00:00Z'))
      .resolves.toMatchObject({ ok: false, reason: 'network' });
  });

  it('asks only about this location, within the window', async () => {
    const calls = stubFetch(() => ({ body: { payments: [] } }));
    await listRecentPayments('2026-12-01T00:00:00Z');
    expect(calls[0].url).toContain('location_id=LOC123');
    expect(calls[0].url).toContain('begin_time=2026-12-01T00%3A00%3A00Z');
    expect(calls[0].url).toContain('sort_order=DESC');
  });

  it('finds the settled payment for one order, and only a settled one', async () => {
    stubFetch(() => ({ body: { payments: [
      { id: 'P1', status: 'APPROVED', note: 'ORD-A' },
      { id: 'P2', status: 'COMPLETED', note: 'ORD-B' },
    ] } }));
    await expect(findSettledPaymentForOrder('ORD-B', '2026-12-01T00:00:00Z'))
      .resolves.toMatchObject({ ok: true, payment: { id: 'P2' } });
    // An APPROVED authorisation is NOT a payment.
    await expect(findSettledPaymentForOrder('ORD-A', '2026-12-01T00:00:00Z'))
      .resolves.toEqual({ ok: true, payment: null });
  });

  it('🔴 the sweep pairs a BATCH against ONE listing', () => {
    // One Square call per order would be dozens a run against a rate limit
    // nobody here can see. `/pay` keeps its single-order lookup because it is
    // answering about one order while a customer waits.
    const payments = [
      { id: 'P3', status: 'COMPLETED', note: 'ORD-A' },
      { id: 'P2', status: 'APPROVED', note: 'ORD-B' },
      { id: 'P1', status: 'COMPLETED', note: 'ORD-C' },
    ].map(summarisePayment);
    const orders = [{ order_number: 'ORD-A' }, { order_number: 'ORD-B' }, { order_number: 'ORD-D' }];

    const pairs = matchPaymentsToOrders(orders, payments);
    expect(pairs.map(p => [p.order.order_number, p.payment.id])).toEqual([['ORD-A', 'P3']]);
  });

  it('takes the NEWEST settled payment when an order somehow has two', () => {
    // `listRecentPayments` sorts DESC, so `find` takes the most recent — which
    // is the one a refund or a dispute would be about.
    const payments = [
      { id: 'NEW', status: 'COMPLETED', note: 'ORD-A' },
      { id: 'OLD', status: 'COMPLETED', note: 'ORD-A' },
    ].map(summarisePayment);
    expect(matchPaymentsToOrders([{ order_number: 'ORD-A' }], payments)[0].payment.id).toBe('NEW');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('turning a payment into a paid order', () => {
  // A Supabase double thin enough to read: it records what was asked for and
  // answers what the test says.
  function sbDouble(opts: { updated?: unknown; updateError?: string } = {}) {
    const updates: Array<{ patch: Record<string, unknown>; eq: Array<[string, unknown]> }> = [];
    const client = {
      from() {
        return {
          update(patch: Record<string, unknown>) {
            const rec = { patch, eq: [] as Array<[string, unknown]> };
            updates.push(rec);
            const chain: Record<string, unknown> = {};
            chain.eq = (k: string, v: unknown) => { rec.eq.push([k, v]); return chain; };
            chain.select = () => chain;
            chain.maybeSingle = async () => ({
              data: opts.updateError ? null : (opts.updated ?? null),
              error: opts.updateError ? { message: opts.updateError } : null,
            });
            // The reference write has no .select(); it is awaited directly.
            chain.then = (res: (v: unknown) => unknown) => res({ error: null });
            return chain;
          },
        };
      },
    };
    return { client, updates };
  }

  const payment: SquarePaymentSummary = {
    id: 'P1', status: 'COMPLETED', note: 'ORD-A', amountCents: 5276,
    currency: 'CAD', createdAt: '', receiptUrl: 'https://squareup.com/r/1',
  };

  it('🔴 only transitions a row that is STILL PENDING', async () => {
    // The only thing stopping the transition running twice when the sweep and
    // a `/pay` click land together. A zero-row result means the other one won,
    // which is a success, not an error.
    const { client, updates } = sbDouble({ updated: null });
    const { settleOrderFromSquare } = await import('./squareSettle');
    const out = await settleOrderFromSquare(
      client as never, { id: '1', order_number: 'ORD-A', total: 52.76 }, payment,
    );
    expect(out).toBe('already');
    expect(updates[0].patch).toEqual({ payment_status: 'paid' });
    expect(updates[0].eq).toEqual([['id', '1'], ['payment_status', 'pending']]);
  });

  it('🔴 REFUSES a payment that does not match the total', async () => {
    // A per-order link fixes the price, so this should be impossible — which
    // is exactly why it must not pass silently if it happens. Marking the
    // order paid would ship goods against money that never fully arrived, and
    // nothing downstream looks at the figure again.
    const { client, updates } = sbDouble({ updated: { email: 'a@example.com' } });
    const { settleOrderFromSquare } = await import('./squareSettle');
    const out = await settleOrderFromSquare(
      client as never, { id: '1', order_number: 'ORD-A', total: 99.99 }, payment,
    );
    expect(out).toBe('mismatch');
    expect(updates.length).toBe(0);
  });

  it('⚠️ compares in CENTS, so a float total still settles', async () => {
    // The order total is a float in Postgres and Square's amount is an
    // integer. Comparing dollars means 52.76 !== 52.760000000001 refusing a
    // perfectly good payment.
    const { client } = sbDouble({ updated: null });
    const { settleOrderFromSquare } = await import('./squareSettle');
    for (const total of [52.76, '52.76', 52.760000000000005]) {
      const out = await settleOrderFromSquare(
        client as never, { id: '1', order_number: 'ORD-A', total: total as never }, payment,
      );
      expect(out, `total ${total}`).not.toBe('mismatch');
    }
  });

  it('reports a failed write rather than claiming the order is paid', async () => {
    const { client } = sbDouble({ updateError: 'connection reset' });
    const { settleOrderFromSquare } = await import('./squareSettle');
    expect(await settleOrderFromSquare(
      client as never, { id: '1', order_number: 'ORD-A', total: 52.76 }, payment,
    )).toBe('failed');
  });

  it('🔴 routes the transition through applyPaidOrder, never a direct write', () => {
    // A direct table write runs no application code — the exact bug
    // `/api/admin/shipping` already shipped once, where the shipped email
    // silently never went out. Here it would be a paid order with no receipt,
    // no loyalty points and no GA4 purchase.
    expect(settleSrc).toMatch(/applyPaidOrder\(sb, order\.id, updated as PaidOrderRow, \{ payment_status: 'pending' \}\)/);
    // And it must run for a real transition only.
    expect(settleSrc).toMatch(/if \(!updated\) return 'already';/);
    expect(settleSrc.indexOf("if (!updated) return 'already';"))
      .toBeLessThan(settleSrc.indexOf('applyPaidOrder('));
  });

  it('🔴 writes the payment id in its OWN statement', () => {
    // PostgREST fails a whole update over one unknown column, so folding these
    // in would mean that until 2026_11_order_square_payment.sql is applied by
    // hand, a real payment fails to mark its own order paid. Separate, an
    // unapplied migration costs only the recorded payment id.
    // ⚠️ Sliced to the FIRST statement's own end, not to `applyPaidOrder` —
    // the reference write sits between the two, so the wider window contained
    // the very string this assertion bans and failed against correct code.
    const first = slice(settleSrc, "update({ payment_status: 'paid' })", 'if (updErr)');
    expect(first).not.toMatch(/square_payment_id/);
    expect(settleSrc).toMatch(/update\(\{ square_payment_id: payment\.id, square_receipt_url: payment\.receiptUrl \}\)/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('/pay knows which order it is for', () => {
  it('🔴 the email’s pay button carries the order number', () => {
    // Fault 3. Without it this button is a standing invitation to pay again:
    // the email lives in the inbox for ever and the hosted page takes whatever
    // amount is typed, with nothing anywhere checking whether this order has
    // already been settled.
    expect(emailSrc).toMatch(/absoluteUrl\(`\/pay\?order=\$\{encodeURIComponent\(orderNumber\)\}`\)/);
  });

  it('🔴 checks our own records BEFORE asking Square', () => {
    // A paid order needs no Square call at all, and the paid page must be
    // reachable even while Square is unreachable.
    // ⚠️ Measured inside the HANDLER. Taken over the whole file the first
    // mention of each call is its own `import` line at the top, so the
    // ordering was being read off the import block and failed against correct
    // code. Slice to the boundary you mean.
    const body = slice(paySrc, 'export async function GET', '\n}\n');
    const paidCheck = body.indexOf("=== 'paid') return paidPage()");
    expect(paidCheck).toBeGreaterThan(-1);
    expect(paidCheck).toBeLessThan(body.indexOf('findSettledPaymentForOrder'));
    expect(paidCheck).toBeLessThan(body.indexOf('createOrderPaymentLink'));
  });

  it('🔴 EVERY failure falls through to the shared link, never an error page', () => {
    // A customer with a card in their hand must never meet an error from this
    // route, so a missing order, an unreachable database, an unconfigured
    // Square and a refused link all end at the redirect the store has used for
    // months. The same rule `quoteToken.ts` follows: a bug here can cost a
    // per-order link and never a sale.
    const body = slice(paySrc, 'export async function GET', '\n}\n');
    // Every `return` in the handler is one of three safe destinations.
    const returns = body.match(/return (?!\s*\{)[A-Za-z]\w*/g) || [];
    expect(returns.length).toBeGreaterThan(4);
    for (const r of returns) {
      expect(['return fallback', 'return paidPage', 'return NextResponse'], r).toContain(r);
    }
    // And the whole thing is wrapped, because nothing here may throw.
    expect(body).toMatch(/\} catch \(err\) \{[\s\S]*return fallback\(\);/);
    // ⚠️ The catch is the BACKSTOP, not the design. A `throw` inside the try
    // still reaches the shared link — which is why this survived a first
    // mutation run — but it does so by way of an `pay.unhandled` row that says
    // nothing about which step gave up, on the one route whose log is read
    // when a customer says they could not pay. Every path hands back a value.
    expect(slice(body, 'try {', '} catch (err)')).not.toMatch(/\bthrow\b/);
  });

  it('🔴 an order that has been paid is NEVER offered a payment form', () => {
    // Including the outcomes that went wrong on our side: a payment for this
    // order exists at Square, so putting a form in front of this customer
    // takes the money a second time — the whole fault being closed.
    expect(paySrc).toMatch(/return paidPage\(outcome === 'mismatch'\)/);
    const afterFound = slice(paySrc, 'if (found.ok && found.payment)', 'if (!found.ok)');
    expect(afterFound).not.toMatch(/createOrderPaymentLink|return fallback/);
  });

  it('⚠️ no order on the link behaves exactly as the route always has', () => {
    // Every confirmation email sent before this shipped links here without
    // one. Those must keep working, and must cost no database read.
    const before = slice(paySrc, 'export async function GET', 'createServiceClient()');
    expect(before).toMatch(/if \(!orderNumber\) return fallback\(\);/);
  });

  it('uses maybeSingle, so a missing order and a broken database differ', () => {
    // `single()` reports "no rows" as an error, so it cannot tell a typo'd
    // order number from an unreachable database — and only one of those is
    // worth a row in `error_log`. Same rule as `/api/blog/[slug]`.
    expect(paySrc).toMatch(/\.maybeSingle\(\)/);
    expect(paySrc).not.toMatch(/\.single\(\)/);
    expect(paySrc).toMatch(/reportError\('pay\.order_read'/);
  });

  it('⚠️ looks back from the ORDER, never a flat window from now', () => {
    // A flat 30 days lists thousands of payments on every click and pages
    // through all of them; from the order's own timestamp a fresh order looks
    // back minutes. The cap is only a floor under a very old order.
    expect(paySrc).toMatch(/lookbackFrom\(row\.created_at\)/);
    expect(paySrc).toMatch(/Math\.max\(made, floor\)/);
  });

  it('🔴 the already-paid page offers no way to pay', () => {
    // It exists to be a dead end. A pay link here, or anything that reads like
    // one, is the bug wearing the fix's clothes.
    expect(paidPageSrc).not.toMatch(/\/pay\b/);
    expect(paidPageSrc).not.toMatch(/square/i);
    expect(paidPageSrc).toMatch(/You&apos;ve received|have not been charged again/);
    expect(paidPageSrc).toMatch(/robots:\s*\{\s*index:\s*false/);
  });

  it('⚠️ and says something DIFFERENT when the amount did not match', () => {
    // "Nothing more to do" would be false for a payment that does not cover
    // the order. The customer still must not be shown a form; they must not be
    // told it is all settled either.
    expect(paidPageSrc).toMatch(/needsReview/);
    expect(paidPageSrc).toMatch(/review === '1'/);
    const headline = slice(paidPageSrc, '<h1', '</h1>');
    expect(headline).toMatch(/needsReview \? 'Payment received' : 'Already paid'/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('the reconciliation sweep', () => {
  it('🔴 is actually scheduled — a route nothing calls is no route at all', () => {
    // Nothing else in the repo would notice its absence: the orders would
    // simply stay pending, exactly as they did before any of this was built.
    const crons = JSON.parse(vercelJson).crons as Array<{ path: string; schedule: string }>;
    const entry = crons.find(c => c.path === '/api/cron/square-payments');
    expect(entry, 'square-payments is missing from vercel.json').toBeTruthy();
    // Minutes, not daily: what waits on this is the customer's receipt.
    expect(entry!.schedule).toMatch(/^\*\/\d+ \* \* \* \*$/);
  });

  it('🔴 authorizes BEFORE it touches the service key', () => {
    // The sweep reads every pending order and sends receipts. The route sweep
    // next door enforces the same shape on the admin API.
    expect(cronSrc.indexOf('cronAuthorized(')).toBeLessThan(cronSrc.indexOf('createServiceClient()'));
    expect(cronSrc).toMatch(/cronAuthorized\(req, \{ requireSecret: true \}\)/);
    expect(cronSrc).toMatch(/reportMissingCronSecret\('cron\.square-payments'\)/);
  });

  it('🔴 a failed read is a 500, never a healthy zero', () => {
    // "0 pending orders, nothing to settle" from a broken query is a clean
    // bill of health nobody earned, and it would hide every unmatched payment
    // for as long as the query stayed broken.
    expect(cronSrc).toMatch(/reportError\('cron\.square-payments\.read'[\s\S]*?status: 500/);
    expect(cronSrc).toMatch(/reportError\('cron\.square-payments\.list'[\s\S]*?status: 502/);
  });

  it('🔴 reports a truncated payment list instead of taking it as complete', () => {
    // The page limit was reached with a cursor outstanding, so the OLDEST
    // payments in the window are missing — which is precisely where an
    // unmatched one would be.
    expect(cronSrc).toMatch(/if \(listed\.truncated\)/);
    expect(cronSrc).toMatch(/reportError\('cron\.square-payments\.truncated'/);
  });

  it('⚠️ the ORDER window is longer than the PAYMENT window', () => {
    // A payment landing today may belong to an order placed three weeks ago.
    // With the windows the other way round it would sit plainly in the list,
    // unmatched for ever.
    const { PAYMENT_WINDOW_HOURS, ORDER_WINDOW_DAYS } = {
      PAYMENT_WINDOW_HOURS: Number(cronSrc.match(/PAYMENT_WINDOW_HOURS = (\d+)/)?.[1]),
      ORDER_WINDOW_DAYS: Number(cronSrc.match(/ORDER_WINDOW_DAYS = (\d+)/)?.[1]),
    };
    expect(PAYMENT_WINDOW_HOURS).toBeGreaterThan(0);
    expect(ORDER_WINDOW_DAYS * 24).toBeGreaterThan(PAYMENT_WINDOW_HOURS);
  });

  it('🔴 looks only at UNPAID CARD orders', () => {
    // An e-Transfer or crypto order carries no Square payment, and a paid one
    // has nothing left to do. Dropping either filter turns one listing into a
    // scan of the whole table against every payment ever taken.
    expect(cronSrc).toMatch(/\.eq\('payment_method', 'card'\)/);
    expect(cronSrc).toMatch(/\.eq\('payment_status', 'pending'\)/);
    expect(cronSrc).toMatch(/\.limit\(MAX_PENDING_ORDERS\)/);
    // Oldest first, so a backlog drains from the end that has waited longest.
    expect(cronSrc).toMatch(/\.order\('created_at', \{ ascending: true \}\)/);
  });

  it('⚠️ settles SEQUENTIALLY — each one sends a receipt', () => {
    // Resend's limit is two a second, and the throttling that made real
    // receipts go missing is why the campaign sender has paced itself since it
    // was written. `Promise.all` here would reproduce it on order confirmations.
    expect(cronSrc).toMatch(/for \(const \{ order, payment \} of pairs\) \{[\s\S]*?await settleOrderFromSquare/);
    expect(cronSrc).not.toMatch(/Promise\.all/);
  });

  it('⚠️ an unconfigured Square is reported, not silently skipped', () => {
    // "ok, 0 settled" is indistinguishable from a healthy run, and would hide
    // a credential that went missing.
    expect(cronSrc).toMatch(/reportError\('cron\.square-payments\.config'/);
    expect(cronSrc).toMatch(/alert: false/);
  });
});
