import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { SALE_BANNER_SETTING_KEY, saleBannerEnabledFrom } from '@/lib/saleBanner';

// Public: whether the Black Friday banner is switched on in /admin. Discloses
// nothing. Cached for a minute — a switch-off reaches visitors within ~1 min.
// A failed read answers `enabled: true` (the code default) with no cache, so a
// database blip never hides the banner on the owner's behalf.
export const revalidate = 60;

export async function GET() {
  try {
    const sb = createServiceClient();
    const { data, error } = await sb.from('site_content').select('value').eq('key', SALE_BANNER_SETTING_KEY).maybeSingle();
    if (error) throw error;
    return NextResponse.json(
      { enabled: saleBannerEnabledFrom(data?.value) },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=60' } },
    );
  } catch {
    return NextResponse.json({ enabled: true }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
