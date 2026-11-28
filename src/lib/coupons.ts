import { cleanProductIds, eligibleSubtotal, couponSavings, type ScopedLine } from './couponScope';

// Normalize an email so address tricks (dots and +tags on Gmail, plus-tags
// elsewhere) can't be used to dodge one-per-account coupon limits.
export function normalizeEmail(email: string): string {
  const e = (email || '').trim().toLowerCase();
  const at = e.indexOf('@');
  if (at < 0) return e;
  let local = e.slice(0, at);
  const domain = e.slice(at + 1);
  local = local.split('+')[0];
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return local.replace(/\./g, '') + '@gmail.com';
  }
  return local + '@' + domain;
}

// Server-side discount validation shared by every place a code can be
// applied (the cart's live-check endpoint, and both checkout paths). A
// client can send whatever "savings" number it wants — this is what makes
// sure the checkout never trusts that number, always the DB's own math.
export async function validateDiscount(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sb: any,
  code: string | undefined,
  subtotal: number,
  token?: string,
  /**
   * The priced lines of the order.
   *
   * 🔴 Required for a code restricted to particular products — without them
   * nothing can be shown to qualify and the code is refused rather than applied
   * to the whole order. That is the fix for `MOJITO15` coming off a $139 order
   * of Fruit Punch. An unscoped code ignores this entirely, so every existing
   * caller and every existing code behaves exactly as before.
   */
  lines?: ScopedLine[],
): Promise<{
  valid: boolean; error?: string; id?: string; code?: string; type?: string;
  value?: number; savings: number;
  /** Which products it was allowed to touch — empty means the whole order. */
  productIds?: string[];
  /** The part of the subtotal it actually applied to. */
  eligible?: number;
  /** Uses allowed per person — and, at checkout, per shipping address (couponAddress.ts).
   *  Undefined for a reusable code ("One-time use per account" unticked). */
  perAccountLimit?: number;
}> {
  if (!code) return { valid: false, savings: 0 };

  const { data, error } = await sb
    .from('discount_codes')
    .select('*')
    .eq('code', String(code).toUpperCase().trim())
    .single();

  if (error || !data) return { valid: false, error: "That code doesn't look right.", savings: 0 };
  if (!data.active) return { valid: false, error: "That code isn't active anymore.", savings: 0 };

  // Scheduled but not started yet. Codes are created ahead of a sale — the
  // whole point of a start date is that the row can exist, and be `active`,
  // before it works. Without this check `starts_at` would be decoration: the
  // admin would see "Scheduled" while the code already discounted orders.
  //
  // A null start means "live now", the same way a null expiry means "never
  // ends", so every code created before this column existed keeps working.
  if (data.starts_at && new Date(data.starts_at) > new Date()) {
    return { valid: false, error: "That code isn't active yet.", savings: 0 };
  }

  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    return { valid: false, error: 'That code has expired.', savings: 0 };
  }
  if (data.max_uses !== null && data.uses_count >= data.max_uses) {
    return { valid: false, error: 'That code has been used up.', savings: 0 };
  }
  if (data.min_order && subtotal < Number(data.min_order)) {
    return { valid: false, error: `Add a little more. This code works on orders over $${Number(data.min_order).toFixed(2)}.`, savings: 0 };
  }

  const loginRequired = data.login_required !== false;
  let userId: string | null = null;
  let userEmail = '';
  if (token) {
    const { data: u } = await sb.auth.getUser(token);
    if (u?.user) { userId = u.user.id; userEmail = u.user.email || ''; }
  }
  if (loginRequired && !userId) {
    return { valid: false, error: 'Please sign in to use this code.', savings: 0 };
  }
  if (userId || userEmail) {
    const norm = normalizeEmail(userEmail);
    const { data: reds } = await sb.from('coupon_redemptions').select('user_id, norm_email').eq('code', data.code);
    const used = (reds || []).filter((r: { user_id: string | null; norm_email: string | null }) =>
      (userId && r.user_id === userId) || (norm && r.norm_email === norm)).length;
    const limit = data.per_account_limit ?? 1;
    if (used >= limit) return { valid: false, error: "You've already used this code.", savings: 0 };
  }

  // 🔴 The saving is computed on the part of the order this code is ALLOWED to
  // discount, which for an unscoped code is the whole subtotal — unchanged —
  // and for a scoped one is only its own products' lines.
  const productIds = cleanProductIds(data.product_ids);
  const eligible = eligibleSubtotal(lines, productIds, subtotal, data.exclude_sale === true);
  if (data.exclude_sale === true && eligible <= 0) {
    // Distinct from the scope refusal below: the customer's cart DOES hold the
    // right products, they are simply already reduced. "None of them are in
    // your cart" would be plainly false and send them looking for the wrong
    // thing.
    return { valid: false, error: 'That code cannot be combined with items already on sale.', savings: 0 };
  }
  if (productIds.length && eligible <= 0) {
    // Named as a scope problem, not as a bad code: the customer typed it
    // correctly and it is real, it just does not cover what is in their cart.
    // "That code doesn't look right" would send them hunting for a typo.
    return { valid: false, error: 'That code only applies to certain products, and none of them are in your cart.', savings: 0 };
  }

  const savings = couponSavings(data.type, data.value, eligible, data.max_discount);

  return {
    valid: true, id: data.id, code: data.code, type: data.type, value: data.value,
    savings, productIds, eligible,
    // Only for a code ticked "One-time use per account" in /admin
    // (login_required). An unticked code is saved with per_account_limit NULL
    // and is meant to be REUSABLE, so it reports no limit and the per-address
    // check (couponAddress.ts) leaves it alone.
    perAccountLimit: data.login_required !== false ? (Number(data.per_account_limit ?? 1) || 1) : undefined,
  };
}
