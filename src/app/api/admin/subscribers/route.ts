import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { sendSubscriberDigest } from '@/lib/subscriberDigest';

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'subscribers')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  const { data } = await sb.from('subscribers').select('email, subscribed_at').order('subscribed_at', { ascending: false }).limit(5000);
  const rows = data || [];
  const now = Date.now();
  const week = rows.filter(r => now - +new Date(r.subscribed_at) <= 7 * 864e5).length;
  const month = rows.filter(r => now - +new Date(r.subscribed_at) <= 30 * 864e5).length;
  return NextResponse.json({ subscribers: rows, total: rows.length, week, month });
}

export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'subscribers')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { period } = await req.json();
  if (period !== 'week' && period !== 'month') return NextResponse.json({ error: 'Invalid period' }, { status: 400 });
  const res = await sendSubscriberDigest(period);
  if (!res.sent) return NextResponse.json({ error: 'No recipient email configured (set ADMIN_EMAIL).' }, { status: 400 });
  return NextResponse.json({ ok: true, count: res.count });
}
