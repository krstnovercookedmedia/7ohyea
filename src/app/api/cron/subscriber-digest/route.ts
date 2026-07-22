import { NextRequest, NextResponse } from 'next/server';
import { sendSubscriberDigest } from '@/lib/subscriberDigest';

// Daily cron: emails the team new signups every Monday (weekly) and on the 1st
// (monthly). Auth via CRON_SECRET. Manual: ?period=week|month&key=<secret>
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization');
  const key = req.nextUrl.searchParams.get('key');
  if (secret && auth !== `Bearer ${secret}` && key !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const now = new Date();
  const forced = req.nextUrl.searchParams.get('period');
  const jobs: ('week' | 'month')[] = [];
  if (forced === 'week' || forced === 'month') jobs.push(forced);
  else { if (now.getUTCDay() === 1) jobs.push('week'); if (now.getUTCDate() === 1) jobs.push('month'); }
  if (!jobs.length) return NextResponse.json({ ok: true, skipped: 'not a scheduled day' });

  const sent = [];
  for (const p of jobs) { const r = await sendSubscriberDigest(p); sent.push({ period: p, new: r.count }); }
  return NextResponse.json({ ok: true, sent });
}
