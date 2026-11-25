// `/api/square/pay` — the public endpoint that charges a card.
//
// 🔴 Every property pinned here loses money or a customer's trust when it is
// wrong, and none of them is visible on a screen:
//   · an amount taken from the request body is a $400 basket paid for with $1
//   · a missing already-paid check is a double charge
//   · marking paid without `applyPaidOrder` is a paid order with no points, no
//     GA4 purchase and no receipt — the /api/admin/shipping direct-write bug
//   · a reference write folded into the paid write means an unapplied
//     migration stops a successful charge marking its own order paid
//
// ⚠️ Static. The route reads Supabase and Square, neither of which exists in
// this sandbox, so these read the source for structure. The behaviour of the
// charge itself is covered functionally in `squarePayment.test.ts`.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { squarePaySchema } from './schemas';
import { LIMITS } from './rateLimitPublic';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
// ⚠️ A plain comment strip. NOT the JSX-aware one in `gaEcommerce.test.ts`:
// its `{ /* … */ }` pattern lets `\s*` cross newlines, so on a .ts file whose
// first object-type member carries a doc comment it swallows kilobytes of real
// code and passes every absence check vacuously.
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const ROUTE = 'src/app/api/square/pay/route.ts';
const route = noComments(read(ROUTE));

describe('the amount can never come from the customer', () => {
  it('🔴 the schema has no amount field', () => {
    const ok = squarePaySchema.safeParse({
      orderNumber: 'ORD-ABC123', sourceId: 'cnon:x', idempotencyKey: 'a'.repeat(36),
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data).not.toHaveProperty('amount');
      expect(ok.data).not.toHaveProperty('total');
      expect(ok.data).not.toHaveProperty('amountCents');
    }
  });

  it('🔴 an amount in the body is STRIPPED, not honoured', () => {
    // zod objects strip unknown keys by default. If this schema ever gains
    // `.passthrough()`, a crafted body would carry an amount into the route.
    const r = squarePaySchema.safeParse({
      orderNumber: 'ORD-ABC123', sourceId: 'cnon:x', idempotencyKey: 'a'.repeat(36),
      amountCents: 1, total: 1,
    });
    expect(r.success).toBe(true);
    if (r.success) expect(Object.keys(r.data).sort()).toEqual(['idempotencyKey', 'orderNumber', 'sourceId']);
  });

  it('🔴 the route charges the ORDER ROW total', () => {
    expect(route).toMatch(/toCents\(\s*\(order as \{ total\?: number \| string \}\)\.total/);
    // and never reads an amount off the parsed body
    const destructure = /const \{([^}]*)\} = parsed\.data;/.exec(route);
    expect(destructure, 'no destructure of parsed.data found').toBeTruthy();
    expect(destructure![1]).not.toMatch(/amount|total|price/i);
  });

  it('selects total from the order', () => {
    const sel = /\.select\('([^']*)'\)\s*\n?\s*\.eq\('order_number'/.exec(route);
    expect(sel, 'no order lookup found').toBeTruthy();
    expect(sel![1].split(',').map(s => s.trim())).toContain('total');
    expect(sel![1].split(',').map(s => s.trim())).toContain('payment_status');
  });
});

describe('it cannot charge twice', () => {
  it('🔴 an already-paid order is a SUCCESS and takes no money', () => {
    // Telling somebody their payment failed for money the store already has
    // is how a customer pays a second time.
    const i = route.indexOf("status === 'paid'");
    expect(i).toBeGreaterThan(-1);
    const after = route.slice(i, i + 220);
    expect(after).toMatch(/alreadyPaid: true/);
    expect(after).toMatch(/ok: true/);
    // and it happens BEFORE the charge
    expect(i).toBeLessThan(route.indexOf('createSquarePayment('));
  });

  it('🔴 refuses an order that is neither pending nor paid', () => {
    const i = route.indexOf("status !== 'pending'");
    expect(i).toBeGreaterThan(-1);
    expect(i).toBeLessThan(route.indexOf('createSquarePayment('));
    expect(route.slice(i, i + 240)).toMatch(/409/);
  });

  it('🔴 the paid write is conditional on the order still being pending', () => {
    // Two tabs both pass the check above. The idempotency key stops Square
    // charging twice for one attempt; this stops the paid transition running
    // twice and double-awarding points.
    const upd = route.slice(route.indexOf("update({ payment_status: 'paid' })"));
    expect(upd.slice(0, 200)).toMatch(/\.eq\('payment_status',\s*'pending'\)/);
  });

  it('🔴 requires a client idempotency key and never mints one', () => {
    expect(squarePaySchema.safeParse({
      orderNumber: 'ORD-ABC123', sourceId: 'cnon:x',
    }).success).toBe(false);
    expect(route).not.toMatch(/randomUUID\(\)/);
    expect(route).toMatch(/idempotencyKey,?\s*$/m);
  });

  it('the key fits Square’s 45-character cap', () => {
    expect(squarePaySchema.safeParse({
      orderNumber: 'ORD-ABC123', sourceId: 'cnon:x', idempotencyKey: 'a'.repeat(46),
    }).success).toBe(false);
  });
});

describe('what happens after the money moves', () => {
  it('🔴 marks paid through applyPaidOrder, never by writing the column alone', () => {
    // Points, GA4 purchase and the receipt all hang off that call. Writing the
    // column and stopping is the /api/admin/shipping bug.
    expect(route).toMatch(/applyPaidOrder\(/);
    expect(route.indexOf('applyPaidOrder(')).toBeGreaterThan(route.indexOf('createSquarePayment('));
  });

  it('🔴 the payment id is written in its OWN statement', () => {
    // Folded into the paid write, an unapplied migration would mean a
    // successful charge fails to mark its own order paid — money taken, order
    // unpaid. Separate, the worst case is an unrecorded payment id.
    const paidWrite = route.slice(
      route.indexOf("update({ payment_status: 'paid' })"),
      route.indexOf('square_payment_id'),
    );
    expect(paidWrite).toMatch(/update\(\{ payment_status: 'paid' \}\)/);
    expect(paidWrite).not.toMatch(/square_payment_id|square_receipt_url/);
    // and the reference write names the migration when it fails
    const ref = route.slice(route.indexOf('square_payment_id'));
    expect(ref).toMatch(/2026_11_order_square_payment\.sql/);
  });

  it('🔴 a failed paid-write ALERTS and still answers ok', () => {
    // The customer has paid. Answering "failed" invites a second payment, and
    // the order reading unpaid means nothing ships — nobody finds that alone.
    const i = route.indexOf("reportError('square.paid_unsaved'");
    expect(i).toBeGreaterThan(-1);
    // no `alert: false` on this one
    expect(route.slice(i, i + 300)).not.toMatch(/alert:\s*false/);
    expect(route.slice(i, i + 300)).toMatch(/ok: true/);
  });

  it('never answers an error after a successful charge', () => {
    const afterCharge = route.slice(route.indexOf('const { data: updated'));
    expect(afterCharge).not.toMatch(/status: 5\d\d|status: 4\d\d/);
  });
});

describe('failures the customer sees', () => {
  it('🔴 a decline and a broken credential read differently', () => {
    expect(route).toMatch(/isCustomerFixable\(charge\.reason\)/);
    const msg = route.slice(route.indexOf('function customerMessage'), route.indexOf('export async function POST'));
    expect(msg).toMatch(/declined/i);
    expect(msg).toMatch(/e-Transfer/);
  });

  it('🔴 only OUR failures alert', () => {
    // A declined card happens all day and is the customer's business. A dead
    // token or an unreachable processor is ours and nobody else will find it.
    const i = route.indexOf("reportError('square.charge_failed'");
    expect(i).toBeGreaterThan(-1);
    expect(route.slice(i, i + 420)).toMatch(/alert:\s*!isCustomerFixable/);
  });

  it('never leaks Square’s raw message to the customer', () => {
    const body = route.slice(route.indexOf("reportError('square.charge_failed'"));
    expect(body.slice(0, 600)).not.toMatch(/error:\s*charge\.(reason|detail)/);
  });
});

describe('🔴 sandbox credentials cannot charge on the live storefront', () => {
  // The FORM guard in squareClient.ts is a hint — the application id is
  // NEXT_PUBLIC and ships in the bundle, so anyone can mint a sandbox token
  // with it. Sandbox answers COMPLETED and takes no money, so without this
  // server-side check a crafted POST gets an order marked paid, points
  // awarded and a receipt sent, for free.
  it('refuses, before any charge', () => {
    const i = route.indexOf("cfg.environment !== 'production'");
    expect(i, 'no sandbox-on-live guard in the route').toBeGreaterThan(-1);
    expect(i).toBeLessThan(route.indexOf('createSquarePayment('));
    expect(route.slice(i, i + 400)).toMatch(/LIVE_HOSTS\.includes\(host\)/);
    expect(route.slice(i, i + 600)).toMatch(/503/);
  });

  it('reads the host from the REQUEST, never the body', () => {
    // A body-supplied host would let the caller declare itself a preview.
    expect(route).toMatch(/req\.headers\.get\('host'\)/);
    const destructure = /const \{([^}]*)\} = parsed\.data;/.exec(route)!;
    expect(destructure[1]).not.toMatch(/host|origin|env/i);
  });

  it('strips a port, so 7ohyea.ca:443 does not slip through', () => {
    const i = route.indexOf("req.headers.get('host')");
    expect(route.slice(i, i + 120)).toMatch(/split\(':'\)\[0\]/);
  });

  it('ALERTS — it can only mean a misconfiguration or an attempt', () => {
    const i = route.indexOf("reportError('square.sandbox_on_live'");
    expect(i).toBeGreaterThan(-1);
    expect(route.slice(i, i + 300)).not.toMatch(/alert:\s*false/);
  });
});

describe('it is safe to expose publicly', () => {
  it('🔴 rate limited on its own budget', () => {
    expect(route).toMatch(/enforce\(req,\s*LIMITS\.squarePay\)/);
    expect(LIMITS.squarePay).toBeDefined();
    // Card testing is the attack this exists for: a real customer needs one or
    // two tries, so the budget stays tight.
    expect(LIMITS.squarePay.max).toBeLessThanOrEqual(10);
  });

  it('the limit is enforced BEFORE anything else', () => {
    const post = route.slice(route.indexOf('export async function POST'));
    expect(post.indexOf('enforce(')).toBeLessThan(post.indexOf('parseBody('));
  });

  it('🔴 validates the body through a schema', () => {
    expect(route).toMatch(/parseBody\(req,\s*squarePaySchema\)/);
  });

  it('🔴 is inert without credentials and says so without taking money', () => {
    const i = route.indexOf('if (!cfg.configured)');
    expect(i).toBeGreaterThan(-1);
    expect(i).toBeLessThan(route.indexOf('createSquarePayment('));
    expect(route.slice(i, i + 500)).toMatch(/503/);
  });

  it('🔴 carries a maxDuration above the card-network timeout', () => {
    // The platform default is 10s and one charge alone may take 15. Overrun
    // kills the function AFTER the money may have moved.
    const m = /export const maxDuration = (\d+)/.exec(route);
    expect(m, 'no maxDuration on a route that calls a card network').toBeTruthy();
    expect(Number(m![1])).toBeGreaterThanOrEqual(30);
  });

  it('an unreadable database is a 500, never "no such order"', () => {
    // .single() reports an empty result as an error and would tell somebody
    // holding a receipt that their order does not exist.
    expect(route).toMatch(/\.maybeSingle\(\)/);
    expect(route).not.toMatch(/\.eq\('order_number', orderNumber\)\s*\n?\s*\.single\(\)/);
  });
});
