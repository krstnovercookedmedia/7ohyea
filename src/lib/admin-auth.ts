import { createHmac, createHash, scryptSync, randomBytes, timingSafeEqual } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

// ADMIN_PASSWORD doubles as the HMAC signing key for admin session tokens. If
// it isn't set this returns null rather than '', so signing and verification
// fail closed. Signing with a known-empty key in an environment that forgot the
// var (a preview deploy, say) would let anyone mint a valid admin token.
function secret(): string | null {
  const s = process.env.ADMIN_PASSWORD;
  return s ? s : null;
}

// The section lists live in adminSections.ts, which is free of node: imports so
// the admin panel (a client component) can read them too. Re-exported here so
// existing server-side importers are unchanged and there is still one source.
export { ALL_SECTIONS, DEV_SECTIONS, GRANTABLE_SECTIONS, sectionAllowed } from './adminSections';
import { ALL_SECTIONS, DEV_SECTIONS, sectionAllowed } from './adminSections';

export interface AdminSession { uid: string; email: string; name: string; perms: string[]; owner: boolean; }

/**
 * Compare two secrets without leaking, through timing, how much of one is
 * right.
 *
 * 🔴 **`===` on a string stops at the first byte that differs**, so the time it
 * takes to answer is a measurement of how many leading bytes the attacker got
 * right. Repeat it and the secret falls out a byte at a time. This file already
 * knew the technique — `verifyPassword` below has used `timingSafeEqual` since
 * it was written — and the three comparisons that actually gate the admin panel
 * were the ones that never got it: the session token's HMAC signature, and the
 * owner and developer passwords.
 *
 * 🔑 **Both sides are HASHED FIRST, which is not a flourish.**
 * `timingSafeEqual` throws on a length mismatch, so the obvious
 * `a.length === b.length && timingSafeEqual(a, b)` has to short-circuit — and
 * that short-circuit leaks the length of `ADMIN_PASSWORD`. A SHA-256 digest is
 * always 32 bytes, so there is no length to compare and nothing to leak.
 *
 * ⚠️ Over the public internet this is a hard attack, and it is not the reason
 * to fix it: the cost here is three lines, the signature is the only thing
 * standing between a crafted token and every admin route, and "hard to exploit
 * remotely" is a property of today's network rather than of the code.
 */
function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(
    createHash('sha256').update(a, 'utf8').digest(),
    createHash('sha256').update(b, 'utf8').digest(),
  );
}

function sign(payloadObj: Record<string, unknown>): string {
  const key = secret();
  if (!key) throw new Error('ADMIN_PASSWORD is not set — refusing to sign an admin token');
  const payload = JSON.stringify(payloadObj);
  const sig = createHmac('sha256', key).update(payload).digest('base64url');
  return Buffer.from(payload).toString('base64url') + '.' + sig;
}
function readSigned(token: string): Record<string, unknown> | null {
  try {
    const key = secret();
    if (!key) return null; // unconfigured environment verifies nothing
    const [b64, sig] = token.split('.');
    if (!b64 || !sig) return null;
    const payload = Buffer.from(b64, 'base64url').toString();
    const expected = createHmac('sha256', key).update(payload).digest('base64url');
    if (!safeEqual(sig, expected)) return null;
    const data = JSON.parse(payload);
    if (data.exp && Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

export function issueToken(s: AdminSession, ttlMs = 7 * 24 * 60 * 60 * 1000): string {
  return sign({ uid: s.uid, email: s.email, name: s.name, perms: s.perms, owner: s.owner, exp: Date.now() + ttlMs });
}

/**
 * The developer login, separate from the owner's.
 *
 * Deliberately its own credential rather than a permission on an account: the
 * developer sections are not grantable, so there is no row in `admin_users` that
 * could carry them and nothing the Users tab can hand out. It lives in the
 * hosting environment, which is exactly where a credential that unlocks
 * diagnostics belongs.
 *
 * Unset means **no developer access at all** — nobody sees Shipping or Errors.
 * That is the correct closed default for a variable that grants something, but
 * it does mean the check screens are unreachable until it is set and deployed.
 */
function devSecret(): string | null {
  // Trimmed for the same reason as the auth route: a trailing newline from a
  // pasted Vercel value is invisible and makes the correct password fail.
  const s = (process.env.DEVELOPER_PASSWORD || '').trim();
  return s ? s : null;
}

export function getSession(key: string | null): AdminSession | null {
  if (!key) return null;
  if (secret() && safeEqual(key, secret()!)) {
    return { uid: 'owner', email: 'owner', name: 'Owner', perms: ALL_SECTIONS, owner: true };
  }
  // Checked AFTER the owner, so setting both variables to the same value can
  // only ever widen access, never narrow the owner's.
  //
  // `owner: false` matters: the developer is not a superset of the owner but a
  // disjoint role. It also keeps them out of Users, which is what stops the
  // developer login from being a way to mint owner-level accounts.
  if (devSecret() && safeEqual(key, devSecret()!)) {
    return { uid: 'dev', email: 'developer', name: 'Developer', perms: [...DEV_SECTIONS], owner: false };
  }
  const data = readSigned(key);
  if (!data) return null;
  return {
    uid: String(data.uid ?? ''), email: String(data.email ?? ''), name: String(data.name ?? ''),
    perms: Array.isArray(data.perms) ? data.perms as string[] : [], owner: !!data.owner,
  };
}

export function isAdminKey(key: string | null): boolean {
  return getSession(key) !== null;
}
export function hasPerm(key: string | null, section: string): boolean {
  const s = getSession(key);
  // sectionAllowed carries the developer exception: being the owner does not
  // imply Shipping or Errors. Hiding the tab in the panel would be cosmetic —
  // these routes run with the service key, so this is the check that decides.
  return !!s && sectionAllowed(section, s.perms, s.owner);
}
export function requirePerm(req: { headers: { get(name: string): string | null } }, section: string): boolean {
  return hasPerm(req.headers.get('x-admin-key'), section);
}
export function isOwner(req: { headers: { get(name: string): string | null } }): boolean {
  return getSession(req.headers.get('x-admin-key'))?.owner === true;
}

export function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString('hex');
  const dk = scryptSync(pw, salt, 32).toString('hex');
  return `${salt}:${dk}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  try {
    const [salt, dk] = (stored || '').split(':');
    if (!salt || !dk) return false;
    const test = scryptSync(pw, salt, 32);
    const a = Buffer.from(dk, 'hex');
    return a.length === test.length && timingSafeEqual(a, test);
  } catch {
    return false;
  }
}

export function createResetToken(email: string): string {
  const key = secret();
  if (!key) throw new Error('ADMIN_PASSWORD is not set — refusing to sign a reset token');
  const payload = JSON.stringify({ email, exp: Date.now() + 3_600_000 });
  const sig = createHmac('sha256', key).update(payload).digest('base64url');
  return Buffer.from(payload).toString('base64url') + '.' + sig;
}

// The signature half of any signed token — used as its unique "id" for
// single-use tracking (see verify-token route) without needing to store the
// token itself.
export function tokenSignature(token: string): string | null {
  const sig = token.split('.')[1];
  return sig || null;
}

// x-forwarded-for's first entry is whatever the client itself claimed —
// trivially spoofed. Vercel's edge appends the connection's real address as
// the LAST hop in that header, so that's the one worth rate-limiting on.
// x-real-ip, when present, is edge-set and even more direct.
export function clientIp(req: { headers: { get(name: string): string | null } }): string {
  const real = req.headers.get('x-real-ip');
  if (real) return real.trim();
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const parts = fwd.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return 'unknown';
}

// Generic sliding-window limiter with a lockout once exceeded. Used keyed by
// IP *and* by the identity being attacked (email/username) so that spoofing
// the IP alone — which the header-based signal above only makes harder, not
// impossible — still doesn't let someone brute-force one specific account.
//
// The buckets live in Postgres (see 2026_08_admin_rate_limit.sql): this runs on
// serverless instances that don't share memory, so a per-process Map counted
// each cold start as a fresh allowance. The in-memory version below is kept
// purely as a fallback for when the DB call itself fails — degraded but still
// some protection, and it never locks a legitimate admin out over an outage.
export interface RateLimitResult { blocked: boolean; retryAfterSec?: number }

interface RateBucket { count: number; firstAt: number; lockedUntil?: number }
const rateBuckets = new Map<string, RateBucket>();

function checkRateLimitInMemory(
  key: string, maxAttempts: number, windowMs: number, lockoutMs: number,
): RateLimitResult {
  const now = Date.now();
  const bucket = rateBuckets.get(key);

  if (bucket?.lockedUntil && now < bucket.lockedUntil) {
    return { blocked: true, retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000) };
  }
  if (!bucket || now - bucket.firstAt > windowMs) {
    rateBuckets.set(key, { count: 1, firstAt: now });
    return { blocked: false };
  }
  bucket.count += 1;
  if (bucket.count > maxAttempts) {
    bucket.lockedUntil = now + lockoutMs;
    return { blocked: true, retryAfterSec: Math.ceil(lockoutMs / 1000) };
  }
  return { blocked: false };
}

export async function checkRateLimit(
  sb: SupabaseClient, key: string, maxAttempts: number, windowMs: number, lockoutMs: number,
): Promise<RateLimitResult> {
  try {
    const { data, error } = await sb.rpc('check_rate_limit', {
      p_key: key, p_max: maxAttempts, p_window_ms: windowMs, p_lockout_ms: lockoutMs,
    });
    if (error) throw new Error(error.message);
    // The function returns a single row; postgrest hands it back as an array.
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('check_rate_limit returned no row');
    return {
      blocked: !!row.blocked,
      retryAfterSec: Number(row.retry_after_sec) || undefined,
    };
  } catch (e) {
    console.error(`rate limit check failed for ${key}, falling back to in-memory:`, e);
    return checkRateLimitInMemory(key, maxAttempts, windowMs, lockoutMs);
  }
}

export async function clearRateLimit(sb: SupabaseClient, key: string): Promise<void> {
  rateBuckets.delete(key);
  try {
    const { error } = await sb.rpc('clear_rate_limit', { p_key: key });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error(`rate limit clear failed for ${key}:`, e);
  }
}
