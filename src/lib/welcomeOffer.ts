import { randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeEmail } from './coupons';
import { reportError } from './report';
import {
  WELCOME_CODE_PREFIX, WELCOME_OFFER_DAYS, WELCOME_OFFER_PERCENT, isWelcomeCode,
} from './welcomeOfferCopy';

/**
 * The popup's first-order code — the SERVER half. See `welcomeOfferCopy.ts`
 * for the numbers and `2026_10_welcome_offers.sql` for the pairing table.
 *
 * Three rules, each enforced where it cannot be skipped:
 *   1. ONE CODE PER INBOX — `welcome_offers.norm_email` is the primary key, and
 *      the code is EMAILED, never shown, so typing somebody else's address
 *      sends them a code rather than giving you one.
 *   2. SINGLE USE — the discount row is `max_uses: 1`, which the existing
 *      checkout path already enforces (`validateDiscount` + the increment).
 *   3. FIRST ORDER, BY THE ADDRESS IT WAS SENT TO — checked in `priceOrder`
 *      through `welcomeCodeRefusal`, because only the order knows its email.
 *
 * Server-only: `node:crypto`, and it reads the database.
 */

// No 0/O/1/I/L — this is read off an email and typed into a phone.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function mintWelcomeCode(): string {
  const bytes = randomBytes(8);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `${WELCOME_CODE_PREFIX}${out}`;
}

/** Escape the LIKE wildcards. `_` is common in real addresses (john_doe@…) and
 *  would otherwise match any character, so "prior orders" would count other
 *  people's. */
function likeLiteral(s: string): string {
  return s.replace(/[\\%_]/g, c => `\\${c}`);
}

/**
 * Has this address ordered before? A head-only count, case-insensitive.
 * Cancelled orders do not count — an order that never happened is not a first
 * order used up. Returns `null` when the database could not be asked, which is
 * NOT the same as "no".
 */
export async function hasPriorOrders(sb: SupabaseClient, email: string): Promise<boolean | null> {
  const { count, error } = await sb
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .ilike('email', likeLiteral(email.trim()))
    .neq('fulfillment_status', 'cancelled');
  if (error) return null;
  return (count ?? 0) > 0;
}

/**
 * Checkout's guard. Returns a refusal message, or null to let the code stand.
 *
 * ⚠️ It FAILS OPEN on a lookup error or a code with no pairing row. A
 * `WELCOME-…` code typed into /admin → Promotions by hand has no row and is
 * the owner's own decision; and a database blip refusing a code the customer
 * was sent would cost a sale over a 10% coupon that is single-use anyway.
 * What it refuses is the two cases that are clearly wrong: a code sent to a
 * different address, and a returning customer.
 *
 * ⚠️ It REFUSES the order rather than quietly dropping the discount. The cart
 * already showed the saving, so charging more than the screen said would be
 * the bait-and-switch every other part of checkout is built to avoid; a clear
 * message lets the customer remove the code and carry on.
 */
export async function welcomeCodeRefusal(
  sb: SupabaseClient,
  code: string | undefined,
  orderEmail: string | undefined,
): Promise<string | null> {
  if (!isWelcomeCode(code)) return null;
  const clean = String(code).trim().toUpperCase();
  const { data, error } = await sb
    .from('welcome_offers').select('norm_email').eq('code', clean).maybeSingle();
  if (error) {
    void reportError('welcome.offer.lookup', error.message, { alert: false });
    return null;
  }
  if (!data) return null;
  const email = String(orderEmail || '').trim();
  if (!email || normalizeEmail(email) !== data.norm_email) {
    return 'That first-order code was sent to a different email address. Use the address it was sent to, or remove the code.';
  }
  if (await hasPriorOrders(sb, email) === true) {
    return 'That code is for a first order only, and this address has ordered with us before. Please remove the code to continue.';
  }
  return null;
}

/** When a freshly minted code expires. */
export function welcomeExpiry(now = Date.now()): Date {
  return new Date(now + WELCOME_OFFER_DAYS * 24 * 60 * 60 * 1000);
}

/** The discount row for a new code — exactly what the existing checkout reads. */
export function welcomeDiscountRow(code: string, now = Date.now()) {
  return {
    code,
    type: 'percent',
    value: WELCOME_OFFER_PERCENT,
    active: true,
    max_uses: 1,
    uses_count: 0,
    per_account_limit: 1,
    // A guest checkout must be able to use it — the popup's audience is mostly
    // people without an account, and `login_required` defaults to TRUE.
    login_required: false,
    expires_at: welcomeExpiry(now).toISOString(),
  };
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export const WELCOME_OFFER_SUBJECT = `Your ${WELCOME_OFFER_PERCENT}% off first-order code`;

/** The email body (pass through `emailWrapper()`). */
export function welcomeOfferEmailHtml(code: string, expires: Date, shopUrl: string, unsubUrl: string): string {
  const until = expires.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Vancouver' });
  return `
      <h1 style="margin:0 0 14px;font-size:21px;font-weight:700;color:#111827">Here's your ${WELCOME_OFFER_PERCENT}% off</h1>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151">
        Thanks for joining the 7OHYEA list. Enter this code at checkout for ${WELCOME_OFFER_PERCENT}% off your first order:
      </p>
      <p style="margin:0 0 18px;text-align:center">
        <span style="display:inline-block;font-family:'SFMono-Regular',Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:2px;color:#111827;border:2px dashed #df413f;border-radius:8px;padding:12px 22px">${esc(code)}</span>
      </p>
      <p style="margin:0 0 20px;font-size:13.5px;line-height:1.6;color:#6b7280">
        One use, for a first order placed with this email address. Valid until ${esc(until)}.
      </p>
      <p style="margin:0 0 20px">
        <a href="${esc(shopUrl)}" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:8px">Shop now &rarr;</a>
      </p>
      <p style="margin:0;padding-top:18px;border-top:1px solid #e5e7eb;font-size:11.5px;color:#9ca3af;line-height:1.5">
        You're receiving this because you joined our list at 7ohyea.ca. After this you'll hear from us only with deals and restock news.
        <a href="${esc(unsubUrl)}" style="color:#9ca3af;text-decoration:underline">Unsubscribe</a>. For laboratory and research use only.
      </p>`;
}
