import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized, reportMissingCronSecret } from '@/lib/cron';
import { sendSubscriberDigest } from '@/lib/subscriberDigest';

// Daily cron: emails the team new signups every Monday (weekly) and on the 1st
// (monthly). Auth via CRON_SECRET. Manual: ?period=week|month&key=<secret>
export async function GET(req: NextRequest) {
  // Fails CLOSED: a missing CRON_SECRET denies. The old `if (secret && ...)`
  // shape skipped the check entirely when the variable was unset, so anyone with
  // the URL could trigger a digest send with the subscriber CSV attached.
  if (!cronAuthorized(req, { requireSecret: true })) {
    await reportMissingCronSecret('cron.subscriber-digest');
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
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
