import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { createServiceClient } from '@/lib/supabase';
import { issueToken, verifyPassword, ALL_SECTIONS } from '@/lib/admin-auth';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

interface Bucket { count: number; firstAt: number; lockedUntil?: number }
const buckets = new Map<string, Bucket>();

function getIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim()
    ?? req.headers.get('x-real-ip')
    ?? 'unknown';
}

function checkRateLimit(ip: string): { blocked: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const bucket = buckets.get(ip);

  if (bucket?.lockedUntil && now < bucket.lockedUntil) {
    return { blocked: true, retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000) };
  }

  if (!bucket || now - bucket.firstAt > WINDOW_MS) {
    buckets.set(ip, { count: 1, firstAt: now });
    return { blocked: false };
  }

  bucket.count += 1;
  if (bucket.count > MAX_ATTEMPTS) {
    bucket.lockedUntil = now + LOCKOUT_MS;
    return { blocked: true, retryAfterSec: Math.ceil(LOCKOUT_MS / 1000) };
  }

  return { blocked: false };
}

function safeEqual(a: string, b: string): boolean {
  try {
    const ab = Buffer.from(a);
    const bb = Buffer.from(b);
    if (ab.length !== bb.length) {
      // still run a comparison to avoid timing leak on length
      timingSafeEqual(ab, ab);
      return false;
    }
    return timingSafeEqual(ab, bb);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const ip = getIp(req);
  const { blocked, retryAfterSec } = checkRateLimit(ip);

  if (blocked) {
    const mins = Math.ceil((retryAfterSec ?? LOCKOUT_MS / 1000) / 60);
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${mins} minute${mins !== 1 ? 's' : ''}.` },
      { status: 429, headers: { 'Retry-After': String(retryAfterSec) } },
    );
  }

  try {
    const { password, email } = await req.json();
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminPassword) {
      return NextResponse.json({ error: 'Admin password not configured' }, { status: 500 });
    }

    if (email && String(email).trim() && String(email).trim().toLowerCase() !== 'owner') {
      const sb = createServiceClient();
      const { data: user } = await sb.from('admin_users')
        .select('id, email, name, password_hash, perms, active')
        .eq('email', String(email).trim().toLowerCase()).maybeSingle();
      if (!user || !user.active || !verifyPassword(password ?? '', user.password_hash)) {
        await new Promise(r => setTimeout(r, 500));
        return NextResponse.json({ error: 'Incorrect email or password' }, { status: 401 });
      }
      buckets.delete(ip);
      const perms = Array.isArray(user.perms) ? user.perms : [];
      const token = issueToken({ uid: user.id, email: user.email, name: user.name || user.email, perms, owner: false });
      return NextResponse.json({ ok: true, token, perms, name: user.name || user.email, owner: false });
    }

    if (!safeEqual(password ?? '', adminPassword)) {
      await new Promise(r => setTimeout(r, 500));
      return NextResponse.json({ error: 'Incorrect password' }, { status: 401 });
    }
    buckets.delete(ip);
    const token = issueToken({ uid: 'owner', email: 'owner', name: 'Owner', perms: ALL_SECTIONS, owner: true });
    return NextResponse.json({ ok: true, token, perms: ALL_SECTIONS, name: 'Owner', owner: true });
  } catch {
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
