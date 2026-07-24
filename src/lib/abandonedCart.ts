import { createServiceClient } from './supabase';
import { normalizeEmail } from './coupons';

/**
 * Mark a customer's saved (abandoned) checkout as converted so the recovery
 * cron never emails someone who has already ordered. Best-effort: never throws,
 * so it can't block order creation.
 */
export async function markCartConverted(email?: string | null) {
  if (!email || typeof email !== 'string') return;
  try {
    const sb = createServiceClient();
    await sb
      .from('abandoned_carts')
      .update({ converted_at: new Date().toISOString() })
      .eq('norm_email', normalizeEmail(email))
      .is('converted_at', null);
  } catch {
    /* ignore — abandoned-cart tracking is non-critical */
  }
}
