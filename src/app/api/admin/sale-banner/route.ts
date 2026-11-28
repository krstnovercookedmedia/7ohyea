import { NextRequest, NextResponse } from 'next/server';
import { requirePerm } from '@/lib/admin-auth';
import { createServiceClient } from '@/lib/supabase';
import { SALE_BANNER_SETTING_KEY, saleBannerEnabledFrom, saleBannerValue } from '@/lib/saleBanner';

// /admin → Promotions → the Black Friday banner's on/off switch. Writes the ONE
// site_content key SALE_BANNER_SETTING_KEY and nothing else (site_content must
// never get a generic editor — see loyaltyEditor.test.ts).
// GET answers `enabled: null` when the row cannot be read, so the panel offers
// no toggle rather than a guessed state the owner then saves.

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'promotions')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('site_content').select('value').eq('key', SALE_BANNER_SETTING_KEY).maybeSingle();
  return NextResponse.json({ enabled: error ? null : saleBannerEnabledFrom(data?.value) });
}

export async function PATCH(req: NextRequest) {
  if (!requirePerm(req, 'promotions')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { enabled } = await req.json().catch(() => ({}));
  if (typeof enabled !== 'boolean') return NextResponse.json({ error: 'enabled must be true or false' }, { status: 400 });
  const sb = createServiceClient();
  const { error } = await sb.from('site_content').upsert(
    { key: SALE_BANNER_SETTING_KEY, value: saleBannerValue(enabled), updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  );
  if (error) return NextResponse.json({ error: 'Could not save the setting' }, { status: 500 });
  return NextResponse.json({ ok: true, enabled });
}
