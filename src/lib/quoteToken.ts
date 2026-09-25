import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * A signed carrier quote — the fix for the CLASS that caused three of the four
 * flat-$25 bugs, rather than a fourth fix for a fourth symptom.
 *
 * 🔴 **The cart and the order were two SEPARATE calls to the carriers, seconds
 * apart, and every one of those bugs was the two disagreeing.** The customer
 * was shown a rate, picked it, and `validateShipping` then asked the carriers
 * again to check the claim:
 *
 *   1. the order's re-quote had a shorter clock than ClickShip's poll budget,
 *      so it timed out while ClickShip was working normally (2026-09-17);
 *   2. Freightcom rates incrementally, and a partial list read as a finished
 *      one, so a carrier was silently missing from one of the two (09-20);
 *   3. the match was exact to the cent, so a $1.54 carrier re-price matched
 *      nothing (09-22).
 *
 * All three are fixed. All three existed **only because the answer was fetched
 * twice.** A signature does not fix them; it deletes the second call, which is
 * the only thing that can stop a fifth one of the same shape.
 *
 * 🔑 **What the token is.** `/api/shipping-rates` already computed the rates,
 * the address and the parcel. It signs that tuple with a server-side key and
 * hands the customer an opaque string. The order posts it back, and
 * `validateShipping` checks the signature instead of asking a carrier. A
 * verified token says: *this server offered exactly these prices, for exactly
 * this address and this parcel, at this time.*
 *
 * 🔴 **It is strictly STRONGER than what it replaces, not a relaxation.** The
 * re-quote path accepts any claim within $3 of a rate the carriers happen to
 * return now (`SHIPPING_DRIFT_TOLERANCE`, itself the fix for bug 3). A
 * signature accepts only a rate this server actually issued. A forged, edited,
 * replayed-onto-another-address or expired token buys nothing at all — it falls
 * through to exactly today's behaviour, which is the second design rule here:
 *
 * ⚠️ **NOTHING here may fail open to the flat rate.** Every rejection falls
 * through to the re-quote. A bug in this file must cost a carrier call, never a
 * customer's $25 — the whole point is to stop charging that by accident.
 *
 * ⚠️ **Server-only.** It imports `node:crypto`, and the key must never reach a
 * browser. The cart holds the token as an opaque string and posts it back; it
 * does not import this module. Same rule as `upload.ts` vs `uploadKey.ts`, with
 * a much worse failure if it is broken. Pinned by a test.
 */

/** What the customer can pick — the shape `bestRateChoices()` returns. */
export interface SignableRate {
  carrier: string;
  service: string;
  amount: number;
}

/**
 * How long a signed quote is honoured.
 *
 * 🔑 **This bounds REPLAY, not freshness, and the difference decides the
 * number.** The store already commits to the price the customer was shown —
 * see `shipping.drift`, where a carrier's newer figure is deliberately *not*
 * charged — and the cart goes on displaying its quote until the address
 * changes. So a token that outlives the carrier's pricing is not a new problem:
 * it is the policy already in force, written down.
 *
 * What it does bound is how long a captured token can be re-presented. That is
 * nearly harmless on its own — a replay can only buy a price this server
 * already offered for that exact address and parcel — so an hour is generous
 * without being unbounded, and expiry costs nothing but a re-quote.
 */
export const QUOTE_TTL_MS = 60 * 60 * 1000;

/** Why a token was not honoured. Each falls through to the re-quote. */
export type QuoteRejection =
  | 'absent'
  | 'no-key'
  | 'malformed'
  | 'bad-signature'
  | 'expired'
  | 'address'
  | 'parcel'
  | 'no-match';

export type QuoteVerdict =
  | { ok: true; amount: number; label: string; issuedAt: number }
  | { ok: false; reason: QuoteRejection };

interface QuotePayload {
  v: 1;
  /** Issued at, ms. */
  t: number;
  /** Address fingerprint. */
  a: string;
  /** Parcel weight in kg, as the carrier was told it. */
  w: number;
  /** ["Canada Post · Xpresspost", 18.85] per offered rate. */
  r: [string, number][];
}

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/**
 * The HMAC key.
 *
 * 🔴 **It falls back to a key DERIVED from the service-role key, so the feature
 * works with no configuration at all.** This project applies its own migrations
 * and sets its own environment variables by hand, and its own standing lesson
 * is that a feature which stays inert until somebody remembers a setup step
 * gets reported as broken rather than as unconfigured (`subscribers.source`,
 * and `CRON_SECRET` sitting unset in Production for weeks). A shipping fix that
 * silently does nothing until an env var is added is the same trap on the one
 * path that has already cost four rounds of diagnosis.
 *
 * 🔑 The derivation is an HKDF extract: one HMAC with a fixed, purpose-naming
 * salt. HMAC-SHA256 never reveals its key, and a derived subkey never reveals
 * its parent — so a quote token leaks nothing about the credential underneath
 * it, and a signing key for shipping quotes cannot be used as anything else.
 *
 * ⚠️ **Deliberately NOT `ADMIN_PASSWORD`**, which doubles as the signing key
 * for every admin session token: rotating it already logs every admin out, and
 * coupling checkout to that blast radius would make a routine credential change
 * a shipping change too. Rotating the service key, or setting
 * `QUOTE_SIGNING_SECRET`, invalidates in-flight quotes — which costs a re-quote
 * and nothing else.
 *
 * ⚠️ Computed per call, not cached at module scope: the environment is read at
 * request time on this platform, and a cached key cannot be changed without a
 * cold start (and cannot be tested at all).
 */
function signingKey(): Buffer | null {
  const explicit = String(process.env.QUOTE_SIGNING_SECRET || '').trim();
  const material = explicit || String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!material) return null;
  return createHmac('sha256', 'shipping-quote.v1').update(material).digest();
}

/**
 * The address fields that decide a carrier's price, normalised so the quote and
 * the order agree about them.
 *
 * ⚠️ They are typed once and sent twice, by two different code paths: the cart's
 * quoting effect posts trimmed values, and the order posts the raw form fields.
 * So `V9R1A1`, `v9r 1a1` and ` V9R 1A1 ` are one address here, or a stray space
 * would quietly cost every order its token.
 *
 * 🔴 **The unit line is deliberately absent.** `/api/shipping-rates` does not
 * put it in the shipment it quotes, while `validateShipping` does — so binding
 * on it would reject a token for every customer who lives in an apartment,
 * silently, and the only symptom would be that the fix stopped working for
 * them. Bind on what BOTH ends actually quote. The phone is absent for the same
 * reason, and neither changes a rate.
 */
export function addressFingerprint(a: {
  street?: string; city?: string; province?: string; postal?: string;
} | null | undefined): string {
  const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  return [
    norm(a?.street),
    norm(a?.city),
    norm(a?.province),
    // Separators are not part of a postal code's identity: the form stores
    // "V9R 1A1" and a carrier request strips the space.
    norm(a?.postal).replace(/[^a-z0-9]/g, ''),
  ].join('|');
}

/**
 * Sign the rates this server is about to offer.
 *
 * Returns null when there is no key — the caller then issues no token and the
 * order re-quotes, exactly as it did before this existed.
 */
export function signQuote(
  rates: SignableRate[],
  address: { street?: string; city?: string; province?: string; postal?: string },
  parcelWeightKg: number,
  now = Date.now(),
): string | null {
  const key = signingKey();
  if (!key || !rates.length) return null;
  const payload: QuotePayload = {
    v: 1,
    t: now,
    a: addressFingerprint(address),
    w: parcelWeightKg,
    // 🔑 Every offered rate, not the one the cart pre-selects. The cart selects
    // `rates[0]` and the customer is free to switch to any of the four, so
    // signing one would reject three legitimate choices — and a token that only
    // works if you accept the default is a token that mostly does not work.
    r: rates.map(r => [`${r.carrier} · ${r.service}`, r.amount]),
  };
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  return `q1.${body}.${b64url(createHmac('sha256', key).update(body).digest())}`;
}

/**
 * Check a token against the order actually being placed.
 *
 * Every argument but the token comes from the ORDER, never from the token: the
 * token says what was offered, and these say what is being bought. The check is
 * that they describe the same thing.
 */
export function verifyQuote(
  token: string | undefined,
  address: { street?: string; city?: string; province?: string; postal?: string },
  parcelWeightKg: number,
  claimedAmount: number,
  claimedLabel: string | undefined,
  now = Date.now(),
): QuoteVerdict {
  if (!token) return { ok: false, reason: 'absent' };
  const key = signingKey();
  if (!key) return { ok: false, reason: 'no-key' };

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'q1' || !parts[1] || !parts[2]) {
    return { ok: false, reason: 'malformed' };
  }
  const expected = createHmac('sha256', key).update(parts[1]).digest();
  const given = unb64url(parts[2]);
  // ⚠️ `timingSafeEqual` THROWS on a length mismatch rather than returning
  // false, so the lengths are compared first. Without this a token with a
  // truncated signature is an exception inside checkout instead of a rejection.
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: 'bad-signature' };
  }

  let payload: QuotePayload;
  try {
    payload = JSON.parse(unb64url(parts[1]).toString('utf8')) as QuotePayload;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  // Signed, so this can only be our own payload — but a version we no longer
  // understand must be refused rather than read optimistically.
  if (payload?.v !== 1 || !Array.isArray(payload.r) || !Number.isFinite(payload.t)) {
    return { ok: false, reason: 'malformed' };
  }
  // `now - t` and not `t < cutoff`, so a token stamped in the future (a clock
  // skew, or one minted by hand) is treated as expired rather than as valid for
  // ever.
  if (!(now - payload.t >= 0) || now - payload.t > QUOTE_TTL_MS) {
    return { ok: false, reason: 'expired' };
  }
  // 🔴 The binding. Without these two a token issued for a Vancouver address
  // would price a parcel to Nunavut, and one issued for a single tablet would
  // price a 5 kg box — which is exactly the abuse a signature exists to prevent,
  // and it would look like the feature working.
  if (payload.a !== addressFingerprint(address)) return { ok: false, reason: 'address' };
  if (!(Math.abs(Number(payload.w) - parcelWeightKg) < 0.0005)) return { ok: false, reason: 'parcel' };

  // 🔴 BOTH halves must match, and the label is the half that matters. Price
  // alone cannot tell Canada Post Expedited from Regular when both quote
  // $18.85, so matching on it would record the wrong service and the wrong
  // delivery estimate on the order — the same rule, for the same reason, as the
  // re-quote path's tie-break.
  //
  // ⚠️ A claim with NO label therefore matches nothing and falls through, which
  // is the wanted answer and needs no guard of its own: `undefined === label`
  // is false for every signed rate. An explicit `if (!claimedLabel)` above this
  // reads like a check and can never fire — the shape this codebase already
  // records as worse than nothing.
  const hit = payload.r.find(
    ([label, amount]) => label === claimedLabel && Math.abs(Number(amount) - claimedAmount) < 0.01,
  );
  if (!hit) return { ok: false, reason: 'no-match' };

  // ⚠️ The amount comes from the PAYLOAD, not from the claim. They agree to
  // within a cent by the test above, and taking the signed figure means the
  // order records a number this server issued rather than one a browser sent.
  return { ok: true, amount: Number(hit[1]), label: hit[0], issuedAt: payload.t };
}
