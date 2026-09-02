import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { createServiceClient } from '@/lib/supabase';
import { issueToken, verifyPassword, ALL_SECTIONS, DEV_SECTIONS, clientIp, checkRateLimit, clearRateLimit } from '@/lib/admin-auth';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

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
  const ip = clientIp(req);

  try {
    const { password, email, scope } = await req.json();
    // Locked out if EITHER this IP or this specific account has too many
    // recent failures — spoofing away the IP signal alone doesn't help an
    // attacker focused on one account, and a botnet spread across many IPs
    // still trips the per-account limit.
    //
    // 🔴 The developer login gets its OWN identity bucket. Both it and the
    // owner login are entered with a blank email, so they used to share
    // `id:owner` — and fumbling the developer password locked the owner out of
    // her own store for fifteen minutes. Reported live 2026-09-02, two days
    // before launch, on the screens the launch depends on.
    //
    // `scope` comes from the client and is therefore untrusted, which is fine
    // here because it only chooses a bucket, never a credential: sending
    // `scope: 'dev'` cannot make the owner password work or skip a check. The
    // one thing it could buy an attacker is a second identity bucket, and that
    // gains nothing — the `ip:` bucket is shared, capped at the same
    // MAX_ATTEMPTS, and binds first.
    const identity = String(scope || '') === 'dev'
      ? 'dev'
      : (email && String(email).trim().toLowerCase()) || 'owner';
    const rl = createServiceClient();
    const [ipLimit, idLimit] = await Promise.all([
      checkRateLimit(rl, `ip:${ip}`, MAX_ATTEMPTS, WINDOW_MS, LOCKOUT_MS),
      checkRateLimit(rl, `id:${identity}`, MAX_ATTEMPTS, WINDOW_MS, LOCKOUT_MS),
    ]);
    const blocked = ipLimit.blocked || idLimit.blocked;
    const retryAfterSec = Math.max(ipLimit.retryAfterSec ?? 0, idLimit.retryAfterSec ?? 0);

    if (blocked) {
      const mins = Math.ceil((retryAfterSec || LOCKOUT_MS / 1000) / 60);
      return NextResponse.json(
        { error: `Too many failed attempts. Try again in ${mins} minute${mins !== 1 ? 's' : ''}.` },
        { status: 429, headers: { 'Retry-After': String(retryAfterSec) } },
      );
    }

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
      await Promise.all([clearRateLimit(rl, `ip:${ip}`), clearRateLimit(rl, `id:${identity}`)]);
      const perms = Array.isArray(user.perms) ? user.perms : [];
      const token = issueToken({ uid: user.id, email: user.email, name: user.name || user.email, perms, owner: false });
      return NextResponse.json({ ok: true, token, perms, name: user.name || user.email, owner: false });
    }

    if (safeEqual(password ?? '', adminPassword)) {
      await Promise.all([clearRateLimit(rl, `ip:${ip}`), clearRateLimit(rl, `id:${identity}`)]);
      const token = issueToken({ uid: 'owner', email: 'owner', name: 'Owner', perms: ALL_SECTIONS, owner: true });
      return NextResponse.json({ ok: true, token, perms: ALL_SECTIONS, name: 'Owner', owner: true });
    }

    // The developer login. Same form, same rate limiting, different credential —
    // and it yields DEV_SECTIONS and nothing else, with owner false, so it can
    // reach Shipping and Errors and no other part of the panel.
    //
    // Checked after the owner so that setting both variables to the same string
    // can only widen access, never take the owner's away. Unset means there is
    // no developer login at all, which is the right closed default but does mean
    // the diagnostics are unreachable until DEVELOPER_PASSWORD is deployed.
    // 🔴 TRIMMED, and that is not cosmetic. Vercel's environment-variable field
    // keeps a trailing newline if you paste one in, and the UI does not show it.
    // safeEqual is an exact byte comparison, so the CORRECT password then comes
    // back "Incorrect password" with nothing anywhere to explain why — reported
    // live on 2026-09-02 and reproduced by setting the value with a trailing
    // newline. The typed side is trimmed too: this is a pasted ops credential,
    // and leading or trailing whitespace in one is always an accident.
    //
    // ADMIN_PASSWORD is deliberately NOT trimmed here. It doubles as the HMAC
    // signing key for every admin token, so changing what it resolves to would
    // invalidate live sessions — and it is a working credential, which is not a
    // thing to adjust while chasing a different one.
    const devPassword = (process.env.DEVELOPER_PASSWORD || '').trim();
    if (devPassword && safeEqual((password ?? '').trim(), devPassword)) {
      await Promise.all([clearRateLimit(rl, `ip:${ip}`), clearRateLimit(rl, `id:${identity}`)]);
      const perms = [...DEV_SECTIONS];
      const token = issueToken({ uid: 'dev', email: 'developer', name: 'Developer', perms, owner: false });
      return NextResponse.json({ ok: true, token, perms, name: 'Developer', owner: false });
    }

    // One message for both, on purpose: saying which credential was wrong tells
    // a prober that a developer login exists and is worth attacking separately.
    await new Promise(r => setTimeout(r, 500));
    return NextResponse.json({ error: 'Incorrect password' }, { status: 401 });
  } catch {
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
