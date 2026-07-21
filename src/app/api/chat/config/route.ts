import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

// Public: tells the widget whether to show "Online" or "Away" (set honestly
// by the admin) and the expectation line. No auth — no sensitive data.
export async function GET() {
  try {
    const sb = createServiceClient();
    const { data } = await sb.from('site_content')
      .select('key, value').in('key', ['chat_online', 'chat_expectation']);
    const map: Record<string, string> = Object.fromEntries((data || []).map(r => [r.key, r.value]));
    return NextResponse.json({
      online: map['chat_online'] === '1',
      expectation: map['chat_expectation'] || 'We typically reply within a few hours.',
    });
  } catch {
    return NextResponse.json({ online: false, expectation: 'We typically reply within a few hours.' });
  }
}
