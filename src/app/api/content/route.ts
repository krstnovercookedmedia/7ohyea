import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

// force-dynamic: Supabase's own client isn't tracked by Next's fetch cache,
// so `revalidate` alone doesn't reliably invalidate this — same issue found
// and confirmed live on /api/products.
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sb = createServiceClient();
    const { data } = await sb.from('site_content').select('key,value');
    const content: Record<string, string> = {};
    for (const row of data || []) content[row.key] = row.value;
    return NextResponse.json({ content });
  } catch {
    return NextResponse.json({ content: {} });
  }
}
