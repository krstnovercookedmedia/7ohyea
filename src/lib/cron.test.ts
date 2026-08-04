import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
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

// Every cron route once carried its own copy of this check, and all five got the
// fail-open branch. Duplication is what made that possible, so this asserts the
// duplication is gone rather than trusting the next author to remember.
describe('every cron route', () => {
  const CRON_DIR = join(process.cwd(), 'src', 'app', 'api', 'cron');
  const routes = readdirSync(CRON_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name);

  it('there are cron routes to check', () => {
    // Guards against the sweep below silently passing over an empty list.
    expect(routes.length).toBeGreaterThanOrEqual(5);
  });

  /**
   * Strip TS comments before matching. Without this the sweep fails on routes
   * whose comments *describe* the old broken pattern — prose explaining a bug is
   * not the bug, and a check that can't tell them apart pushes you toward
   * deleting the explanation.
   */
  function code(src: string): string {
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  }

  it('strips comments before matching, so prose about the bug is not the bug', () => {
    expect(code('// if (secret && x) {\nreal();')).not.toMatch(/if\s*\(\s*secret\s*&&/);
    expect(code('if (secret && x) {')).toMatch(/if\s*\(\s*secret\s*&&/);
  });

  it.each(routes)('%s uses the shared guard and never allows a missing secret', name => {
    const src = code(readFileSync(join(CRON_DIR, name, 'route.ts'), 'utf8'));

    expect(src, `${name} should call cronAuthorized`).toContain('cronAuthorized');

    // The exact shapes that made these routes world-callable.
    expect(src, `${name} must not treat a missing CRON_SECRET as authorized`)
      .not.toMatch(/if\s*\(\s*!\s*secret\s*\)\s*return\s+true/);
    expect(src, `${name} must not skip the check when the secret is unset`)
      .not.toMatch(/if\s*\(\s*secret\s*&&/);
    expect(src, `${name} should not re-read CRON_SECRET directly`)
      .not.toContain('process.env.CRON_SECRET');
  });
});
