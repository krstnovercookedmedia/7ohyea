import { describe, it, expect, vi, afterEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { pwnedCount, leakedPasswordError } from './password';

// crypto.subtle exists in browsers and in Node's global crypto; make sure it's
// present under the test runner regardless of Node version.
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}

// SHA-1("password") — HaveIBeenPwned's own documented example, so the prefix
// split can be checked against a known value rather than our own output.
const PASSWORD_SHA1 = '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8';
const SUFFIX = PASSWORD_SHA1.slice(5);

function mockRange(body: string, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(body, { status }) as Response,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('pwnedCount', () => {
  it('requests only the first five characters of the hash', async () => {
    const spy = mockRange(`${SUFFIX}:10382543`);
    await pwnedCount('password');

    const url = String(spy.mock.calls[0][0]);
    // Exact match against HIBP's documented example prefix for "password".
    expect(url).toBe('https://api.pwnedpasswords.com/range/5BAA6');
    // The rest of the hash is matched locally and must not be sent.
    expect(url).not.toContain(SUFFIX);
  });

  it('never puts the plaintext password in the request', async () => {
    // A distinctive secret, because the hostname "pwnedpasswords" contains the
    // word "password" and would make that assertion pass or fail by accident.
    const secret = 'correct-horse-battery-staple-9271';
    const spy = mockRange('');
    await pwnedCount(secret);

    const [url, init] = spy.mock.calls[0];
    expect(String(url)).not.toContain(secret);
    expect(JSON.stringify(init ?? {})).not.toContain(secret);
  });

  it('asks for padding so the response length reveals nothing', async () => {
    const spy = mockRange('');
    await pwnedCount('password');
    const headers = (spy.mock.calls[0][1]?.headers ?? {}) as Record<string, string>;
    expect(headers['Add-Padding']).toBe('true');
  });

  it('returns the breach count for a known-compromised password', async () => {
    mockRange(`${SUFFIX}:10382543`);
    expect(await pwnedCount('password')).toBe(10382543);
  });

  it('matches the suffix case-insensitively against CRLF responses', async () => {
    // The API returns CRLF-delimited uppercase suffixes.
    mockRange(`0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n${SUFFIX}:42\r\n`);
    expect(await pwnedCount('password')).toBe(42);
  });

  it('treats a password absent from the range as clean', async () => {
    mockRange('0018A45C4D1DEF81644B54AB7F969B88D65:1');
    expect(await pwnedCount('password')).toBe(0);
  });

  it('ignores padded filler rows, which always carry a count of 0', async () => {
    // Add-Padding makes responses a random length; the filler must not be read
    // as a real hit, and a padded row for our own suffix means "not found".
    mockRange(`${SUFFIX}:0\r\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:0`);
    expect(await pwnedCount('password')).toBe(0);
  });

  it('fails OPEN when the service errors', async () => {
    // A third-party outage must never block signup or password recovery.
    mockRange('upstream boom', 503);
    expect(await pwnedCount('password')).toBe(0);
  });

  it('fails OPEN when the request throws', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down'));
    expect(await pwnedCount('password')).toBe(0);
  });

  it('short-circuits an empty password without calling out', async () => {
    const spy = mockRange('');
    expect(await pwnedCount('')).toBe(0);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('leakedPasswordError', () => {
  it('returns null for a clean password so the form proceeds', async () => {
    mockRange('0018A45C4D1DEF81644B54AB7F969B88D65:1');
    expect(await leakedPasswordError('password')).toBeNull();
  });

  it('names the breach count in a message a customer can act on', async () => {
    mockRange(`${SUFFIX}:10382543`);
    const msg = await leakedPasswordError('password');
    expect(msg).toContain('10,382,543');
    expect(msg).toMatch(/choose a different one/i);
  });

  it('uses the singular for exactly one breach', async () => {
    mockRange(`${SUFFIX}:1`);
    const msg = await leakedPasswordError('password');
    expect(msg).toMatch(/a known data breach\./);
    expect(msg).not.toContain('1 known data breaches');
  });
});
