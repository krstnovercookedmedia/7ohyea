// Charging a card through Square.
//
// Every failure here is expensive in a way nothing on a screen would show: a
// cent short on every order, a double charge, an order marked paid for money
// that was authorised and never captured, or a storefront whose card form
// breaks the moment somebody sets three of four environment variables.
//
// ⚠️ `fetch` is stubbed. There is no egress to Square from this sandbox — the
// same constraint ClickShip has always had — so these pin request shape and
// response handling against Square's published contract, not against a live
// account. **A passing suite here says nothing about whether a real card can
// be charged**; that needs one real payment in the sandbox once Kyle supplies
// an application.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  squareConfig, squareApiBase, toCents, createSquarePayment,
  squareErrorReason, isCustomerFixable, SQUARE_API_VERSION,
} from './squarePayment';

const ENV_KEYS = [
  'NEXT_PUBLIC_SQUARE_APPLICATION_ID',
  'NEXT_PUBLIC_SQUARE_LOCATION_ID',
  'SQUARE_ACCESS_TOKEN',
  'NEXT_PUBLIC_SQUARE_ENVIRONMENT',
];
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

const configure = (over: Record<string, string> = {}) => {
  process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID = over.app ?? 'sq0idp-app';
  process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID = over.loc ?? 'L123';
  process.env.SQUARE_ACCESS_TOKEN = over.token ?? 'EAAA-token';
  if (over.env) process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = over.env;
};

const CHARGE = {
  sourceId: 'cnon:card-nonce',
  amountCents: 5376,
  currency: 'CAD',
  orderNumber: 'ORD-TEST123',
  idempotencyKey: 'idem-1',
};

function stubFetch(status: number, body: unknown) {
  const spy = vi.fn(async () => new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json' },
  }));
  vi.stubGlobal('fetch', spy);
  return spy;
}

describe('it is inert without credentials', () => {
  it('🔴 reports not-configured rather than attempting a charge', async () => {
    const spy = stubFetch(200, {});
    const r = await createSquarePayment(CHARGE);
    expect(r.ok).toBe(false);
    expect(r).toMatchObject({ reason: 'not-configured' });
    // The important half: no request left the server.
    expect(spy).not.toHaveBeenCalled();
  });

  it('🔴 a PARTIAL configuration is not configured', () => {
    // Three of four set is the state a deployment reaches halfway through
    // being set up. It must read as off, not as a card form that 401s.
    configure();
    delete process.env.SQUARE_ACCESS_TOKEN;
    const cfg = squareConfig();
    expect(cfg.configured).toBe(false);
    expect(cfg.missing).toContain('SQUARE_ACCESS_TOKEN');
  });

  it('names every missing variable, so the admin check can say which', () => {
    const cfg = squareConfig();
    expect(cfg.missing).toHaveLength(3);
  });
});

describe('the environment', () => {
  it('🔴 defaults to SANDBOX, never production', () => {
    // Erring the other way takes real money on a deployment that forgot the
    // variable, and that failure is silent.
    configure();
    expect(squareConfig().environment).toBe('sandbox');
  });

  it('only the exact word production switches it', () => {
    configure({ env: 'Production' });
    expect(squareConfig().environment).toBe('production');
    configure({ env: 'prod' });
    expect(squareConfig().environment).toBe('sandbox');
    configure({ env: 'live' });
    expect(squareConfig().environment).toBe('sandbox');
  });

  it('🔴 the sandbox host is its own domain, not a prefixed one', () => {
    expect(squareApiBase('sandbox')).toBe('https://connect.squareupsandbox.com');
    expect(squareApiBase('production')).toBe('https://connect.squareup.com');
    expect(squareApiBase('sandbox')).not.toBe(squareApiBase('production'));
  });
});

describe('🔴 ONE environment variable, shared with the browser', () => {
  it('the server reads the NEXT_PUBLIC one', () => {
    // Two variables mean one value with two places to get it wrong, on the
    // highest-stakes change this feature has. Server on production + client
    // left on sandbox = the form refuses to render while this route takes
    // real money.
    configure();
    process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = 'production';
    expect(squareConfig().environment).toBe('production');
  });

  it('and there is no second one anywhere in src', () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        // ⚠️ Test files excluded — this one carries the pattern as a literal
        // and would match itself, reporting the guard as the bug.
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        const code = readFileSync(p, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        if (/(?<!NEXT_PUBLIC_)SQUARE_ENVIRONMENT/.test(code)) hits.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    expect(hits).toEqual([]);
  });
});

describe('credentials are trimmed', () => {
  it('🔴 a pasted trailing newline does not become a 401', () => {
    // Vercel keeps one without showing it. On a token the symptom is a 401,
    // byte-for-byte what a revoked credential answers — the state
    // CLICKSHIP_API_KEY cost a day on.
    configure({ token: 'EAAA-token\n', app: ' sq0idp-app ', loc: 'L123\n' });
    const cfg = squareConfig();
    expect(cfg.accessToken).toBe('EAAA-token');
    expect(cfg.applicationId).toBe('sq0idp-app');
    expect(cfg.locationId).toBe('L123');
    expect(cfg.configured).toBe(true);
  });

  it('whitespace alone is not a credential', () => {
    configure({ token: '   ' });
    expect(squareConfig().configured).toBe(false);
  });
});

describe('money', () => {
  it('🔴 converts to integer cents without losing one', () => {
    // 53.76 * 100 is 5375.999999999999 in binary floating point. A floor or a
    // bare cast charges a cent short on an order that looks exactly right.
    expect(toCents(53.76)).toBe(5376);
    expect(toCents(0.07)).toBe(7);
    expect(toCents('238.13')).toBe(23813);
  });

  it('⚠️ a half-cent input is OUT OF CONTRACT and is not relied on', () => {
    // `1.005 * 100` is 100.49999999999999, so this rounds DOWN to 100 — the
    // mathematically "wrong" answer that binary floating point forces. It is
    // recorded rather than fixed because an order total is always two decimal
    // places: `priceOrder` computes it and the column stores it that way, so a
    // third decimal never reaches here. Chasing it would mean decimal
    // arithmetic for a value that cannot occur.
    expect(toCents(1.005)).toBe(100);
  });

  it('sweeps two decimal places and is never short', () => {
    for (let c = 1; c <= 20000; c++) {
      const dollars = c / 100;
      expect(toCents(dollars)).toBe(c);
    }
  });

  it('refuses a value that is not a chargeable amount', () => {
    expect(() => toCents('abc')).toThrow();
    expect(() => toCents(-1)).toThrow();
    expect(() => toCents(Infinity)).toThrow();
  });

  it('🔴 refuses a non-integer or zero amount at the charge', async () => {
    configure();
    const spy = stubFetch(200, {});
    for (const amountCents of [0, -5, 12.5]) {
      const r = await createSquarePayment({ ...CHARGE, amountCents });
      expect(r).toMatchObject({ ok: false, reason: 'bad-amount' });
    }
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('the request it sends', () => {
  it('carries the amount in cents, the location, the reference and the version', async () => {
    configure();
    const spy = stubFetch(200, { payment: { id: 'pay_1', status: 'COMPLETED', receipt_url: 'https://sq/r/1' } });
    const r = await createSquarePayment(CHARGE);
    expect(r.ok).toBe(true);

    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://connect.squareupsandbox.com/v2/payments');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer EAAA-token');
    expect(headers['Square-Version']).toBe(SQUARE_API_VERSION);

    const body = JSON.parse(String(init.body));
    expect(body.amount_money).toEqual({ amount: 5376, currency: 'CAD' });
    expect(body.location_id).toBe('L123');
    expect(body.reference_id).toBe('ORD-TEST123');
    expect(body.idempotency_key).toBe('idem-1');
    expect(body.source_id).toBe('cnon:card-nonce');
    // Captures rather than authorising: the store ships on payment, so a held
    // authorisation would expire unclaimed.
    expect(body.autocomplete).toBe(true);
  });

  it('🔴 omits the buyer email unless one is explicitly passed', async () => {
    // Andrew, 2026-11-20: omitting it is the belt-and-braces guarantee that
    // Square emails the customer nothing, because the store sends its own.
    configure();
    const spy = stubFetch(200, { payment: { id: 'p', status: 'COMPLETED' } });
    await createSquarePayment(CHARGE);
    const body = JSON.parse(String((spy.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body).not.toHaveProperty('buyer_email_address');
  });

  it('🔴 and NO CALLER supplies one either', () => {
    // The test above pins the BUILDER; this pins the guarantee. A future edit
    // adding `buyerEmail: order.email` in the route would pass every other
    // assertion in this file and silently hand Square an address to email —
    // which is the entire requirement ("Square emails the customer nothing,
    // the store sends its own branded receipt") undone, with nothing failing
    // and no screen anywhere showing it. The customer would simply receive
    // two receipts, one of them Square's.
    const files = ['src/app/api/square/pay/route.ts', 'src/app/cart/page.tsx'];
    for (const f of files) {
      const code = readFileSync(join(process.cwd(), f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      expect(code, `${f} must not supply a buyer email to Square`).not.toMatch(/buyerEmail/);
      expect(code, `${f} must not supply a buyer email to Square`).not.toMatch(/buyer_email_address/);
    }
  });

  it('🔴 refuses without an idempotency key rather than minting one', async () => {
    // A key generated inside the call is fresh on every retry, which turns the
    // one safeguard against a double charge into decoration.
    configure();
    const spy = stubFetch(200, {});
    const r = await createSquarePayment({ ...CHARGE, idempotencyKey: '' });
    expect(r).toMatchObject({ ok: false, reason: 'no-idempotency-key' });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('the response it accepts', () => {
  it('🔴 accepts COMPLETED only — never APPROVED', async () => {
    // APPROVED is authorised and NOT captured. Treating it as money received
    // marks an order paid for funds that were never taken.
    configure();
    stubFetch(200, { payment: { id: 'pay_1', status: 'APPROVED' } });
    const r = await createSquarePayment(CHARGE);
    expect(r).toMatchObject({ ok: false, reason: 'status-APPROVED' });
  });

  it('refuses a 200 with no payment id', async () => {
    configure();
    stubFetch(200, { payment: { status: 'COMPLETED' } });
    const r = await createSquarePayment(CHARGE);
    expect(r).toMatchObject({ ok: false, reason: 'no-payment-id' });
  });

  it('keeps the receipt url when there is one, null when there is not', async () => {
    configure();
    stubFetch(200, { payment: { id: 'p', status: 'COMPLETED' } });
    const r = await createSquarePayment(CHARGE);
    expect(r).toMatchObject({ ok: true, receiptUrl: null });
  });
});

describe('failures', () => {
  it('🔴 a declined card is reported by Square’s own code, not guessed', async () => {
    configure();
    stubFetch(402, { errors: [{ code: 'CARD_DECLINED', category: 'PAYMENT_METHOD_ERROR' }] });
    const r = await createSquarePayment(CHARGE);
    expect(r).toMatchObject({ ok: false, reason: 'CARD_DECLINED', retryable: false });
    expect(isCustomerFixable('CARD_DECLINED')).toBe(true);
  });

  it('a dead credential is NOT presented as the customer’s problem', async () => {
    // Telling somebody their card was declined when our token is dead sends
    // them to their bank over nothing.
    configure();
    stubFetch(401, { errors: [{ code: 'UNAUTHORIZED' }] });
    const r = await createSquarePayment(CHARGE);
    expect(r).toMatchObject({ ok: false, reason: 'UNAUTHORIZED' });
    expect(isCustomerFixable('UNAUTHORIZED')).toBe(false);
  });

  it('🔴 only a 5xx is retryable', async () => {
    configure();
    stubFetch(500, { errors: [{ code: 'INTERNAL_SERVER_ERROR' }] });
    expect(await createSquarePayment(CHARGE)).toMatchObject({ retryable: true });
    stubFetch(400, { errors: [{ code: 'INVALID_CARD_DATA' }] });
    expect(await createSquarePayment(CHARGE)).toMatchObject({ retryable: false });
  });

  it('🔴 never throws — a network failure is a value', async () => {
    // The caller is a customer mid-purchase; an exception escaping here is a
    // 500 on somebody who has just typed their card in.
    configure();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNRESET'); }));
    const r = await createSquarePayment(CHARGE);
    expect(r).toMatchObject({ ok: false, reason: 'unreachable', retryable: true });
  });

  it('an unreadable body still yields a reason from the status', async () => {
    configure();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>502</html>', { status: 502 })));
    const r = await createSquarePayment(CHARGE);
    expect(r).toMatchObject({ ok: false, reason: 'http-502', retryable: true });
  });

  it('squareErrorReason falls back to the status when Square names no code', () => {
    expect(squareErrorReason({ errors: [] }, 400)).toBe('http-400');
    expect(squareErrorReason(null, 503)).toBe('http-503');
    expect(squareErrorReason({ errors: [{ code: 'CVV_FAILURE' }] }, 402)).toBe('CVV_FAILURE');
  });
});

describe('server-only', () => {
  it('🔴 no client component imports it', () => {
    // It reads SQUARE_ACCESS_TOKEN. The browser half needs only the
    // application and location ids, which are public by design. Same split as
    // uploadKey.ts vs upload.ts, with a far worse failure.
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        const code = readFileSync(p, 'utf8');
        if (!/from '@\/lib\/squarePayment'|from '\.\/squarePayment'/.test(code)) continue;
        if (/^\s*['"]use client['"]/m.test(code)) offenders.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    expect(offenders).toEqual([]);
  });

  it('the access token is read in exactly one place', () => {
    const src = join(process.cwd(), 'src');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
        // ⚠️ Comment-stripped. `squareClient.ts` NAMES the variable in a doc
        // comment in order to say it must never read it, and matching raw
        // text reports that explanation as the bug — noComments() again.
        const code = readFileSync(p, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        if (code.includes('SQUARE_ACCESS_TOKEN')) hits.push(p.replace(src, 'src'));
      }
    };
    walk(src);
    expect(hits).toEqual(['src/lib/squarePayment.ts']);
  });
});
