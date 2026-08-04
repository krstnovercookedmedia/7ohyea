import { parseBody, subscribeSchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.subscribe);
  if (limited) return limited;

  const parsed = await parseBody(req, subscribeSchema);
  if (!parsed.ok) return parsed.response;
  const email = parsed.data.email;   // schema already trims and lowercases
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Valid email required' }, { status: 400 });
  }
  try {
    const sb = createServiceClient();
    await sb.from('subscribers').upsert({ email, subscribed_at: new Date().toISOString() }, { onConflict: 'email' });
  } catch {}
  return NextResponse.json({ ok: true });
}
