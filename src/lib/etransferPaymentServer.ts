import type { SupabaseClient } from '@supabase/supabase-js';
import { reportError } from './report';
import {
  ETRANSFER_KEYS,
  ETRANSFER_DEFAULTS,
  etransferPaymentFrom,
  type EtransferPayment,
} from './etransferPayment';

// Server-side read of the e-Transfer payment settings.
//
// 🔴 **Kept OUT of `etransferPayment.ts`, which must stay import-free** — three
// client components read that module, so anything it imports ships to every
// visitor. Same split and same reason as `uploadKey.ts` vs `upload.ts` and
// `shippingRates.ts` vs `shipping.ts`.
//
// 🔑 **The ORDER EMAIL reads this directly, so it is never stale.** That matters
// more than it looks: the email is the copy a customer still has days later when
// they finally sit down to pay, and it is the one surface with no fallback path
// to go wrong — it is rendered on the server at send time from whatever is
// stored right then.

/**
 * The live values, or the compiled-in defaults if the row set cannot be read.
 *
 * ⚠️ **Defaults on failure, not a refusal**, and the trade is deliberate: there
 * is no safe "unavailable" answer here. An order confirmation that omits the
 * security question tells the customer to send money with no password, which is
 * exactly the unclaimable transfer this feature exists to prevent — so a
 * possibly-stale value beats no value. The failure is reported instead of being
 * swallowed, which is what `getLoyaltyConfig` does with the same shape.
 */
export async function getEtransferPayment(sb: SupabaseClient): Promise<EtransferPayment> {
  try {
    const { data, error } = await sb
      .from('site_content')
      .select('key,value')
      .in('key', [ETRANSFER_KEYS.autodeposit, ETRANSFER_KEYS.question, ETRANSFER_KEYS.answer]);

    // A postgrest error arrives as a VALUE, not a throw. Without this the rows
    // just look missing and every field silently falls back — the shape this
    // repo has got wrong in /api/contact, /api/subscribe and sendEmail.
    if (error) {
      void reportError('payment.etransfer.read', error.message);
      return ETRANSFER_DEFAULTS;
    }

    const map: Record<string, string> = {};
    for (const row of data || []) map[row.key] = row.value;
    return etransferPaymentFrom(map);
  } catch (err) {
    void reportError('payment.etransfer.read', err);
    return ETRANSFER_DEFAULTS;
  }
}
