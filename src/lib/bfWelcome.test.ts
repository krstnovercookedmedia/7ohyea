import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { BF_WELCOME, bfWelcomeWindowOpen, codeRowLive, bfWelcomeBlock } from './bfWelcome';

const T = (s: string) => Date.parse(s);

describe('Black Friday welcome code (one-time exception, 2026-11-28)', () => {
  it('runs from Nov 28 through the end of Dec 5 Pacific, and not after', () => {
    expect(bfWelcomeWindowOpen(T('2026-11-28T12:00:00-08:00'))).toBe(true);
    expect(bfWelcomeWindowOpen(T('2026-12-05T23:59:00-08:00'))).toBe(true);
    expect(bfWelcomeWindowOpen(T('2026-12-06T00:00:00-08:00'))).toBe(false);
    expect(bfWelcomeWindowOpen(T('2026-11-27T23:59:00-08:00'))).toBe(false);
  });

  it('only offers a code that checkout would accept', () => {
    const now = T('2026-11-29T12:00:00Z');
    expect(codeRowLive(null, now)).toBe(false);
    expect(codeRowLive({ active: false }, now)).toBe(false);
    expect(codeRowLive({ active: true }, now)).toBe(true);
    expect(codeRowLive({ active: true, starts_at: '2026-12-01T00:00:00Z' }, now)).toBe(false);
    expect(codeRowLive({ active: true, expires_at: '2026-11-28T00:00:00Z' }, now)).toBe(false);
    expect(codeRowLive({ active: true, max_uses: 5, uses_count: 5 }, now)).toBe(false);
  });

  it('the block names the code, the 15%, and the end date', () => {
    const b = bfWelcomeBlock();
    expect(b).toContain(BF_WELCOME.code);
    expect(b).toContain('15% off');
    expect(b).toContain(BF_WELCOME.endsLabel);
  });

  it('the subscribe route gates the block on the window AND a live code', () => {
    const r = readFileSync('src/app/api/subscribe/route.ts', 'utf8');
    expect(r).toMatch(/if \(bfWelcomeWindowOpen\(now\)\)/);
    expect(r).toMatch(/if \(!codeErr && codeRowLive\(code, now\)\)/);
    expect(r).toMatch(/body = withBfBlock\(body\)/);
  });

  it('the normal welcome itself still makes no offer', async () => {
    const { subscribeWelcomeHtml } = await import('./subscribeEmail');
    expect(subscribeWelcomeHtml('https://x')).not.toMatch(/% off|BF15/i);
  });
});
