import { describe, it, expect, afterEach } from 'vitest';
import { cronAuthorized } from './cron';

// The prune route issues DELETEs, so its auth is the one piece here with real
// security semantics — in particular that a MISSING secret denies rather than
// waves everyone through.

const ORIGINAL = process.env.CRON_SECRET;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = ORIGINAL;
});

function req(opts: { auth?: string; url?: string } = {}) {
  return {
    headers: { get: (n: string) => (n.toLowerCase() === 'authorization' ? opts.auth ?? null : null) },
    url: opts.url ?? 'https://7ohyea.com/api/cron/prune',
  };
}

describe('cronAuthorized', () => {
  it('accepts the Bearer header Vercel Cron sends', () => {
    process.env.CRON_SECRET = 's3cret';
    expect(cronAuthorized(req({ auth: 'Bearer s3cret' }))).toBe(true);
  });

  it('accepts the ?key= form for manual triggering', () => {
    process.env.CRON_SECRET = 's3cret';
    expect(cronAuthorized(req({ url: 'https://7ohyea.com/api/cron/prune?key=s3cret' }))).toBe(true);
  });

  it('rejects a wrong, empty or absent credential', () => {
    process.env.CRON_SECRET = 's3cret';
    expect(cronAuthorized(req())).toBe(false);
    expect(cronAuthorized(req({ auth: 'Bearer nope' }))).toBe(false);
    expect(cronAuthorized(req({ auth: 's3cret' }))).toBe(false);          // missing "Bearer "
    expect(cronAuthorized(req({ url: 'https://7ohyea.com/x?key=' }))).toBe(false);
    expect(cronAuthorized(req({ url: 'https://7ohyea.com/x?key=nope' }))).toBe(false);
  });

  it('DENIES when CRON_SECRET is unset and the secret is required', () => {
    // The whole point: a destructive endpoint must not become world-callable
    // because an env var was forgotten.
    delete process.env.CRON_SECRET;
    expect(cronAuthorized(req(), { requireSecret: true })).toBe(false);
    expect(cronAuthorized(req())).toBe(false);                            // required by default
    expect(cronAuthorized(req({ auth: 'Bearer anything' }))).toBe(false);
  });

  it('allows an unset secret only when a route opts in, matching the older routes', () => {
    delete process.env.CRON_SECRET;
    expect(cronAuthorized(req(), { requireSecret: false })).toBe(true);
  });

  it('does not throw on a malformed url', () => {
    process.env.CRON_SECRET = 's3cret';
    expect(cronAuthorized({ headers: { get: () => null }, url: 'not a url' })).toBe(false);
  });

  it('is not satisfied by a secret that merely contains the right prefix', () => {
    process.env.CRON_SECRET = 'abc';
    expect(cronAuthorized(req({ auth: 'Bearer abcdef' }))).toBe(false);
    expect(cronAuthorized(req({ url: 'https://7ohyea.com/x?key=abcdef' }))).toBe(false);
  });
});
