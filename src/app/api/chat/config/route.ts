import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { parseFaqs, DEFAULT_FAQS } from '@/lib/chatDefaults';

// Public: tells the widget whether to show "Online" or "Away" (set honestly
// by the admin), the expectation line, and the FAQ quick-answers. No auth —
// no sensitive data.
export async function GET() {
  try {
    const sb = createServiceClient();
    const { data } = await sb.from('site_content')
      .select('key, value').in('key', ['chat_online', 'chat_expectation', 'chat_faqs']);
    const map: Record<string, string> = Object.fromEntries((data || []).map(r => [r.key, r.value]));
    return NextResponse.json({
      online: map['chat_online'] === '1',
      expectation: map['chat_expectation'] || 'We typically reply within a few hours.',
      faqs: parseFaqs(map['chat_faqs']),
    });
  } catch {
    return NextResponse.json({ online: false, expectation: 'We typically reply within a few hours.', faqs: DEFAULT_FAQS });
  }
}
