import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { NextRequest } from 'next/server';

// enforce() reaches for a Supabase service client and the shared DB-backed
// limiter. Neither is the thing under test here — what matters is the bucket
// key it builds (get that wrong and two endpoints, or two visitors, share one
// allowance) and the 429 it returns to a real customer.

const checkRateLimit = vi.fn();
vi.mock('./supabase', () => ({ createServiceClient: () => ({}) }));
vi.mock('./admin-auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./admin-auth')>()),
  checkRateLimit,
}));

const { enforce, LIMITS } = await import('./rateLimitPublic');

const req = (ip = '1.2.3.4') =>
  ({ headers: { get: (n: string) => (n.toLowerCase() === 'x-real-ip' ? ip : null) } }) as NextRequest;

beforeEach(() => {
  checkRateLimit.mockReset();
  checkRateLimit.mockResolvedValue({ blocked: false });
});

describe('LIMITS', () => {
  it('gives every endpoint its own bucket prefix', () => {
    // A copy-pasted `key` would silently merge two endpoints into one
    // allowance — checkout failing because someone else spammed the contact
    // form, with nothing in the logs to explain it.
    const keys = Object.values(LIMITS).map(l => l.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('names each bucket after its own entry', () => {
    // Cheap guard against LIMITS.shipping carrying `key: 'review'`.
    for (const [name, limit] of Object.entries(LIMITS)) {
      expect(limit.key, name).toBe(name);
    }
  });

  it('has a usable allowance and window everywhere', () => {
    for (const [name, limit] of Object.entries(LIMITS)) {
      expect(limit.max, name).toBeGreaterThan(0);
      expect(limit.windowMs, name).toBeGreaterThan(0);
      // These strings are shown to customers, so they must not be blank.
      expect(limit.message?.trim(), name).toBeTruthy();
    }
  });
});

describe('enforce', () => {
  it('returns null when the caller is under the limit', async () => {
    expect(await enforce(req(), LIMITS.contact)).toBeNull();
  });

  it('keys the bucket on endpoint AND client IP', async () => {
    await enforce(req('9.9.9.9'), LIMITS.contact);
    expect(checkRateLimit.mock.calls[0][1]).toBe('contact:9.9.9.9');
    await enforce(req('9.9.9.9'), LIMITS.review);
    expect(checkRateLimit.mock.calls[1][1]).toBe('review:9.9.9.9');
  });

  it('passes the configured max and window through', async () => {
    await enforce(req(), LIMITS.shipping);
    const [, , max, windowMs, lockoutMs] = checkRateLimit.mock.calls[0];
    expect(max).toBe(LIMITS.shipping.max);
    expect(windowMs).toBe(LIMITS.shipping.windowMs);
    // Lockout defaults to the window when the limit doesn't set one.
    expect(lockoutMs).toBe(LIMITS.shipping.windowMs);
  });

  it('returns 429 with a Retry-After header when blocked', async () => {
    checkRateLimit.mockResolvedValue({ blocked: true, retryAfterSec: 120 });
    const res = await enforce(req(), LIMITS.contact);
    expect(res?.status).toBe(429);
    // Without this header a client has no idea when to come back.
    expect(res?.headers.get('Retry-After')).toBe('120');
    expect(await res?.json()).toEqual({ error: LIMITS.contact.message });
  });

  it('still gives a Retry-After when the limiter omits one', async () => {
    checkRateLimit.mockResolvedValue({ blocked: true });
    const res = await enforce(req(), { key: 'x', max: 1, windowMs: 60_000 });
    expect(res?.headers.get('Retry-After')).toBe('60');
  });

  it('writes a default message that reads as English', async () => {
    checkRateLimit.mockResolvedValue({ blocked: true, retryAfterSec: 60 });
    const one = await (await enforce(req(), { key: 'x', max: 1, windowMs: 60_000 }))?.json();
    expect(one.error).toContain('1 minute.');

    checkRateLimit.mockResolvedValue({ blocked: true, retryAfterSec: 600 });
    const many = await (await enforce(req(), { key: 'x', max: 1, windowMs: 600_000 }))?.json();
    expect(many.error).toContain('10 minutes.');
  });

  it('rounds a sub-minute wait up rather than down', async () => {
    // Truncating would say "0 minutes", which reads as a bug and invites an
    // immediate retry into the same 429.
    checkRateLimit.mockResolvedValue({ blocked: true, retryAfterSec: 5 });
    const res = await (await enforce(req(), { key: 'x', max: 1, windowMs: 5_000 }))?.json();
    expect(res.error).toContain('1 minute.');
  });
});
