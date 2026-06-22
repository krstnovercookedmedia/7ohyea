import { NextRequest, NextResponse } from 'next/server';
import { isAdminKey } from '@/lib/admin-auth';

export async function POST(req: NextRequest) {
  const { token } = await req.json().catch(() => ({}));
  if (!token || !isAdminKey(token)) {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
  }
  return NextResponse.json({ ok: true });
}
