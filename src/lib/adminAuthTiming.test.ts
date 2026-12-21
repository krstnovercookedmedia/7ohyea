import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

/*
 * The three comparisons that decide whether a request is an admin.
 *
 * 🔴 **All three used `===`, which stops at the first byte that differs** — so
 * how long the answer takes is a measurement of how many leading bytes the
 * caller got right, and the secret falls out a byte at a time. The three are
 * the session token's HMAC signature (the thing standing between a crafted
 * token and every admin route), the owner password, and the developer
 * password.
 *
 * 🔑 **This file already knew the technique.** `verifyPassword` has used
 * `timingSafeEqual` since it was written; the sites that actually gate the
 * panel were the ones that never got it.
 *
 * ⚠️ Over the public internet this is a hard attack and that is NOT the reason
 * to fix it. The fix is three lines, and "hard to exploit remotely" is a fact
 * about today's network rather than about the code.
 */

const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const src = () => noComments(readFileSync(join(process.cwd(), 'src/lib/admin-auth.ts'), 'utf8'));

describe('admin credentials are compared in constant time', () => {
  it('🔴 the token signature is not compared with ===', () => {
    const s = src();
    expect(s).toMatch(/if \(!safeEqual\(sig, expected\)\) return null;/);
    expect(s).not.toMatch(/sig !== expected/);
    expect(s).not.toMatch(/sig === expected/);
  });

  it('🔴 the owner password is not compared with ===', () => {
    const s = src();
    expect(s).toMatch(/safeEqual\(key, secret\(\)!?\)/);
    expect(s).not.toMatch(/key === secret\(\)/);
  });

  it('🔴 the developer password is not compared with ===', () => {
    const s = src();
    expect(s).toMatch(/safeEqual\(key, devSecret\(\)!?\)/);
    expect(s).not.toMatch(/key === devSecret\(\)/);
  });

  it('🔴 safeEqual hashes both sides, so no length is leaked', () => {
    // `timingSafeEqual` THROWS on a length mismatch, so the obvious
    // `a.length === b.length && timingSafeEqual(a, b)` has to short-circuit —
    // and that short-circuit leaks the length of ADMIN_PASSWORD. A SHA-256
    // digest is always 32 bytes, so there is nothing to compare and nothing
    // to leak.
    const s = src();
    const fn = s.slice(s.indexOf('function safeEqual'), s.indexOf('function sign'));
    expect(fn.length).toBeGreaterThan(50);
    expect(fn).toMatch(/timingSafeEqual/);
    expect(fn).toMatch(/createHash\('sha256'\)/);
    expect(fn).not.toMatch(/\.length/);
  });

  it('verifyPassword still uses timingSafeEqual', () => {
    // The one site that always had it. A sweep that "tidied" these onto one
    // helper must not lose the scrypt comparison's own constant-time check.
    expect(src()).toMatch(/timingSafeEqual\(a, test\)/);
  });
});

describe('the comparison still decides correctly', () => {
  // The whole risk of this change is a constant-time compare that is also
  // constantly wrong — every admin locked out, or worse, everyone let in.
  const ENV = { ...process.env };
  beforeEach(() => { process.env.ADMIN_PASSWORD = 'owner-pw'; process.env.DEVELOPER_PASSWORD = 'dev-pw'; });
  afterEach(() => { process.env = { ...ENV }; });

  it('the owner password still signs in', async () => {
    const { getSession } = await import('./admin-auth');
    expect(getSession('owner-pw')?.owner).toBe(true);
  });

  it('a wrong password of the SAME LENGTH is refused', async () => {
    const { getSession } = await import('./admin-auth');
    expect(getSession('owner-pX')).toBeNull();
  });

  it('a wrong password of a different length is refused', async () => {
    const { getSession } = await import('./admin-auth');
    expect(getSession('x')).toBeNull();
    expect(getSession('owner-pw-and-then-some')).toBeNull();
  });

  it('an empty key is refused rather than matching an empty secret', async () => {
    const { getSession } = await import('./admin-auth');
    expect(getSession('')).toBeNull();
    expect(getSession(null)).toBeNull();
  });

  it('🔴 a token signed with the real key still verifies, and a forged one does not', async () => {
    const { issueToken, getSession } = await import('./admin-auth');
    const token = issueToken({ uid: 'u1', email: 'a@example.com', name: 'A', perms: ['orders'], owner: false });
    expect(getSession(token)?.email).toBe('a@example.com');

    // Same payload, one byte off the signature.
    const [b64, sig] = token.split('.');
    const bad = `${b64}.${sig.slice(0, -1)}${sig.at(-1) === 'A' ? 'B' : 'A'}`;
    expect(getSession(bad)).toBeNull();
  });
});
