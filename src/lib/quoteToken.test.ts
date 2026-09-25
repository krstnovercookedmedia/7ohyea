import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  signQuote, verifyQuote, addressFingerprint, QUOTE_TTL_MS, type SignableRate,
} from './quoteToken';
import { FLAT_RATE_FALLBACK } from './shippingRates';

/**
 * The signed quote — the fix for the CLASS behind three of the four silent
 * flat-$25 orders, rather than a fourth fix for a fourth symptom.
 *
 * Everything here is written against one property: **a token can only ever make
 * the order cheaper to compute, never cheaper to buy.** It accepts a price this
 * server issued for this address and this parcel, and every other outcome —
 * forged, edited, expired, replayed, or simply absent — falls through to the
 * re-quote that has always been there. A test that lets a rejection reach the
 * flat rate directly has broken the thing this exists for.
 */

const KEYS = ['QUOTE_SIGNING_SECRET', 'SUPABASE_SERVICE_ROLE_KEY'] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.QUOTE_SIGNING_SECRET = 'test-secret-aaaaaaaaaaaaaaaaaaaaaaaa';
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

/** The real two-carrier quote this area's tests are built from. */
const RATES: SignableRate[] = [
  { carrier: 'UPS', service: 'Standard', amount: 15.35 },
  { carrier: 'Canada Post', service: 'Xpresspost', amount: 18.85 },
];
const ADDR = { street: '7777 Ethel St', city: 'Niagara Falls', province: 'ON', postal: 'L2H 2M9' };
const W = 0.25;

describe('signQuote / verifyQuote', () => {
  it('honours a rate it issued, for the address and parcel it issued it for', () => {
    const t = signQuote(RATES, ADDR, W)!;
    const v = verifyQuote(t, ADDR, W, 15.35, 'UPS · Standard');
    expect(v.ok).toBe(true);
    if (v.ok) {
      // 🔴 The amount comes from the signed payload, not from the claim — the
      // order records a figure this server issued rather than one a browser
      // sent, which is the whole difference from the re-quote path.
      expect(v.amount).toBe(15.35);
      expect(v.label).toBe('UPS · Standard');
    }
  });

  it('🔴 honours EVERY offered rate, not just the one the cart pre-selects', () => {
    // The cart auto-selects rates[0] and the customer is free to switch to any
    // of the four shown. Signing one rate would refuse three legitimate
    // choices, and a token that only works if you accept the default is a token
    // that mostly does not work.
    const t = signQuote(RATES, ADDR, W)!;
    for (const r of RATES) {
      expect(verifyQuote(t, ADDR, W, r.amount, `${r.carrier} · ${r.service}`).ok).toBe(true);
    }
  });

  // ── forgery ───────────────────────────────────────────────────────────────

  it('🔴 refuses a payload edited to a cheaper price', () => {
    // The attack the signature exists for: take a real token, rewrite $18.85 to
    // $1.85, post it back. The HMAC covers the payload, so it cannot survive.
    const t = signQuote(RATES, ADDR, W)!;
    const [, body, sig] = t.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    payload.r[0][1] = 1.85;
    const forged = `q1.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${sig}`;
    const v = verifyQuote(forged, ADDR, W, 1.85, 'UPS · Standard');
    expect(v).toEqual({ ok: false, reason: 'bad-signature' });
  });

  it('refuses a token signed with a different key', () => {
    const t = signQuote(RATES, ADDR, W)!;
    process.env.QUOTE_SIGNING_SECRET = 'a-completely-different-secret-value';
    expect(verifyQuote(t, ADDR, W, 15.35, 'UPS · Standard')).toEqual({ ok: false, reason: 'bad-signature' });
  });

  it('🔴 refuses a VALIDLY SIGNED payload it does not understand', () => {
    // A signature proves the payload is ours; it says nothing about the payload
    // being readable. A future format, or a field that stopped being an array,
    // must be refused rather than read optimistically — `payload.r.find` on a
    // non-array throws, inside checkout, on a real order.
    //
    // ⚠️ This re-derives the key the way the module does, on purpose: the whole
    // point is to produce a token that is genuinely signed and still wrong, and
    // nothing exported can make one.
    const key = createHmac('sha256', 'shipping-quote.v1')
      .update(process.env.QUOTE_SIGNING_SECRET!).digest();
    const resign = (payload: unknown) => {
      const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
      return `q1.${body}.${createHmac('sha256', key).update(body).digest('base64url')}`;
    };
    const good = { v: 1, t: Date.now(), a: addressFingerprint(ADDR), w: W, r: [['UPS · Standard', 15.35]] };
    // The helper itself has to produce something that WORKS, or every
    // assertion below passes for the wrong reason.
    expect(verifyQuote(resign(good), ADDR, W, 15.35, 'UPS · Standard').ok).toBe(true);
    for (const bad of [
      { ...good, v: 2 },
      { ...good, r: 'not-an-array' },
      { ...good, t: 'yesterday' },
    ]) {
      expect(verifyQuote(resign(bad), ADDR, W, 15.35, 'UPS · Standard'))
        .toEqual({ ok: false, reason: 'malformed' });
    }
  });

  it('never throws on a malformed token, whatever shape it is', () => {
    // ⚠️ `timingSafeEqual` THROWS on a length mismatch rather than returning
    // false, so a truncated signature is an exception inside checkout unless
    // the lengths are compared first. An exception here would 500 a real order.
    const t = signQuote(RATES, ADDR, W)!;
    const junk = [
      '', 'nonsense', 'q1.', 'q1.a.b', 'q2.a.b', t.slice(0, -4), `${t}extra`,
      t.replace('q1.', 'q1.x'), 'q1..sig', Buffer.from('{}').toString('base64url'),
    ];
    for (const j of junk) {
      const v = verifyQuote(j, ADDR, W, 15.35, 'UPS · Standard');
      expect(v.ok, `"${j.slice(0, 20)}" was honoured`).toBe(false);
    }
  });

  // ── the binding ───────────────────────────────────────────────────────────

  it('🔴 refuses a token replayed onto a different address', () => {
    // Without this a quote for Niagara Falls would price a parcel to Iqaluit —
    // and it would look exactly like the feature working.
    const t = signQuote(RATES, ADDR, W)!;
    const far = { ...ADDR, city: 'Iqaluit', province: 'NU', postal: 'X0A 0H0' };
    expect(verifyQuote(t, far, W, 15.35, 'UPS · Standard')).toEqual({ ok: false, reason: 'address' });
  });

  it('🔴 refuses a token replayed onto a heavier parcel', () => {
    // One tablet quoted, a 5 kg box shipped. The weight is what the carrier
    // priced, so it is what the token has to be pinned to.
    const t = signQuote(RATES, ADDR, W)!;
    expect(verifyQuote(t, ADDR, 5.2, 15.35, 'UPS · Standard')).toEqual({ ok: false, reason: 'parcel' });
  });

  it('🔑 survives the spelling differences between the two code paths', () => {
    // The cart's quoting effect posts TRIMMED values; the order posts the raw
    // form fields. If the fingerprint could tell those apart, every order with
    // a stray space would silently lose its token and re-quote — the fix
    // switched off for a subset of customers, with no symptom at all.
    const t = signQuote(RATES, ADDR, W)!;
    const messy = { street: ' 7777  Ethel St ', city: 'NIAGARA FALLS', province: 'on', postal: 'l2h2m9' };
    expect(verifyQuote(t, messy, W, 18.85, 'Canada Post · Xpresspost').ok).toBe(true);
  });

  it('🔴 ignores the unit line and the phone, which only ONE end quotes', () => {
    // `/api/shipping-rates` does not put the unit in the shipment it quotes
    // while `validateShipping` does, and neither changes a carrier's price. A
    // fingerprint including it would refuse a token for every customer living
    // in an apartment — silently, and only for them.
    const t = signQuote(RATES, ADDR, W)!;
    const withUnit = { ...ADDR, unit: 'Apt 4', phone: '2505550134' };
    expect(verifyQuote(t, withUnit, W, 15.35, 'UPS · Standard').ok).toBe(true);
  });

  it('distinguishes addresses that differ only in the street', () => {
    expect(addressFingerprint(ADDR)).not.toBe(addressFingerprint({ ...ADDR, street: '7778 Ethel St' }));
    expect(addressFingerprint(ADDR)).toBe(addressFingerprint({ ...ADDR, postal: 'l2h 2m9' }));
  });

  // ── time ──────────────────────────────────────────────────────────────────

  it('expires, and expiry costs a re-quote rather than the flat rate', () => {
    const now = Date.now();
    const t = signQuote(RATES, ADDR, W, now)!;
    expect(verifyQuote(t, ADDR, W, 15.35, 'UPS · Standard', now + QUOTE_TTL_MS - 1000).ok).toBe(true);
    expect(verifyQuote(t, ADDR, W, 15.35, 'UPS · Standard', now + QUOTE_TTL_MS + 1000))
      .toEqual({ ok: false, reason: 'expired' });
  });

  it('⚠️ the TTL stays bounded — a tripwire, not a measurement', () => {
    // The expiry test above is written relative to the constant, so it pins
    // that expiry WORKS and says nothing about how long it is. This is the
    // other half: a token is a bearer statement about a price, and a TTL that
    // creeps into days is a decision rather than a tidy-up. Raise it
    // deliberately, here, with a reason — the same shape as the holiday
    // coverage floor and the notice bar's character cap.
    expect(QUOTE_TTL_MS).toBeGreaterThanOrEqual(15 * 60 * 1000);
    expect(QUOTE_TTL_MS).toBeLessThanOrEqual(4 * 60 * 60 * 1000);
  });

  it('⚠️ treats a token stamped in the FUTURE as expired, not as valid for ever', () => {
    // A clock skew, or a payload minted by hand. `now - t > TTL` alone accepts
    // any future timestamp, which is a token with no expiry at all.
    const now = Date.now();
    const t = signQuote(RATES, ADDR, W, now + 60 * 60 * 1000)!;
    expect(verifyQuote(t, ADDR, W, 15.35, 'UPS · Standard', now)).toEqual({ ok: false, reason: 'expired' });
  });

  // ── what it will not match on ─────────────────────────────────────────────

  it('🔴 never matches on price alone — the label is required', () => {
    // Canada Post quoted Expedited and Regular at exactly the same figure, so
    // price alone records the wrong service and the wrong delivery estimate on
    // the order. Same rule as the re-quote path, for the same reason.
    const t = signQuote(RATES, ADDR, W)!;
    expect(verifyQuote(t, ADDR, W, 15.35, undefined)).toEqual({ ok: false, reason: 'no-match' });
    expect(verifyQuote(t, ADDR, W, 15.35, '')).toEqual({ ok: false, reason: 'no-match' });
  });

  it('refuses a service that was never offered, and a price that was not', () => {
    const t = signQuote(RATES, ADDR, W)!;
    expect(verifyQuote(t, ADDR, W, 15.35, 'Purolator · Express')).toEqual({ ok: false, reason: 'no-match' });
    // The right service at the wrong money. No drift band here: the token IS
    // the record of what was offered, so there is nothing to be tolerant of.
    expect(verifyQuote(t, ADDR, W, 11.53, 'UPS · Standard')).toEqual({ ok: false, reason: 'no-match' });
  });

  it('🔴 refuses a claim of the flat rate against a token that never offered it', () => {
    // Belt and braces: `validateShipping` returns before it gets here when the
    // claim equals the fallback, but nothing in this module may be a way to
    // have $25 blessed as a real carrier price.
    const t = signQuote(RATES, ADDR, W)!;
    expect(verifyQuote(t, ADDR, W, FLAT_RATE_FALLBACK, 'UPS · Standard').ok).toBe(false);
  });

  // ── the key ───────────────────────────────────────────────────────────────

  it('🔴 works with NO configuration, from the service key', () => {
    // This project sets its env vars by hand and its own standing lesson is
    // that a feature which stays inert until somebody remembers a setup step
    // gets reported as broken. A shipping fix that silently does nothing until
    // a variable is added is that trap on the one path that has already cost
    // four rounds of diagnosis.
    delete process.env.QUOTE_SIGNING_SECRET;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key-for-the-test';
    const t = signQuote(RATES, ADDR, W);
    expect(t).toBeTruthy();
    expect(verifyQuote(t!, ADDR, W, 15.35, 'UPS · Standard').ok).toBe(true);
  });

  it('prefers an explicit secret over the derived one', () => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key-for-the-test';
    const explicit = signQuote(RATES, ADDR, W)!;
    delete process.env.QUOTE_SIGNING_SECRET;
    // Signed under the explicit secret, verified under the derived one.
    expect(verifyQuote(explicit, ADDR, W, 15.35, 'UPS · Standard').ok).toBe(false);
  });

  it('🔴 issues nothing when there is no key at all, and honours nothing', () => {
    // The safe direction: no token is issued, the cart posts none, and the
    // order re-quotes exactly as it did before any of this existed.
    const t = signQuote(RATES, ADDR, W)!;
    delete process.env.QUOTE_SIGNING_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(signQuote(RATES, ADDR, W)).toBeNull();
    expect(verifyQuote(t, ADDR, W, 15.35, 'UPS · Standard')).toEqual({ ok: false, reason: 'no-key' });
  });

  it('issues nothing for an empty rate list', () => {
    // A token carrying no rates can only ever be refused, and it would be one
    // more thing in the order body to reason about.
    expect(signQuote([], ADDR, W)).toBeNull();
  });

  it('🔑 the token does not carry the key material', () => {
    process.env.QUOTE_SIGNING_SECRET = 'a-very-distinctive-secret-string';
    const t = signQuote(RATES, ADDR, W)!;
    expect(t).not.toContain('a-very-distinctive-secret-string');
    expect(Buffer.from(t.split('.')[1], 'base64url').toString('utf8'))
      .not.toContain('a-very-distinctive-secret-string');
  });
});

// ── the wiring, which is where this can fail silently ───────────────────────
// Every check below guards something that would leave the feature switched off
// with nothing on any screen saying so: a token issued and never sent, sent and
// never read, or read against the wrong fields.

describe('the signed quote is actually wired up', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const noComments = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  it('🔴 the cart never imports this module', () => {
    // Server-only: it reads the signing key and imports `node:crypto`. The cart
    // holds the token as an opaque string and posts it back. Same rule as
    // `upload.ts` vs `uploadKey.ts`, with a far worse failure if it is broken.
    const cart = read('../app/cart/page.tsx');
    expect(cart).not.toMatch(/from '@\/lib\/quoteToken'/);
    expect(cart).not.toMatch(/signQuote|verifyQuote|QUOTE_SIGNING_SECRET/);
  });

  it('the rates route signs the FILTERED choices, not the raw quote', () => {
    // Signing the raw list would honour a service the store chose not to sell
    // (`shipServices.ts`) or a carrier the allow-list excluded because its
    // labels cannot be bought on this account — the original UPS incident,
    // reintroduced through a signature that makes it authoritative.
    const route = noComments(read('../app/api/shipping-rates/route.ts'));
    expect(route).toMatch(/const choices = bestRateChoices\(rates, 4\)/);
    expect(route).toMatch(/signQuote\(\s*choices,/);
    expect(route).toMatch(/quoteToken/);
  });

  it('🔴 the rates route fingerprints the address AS POSTED', () => {
    // `shipment.to` renames `street` to `street1`, so fingerprinting it would
    // hash an empty street at the issuing end and the real one at checkout —
    // every token refused, for a reason nothing on any screen could show.
    const route = noComments(read('../app/api/shipping-rates/route.ts'));
    const call = route.slice(route.indexOf('signQuote('));
    expect(call.slice(0, call.indexOf(')'))).not.toMatch(/shipment\.to/);
    expect(call.slice(0, call.indexOf(')'))).toMatch(/street: addr\.street/);
  });

  it('🔴 the cart clears the token everywhere it clears the rates', () => {
    // A token left behind after the rates were cleared describes an address the
    // customer has since changed. The server would refuse it and re-quote, so
    // the fix would switch itself off with nothing failing — which is exactly
    // the kind of silence this whole area exists to end.
    const cart = noComments(read('../app/cart/page.tsx'));
    const rates = (cart.match(/setLiveRates\(/g) || []).length;
    const token = (cart.match(/setQuoteToken\(/g) || []).length;
    expect(rates).toBeGreaterThanOrEqual(4);
    expect(token).toBe(rates);
  });

  it('the cart posts the token with the order, and only with a chosen rate', () => {
    const cart = noComments(read('../app/cart/page.tsx'));
    expect(cart).toMatch(/quote_token: selectedRate \? quoteToken \|\| undefined : undefined/);
  });

  it('the schema lets it through, and priceOrder passes it on', () => {
    // Three files have to agree or the token is posted into a void: the schema
    // strips an unknown key, checkout forwards it, validateShipping reads it.
    expect(noComments(read('./schemas.ts'))).toMatch(/quote_token: z\.string\(\)/);
    const call = read('./checkout.ts').slice(read('./checkout.ts').indexOf('await validateShipping('));
    expect(call.slice(0, call.indexOf('\n  );'))).toMatch(/quoteToken:/);
  });

  it('🔴 a verified token is checked BEFORE the carriers are considered at all', () => {
    // The point of the whole change. If verification sat after the provider and
    // address gates it would still work, but a store with its keys unset would
    // refuse a perfectly good signed quote and charge $25 — which is the exact
    // failure `shipping.noproviders` was added to catch.
    const lib = noComments(read('./shipping.ts'));
    const fn = lib.slice(lib.indexOf('export async function validateShipping'));
    expect(fn.indexOf('verifyQuote(')).toBeGreaterThan(-1);
    expect(fn.indexOf('verifyQuote(')).toBeLessThan(fn.indexOf('providersEnabled()'));
    expect(fn.indexOf('verifyQuote(')).toBeLessThan(fn.indexOf('await withTimeout(getRates'));
  });

  it('🔴 a rejected token falls THROUGH, it never returns the flat rate', () => {
    // The one way this change could make things worse. Between the verify and
    // the re-quote there must be no exit at all.
    const lib = noComments(read('./shipping.ts'));
    const fn = lib.slice(lib.indexOf('export async function validateShipping'));
    const between = fn.slice(fn.indexOf('verifyQuote('), fn.indexOf('providersEnabled()'));
    expect(between).not.toMatch(/return fallback/);
    expect(between).not.toMatch(/FLAT_RATE_FALLBACK/);
  });

  it('⚠️ the ordinary "no token" states are not reported', () => {
    // `absent` is an older cart or a deployment with no key, and a row for it
    // would sit permanently at the top of a screen headed "failures the store
    // recovered from" — the trap the ClickShip label row already taught. What
    // earns a row is a token that WAS issued and did not hold.
    const lib = noComments(read('./shipping.ts'));
    const fn = lib.slice(lib.indexOf('export async function validateShipping'));
    expect(fn).toMatch(/reason !== 'absent' && verdict\.reason !== 'no-key'/);
    expect(fn).toMatch(/reportError\('shipping\.quote\.token'/);
    // The reason is in the MESSAGE, so `record_error` gives each one its own
    // row and its own count — "the address was edited after quoting" and "the
    // signature did not verify" must not share a number.
    const call = fn.slice(fn.indexOf("reportError('shipping.quote.token'"));
    expect(call.slice(0, call.indexOf('detail:'))).toMatch(/\$\{verdict\.reason\}/);
  });
});
